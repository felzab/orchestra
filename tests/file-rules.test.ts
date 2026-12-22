// The person's own rules on a file, kept on its copy in an agent's tree: a call on the copy is judged by what Claude Code
// answers for the original. Each call goes through both handlers, as Claude Code makes it.
import type { AgentInfo, EngineInterface, ToolCallInput, ToolCheckResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { answerCheck } from '../mod/events/check.ts'
import { answerFileCall } from '../mod/events/edits.ts'
import { agentFiles, broken, faultsIn, logged, makeCaller, me, run, worked } from './caller.ts'

const tree = (id: string): string => `/shop/.claude/worktrees/agent-${id}`
const scratch = '/home/ada/.cache/orchestra/shop/shop-1/scratch/S1-BUILD'

/** `a1` has a record and `a2` was let out without an order. `a3` is a reviewer, which has no tree. */
const types = { a1: 'orchestra:writer', a2: 'orchestra:writer', a3: 'orchestra:reviewer' }
const files = {
  ...agentFiles('a1', 'S1-BUILD'),
  ...Object.fromEntries(
    ['a1', 'a2'].flatMap((id) => [`${tree(id)}/.git`, `${tree(id)}/.env`]).map((path) => [path, '']),
  ),
  [`${tree('a1')}/src/a.txt`]: '',
  '/shop/.env': '',
  '/disk/agent-a1/.env': '',
  '/notes/prod.txt': '',
  '/trees/till/.env': '',
}

interface Setting {
  readonly agentId?: keyof typeof types
  /** The conversation the folder's file names. */
  readonly holder?: string
  /** The folder the session runs in, a linked worktree where it is not the main checkout. */
  readonly root?: string
  /** Links beside the one every call has. */
  readonly links?: Readonly<Record<string, string>>
  /** What Claude Code says of an original, by its path and the tool it is asked with. */
  readonly answer?: (path: string, tool: string) => Promise<ToolCheckResult>
}

/** The person's `Read` rules on three places of the project, whichever folder the session runs in. */
const deniedOriginals = (path: string): Promise<ToolCheckResult> =>
  Promise.resolve(
    /^\/(?:shop|trees\/till)\/(?:\.env|till\.ipynb|secrets\/.+)$/.test(path)
      ? { decision: 'deny', rule: 'Read(//shop/.env)' }
      : { decision: 'allow' },
  )

/** Makes the call as an agent, first past `tool.call` and then past `tool.check`, over a mode that allows everything. */
async function make(
  tool: string,
  path: string | null,
  { agentId = 'a1', holder = me, root = '/shop', links = {}, answer = deniedOriginals }: Setting = {},
) {
  const engine = makeCaller({
    files: { ...worked(holder).files, ...files },
    links: { [`${tree('a1')}/link`]: `${tree('a1')}/.env`, ...links },
    cwd: agentId === 'a1' || agentId === 'a2' ? tree(agentId) : '/shop',
  })
  engine.state.set('heldWork', 'shop')
  // The person switched orchestra's own refusals off, which ends no rule of theirs.
  engine.state.set('uncheckedSession', 'shop-1')
  const asked: string[] = []
  const $ = {
    ...engine.$,
    agent: { list: () => Promise.resolve(Object.entries(types).map(([id, type]) => ({ id, type }) as AgentInfo)) },
    plugin: { root: '/plugins/orchestra' },
    session: { ...engine.$.session, root: () => Promise.resolve(root) },
    // Git's answer to each question on the folder is a text, and that nothing ignores it.
    process: {
      run: (argv: readonly string[]) =>
        Promise.resolve({ exitCode: argv.includes('check-ignore') ? 1 : 0, stdout: `${root}\n`, stderr: '' }),
    },
    vcs: { detect: () => Promise.resolve({ vcs: 'git', root, mainRoot: '/shop', branch: null, revision: null }) },
    tool: {
      ...engine.$.tool,
      check: (call: { readonly tool: string; readonly input: { readonly file_path: string } }) => {
        asked.push(`${call.tool} ${call.input.file_path}`)
        return answer(call.input.file_path, call.tool)
      },
    },
  } as unknown as EngineInterface
  const field = tool === 'NotebookEdit' ? 'notebook_path' : tool === 'Grep' || tool === 'Glob' ? 'path' : 'file_path'
  const input = { ...(path === null ? {} : { [field]: path }), pattern: 'key' }
  const e = { tool, tool_use_id: 'u1', ...input, agentId } as unknown as ToolCallInput
  const { deny = null } = await answerFileCall($, e, { ...run, goOn: () => Promise.resolve({ result: 'done' }) })
  const atCall = { deny, asked: [...asked], lines: logged(engine), faults: faultsIn(engine).length }
  const check = () =>
    answerCheck($, { tool, input, agentId }, { ...run, goOn: () => Promise.resolve({ decision: 'allow' }) })
  return { ...atCall, check }
}

test("each tool's call on a copy of a file the person denied is refused with the original's path, and nothing passes it", async () => {
  const cases: readonly (readonly [string, string, string, Setting?])[] = [
    ['Read', `${tree('a1')}/.env`, 'Read /shop/.env'],
    ['Edit', `${tree('a1')}/.env`, 'Read /shop/.env'],
    ['Write', `${tree('a1')}/.env`, 'Read /shop/.env'],
    ['NotebookEdit', `${tree('a1')}/till.ipynb`, 'Write /shop/till.ipynb'],
    ['Grep', `${tree('a1')}/.env`, 'Read /shop/.env'],
    // From the agent's own folder, by `..`, by a link, and a file that is new.
    ['Grep', '.env', 'Read /shop/.env'],
    ['Read', `${tree('a1')}/src/../.env`, 'Read /shop/.env'],
    ['Read', `${tree('a1')}/link`, 'Read /shop/.env'],
    ['Write', `${tree('a1')}/secrets/new.txt`, 'Read /shop/secrets/new.txt'],
    // Without a record, after another conversation took the work, and in the tree of another agent.
    ['Edit', `${tree('a2')}/.env`, 'Read /shop/.env', { agentId: 'a2' }],
    ['Edit', `${tree('a1')}/.env`, 'Read /shop/.env', { holder: 'other' }],
    ['Read', `${tree('a1')}/.env`, 'Read /shop/.env', { agentId: 'a3' }],
    // The folder of the trees leads elsewhere, as to another drive.
    ['Read', '/disk/agent-a1/.env', 'Read /shop/.env', { links: { '/shop/.claude/worktrees': '/disk' } }],
    // The denied name is itself a link to a file no rule names, and so is a folder on the way.
    [
      'Read',
      `${tree('a1')}/secrets/prod.txt`,
      'Read /shop/secrets/prod.txt',
      { links: { [`${tree('a1')}/secrets/prod.txt`]: '/shop/a.txt' } },
    ],
    [
      'Read',
      `${tree('a1')}/secrets/prod.txt`,
      'Read /shop/secrets/prod.txt',
      { links: { [`${tree('a1')}/secrets`]: '/notes' } },
    ],
    // A session in a linked worktree has its own files, and the trees still lie under the main checkout.
    ['Read', `${tree('a1')}/.env`, 'Read /trees/till/.env', { root: '/trees/till' }],
  ]
  for (const [tool, path, question, setting] of cases) {
    const { deny, asked, check } = await make(tool, path, setting)
    expect([tool, path, asked[0]]).toEqual([tool, path, question])
    expect(deny).toContain(`Orchestra refused "${tool}".`)
    expect(deny).toContain(`The person's own permission rules forbid this for ${question.split(' ')[1] ?? ''}, and`)
    expect(deny).not.toContain('override')
    // It holds by itself too, where what stands before it at the call has broken.
    expect([tool, path, (await check()).decision]).toEqual([tool, path, 'deny'])
  }
  expect((await make('Read', `${tree('a1')}/.env`)).lines).toEqual(['refused'])
})

test('a rule that denies a file to Read bars Edit and Write there and no NotebookEdit, and one that asks bars none', async () => {
  const path = `${tree('a1')}/src/a.txt`
  const barred = async (decision: 'ask' | 'deny') => {
    const answer = (_path: string, tool: string): Promise<ToolCheckResult> =>
      Promise.resolve(tool === 'Read' ? { decision, rule: 'Read(//shop/src/**)' } : { decision: 'allow' })
    const calls = ['Edit', 'Write', 'NotebookEdit'].map((tool) => make(tool, path, { answer }))
    return (await Promise.all(calls)).map(({ deny }) => deny !== null)
  }
  expect([await barred('deny'), await barred('ask')]).toEqual([
    [true, true, false],
    [false, false, false],
  ])
})

test('a file no rule names goes through, and what is no copy, or names no file, is left to Claude Code', async () => {
  const cases: readonly (readonly [string, string | null, readonly string[], Setting?])[] = [
    ['Edit', `${tree('a1')}/src/a.txt`, ['Read /shop/src/a.txt', 'Write /shop/src/a.txt']],
    ['Grep', `${tree('a1')}/src`, ['Read /shop/src']],
    ['Grep', tree('a1'), []],
    ['Grep', null, []],
    ['Glob', tree('a1'), []],
    ['Read', '/shop/.env', []],
    ['Write', `${scratch}/.env`, []],
  ]
  for (const [tool, path, questions, setting] of cases) {
    const { deny, asked, check } = await make(tool, path, setting)
    expect([tool, path, deny, asked]).toEqual([tool, path, null, questions])
    expect([tool, path, await check()]).toEqual([tool, path, { decision: 'allow' }])
  }
})

test('a rule that asks is no refusal, and its question reaches the person over a mode that allows', async () => {
  const answer = () => Promise.resolve({ decision: 'ask', rule: 'Edit(//shop/src/**)' } as const)
  const { deny, lines, check } = await make('Edit', `${tree('a1')}/src/a.txt`, { answer })
  expect([deny, lines]).toEqual([null, []])
  const { decision, reason } = await check()
  expect(decision).toBe('ask')
  expect(reason).toContain('says to ask you first about /shop/src/a.txt.')
})

test("where the question fails an agent's edit goes through, and one fault is recorded", async () => {
  const { deny, lines, faults } = await make('Edit', `${tree('a1')}/src/a.txt`, { answer: broken })
  expect([deny, lines, faults]).toEqual([null, ['fault'], 1])
})
