// The fence over the tools that change a file: an agent's change outside its places is refused and one inside goes through,
// and so is the coordinator's in the main checkout where its session runs in a linked worktree.
import type { AgentInfo, EngineInterface, ToolCallInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { fileCallOf } from '../mod/core/tool-calls.ts'
import { fenceEdit } from '../mod/events/edit-fence.ts'
import { answerFileCall } from '../mod/events/edits.ts'
import { makeScope } from '../mod/events/session.ts'
import { agentFiles, data, logged, makeCaller, me, run, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const tree = (id: string): string => `/shop/.claude/worktrees/agent-${id}`
const scratch = '/home/ada/.cache/orchestra/shop/shop-1/scratch'
const scratchpadDir = '/tmp/claude/s/1234/scratchpad'

/** `a1` has a record. `a2` and `a3` were let out without an order, `a2` with a tree and `a3` without one. */
const files = {
  ...agentFiles('a1', 'S1-BUILD'),
  ...Object.fromEntries(['a1', 'a10', 'a2'].map((id) => [`${tree(id)}/.git`, ''])),
  [`${tree('a1')}/src/a.txt`]: '',
  [`${scratch}/S1-BUILD/notes.md`]: '',
  [`${scratch}/S1-BUILD-2/notes.md`]: '',
  [`${scratchpadDir}/a.txt`]: '',
  '/tmp/other/a.txt': '',
  '/shop/node_modules/one/index.js': '',
}
const links = { [`${tree('a1')}/node_modules`]: '/shop/node_modules', [`${scratch}/S1-BUILD/link`]: '/shop' }

interface Setting {
  readonly agentId?: string
  readonly hasScratchpad?: boolean
  /** The conversation the folder's file names. */
  readonly holder?: string
}

/** Changes the file with one of the tools as an agent, in a session in which the person switched the refusals off. */
async function change(
  tool: string,
  path: string,
  { agentId = 'a1', hasScratchpad = true, holder = me }: Setting = {},
): Promise<{ readonly deny: string | null; readonly lines: readonly string[] }> {
  const cwd = agentId === 'a3' ? '/shop' : tree(agentId)
  const engine = makeCaller({ files: { ...worked(holder).files, ...files }, links, cwd })
  engine.state.set('heldWork', 'shop')
  engine.state.set('uncheckedSession', 'shop-1')
  const agents = ['a1', 'a2', 'a3'].map((id) => ({ id, type: 'orchestra:writer' }) as AgentInfo)
  const info = { transcriptPath: '', platform: 'linux', ...(hasScratchpad ? { scratchpadDir } : {}) }
  const $ = {
    ...engine.$,
    agent: { list: () => Promise.resolve(agents) },
    plugin: { root: '/plugins/orchestra' },
    session: { ...engine.$.session, info: () => Promise.resolve(info) },
  } as unknown as EngineInterface
  const e = { tool, tool_use_id: 'u1', [tool === 'NotebookEdit' ? 'notebook_path' : 'file_path']: path, agentId }
  const { deny = null } = await answerFileCall($, e as unknown as ToolCallInput, {
    ...run,
    goOn: () => Promise.resolve({ result: 'done' }),
  })
  return { deny, lines: logged(engine) }
}

const tools = ['Edit', 'Write', 'NotebookEdit']

test("an agent's change in its own tree, its scratch folder or the session's scratchpad goes through", async () => {
  const paths: readonly (readonly [string, Setting?])[] = [
    [`${tree('a1')}/src/a.txt`],
    [`${tree('a1')}/new/b.txt`],
    ['src/a.txt'],
    [`${scratch}/S1-BUILD/notes.md`],
    [`${scratch}/S1-BUILD/new/draft.md`],
    [`${scratchpadDir}/a.txt`],
    [`${scratchpadDir}/new/b.txt`],
    [`${tree('a2')}/b.txt`, { agentId: 'a2' }],
    [`${scratchpadDir}/a.txt`, { agentId: 'a2' }],
  ]
  for (const tool of tools) {
    for (const [path, setting] of paths) {
      expect([tool, path, await change(tool, path, setting)]).toEqual([tool, path, { deny: null, lines: [] }])
    }
  }
})

test("an agent's change anywhere else is refused with the path it leads to, and nothing passes it", async () => {
  const paths: readonly (readonly [string, string, Setting?])[] = [
    [`${data}/shop/request.md`, `${data}/shop/request.md`],
    [`${tree('a10')}/a.txt`, `${tree('a10')}/a.txt`],
    [`${scratch}/S1-BUILD-2/notes.md`, `${scratch}/S1-BUILD-2/notes.md`],
    ['/tmp/other/a.txt', '/tmp/other/a.txt'],
    [`${scratchpadDir}/a.txt`, `${scratchpadDir}/a.txt`, { hasScratchpad: false }],
    // By a link in its tree, which leads out again by the tree's own path, and from the home folder.
    [`${tree('a1')}/node_modules/one/index.js`, '/shop/node_modules/one/index.js'],
    ['~/new.txt', '/home/ada/new.txt'],
    // One without a record has the tree that bears its id, and no other.
    [`${tree('a1')}/src/a.txt`, `${tree('a1')}/src/a.txt`, { agentId: 'a2' }],
    ['a.txt', '/shop/a.txt', { agentId: 'a3' }],
  ]
  for (const tool of tools) {
    for (const [path, landed, setting] of paths) {
      const { deny, lines } = await change(tool, path, setting)
      expect([tool, path, lines]).toEqual([tool, path, ['refused']])
      expect(deny).toContain(`Orchestra refused "${tool}". ${landed} is in none of the places`)
      expect(deny).toContain('message the coordinator')
      expect(deny).not.toContain('override')
    }
  }
})

test("an agent's change of the project's own file is refused with the path of its copy", async () => {
  const paths: readonly (readonly [string, string])[] = [
    ['/shop/a.txt', 'a.txt'],
    // By `..`, by a link and from the agent's own folder.
    [`${tree('a1')}/../../../a.txt`, 'a.txt'],
    [`${scratch}/S1-BUILD/link/new.txt`, 'new.txt'],
    ['../../../src/a.txt', 'src/a.txt'],
  ]
  for (const tool of tools) {
    for (const [path, name] of paths) {
      const { deny, lines } = await change(tool, path)
      expect([tool, path, lines]).toEqual([tool, path, ['refused']])
      expect(deny).toContain(`/shop/${name} belongs to the project's own folder`)
      expect(deny).toContain(`change ${tree('a1')}/${name} instead`)
      expect(deny).not.toContain('override')
    }
  }
})

test('an agent whose work another conversation took changes files in its own tree alone, and a refusal names what is left', async () => {
  const taken = { holder: 'other' }
  expect((await change('Edit', `${tree('a1')}/src/a.txt`, taken)).deny).toBeNull()
  for (const path of [`${scratch}/S1-BUILD/notes.md`, `${scratchpadDir}/a.txt`]) {
    const { deny } = await change('Edit', path, taken)
    expect(deny).toContain(`${path} is in none of the places this agent may change now: ${tree('a1')}.`)
  }
  const { deny } = await change('Edit', 'a.txt', { agentId: 'a3', hasScratchpad: false })
  expect(deny).toContain('/shop/a.txt cannot be changed, since this agent may change no file now.')
})

/** How git lists the worktrees of a bare repository, and what it says to anything where another account owns the folder. */
const answers = {
  bare: {
    exitCode: 0,
    stdout: 'worktree /bare/.bare\nbare\n\nworktree /shop/trees/third\nHEAD 0a1b2c3\nbranch refs/heads/main\n',
    stderr: '',
  },
  refuses: {
    exitCode: 128,
    stdout: '',
    stderr: "fatal: detected dubious ownership in repository at '/trees/refused'\n",
  },
}

/**
 * The refusal of the coordinator's change where its session runs in `root`, and its shell stands in the main checkout.
 * A worktree beside it leads nowhere. With `answer` git gives that one, beside the main folder `/bare`, in a root
 * no other case has, since a process keeps the main checkout of each.
 */
async function edit(root: string, path: string, tool = 'Edit', answer?: keyof typeof answers) {
  const engine = makeCaller({ links: { '/linked': '/shop' }, files: { '/notes/a.md': '', '/bare/a.txt': '' } })
  const made = makeGit(engine.files)
  for (const args of [
    ['init', '-b', 'main'],
    ['add', '-A'],
    ['commit', '-m', 'first'],
    ...['/trees/till', '/shop/.claude/worktrees/mine', '/shop/trees/third', '/trees/gone'].map((folder, index) => {
      return ['worktree', 'add', '-b', `till-${String(index)}`, folder]
    }),
  ]) {
    expect([args, made.run('/shop', args).exitCode]).toEqual([args, 0])
  }
  engine.links.set('/trees/gone', null)
  const { $ } = withGit(engine, made)
  const beside = {
    vcs: { detect: () => Promise.resolve({ vcs: 'git', root, mainRoot: '/bare' }) },
    process: {
      run: (argv: readonly string[], init: object) =>
        answer === 'refuses' || (answer === 'bare' && argv.includes('worktree'))
          ? Promise.resolve(answers[answer])
          : $.process.run(argv, init),
    },
  }
  const session = { ...$.session, root: () => Promise.resolve(root) }
  const own = { ...$, ...(answer === undefined ? {} : beside), session } as unknown as EngineInterface
  const call = fileCallOf(tool, { file_path: path, notebook_path: path })
  if (call === null) throw new Error('no call of a tool for files')
  return fenceEdit(own, await makeScope(own, run), call)
}

test("in a linked worktree the coordinator's change of a file in the main checkout is refused with its copy's path", async () => {
  for (const root of ['/trees/till', '/shop/.claude/worktrees/mine']) {
    for (const tool of tools) {
      for (const path of ['/shop/a.txt', '/shop/new/b.txt', '/linked/a.txt', 'a.txt']) {
        const refusal = await edit(root, path, tool)
        expect([root, path, refusal?.isPassable]).toEqual([root, path, true])
        expect(refusal?.reason).toContain(`change ${root}/${path.endsWith('b.txt') ? 'new/b.txt' : 'a.txt'} instead`)
      }
    }
  }
})

test("the coordinator's change goes through in its worktree, in another tree, outside, and where no main checkout stands beside it", async () => {
  for (const [root, path, answer] of [
    ['/trees/till', '/trees/till/a.txt'],
    ['/shop/.claude/worktrees/mine', '/shop/.claude/worktrees/mine/a.txt'],
    ['/trees/till', '/shop/.git/info/exclude'],
    ['/trees/till', '/shop/.claude/worktrees/gone/a.txt'],
    ['/trees/till', '/shop/trees/third/a.txt'],
    ['/trees/till', '/notes/a.md'],
    ['/shop', '/shop/a.txt'],
    ['/notes', '/shop/a.txt'],
    ['/shop/trees/third', '/bare/a.txt', 'bare'],
  ] as const) {
    expect([root, path, await edit(root, path, 'Edit', answer)]).toEqual([root, path, null])
  }
})

test('where git refuses the folder the fence throws, so that a fault is recorded', async () => {
  const failed = await edit('/trees/refused', '/bare/a.txt', 'Edit', 'refuses').catch((error: unknown) => error)
  expect(String(failed)).toContain("list the project's worktrees")
})
