// What each way of starting an agent asks for the yes to its set-up, for its tree and for the note on it, and in which order. A
// row goes red where a start leaves one out, asks one too many or asks them in another order.
import type { AgentSpawnInput, AgentSpawnResult, EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Noting, StartSteps } from '../mod/core/types.ts'
import { answerAgentCall, answerSpawn } from '../mod/events/dispatch.ts'
import { agentFiles, data, inProject, makeCaller, me, recorded, worked } from './caller.ts'

const shop = `${data}/shop`

/**
 * A folder with git, what the person asked for and a command that sets up a tree, in the conversation that holds the work.
 */
function folderOf(files: Readonly<Record<string, string>> = {}, listed: readonly unknown[] = []) {
  const engine = inProject(
    makeCaller({
      files: {
        ...worked(me).files,
        [`${shop}/request.md`]: 'A till that adds up tea.\n',
        '/shop/.claude/orchestra/config.json': JSON.stringify({ 'tree.setup': 'pnpm install' }),
        ...files,
      },
    }),
  )
  engine.state.set('heldWork', 'shop')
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
    setUpNote: (agentId) => note('setUpNote', agentId, 'The tree was not set up.'),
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
  { name, resume }: { name?: string; resume?: string },
): Promise<AgentSpawnResult> {
  const e = {
    tool_use_id: 'u1',
    prompt: 'Go on.',
    description: 'check of shop-1',
    subagentType: 'general-purpose',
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
  { isolation = 'worktree' }: { isolation?: 'worktree' | null } = {},
): Promise<ToolCallResult> {
  const e = {
    tool: 'Agent',
    tool_use_id: 'u1',
    subagent_type: 'general-purpose',
    name,
    description: 'check of shop-1',
    prompt: 'The till stands in src/till.ts.',
    ...(isolation === null ? {} : { isolation }),
  } as unknown as ToolCallInput
  const goOn = async (made: ToolCallInput): Promise<ToolCallResult> => {
    // Another agent's call goes on as it was made.
    if (name === 'looker') expect(made).toBe(e)
    await spawn($, steps, { name })
    return { result: 'started' }
  }
  return answerAgentCall($, e, going(goOn), [], steps)
}

const recordOf = (files: ReadonlyMap<string, string>): Record<string, unknown> =>
  JSON.parse(files.get(`${shop}/agents/CHECK.json`) ?? 'null') as Record<string, unknown>

test('the call of a check asks for the yes to the set-up, the tree and the note', async () => {
  const folder = folderOf()
  const { steps, asked } = stepsOf()
  const { context } = await dispatch(folder.$, steps, 'CHECK')
  expect(asked).toEqual(['mayRun pnpm install', `treeOf a7 /shop ${shop}`, 'setUpNote a7'])
  // The call says what the set-up left to say, and the record takes the tree as it was found.
  expect(context).toEqual(['The tree was not set up.'])
  expect(recordOf(folder.files)).toMatchObject({ tree: '/trees/one', branch: 'till' })
  expect(recordOf(folder.files).created).toContainEqual({ kind: 'tree', path: '/trees/one', commit: 'beef' })
})

test('what the person answered in words of their own to the command of the set-up stands in front of what the call says', async () => {
  for (const name of ['CHECK', 'looker']) {
    const folder = folderOf()
    const { steps } = stepsOf()
    const mayRun = (scope: Noting): Promise<'unasked'> => {
      scope.notes?.push('Use npm ci.')
      return Promise.resolve('unasked')
    }
    const { context } = await dispatch(folder.$, { ...steps, mayRun }, name)
    expect([name, context]).toEqual([name, ['Use npm ci.', 'The tree was not set up.']])
  }
})

test('where the look for its tree breaks, its start throws that fault and the agent stands on record all the same', async () => {
  const folder = folderOf()
  const { steps, asked } = stepsOf('treeOf')
  await expect(dispatch(folder.$, steps, 'CHECK')).rejects.toThrow('treeOf broke')
  expect(asked).toEqual(['mayRun pnpm install', `treeOf a7 /shop ${shop}`, 'setUpNote a7'])
  expect(recordOf(folder.files)).toMatchObject({ agentId: 'a7', tree: null })
})

test('an agent that checks nothing asks for the yes where its call wants a tree in a live session, for the note there in any case, and for nothing elsewhere', async () => {
  const folder = folderOf()
  const isolated = stepsOf()
  const { context } = await dispatch(folder.$, isolated.steps, 'looker')
  expect([isolated.asked, context]).toEqual([['mayRun pnpm install', 'setUpNote a7'], ['The tree was not set up.']])
  // Its definition may give it a tree although the call names none.
  const defined = stepsOf()
  const said = await dispatch(folder.$, defined.steps, 'looker', { isolation: null })
  expect([defined.asked, said.context]).toEqual([['setUpNote a7'], ['The tree was not set up.']])
  const plain = stepsOf()
  const ended = folderOf(worked(me, { end: recorded.createdAt }).files)
  expect(await dispatch(ended.$, plain.steps, 'looker')).toEqual({ result: 'started' })
  // A chat without a work reads no file for it.
  folder.state.delete('heldWork')
  const reads: string[] = []
  const read = (path: string) => {
    reads.push(path)
    return folder.$.fs.read(path)
  }
  const $ = { ...folder.$, fs: { ...folder.$.fs, read } } as unknown as EngineInterface
  expect(await dispatch($, plain.steps, 'looker')).toEqual({ result: 'started' })
  expect([plain.asked, reads]).toEqual([[], []])
  // Where the note cannot be read, its start throws that one fault.
  const torn = stepsOf('setUpNote')
  const thrown = await dispatch(folderOf().$, torn.steps, 'looker').catch(String)
  expect(thrown).toBe('Error: setUpNote broke')
})

test('a message that starts an agent again asks for none of them', async () => {
  const folder = folderOf(agentFiles('a7', 'CHECK', { state: 'reported' }))
  const { steps, asked } = stepsOf()
  expect([(await spawn(folder.$, steps, { resume: 'a7' })).agentId, asked]).toEqual(['a7', []])
})
