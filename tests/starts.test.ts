// What each way of starting an agent asks the person, and what it says and records of the agent's tree. A row goes red where a
// start leaves out the yes to the set-up, the tree or the note, or asks for one too many.
import type { AgentSpawnInput, AgentSpawnResult, EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { answerAgentCall, answerSpawn } from '../mod/events/dispatch.ts'
import { makeScope } from '../mod/io/scope.ts'
import { keepSetUp } from '../mod/io/tree-setup.ts'
import { approvalTexts } from '../mod/text/command-approval.ts'
import { treeSetupTexts } from '../mod/text/tree-setup.ts'
import { agentFiles, data, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'

const shop = `${data}/shop`
const command = 'pnpm install'
const path = '/shop/.claude/worktrees/agent-a7'
const setUp = '/tmp/set-up'
const no = approvalTexts.no(1)

interface Case {
  readonly files?: Readonly<Record<string, string>>
  /** What the person answers to the command of the set-up. */
  readonly answer?: string
}

/**
 * A folder with git, what the person asked for and a command that sets up a tree, in the conversation that holds the work.
 * `asked` holds each dialog and each start in their order, and `reads` each file.
 */
function folderOf({ files = {}, answer = no }: Case = {}) {
  const engine = inProject(
    makeCaller({
      files: {
        ...worked(me).files,
        [`${shop}/request.md`]: 'A till that adds up tea.\n',
        '/shop/.claude/orchestra/config.json': JSON.stringify({ 'tree.setup': command }),
        ...files,
      },
    }),
  )
  engine.state.set('heldWork', 'shop')
  const asked: string[] = []
  const reads: string[] = []
  const { fs } = engine.$
  const read = (at: string) => {
    reads.push(at)
    return fs.read(at)
  }
  const $ = {
    ...engine.$,
    plugin: { root: '/plugin' },
    agent: { list: () => Promise.resolve([]) },
    fs: { ...fs, read },
    ui: {
      ...engine.$.ui,
      ask: (question: string) => {
        asked.push(question.includes(command) ? 'set-up' : question)
        return Promise.resolve(answer)
      },
    },
  } as unknown as EngineInterface
  return { ...engine, $, asked, reads }
}
type Folder = ReturnType<typeof folderOf>

/** A spawn as Claude Code raises it for the call `u1`, or for a message where `resume` names the agent. */
function spawn({ $, asked }: Folder, { name, resume }: { name?: string; resume?: string }): Promise<AgentSpawnResult> {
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
  const goOn = async (): Promise<AgentSpawnResult> => {
    // The set-up of its tree has gone wrong by the time it starts.
    const tree = { agentId: 'a7', path, branch: 'worktree-agent-a7', commit: null }
    if (resume === undefined) {
      const why = { kind: 'notRun', why: 'refused' } as const
      await keepSetUp($, await makeScope($, run), { tree, folder: setUp, command }, why)
    }
    asked.push('start')
    return { model: 'claude-opus-5-5', agentId: 'a7' }
  }
  return answerSpawn($, e, { ...run, goOn }, [])
}

/** The `Agent` call of this name, whose spawn runs beneath it, for an agent that gets a tree unless `change` says other. */
function dispatch(
  folder: Folder,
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
    await spawn(folder, { name })
    return { result: 'started' }
  }
  return answerAgentCall(folder.$, e, { ...run, goOn }, [])
}

const recordOf = (files: ReadonlyMap<string, string>): Record<string, unknown> =>
  JSON.parse(files.get(`${shop}/agents/CHECK.json`) ?? 'null') as Record<string, unknown>

/** What the call says of a set-up that went wrong. */
const noteOn = (agent: string | null): string => treeSetupTexts.note(agent, command, 'refused', `${setUp}/set-up.txt`)

test('the call of a check asks for the yes to the set-up before the start, says what that came to and records the tree', async () => {
  const folder = folderOf()
  const { context } = await dispatch(folder, 'CHECK')
  expect([folder.asked, context]).toEqual([['set-up', 'start'], [noteOn('CHECK')]])
  expect(recordOf(folder.files)).toMatchObject({ tree: path, branch: 'worktree-agent-a7' })
})

test('what the person answered in words of their own to the command of the set-up stands in front of what the call says', async () => {
  for (const [name, agent] of [['CHECK', 'CHECK'], ['looker', null]] as const) {
    const { context } = await dispatch(folderOf({ answer: 'Use npm ci.' }), name)
    expect([name, context]).toEqual([name, [approvalTexts.ownWords('Use npm ci.'), noteOn(agent)]])
  }
})

test('an agent that checks nothing asks for the yes where its call wants a tree in a live session, for the note there in any case, and for nothing elsewhere', async () => {
  const isolated = folderOf()
  const { context } = await dispatch(isolated, 'looker')
  expect([isolated.asked, context]).toEqual([['set-up', 'start'], [noteOn(null)]])
  // Its definition may give it a tree although the call names none.
  const defined = folderOf()
  const said = await dispatch(defined, 'looker', { isolation: null })
  expect([defined.asked, said.context]).toEqual([['start'], [noteOn(null)]])
  const ended = folderOf({ files: worked(me, { end: recorded.createdAt }).files })
  expect([await dispatch(ended, 'looker'), ended.asked]).toEqual([{ result: 'started' }, ['start']])
  // A chat without a work reads no file for it.
  const plain = folderOf()
  plain.state.delete('heldWork')
  const goOn = () => Promise.resolve({ result: 'started' })
  const call = { tool: 'Agent', tool_use_id: 'u1', name: 'looker', prompt: '', isolation: 'worktree' }
  expect(await answerAgentCall(plain.$, call as unknown as ToolCallInput, { ...run, goOn }, [])).toEqual({ result: 'started' })
  expect([plain.asked, plain.reads]).toEqual([[], []])
})

test('a message that starts an agent again asks for none of them', async () => {
  const folder = folderOf({ files: agentFiles('a7', 'CHECK', { state: 'reported' }) })
  expect([(await spawn(folder, { resume: 'a7' })).agentId, folder.asked]).toEqual(['a7', ['start']])
})
