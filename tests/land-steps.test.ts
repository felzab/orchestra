// The project's own steps of a landing. Each command of a test is a function that works on the made-up disk.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Helper, LeftBySetUp } from '../mod/core/records.ts'
import { runSteps } from '../mod/io/land-steps.ts'
import { agentFiles, data, landingOf, makeCaller, me, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const tree = '/shop/.claude/worktrees/agent-a7'
const branch = 'worktree-agent-a7'
const record = `${data}/shop/agents/S1-BUILD.json`

/** What a command of the project does: it prints its last lines and ends with a code, 0 where it gives none. */
type Command = () => { readonly prints?: string; readonly code?: number } | undefined

interface Case {
  /** Each step of the project by its command, with its patterns and what it does. */
  readonly steps: Readonly<Record<string, { readonly paths: readonly string[]; readonly does?: Command }>>
  readonly setUp?: string
  readonly left?: LeftBySetUp['files']
  /** The answers of the person, a yes for every command where none are given. */
  readonly answers?: readonly string[]
}

/**
 * The tree of S1-BUILD, which changed `src/till.ts` and then merged `main`, once `land` has merged the session's branch
 * there. So the agent's last commit is a merge, and the last one of all is `land`'s.
 */
async function makeTree({ steps, setUp, left = [], answers }: Case) {
  const commands = Object.keys(steps)
  const engine = makeCaller({
    ...worked(me),
    answers: answers ?? commands.map(() => 'Run it'),
    files: {
      ...worked(me).files,
      ...agentFiles('a7', 'S1-BUILD', { state: 'reported' }),
      '/shop/.claude/orchestra/config.json': JSON.stringify({
        'land.steps': commands.map((command) => ({ command, paths: steps[command]?.paths })),
        ...(setUp === undefined ? {} : { 'tree.setup': setUp }),
      }),
      '/shop/list.json': 'old\n',
      '/shop/old.txt': 'old\n',
    },
  })
  const { files } = engine
  const git = makeGit(files)
  const run = (folder: string, ...args: readonly string[]) => {
    const { exitCode, stdout, stderr } = git.run(folder, args)
    if (exitCode !== 0) throw new Error(stderr)
    return stdout.trim()
  }
  const commit = (folder: string, path: string, message: string) => {
    files.set(`${folder}/${path}`, `${message}\n`)
    run(folder, 'add', '-A')
    run(folder, 'commit', '-m', message)
  }
  run('/shop', 'init', '-b', 'main')
  files.set('/shop/.git/info/exclude', '.claude/worktrees/\n')
  commit('/shop', 'a.txt', 'Shop: Begin')
  run('/shop', 'worktree', 'add', '-b', branch, tree)
  commit(tree, 'src/till.ts', 'Till: Open')
  commit('/shop', 'b.txt', 'Shop: Go on')
  run(tree, 'merge', '--no-ff', '--no-edit', 'main')
  const own = run(tree, 'rev-parse', 'HEAD')
  run('/shop', 'switch', '-c', 'shop-1')
  commit('/shop', 'c.txt', 'Shop: Another landing')
  run(tree, 'merge', '--no-ff', '--no-edit', 'shop-1')

  /** Each command that ran, with its folder. */
  const ran: string[] = []
  const withCommits = withGit(engine, git)
  const $ = {
    ...withCommits.$,
    process: {
      ...withCommits.$.process,
      spawn: async function* ({ argv, cwd }: { readonly argv: readonly string[]; readonly cwd?: string }) {
        const command = argv.at(-1) ?? ''
        ran.push(`${cwd ?? ''}: ${command}`)
        const { prints = '', code = 0 } = (await Promise.resolve(steps[command]?.does?.())) ?? {}
        if (prints !== '') yield { stream: 'stdout', text: prints }
        return { code, signal: null }
      },
    },
  } as unknown as EngineInterface
  const tip = run(tree, 'rev-parse', 'HEAD')
  for (const { path } of left) files.set(`${tree}/${path}`, 'set up\n')
  return {
    ...engine,
    $,
    git,
    ran,
    tip,
    /** Runs git, and throws where it does not end with 0. */
    run,
    landing: await landingOf($, {
      agent: { name: 'S1-BUILD', session: 'shop-1', state: 'reported', report: null },
      sessionTip: run('/shop', 'rev-parse', 'HEAD'),
      ownCommits: [own],
      leftBySetUp: { files: left },
    }),
    recorded: () => JSON.parse(files.get(record) ?? '') as Helper,
    /** What git reports in the tree. */
    status: () => run(tree, 'status', '--porcelain', '-z', '-uall', '--no-renames').split('\0'),
    /** Each file of the tree with its text. */
    inTree: () => [...files].filter(([path]) => path.startsWith(`${tree}/`)).sort(),
  }
}
test('a step that may not run ends the landing, and where no pattern matches the landing goes on', async () => {
  const made = await makeTree({ answers: [], steps: { build: { paths: ['src/**'] } } })
  const before = made.inTree()
  const answer = await runSteps(made.$, made.landing)
  const text = answer.kind === 'stops' ? answer.text : ''
  for (const word of ['`build`', `kept on its branch ${branch}`]) expect(text).toContain(word)
  expect(made.ran).toEqual([])
  expect(made.inTree()).toEqual(before)
  expect(made.recorded().stepsBegan).toBeUndefined()

  const steps = made.steps.length
  const other = { ...made.landing, paths: ['readme.md'] }
  expect(await runSteps(made.$, other)).toEqual({ kind: 'goes', said: [], steps: [], paths: [] })
  expect(made.steps).toHaveLength(steps)
})
