// Which function each way of starting an agent asks for its tree, its paths and the listing taken as it starts, and in which
// order. A row goes red where a start leaves one out, asks one too many or asks them in another order.
import type { AgentSpawnInput, AgentSpawnResult, EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { renderOrder } from '../mod/core/order.ts'
import { briefFile } from '../mod/core/paths.ts'
import type { PlannedItem } from '../mod/core/records.ts'
import type { StartSteps } from '../mod/core/types.ts'
import { answerAgentCall, answerSpawn } from '../mod/events/dispatch.ts'
import type { Noting } from '../mod/io/command-approval.ts'
import { endTexts } from '../mod/text/report.ts'
import { agentFiles, data, inProject, makeCaller, me, recorded, worked } from './caller.ts'

const shop = `${data}/shop`
const item: PlannedItem = { id: 'S1', title: 'The till', paths: ['src/till.ts'], requirements: [], premises: [] }

/**
 * A folder with git, the order of S1-BUILD that takes up S0-BUILD's work, and a command that sets up a tree, in the
 * conversation that holds the work.
 */
async function folderOf(files: Readonly<Record<string, string>> = {}, listed: readonly unknown[] = []) {
  const engine = inProject(
    makeCaller({
      files: {
        ...worked(me).files,
        '/shop/.claude/orchestra/config.json': JSON.stringify({ 'tree.setup': 'pnpm install' }),
        ...files,
      },
    }),
  )
  const order = await renderOrder(
    {
      name: 'S1-BUILD',
      job: 'build',
      item,
      base: null,
      root: '/plugin',
      isPlanSession: false,
      goalAdditions: null,
      places: [],
      requirements: [],
      workFolder: shop,
      treeSetup: { value: null, source: 'default' },
      earlier: null,
      checklists: [],
      notes: null,
    },
    [],
  )
  engine.state.set('heldWork', 'shop')
  // A hand left a space behind the name.
  engine.files.set(briefFile(shop, 'S1-BUILD'), order.replace('\n\n', '\nSucceeds: S0-BUILD \n\n'))
  const $ = {
    ...engine.$,
    plugin: { root: '/plugin' },
    agent: { list: () => Promise.resolve(listed) },
  } as unknown as EngineInterface
  return { ...engine, $ }
}

/** Steps that note who asks them for what, one of which breaks where `broken` names it. */
function stepsOf(broken: keyof StartSteps | null = null) {
  const asked: string[] = []
  const note = <T>(step: keyof StartSteps, about: string, answer: T): Promise<T> => {
    asked.push(`${step} ${about}`)
    return step === broken ? Promise.reject(new Error(`${step} broke`)) : Promise.resolve(answer)
  }
  const steps: StartSteps = {
    mayRun: (_scope, command) => note('mayRun', command, 'refused'),
    treeOf: ({ agentId, root, folder }) =>
      note('treeOf', `${agentId} ${root} ${folder}`, { agentId, path: '/trees/one', branch: 'till', commit: 'beef' }),
    takeClaims: (_scope, { work, name, succeeds }) => note('takeClaims', `${work} ${name} ${succeeds}`, undefined),
    setUpNote: (agentId) => note('setUpNote', agentId, 'The tree was not set up.'),
    noteListing: (_scope, agentId) => note('noteListing', agentId, undefined),
  }
  return { steps, asked }
}

const going = <E, R>(goOn: (e: E) => Promise<R>) => ({
  signal: new AbortController().signal,
  budget: { remainingMs: 40_000 },
  know: () => undefined,
  goOn,
})

/** A spawn as Claude Code raises it for the call `u1`, or for a message where `resume` names the agent. */
function spawn(
  $: EngineInterface,
  steps: StartSteps,
  {
    name,
    resume,
    prompt = 'Go on.',
    type = 'orchestra:writer',
  }: { name?: string; resume?: string; prompt?: string; type?: string },
): Promise<AgentSpawnResult> {
  const e = {
    tool_use_id: 'u1',
    prompt,
    description: 'build of S1',
    subagentType: type,
    provider: { plugin: 'orchestra@inline', tier: 'user' },
    parentModel: 'claude-opus-5-5',
    background: true,
    fork: false,
    ...(name === undefined ? {} : { name }),
    ...(resume === undefined ? {} : { resume: { agentId: resume } }),
  } as AgentSpawnInput
  const goOn = (): Promise<AgentSpawnResult> => Promise.resolve({ model: 'claude-opus-5-5', agentId: 'a7' })
  return answerSpawn($, e, going(goOn), [], steps)
}

/** The `Agent` call of this name, whose spawn runs beneath it, for an agent that gets a tree unless `change` says other. */
function dispatch(
  $: EngineInterface,
  steps: StartSteps,
  name: string,
  { type = 'orchestra:writer', isolation = 'worktree' }: { type?: string; isolation?: 'worktree' | null } = {},
): Promise<ToolCallResult> {
  const e = {
    tool: 'Agent',
    tool_use_id: 'u1',
    subagent_type: type,
    name,
    description: 'build of S1',
    prompt: 'Your order.',
    ...(isolation === null ? {} : { isolation }),
  } as unknown as ToolCallInput
  const goOn = async (made: ToolCallInput): Promise<ToolCallResult> => {
    // Another agent's call goes on as it was made.
    if (!type.startsWith('orchestra:')) expect(made).toBe(e)
    await spawn($, steps, { name, type })
    return { result: 'started' }
  }
  return answerAgentCall($, e, going(goOn), [], steps)
}

const recordOf = (files: ReadonlyMap<string, string>): Record<string, unknown> =>
  JSON.parse(files.get(`${shop}/agents/S1-BUILD.json`) ?? 'null') as Record<string, unknown>

test('an ordered call asks for the yes to the set-up, the tree, the claims of the agent before, the note and the listing', async () => {
  const folder = await folderOf()
  const { steps, asked } = stepsOf()
  const { context } = await dispatch(folder.$, steps, 'S1-BUILD')
  expect(asked).toEqual([
    'mayRun pnpm install',
    `treeOf a7 /shop ${shop}`,
    'takeClaims shop S1-BUILD S0-BUILD',
    'setUpNote a7',
    'noteListing a7',
  ])
  // The call says what the set-up left to say, and the record takes the tree as it was found.
  expect(context).toEqual(['The tree was not set up.'])
  expect(recordOf(folder.files)).toMatchObject({ tree: '/trees/one', branch: 'till' })
  expect(recordOf(folder.files).created).toContainEqual({ kind: 'tree', path: '/trees/one', commit: 'beef' })
})

test('what the person answered in words of their own to the command of the set-up stands in front of what the call says', async () => {
  for (const name of ['S1-BUILD', 'S9-BUILD']) {
    const folder = await folderOf()
    // The one without an order needs a pass.
    folder.state.set('passOnce', 'the person agreed')
    const { steps } = stepsOf()
    const mayRun = (scope: Noting): Promise<'unasked'> => {
      scope.notes?.push('Use npm ci.')
      return Promise.resolve('unasked')
    }
    const { context } = await dispatch(folder.$, { ...steps, mayRun }, name)
    expect([name, context]).toEqual([name, ['Use npm ci.', 'The tree was not set up.']])
  }
})

test('a call whose handler broke before it went on asks at its spawn, and where one step breaks the agent runs on record and its listing is taken', async () => {
  const [tree, claims, listing] = [`treeOf a7 /shop ${shop}`, 'takeClaims shop S1-BUILD S0-BUILD', 'noteListing a7']
  for (const [broken, asks] of [
    [null, [tree, claims, listing]],
    ['treeOf', [tree, listing]],
    ['takeClaims', [tree, claims, listing]],
    ['noteListing', [tree, claims, listing]],
  ] as const) {
    const folder = await folderOf()
    const { steps, asked } = stepsOf(broken)
    const thrown = await spawn(folder.$, steps, { name: 'S1-BUILD' }).then(() => null, String)
    expect([thrown, asked]).toEqual([broken === null ? null : `Error: ${broken} broke`, asks])
    expect(recordOf(folder.files).agentId).toBe('a7')
  }
})

test('an agent let out without an order asks for the yes to the set-up at its call, and for the note and the listing at its start', async () => {
  const folder = await folderOf()
  folder.state.set('passOnce', 'the person agreed')
  const { steps, asked } = stepsOf()
  const { context } = await dispatch(folder.$, steps, 'S9-BUILD')
  expect(asked).toEqual(['mayRun pnpm install', 'setUpNote a7', 'noteListing a7'])
  expect(context).toEqual(['The tree was not set up.'])
})

test("an agent that is not orchestra's asks for the yes where its call wants a tree in a live session, for the note there in any case, and for nothing elsewhere", async () => {
  const type = 'general-purpose'
  const folder = await folderOf()
  const isolated = stepsOf()
  const { context } = await dispatch(folder.$, isolated.steps, 'looker', { type })
  expect([isolated.asked, context]).toEqual([['mayRun pnpm install', 'setUpNote a7'], ['The tree was not set up.']])
  // Its definition may give it a tree although the call names none.
  const defined = stepsOf()
  const said = await dispatch(folder.$, defined.steps, 'looker', { type, isolation: null })
  expect([defined.asked, said.context]).toEqual([['setUpNote a7'], ['The tree was not set up.']])
  const plain = stepsOf()
  const ended = await folderOf(worked(me, { end: recorded.createdAt }).files)
  expect(await dispatch(ended.$, plain.steps, 'looker', { type })).toEqual({ result: 'started' })
  // A chat without a work reads no file for it.
  folder.state.delete('heldWork')
  const reads: string[] = []
  const read = (path: string) => {
    reads.push(path)
    return folder.$.fs.read(path)
  }
  const $ = { ...folder.$, fs: { ...folder.$.fs, read } } as unknown as EngineInterface
  expect(await dispatch($, plain.steps, 'looker', { type })).toEqual({ result: 'started' })
  expect([plain.asked, reads]).toEqual([[], []])
  // Where the note cannot be read, its start throws that one fault.
  const torn = stepsOf('setUpNote')
  const thrown = await dispatch((await folderOf()).$, torn.steps, 'looker', { type }).catch(String)
  expect(thrown).toBe('Error: setUpNote broke')
})

test('a message that starts an agent again asks for the listing alone, and one sent back or woken by its own work keeps that of its round', async () => {
  const waiting = [{ id: 'a7', type: 'orchestra:writer', status: 'waiting' }]
  for (const [files, listed, prompt, asks] of [
    [agentFiles('a7', 'S1-BUILD', { state: 'reported' }), [], 'Go on.', ['noteListing a7']],
    [agentFiles('a7', 'S1-BUILD', { state: 'reported', isSentBack: true }), [], endTexts.callReport, []],
    [agentFiles('a7', 'S1-BUILD'), waiting, 'Go on.', []],
    // One that no index names, as a pass let it out.
    [{}, waiting, 'Go on.', []],
  ] as const) {
    const folder = await folderOf(files, listed)
    const { steps, asked } = stepsOf()
    const { agentId } = await spawn(folder.$, steps, { resume: 'a7', prompt })
    expect([prompt, agentId, asked]).toEqual([prompt, 'a7', asks])
  }
})
