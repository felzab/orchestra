// Which function each way of starting an agent asks for its tree, its paths and the listing taken as it starts, and in which
// order. A row goes red where a start leaves one out, asks one too many or asks them in another order.
import type {
  AgentSpawnInput,
  AgentSpawnResult,
  EngineInterface,
  ToolCallInput,
  ToolCallResult,
  VcsWorkingCopy,
} from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { renderOrder } from '../mod/core/order.ts'
import { briefFile } from '../mod/core/paths.ts'
import type { PlannedItem, Session } from '../mod/core/records.ts'
import type { DispatchHold, StartSteps } from '../mod/core/types.ts'
import { answerAgentCall, answerSpawn } from '../mod/events/dispatch.ts'
import { endTexts } from '../mod/text/report.ts'
import { agentFiles, data, makeCaller, me, recorded, worked } from './caller.ts'

const shop = `${data}/shop`
const item: PlannedItem = { id: 'S1', title: 'The till', paths: ['src/till.ts'], requirements: [], premises: [] }

/** A folder with git, the order of S1-BUILD that takes up S0-BUILD's work, and a command that sets up a tree. */
async function folderOf(files: Readonly<Record<string, string>> = {}, listed: readonly unknown[] = []) {
  const engine = makeCaller({
    files: {
      ...worked(me).files,
      '/shop/.claude/orchestra/config.json': JSON.stringify({ 'tree.setup': 'pnpm install' }),
      ...files,
    },
  })
  const order = await renderOrder(
    {
      name: 'S1-BUILD',
      job: 'build',
      round: 1,
      item,
      session: recorded.sessions[0] as Session,
      base: null,
      root: '/plugin',
      isPlanSession: false,
      hasJobPage: false,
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
  engine.files.set(briefFile(shop, 'S1-BUILD'), order.replace('Round: 1\n', 'Round: 1\nSucceeds: S0-BUILD\n'))
  const copy = { vcs: 'git', root: '/shop', mainRoot: '/shop', revision: '0a1b2c3', branch: 'shop-1' }
  const $ = {
    ...engine.$,
    plugin: { root: '/plugin' },
    agent: { list: () => Promise.resolve(listed) },
    vcs: { detect: () => Promise.resolve(copy as VcsWorkingCopy) },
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
    treeOf: (_scope, { agentId, root, folder }) =>
      note('treeOf', `${agentId} ${root} ${folder}`, { agentId, path: '/trees/one', branch: 'till', commit: 'beef' }),
    takeClaims: (_scope, { work, name, succeeds }) => note('takeClaims', `${work} ${name} ${succeeds}`, undefined),
    setUpNote: (_scope, agentId) => note('setUpNote', agentId, 'The tree was not set up.'),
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
    holds = [],
    prompt = 'Go on.',
  }: { name?: string; resume?: string; holds?: readonly DispatchHold[]; prompt?: string },
): Promise<AgentSpawnResult> {
  const e = {
    tool_use_id: 'u1',
    prompt,
    description: 'build of S1',
    subagentType: 'orchestra:writer',
    provider: { plugin: 'orchestra@inline', tier: 'user' },
    parentModel: 'claude-opus-5-5',
    background: true,
    fork: false,
    ...(name === undefined ? {} : { name }),
    ...(resume === undefined ? {} : { resume: { agentId: resume } }),
  } as AgentSpawnInput
  const goOn = (): Promise<AgentSpawnResult> => Promise.resolve({ model: 'claude-opus-5-5', agentId: 'a7' })
  return answerSpawn($, e, going(goOn), holds, steps)
}

/** The `Agent` call of this name, whose spawn runs beneath it. */
function dispatch($: EngineInterface, steps: StartSteps, name: string): Promise<ToolCallResult> {
  const e = {
    tool: 'Agent',
    tool_use_id: 'u1',
    subagent_type: 'orchestra:writer',
    name,
    description: 'build of S1',
    prompt: 'Your order.',
    isolation: 'worktree',
  } as unknown as ToolCallInput
  const goOn = async (): Promise<ToolCallResult> => {
    await spawn($, steps, { name })
    return { result: 'started' }
  }
  return answerAgentCall($, e, going(goOn), [], steps)
}

const recordOf = (files: ReadonlyMap<string, string>, name = 'S1-BUILD'): Record<string, unknown> =>
  JSON.parse(files.get(`${shop}/agents/${name}.json`) ?? 'null') as Record<string, unknown>

/** An ended agent of the order, as its spawn and its end left it. */
const ended = agentFiles('a7', 'S1-BUILD', { state: 'reported' })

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

test('a call whose handler broke before it went on asks for the tree, the claims and the listing at its spawn', async () => {
  const folder = await folderOf()
  const { steps, asked } = stepsOf()
  await spawn(folder.$, steps, { name: 'S1-BUILD' })
  expect(asked).toEqual([`treeOf a7 /shop ${shop}`, 'takeClaims shop S1-BUILD S0-BUILD', 'noteListing a7'])
})

test('an agent let out without an order asks for the yes to the set-up at its call and for the listing at its start', async () => {
  const folder = await folderOf()
  folder.state.set('passOnce', 'the person agreed')
  const { steps, asked } = stepsOf()
  const { context } = await dispatch(folder.$, steps, 'S9-BUILD')
  expect([asked, context]).toEqual([['mayRun pnpm install', 'noteListing a7'], undefined])
})

test('a message that starts an agent again asks for the listing alone', async () => {
  const folder = await folderOf(ended)
  const { steps, asked } = stepsOf()
  await spawn(folder.$, steps, { resume: 'a7' })
  expect(asked).toEqual(['noteListing a7'])
})

test('an agent that is sent back, or wakes from its own work, keeps the listing its round began with', async () => {
  for (const [files, listed, prompt] of [
    [agentFiles('a7', 'S1-BUILD', { state: 'reported', isSentBack: true }), [], endTexts.callReport],
    [agentFiles('a7', 'S1-BUILD'), [{ id: 'a7', type: 'orchestra:writer', status: 'waiting' }], 'Go on.'],
    // One that no index names, as a pass let it out.
    [{}, [{ id: 'a7', type: 'orchestra:writer', status: 'waiting' }], 'Go on.'],
  ] as const) {
    const folder = await folderOf(files, listed)
    const { steps, asked } = stepsOf()
    const { agentId } = await spawn(folder.$, steps, { resume: 'a7', prompt })
    expect([prompt, agentId, asked]).toEqual([prompt, 'a7', []])
  }
})

test('a start that the person has stopped asks none of them, whichever way it goes', async () => {
  const hold: DispatchHold = {
    name: 'planted',
    ask: () => Promise.resolve({ trigger: 'go-on', sentence: 'The person has stopped the work.' }),
  }
  for (const given of [{ name: 'S1-BUILD' }, { name: 'S9-BUILD' }, { resume: 'a7' }]) {
    const folder = await folderOf(ended)
    const { steps, asked } = stepsOf()
    const { deny } = await spawn(folder.$, steps, { ...given, holds: [hold] })
    expect([given, deny, asked]).toEqual([given, 'The person has stopped the work.', []])
  }
})

for (const broken of ['treeOf', 'takeClaims', 'noteListing'] as const) {
  test(`where ${broken} breaks, the agent runs, its record holds its id, and the start throws that one fault`, async () => {
    const folder = await folderOf()
    const { steps, asked } = stepsOf(broken)
    const thrown = await spawn(folder.$, steps, { name: 'S1-BUILD' }).catch(String)
    expect([thrown, recordOf(folder.files).agentId]).toEqual([`Error: ${broken} broke`, 'a7'])
    // The listing is taken whatever broke before it.
    expect(asked.at(-1)).toBe('noteListing a7')
  })
}
