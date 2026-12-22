// The project's own steps of a landing. Each command of a test is a function that works on the made-up disk.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Helper, LeftBySetUp } from '../mod/core/records.ts'
import { toHex } from '../mod/core/time.ts'
import { runSteps } from '../mod/io/land-steps.ts'
import { changedBeyondSetUp } from '../mod/io/tree-setup.ts'
import { approvalTexts } from '../mod/text/command-approval.ts'
import { agentFiles, data, landingOf, makeCaller, me, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const tree = '/shop/.claude/worktrees/agent-a7'
const branch = 'worktree-agent-a7'
const record = `${data}/shop/agents/S1-BUILD.json`
const setUpList = '/home/ada/.cache/orchestra/shop/shop-1/scratch/agent-a7/set-up.json'

/** What a command of the project does: it prints its last lines and ends with a code, 0 where it gives none. */
type Command = () => { readonly prints?: string; readonly code?: number } | undefined

interface Case {
  /** Each step of the project by its command, with its patterns and what it does. */
  readonly steps: Readonly<Record<string, { readonly paths: readonly string[]; readonly does?: Command }>>
  readonly setUp?: string
  readonly left?: LeftBySetUp['files']
  /** The commands the person allowed before, and what they answer to the dialog that shows the others: yes, if not given. */
  readonly allowed?: readonly string[]
  readonly answers?: readonly string[]
}

/** The person's yes to a command in this folder, as an earlier conversation kept it. */
async function yesTo(command: string): Promise<readonly [string, string]> {
  const digest = toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(command))))
  const at = '2026-01-02T03:04:05+00:00'
  const entry = { id: command, words: '', question: null, argument: null, work: 'shop', at, workspace: '/shop', digest }
  return [`${data}/policies/${command}.json`, JSON.stringify(entry)]
}

/**
 * The tree of S1-BUILD, which changed `src/till.ts` and then merged `main`, once `land` has merged the session's branch
 * there. So the agent's last commit is a merge, and the last one of all is `land`'s.
 */
async function makeTree({ steps, setUp, left = [], allowed = [], answers }: Case) {
  const commands = Object.keys(steps)
  const shown = commands.length + (setUp === undefined ? 0 : 1)
  const engine = makeCaller({
    ...worked(me),
    answers: answers ?? [approvalTexts.yes(shown)],
    files: {
      ...worked(me).files,
      ...agentFiles('a7', 'S1-BUILD', { state: 'reported' }),
      ...Object.fromEntries(await Promise.all(allowed.map(yesTo))),
      [setUpList]: JSON.stringify({ files: left }),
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
    settings: { read: () => Promise.resolve(undefined) },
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
  const landing = await landingOf($, {
    agent: { name: 'S1-BUILD', session: 'shop-1', state: 'reported', report: null },
    sessionTip: run('/shop', 'rev-parse', 'HEAD'),
    ownCommits: [own],
    leftBySetUp: { files: left },
  })
  return {
    ...engine,
    $,
    git,
    ran,
    tip,
    /** Runs git, and throws where it does not end with 0. */
    run,
    landing,
    recorded: () => JSON.parse(files.get(record) ?? '') as Helper,
    /** What the next `land` finds uncommitted that is not the set-up's. */
    beyondSetUp: () => changedBeyondSetUp($, landing.scope, landing.tree),
    /** What git reports in the tree. */
    status: () => run(tree, 'status', '--porcelain', '-z', '-uall', '--no-renames').split('\0'),
    /** Each file of the tree with its text. */
    inTree: () => [...files].filter(([path]) => path.startsWith(`${tree}/`)).sort(),
  }
}
type Made = Awaited<ReturnType<typeof makeTree>>

const leftNew = (path: string) => ({ path, isNew: true, size: 7, mtimeMs: 0 })
const put = (made: () => Made, path: string, text = 'new\n') => made().files.set(`${tree}/${path}`, text)

test('what the steps changed is one commit under the message of the last own one, without the files of the set-up', async () => {
  const get = (): Made => made
  const names = ['-d.txt', 'gen/a [1].txt', 'gen/ü.txt']
  const made = await makeTree({
    // The set-up made `list.json`, and git tracks it by now: what the step makes of it is the step's work.
    left: [leftNew('cache.txt'), leftNew('touched.txt'), leftNew('list.json')],
    steps: {
      build: {
        paths: ['src/**'],
        does: () => {
          for (const name of [...names, 'list.json', 'touched.txt']) put(get, name)
          get().files.delete(`${tree}/old.txt`)
          // A step that stages everything takes the files of the set-up with it.
          get().run(tree, 'add', '-A')
          return undefined
        },
      },
    },
  })
  const paths = [...names, 'list.json', 'old.txt']
  const answer = await runSteps(made.$, made.landing)
  expect(answer).toEqual({
    kind: 'goes',
    said: [expect.stringContaining('`gen/ü.txt`')],
    steps: [{ command: 'build', exitCode: 0 }],
    paths,
  })
  const [commit = ''] = made.recorded().landCommits ?? []
  expect(made.run(tree, 'log', '-1', '--format=%H %P %s')).toBe(
    `${commit} ${made.tip} Merge branch 'main' into ${branch}`,
  )
  expect(
    made.run(tree, 'diff', '--name-only', '-z', '--no-renames', made.tip, 'HEAD').split('\0').slice(0, -1),
  ).toEqual(paths)
  expect(made.status()).toEqual(['?? cache.txt', '?? touched.txt', ''])
  // The step's change of it does not stop the next call.
  expect(await made.beyondSetUp()).toEqual([])
  expect(made.recorded().stepsBegan).toBeUndefined()
  // The mark before the steps, then the commit and the end of the mark in one.
  expect(made.steps.filter((step) => step.endsWith(` ${record}`))).toHaveLength(2)
})

test('a step runs in the tree where a path of the landing matches, and one that changes nothing makes no commit', async () => {
  const get = (): Made => made
  const quiet: Command = () => {
    put(get, 'list.json', 'old\n')
    expect(get().recorded().stepsBegan).toBeDefined()
    return { prints: 'as before\n' }
  }
  const made = await makeTree({
    steps: {
      never: { paths: ['docs/**'] },
      first: { paths: ['src/*.ts'], does: quiet },
    },
  })
  const goes = { kind: 'goes', said: [], paths: [] }
  expect(await runSteps(made.$, made.landing)).toEqual({ ...goes, steps: [{ command: 'first', exitCode: 0 }] })
  expect(made.ran).toEqual([`${tree}: first`])
  expect(made.asked).toHaveLength(1)
  expect(made.run(tree, 'rev-parse', 'HEAD')).toBe(made.tip)
  expect(made.recorded().stepsBegan).toBeUndefined()
  const printed = [...made.files].filter(([path]) => path.includes('/shop/shop-1/gate/'))
  expect(printed.map(([, text]) => text)).toEqual(['as before\n'])

  const steps = made.steps.length
  expect(await runSteps(made.$, { ...made.landing, paths: ['readme.md'] })).toEqual({ ...goes, steps: [] })
  expect(made.steps).toHaveLength(steps)
})

test('where the settings leave open which steps there are, the landing ends and names the file', async () => {
  const made = await makeTree({ steps: { build: { paths: ['src/**'] } } })
  const file = '/shop/.claude/orchestra/config.json'
  for (const text of ['{"land.steps": [', '{"land.steps": 7}']) {
    made.files.set(file, text)
    expect(await runSteps(made.$, made.landing)).toEqual({ kind: 'stops', text: expect.stringContaining(file) })
  }
})

for (const setUp of [undefined, 'npm ci']) {
  test(`after a failed step the tree is as before, with tree.setup ${setUp ?? 'not set'}`, async () => {
    const get = (): Made => made
    const made = await makeTree({
      ...(setUp === undefined ? {} : { setUp }),
      left: [leftNew('gen/cache.txt')],
      steps: {
        first: {
          paths: ['src/**'],
          does: () => {
            put(get, 'list.json')
            put(get, 'staged.txt')
            get().run(tree, 'add', '-A')
            return undefined
          },
        },
        second: {
          paths: ['src/**'],
          does: () => {
            put(get, 'gen/deep/api.ts')
            // It writes the set-up's file anew.
            get().changedAt.set(`${tree}/gen/cache.txt`, 1)
            get().files.delete(`${tree}/old.txt`)
            return { prints: 'no such package\n', code: 3 }
          },
        },
        third: { paths: ['src/**'] },
      },
    })
    const before = made.inTree()
    const answer = await runSteps(made.$, made.landing)
    expect(answer.kind).toBe('stops')
    const text = answer.kind === 'stops' ? answer.text : ''
    for (const word of ['`second`', 'exit code 3', '> no such package']) expect(text).toContain(word)
    expect(text.includes('`tree.setup`')).toBe(setUp === undefined)
    expect(made.ran).toHaveLength(2)
    expect(made.inTree()).toEqual(before)
    expect(made.status()).toEqual(['?? gen/cache.txt', ''])
    expect(await made.beyondSetUp()).toEqual([])
    expect(await made.$.fs.exists(`${tree}/gen/deep`)).toBe(false)
    expect(made.run(tree, 'rev-parse', 'HEAD')).toBe(made.tip)
    expect(made.recorded().stepsBegan).toBeUndefined()
  })
}

test('where a file of a failed step cannot be taken away, it is named and the mark of the steps stays', async () => {
  const get = (): Made => made
  const made = await makeTree({
    steps: {
      build: {
        paths: ['src/**'],
        does: () => {
          put(get, 'gen.txt')
          return { code: 1 }
        },
      },
    },
  })
  // Held by a program, or a folder that git names as one entry since it is a repository of its own.
  for (const reason of ['EBUSY: resource busy or locked, unlink', 'ENOTEMPTY: directory not empty, rmdir']) {
    const remove = () => Promise.reject(new Error(`${reason} failed: ${reason.split(':')[0] ?? ''}`))
    const $ = { ...made.$, fs: { ...made.$.fs, remove } } as unknown as EngineInterface
    const answer = await runSteps($, made.landing)
    const text = answer.kind === 'stops' ? answer.text : ''
    for (const words of ['exit code 1', `${tree}/gen.txt`]) expect(text).toContain(words)
    expect(made.recorded().stepsBegan).toBeDefined()
  }
})

for (const [how, answers] of [
  ['the person said no to', ['Do not run it']],
  ['nobody could be asked about', []],
] as const) {
  test(`a step that ${how} ends the landing, and what an earlier one changed is put back`, async () => {
    const get = (): Made => made
    const made = await makeTree({
      allowed: ['first'],
      answers,
      steps: {
        first: {
          paths: ['src/**'],
          does: () => {
            put(get, 'list.json')
            return undefined
          },
        },
        second: { paths: ['src/**'] },
      },
    })
    const before = made.inTree()
    const answer = await runSteps(made.$, made.landing)
    const text = answer.kind === 'stops' ? answer.text : ''
    for (const word of ['`second`', `kept on its branch ${branch}`]) expect(text).toContain(word)
    expect(made.ran).toHaveLength(1)
    expect(made.inTree()).toEqual(before)
    expect(made.recorded().stepsBegan).toBeUndefined()
  })
}

test("a hook that refuses the steps' commit is quoted, and their files and the mark stay", async () => {
  const get = (): Made => made
  const made = await makeTree({
    steps: {
      build: {
        paths: ['src/**'],
        does: () => {
          put(get, 'list.json')
          return undefined
        },
      },
    },
  })
  made.git.hooks.set('pre-commit', 'list.json is not sorted\n')
  const answer = await runSteps(made.$, made.landing)
  expect(answer).toEqual({ kind: 'stops', text: expect.stringContaining('> list.json is not sorted') })
  expect(made.status()).toEqual(['M  list.json', ''])
  expect(made.recorded().stepsBegan).toBeDefined()
})

test('a hook that runs out of its ten minutes is named as one, and a commit it was behind stands', async () => {
  for (const hook of ['pre-commit', 'post-commit']) {
    const get = (): Made => made
    const does: Command = () => {
      put(get, 'list.json')
      return undefined
    }
    const made = await makeTree({ steps: { build: { paths: ['src/**'], does } } })
    if (hook === 'pre-commit') made.git.hooks.set(hook, 'it is ended before it answers\n')
    const run = async (argv: readonly string[], init: object) => {
      const answer = await made.$.process.run(argv, init)
      if (argv.includes('commit'))
        throw new Error('orchestra: $.process.run(git) aborted: still running after 600000ms')
      return answer
    }
    const $ = { ...made.$, process: { ...made.$.process, run } } as unknown as EngineInterface
    const answer = await runSteps($, made.landing)
    if (hook === 'pre-commit') {
      expect(answer).toEqual({ kind: 'stops', text: expect.stringContaining('ten minutes') })
      expect(made.recorded().stepsBegan).toBeDefined()
    } else {
      expect(answer).toMatchObject({ kind: 'goes', paths: ['list.json'] })
      expect(made.recorded().landCommits).toEqual([made.run(tree, 'rev-parse', 'HEAD')])
    }
  }
})

test('where the record cannot be written, no step runs, and behind the steps the landing ends', async () => {
  const get = (): Made => made
  const hold = () => {
    get().holdFile(record, 'EBUSY', Infinity)
    return undefined
  }
  const made = await makeTree({ steps: { build: { paths: ['src/**'], does: hold } } })
  const stops = { kind: 'stops', text: expect.stringContaining(record) }
  expect(await runSteps(made.$, made.landing)).toEqual(stops)
  expect(made.ran).toHaveLength(1)
  // It is held from the start now.
  expect(await runSteps(made.$, made.landing)).toEqual(stops)
  expect(made.ran).toHaveLength(1)
})

test('what the steps of an earlier call changed is named again, and what its merges brought is not', async () => {
  const get = (): Made => made
  const made = await makeTree({
    steps: {
      build: {
        paths: ['src/**'],
        does: () => {
          put(get, 'list.json')
          return undefined
        },
      },
      check: { paths: ['list.json'] },
    },
  })
  const { $, landing, tip } = made
  await runSteps($, landing)
  const landCommits = [tip, ...(made.recorded().landCommits ?? [])]
  const again = { ...landing, agent: { ...landing.agent, landCommits } }
  const answer = await runSteps($, again)
  expect(answer).toMatchObject({ kind: 'goes', paths: ['list.json'] })
  // The second step matches only what the first one made: at the first call by its files, at the next by their commit.
  expect(made.ran.map((one) => one.slice(tree.length + 2))).toEqual(['build', 'check', 'build', 'check'])
})

for (const code of [0, 1]) {
  test(`a commit that a step makes itself counts as the landing's where a later step ends with ${String(code)}`, async () => {
    const get = (): Made => made
    const made = await makeTree({
      steps: {
        log: {
          paths: ['src/**'],
          does: () => {
            put(get, 'changes.md')
            get().run(tree, 'add', '-A')
            get().run(tree, 'commit', '-m', 'Changes: The till')
            return undefined
          },
        },
        // It matches nothing but the file of that commit.
        check: { paths: ['changes.md'], does: () => ({ code }) },
      },
    })
    const answer = await runSteps(made.$, made.landing)
    const commit = made.run(tree, 'rev-parse', 'HEAD')
    expect(made.ran).toHaveLength(2)
    expect(made.recorded().landCommits).toEqual([commit])
    if (code === 0) expect(answer).toMatchObject({ kind: 'goes', paths: ['changes.md'] })
    else expect(answer).toEqual({ kind: 'stops', text: expect.stringContaining(commit) })
  })
}
