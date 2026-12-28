// The trees orchestra makes itself.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Helper, LogLine, Work } from '../mod/core/records.ts'
import { makeScope } from '../mod/events/session.ts'
import { beginTurn } from '../mod/events/turn.ts'
import { makeTree, remakeTree } from '../mod/io/tree-fallback.ts'
import { treeFallbackTexts } from '../mod/text/tree-fallback.ts'
import { agentFiles, data, logged, makeCaller, me, run, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const path = '/shop/.claude/worktrees/agent-a7'
const branch = 'worktree-agent-a7'
const setUp = '/home/ada/.cache/orchestra/shop/shop-1/scratch/agent-a7/set-up.txt'

type Asked = (args: readonly string[], init: { cwd?: string; stdin?: string }) => Promise<unknown> | null

interface Case {
  readonly session?: Partial<Work['sessions'][0]>
  readonly root?: string
  readonly agent?: Partial<Helper>
  readonly hasCommand?: boolean
}

/**
 * A project whose set-up command, where it has one, nobody has said yes to. `main` is checked out, and `shop-1` has a
 * commit of its own. `asked` sees each call of git first, without a setting for that call alone, and may answer it.
 */
async function project(
  { session = {}, root = '/shop', agent, hasCommand = true }: Case = {},
  asked: Asked = () => null,
) {
  const own = agent === undefined ? {} : agentFiles('a7', 'S1-BUILD', agent)
  const engine = makeCaller({ files: { ...worked(me, session).files, ...own } })
  const git = makeGit(engine.files)
  git.run('/shop', ['init', '-b', 'main'])
  git.run('/shop', ['add', '--', 'a.txt'])
  git.run('/shop', ['commit', '-m', 'one'])
  git.run('/shop', ['worktree', 'add', '-b', 'shop-1', '/linked'])
  engine.files.set('/linked/a.txt', 'two')
  git.run('/linked', ['commit', '-am', 'two'])
  if (hasCommand) engine.files.set(`${root}/.claude/orchestra/config.json`, '{"tree.setup":"pnpm install"}')
  const { $ } = withGit(engine, git)
  const appended: unknown[] = []
  const answering = {
    ...$,
    session: {
      ...$.session,
      root: () => Promise.resolve(root),
      append: (row: unknown) => Promise.resolve(void appended.push(row)),
    },
    process: {
      run: async (argv: readonly string[], init: object) => {
        const [from = '', to = ''] = argv.slice(-2)
        // The copy that keeps the right to be run, which `$.fs.copy` takes from a script on Linux and macOS.
        if (argv[2]?.includes('cp -p') !== true) {
          return asked(argv.slice(argv[1] === '-c' ? 3 : 1), init) ?? $.process.run([...argv], init)
        }
        const text = engine.files.get(from)
        if (text === undefined) return { exitCode: 1, stdout: '', stderr: `${from} is gone\n` }
        engine.files.set(to, text)
        return { exitCode: 0, stdout: '', stderr: '' }
      },
    },
  } as unknown as EngineInterface
  const scope = await makeScope(answering, run)
  if (root !== '/shop') {
    // The folder's file and the work name the folder the session runs in.
    for (const [file, text] of [...engine.files]) {
      if (file.includes('/held/')) engine.files.set(file.replace(/[^/]+$/, `${scope.place.workspaceKey}.json`), text)
      if (file.endsWith('/work.json')) engine.files.set(file, text.replace('"/shop"', `"${root}"`))
    }
  }
  const recordNow = () => JSON.parse(engine.files.get(`${data}/shop/agents/S1-BUILD.json`) ?? '') as Helper
  /** What the agent of this id is told as its next turn begins. */
  const told = async (agentId: string) => {
    appended.length = 0
    await beginTurn(answering, { text: '', turnId: 'next', agentId }, run)
    return [...appended]
  }
  return { ...engine, $: answering, git, scope, recordNow, appended, told }
}

const lineIn = ({ files }: { readonly files: ReadonlyMap<string, string> }): LogLine =>
  JSON.parse([...files].find(([file]) => file.includes('/log/'))?.[1] ?? '') as LogLine

test("a tree of orchestra's own lies under the main checkout and starts at the session's branch", async () => {
  for (const [given, start] of [
    [{ session: { branch: 'shop-1' } }, 'shop-1'],
    [{}, 'main'],
    // In a linked worktree.
    [{ root: '/linked' }, 'shop-1'],
  ] as const) {
    const one = await project(given)
    const commit = one.git.commitOf(start)
    expect(await makeTree(one.$, one.scope, 'a7')).toEqual({ agentId: 'a7', path, branch, commit, isOurs: true })
    expect([one.git.run(path, ['rev-parse', 'HEAD']).stdout.trim(), one.files.has(`${path}/.git`)]).toEqual([
      commit,
      true,
    ])
    expect(lineIn(one)).toMatchObject({ kind: 'treeMade', agentId: 'a7', path, branch, commit, isOurs: true })
  }
})

test('it is written down before git makes it, and set up only then', async () => {
  const stood: unknown[] = []
  const one = await project({}, (args) => {
    if (args[1] === 'add') stood.push([logged(one), one.files.has(setUp)])
    return null
  })
  await makeTree(one.$, one.scope, 'a7')
  expect([stood, one.files.has(setUp)]).toEqual([[[['treeMade'], false]], true])
})

test('where git makes none its words are the answer, and nothing is set up or deleted', async () => {
  const words = 'fatal: could not create leading directories'
  const late = '$.process.run(git) did not end within 600000 ms'
  const adds: unknown[] = []
  for (const [answer, refusal] of [
    [() => Promise.resolve({ exitCode: 128, stdout: '', stderr: `${words}\n` }), words],
    [() => Promise.reject(new Error(late)), treeFallbackTexts.unfinished(path, late)],
  ] as const) {
    const one = await project({}, (args) => (args[1] === 'add' ? answer() : null))
    const { process } = one.$
    const timed = {
      ...one.$,
      process: {
        run: (argv: string[], init: { timeoutMs?: number }) => {
          if (argv.includes('add')) adds.push([argv[2], init.timeoutMs])
          return process.run(argv, init)
        },
      },
    } as unknown as EngineInterface
    expect([await makeTree(timed, one.scope, 'a7'), one.files.has(setUp)]).toEqual([{ refusal }, false])
  }
  expect(adds).toEqual(Array(2).fill(['core.longpaths=true', 600_000]))

  // A recorded tree that lost its `.git` and still holds a file.
  const lost = await project({ agent: {} })
  lost.git.run('/shop', ['worktree', 'add', '-b', branch, path])
  lost.files.delete(`${path}/.git`)
  const refused = await remakeTree(lost.$, lost.scope, lost.recordNow())
  expect('refusal' in refused && refused.refusal.includes('already exists')).toBe(true)
  expect(lost.files.has(`${path}/a.txt`)).toBe(true)
})

/** The project in which the agent has committed in its tree, whose folder was then deleted. */
async function lostTree(given: Case = {}, asked?: Asked) {
  const one = await project({ agent: {}, ...given }, asked)
  one.git.run('/shop', ['worktree', 'add', '-b', branch, path])
  one.files.set(`${path}/a.txt`, 'mine')
  one.git.run(path, ['commit', '-am', 'mine'])
  const lose = () => {
    for (const file of [...one.files.keys()]) if (file.startsWith(`${path}/`)) one.files.delete(file)
  }
  return { ...one, lose }
}

test("a tree that is gone is made anew on the agent's branch", async () => {
  const one = await lostTree()
  const record = one.recordNow()
  one.lose()
  expect(await remakeTree(one.$, one.scope, record)).toMatchObject({ path, branch })
  expect([one.files.get(`${path}/a.txt`), one.recordNow(), one.files.has(setUp)]).toEqual(['mine', record, true])
})

test('a branch that another folder has checked out by now is left there, and the refusal names that folder', async () => {
  const one = await lostTree()
  one.git.run('/shop', ['worktree', 'remove', '--force', path])
  one.git.run('/shop', ['worktree', 'add', '/elsewhere', branch])
  const refusal = treeFallbackTexts.elsewhere(branch, '/elsewhere')
  expect(await remakeTree(one.$, one.scope, one.recordNow())).toEqual({ refusal })
  expect(one.files.has(`${path}/.git`)).toBe(false)
})

test('a lost tree that stood on another branch, or on a commit no branch holds, is not made anew over that work', async () => {
  for (const [away, refusal] of [
    [['switch', '-c', 'own'], () => treeFallbackTexts.otherBranch('own', branch)],
    [['switch', '--detach', branch], (commit: string) => treeFallbackTexts.noBranch(commit)],
  ] as const) {
    const one = await lostTree()
    one.git.run(path, away)
    one.files.set(`${path}/a.txt`, 'later')
    one.git.run(path, ['commit', '-am', 'later'])
    const commit = one.git.run(path, ['rev-parse', 'HEAD']).stdout.trim()
    one.lose()
    expect(await remakeTree(one.$, one.scope, one.recordNow())).toEqual({ refusal: refusal(commit) })
    // Claude Code tells the coordinator nothing of a refusal's reason, so orchestra does.
    const text = treeFallbackTexts.notContinued('S1-BUILD', refusal(commit))
    expect(one.appended).toEqual([{ message: { type: 'user', content: [{ type: 'text', text }] } }])
    expect(one.git.run('/shop', ['worktree', 'list', '--porcelain']).stdout).toContain(commit)
  }
})

test('a lost tree whose path leads through a link is told in the list by where that leads', async () => {
  const through: Asked = (args) => {
    if (args[1] !== 'list') return null
    const { stdout, ...rest } = one.git.run('/shop', args)
    return Promise.resolve({ ...rest, stdout: stdout.replaceAll('/shop/.claude/', '/real/') })
  }
  const one = await lostTree({}, through)
  one.lose()
  one.links.set('/shop/.claude', '/real')
  one.files.set('/real/worktrees/other', '')
  expect(await remakeTree(one.$, one.scope, one.recordNow())).toMatchObject({ path, branch })
})

test('where git cannot say whether the branch is there, or is cut off, nothing is written over', async () => {
  const cut = '$.process.run(git) did not end within 600000 ms'
  for (const [command, answer, refusal] of [
    [
      'for-each-ref',
      () => Promise.resolve({ exitCode: 128, stdout: '', stderr: 'fatal: dubious\n' }),
      'fatal: dubious',
    ],
    ['for-each-ref', () => Promise.reject(new Error('git failed to start')), treeFallbackTexts.gitMissing],
    ['list', () => Promise.resolve({ exitCode: 128, stdout: '', stderr: 'fatal: damaged\n' }), 'git worktree list --porcelain: fatal: damaged'],
    ['add', () => Promise.reject(new Error(cut)), treeFallbackTexts.unfinishedAgain(path, cut)],
  ] as const) {
    const one = await lostTree({}, (args) => (args.slice(0, 2).includes(command) ? answer() : null))
    const record = one.recordNow()
    one.lose()
    expect(await remakeTree(one.$, one.scope, record)).toEqual({ refusal })
    expect([one.recordNow(), logged(one)]).toEqual([record, []])
  }
})

test('once the folder has a newer commit the tree is new at that one, and the log and the record name that', async () => {
  const one = await lostTree()
  one.git.run('/shop', ['worktree', 'remove', '--force', path])
  one.git.run('/shop', ['branch', '-D', branch])
  one.files.set('/shop/a.txt', 'later')
  one.git.run('/shop', ['commit', '-am', 'later'])
  const commit = one.git.commitOf('main')
  expect(await remakeTree(one.$, one.scope, one.recordNow())).toMatchObject({ path, branch, commit })
  expect([one.files.get(`${path}/a.txt`), one.git.commitOf(branch)]).toEqual(['later', commit])
  expect(lineIn(one)).toMatchObject({ kind: 'treeMade', agentId: 'a7', commit })
  expect(one.recordNow().created).toEqual([
    { kind: 'branch', name: branch },
    { kind: 'tree', path, commit },
  ])
})

test('an agent whose record cannot be written is told of its new tree all the same', async () => {
  const one = await lostTree()
  one.git.run('/shop', ['worktree', 'remove', '--force', path])
  one.git.run('/shop', ['branch', '-D', branch])
  await one.told('a7')
  one.holdFile(`${data}/shop/agents/S1-BUILD.json`, 'EPERM', Infinity)
  const broke = await remakeTree(one.$, one.scope, one.recordNow()).then(
    () => false,
    () => true,
  )
  expect([broke, JSON.stringify(await one.told('a7')).includes(treeFallbackTexts.anew(branch))]).toEqual([true, true])
})

test('the ignored files .worktreeinclude names come from the main checkout, also behind one that fails', async () => {
  const listed = ['gone.txt', '.env', 'a.txt', 'seen.txt', '.claude/worktrees/agent-a1/']
  for (const isGone of [false, true]) {
    let hadSetUp = null as boolean | null
    const one = await project({ root: '/linked', agent: isGone ? {} : undefined }, (args, { cwd, stdin = '' }) => {
      if (cwd !== '/shop') return null
      if (args[0] === 'ls-files') {
        hadSetUp = one.files.has(setUp)
        return Promise.resolve({ exitCode: 0, stdout: listed.map((name) => `${name}\0`).join(''), stderr: '' })
      }
      // Git ignores each but seen.txt.
      return args[0] === 'check-ignore'
        ? Promise.resolve({ exitCode: 0, stdout: stdin.replace('seen.txt\0', ''), stderr: '' })
        : null
    })
    for (const [name, text] of [
      ['.worktreeinclude', '.env\n'],
      ['.env', 'key'],
      ['seen.txt', ''],
    ] as const) {
      one.files.set(`/shop/${name}`, text)
    }
    await one.told('a7')
    // On Windows Claude Code's own copy does it, which would take the right to be run from a script elsewhere.
    const info = () => Promise.resolve({ transcriptPath: '', platform: 'windows' })
    const env = { ...one.$.env, get: () => one.$.env.get('HOME') }
    const copy = (from: string, to: string) => {
      const text = one.files.get(from)
      if (text === undefined) return Promise.reject(new Error(`${from} is gone`))
      return Promise.resolve(void one.files.set(to, text))
    }
    const windows = { ...one.$, session: { ...one.$.session, info }, fs: { ...one.$.fs, copy }, env } as EngineInterface
    await (isGone ? remakeTree(one.$, one.scope, one.recordNow()) : makeTree(windows, one.scope, 'a7'))
    const held = ['.env', 'a.txt', 'seen.txt'].map((name) => one.files.get(`${path}/${name}`))
    expect([held, hadSetUp, one.files.has(setUp)]).toEqual([['key', 'two', undefined], false, true])
    expect(JSON.stringify(await one.told('a7'))).toContain(treeFallbackTexts.notCopied('/shop/gone.txt is gone'))
  }
})

test("the agent's next turn begins once with a note on its new tree and its set-up, and no other agent's does", async () => {
  const command = '"pnpm install": it did not run'
  for (const [hasLanded, said] of [
    [true, [treeFallbackTexts.anew(branch)]],
    [false, [treeFallbackTexts.again(branch), command]],
  ] as const) {
    const one = await lostTree({ hasCommand: !hasLanded })
    // The cases above left a note in memory for the same id.
    await one.told('a7')
    one.lose()
    if (hasLanded) {
      one.git.run('/shop', ['worktree', 'remove', path])
      one.git.run('/shop', ['branch', '-D', branch])
    }
    await remakeTree(one.$, one.scope, one.recordNow())
    expect(await one.told('a8')).toEqual([])
    const rows = (await one.told('a7')) as { agentId: string; message: { content: { text: string }[] } }[]
    const text = rows[0]?.message.content[0]?.text ?? ''
    expect([rows.length, rows[0]?.agentId, said.filter((part) => !text.includes(part))]).toEqual([1, 'a7', []])
    expect(await one.told('a7')).toEqual([])
  }
})
