// The set-up of git in a folder that has none.
import { expect, test } from 'claude-code/testing'
import type { WrittenThing } from '../mod/core/records.ts'
import { setUpGit } from '../mod/io/git-setup.ts'
import { makeScope } from '../mod/io/scope.ts'
import { commitOwnTexts } from '../mod/text/commit-own.ts'
import { gitSetUpTexts } from '../mod/text/git-setup.ts'
import { openWorkspaceTexts } from '../mod/text/open-workspace.ts'
import { data, makeCaller, me, run, withGit, worked } from './caller.ts'
import { standIn } from './engine.ts'
import { type MadeUpGit, makeGit } from './git.ts'

type Files = Readonly<Record<string, string>>
/** What a call of git answers in place of the made-up one, or `null` where that one is asked. */
type Answers = (command: string, now: () => void) => Promise<unknown> | null

/** Whether a call of git changes something, and is no question alone. */
const doesChange = (argv: readonly string[]): boolean =>
  /^git (?:init|config [^-]|read-tree|add|commit)/.test(argv.join(' '))

/** A folder without git in which a session of the work `shop` is open, with each step that changes something in `steps`. */
function plain(files: Files, answers: Answers = () => null) {
  const engine = makeCaller({ files: { ...worked(me).files, '/shop/a.txt': 'a\n', ...files } })
  const git: MadeUpGit = makeGit(engine.files)
  const steps: string[] = []
  const limits = new Set<unknown>()
  const { $ } = withGit(engine, git)
  const call = $.process.run
  const planted = standIn($, {
    // A rule of the person's denies one file.
    tool: {
      check: ({ input }: { readonly input: { readonly file_path: string } }) =>
        Promise.resolve({ decision: input.file_path === '/shop/denied.txt' ? 'deny' : 'allow' }),
    },
    fs: {
      rename: async (from: string, to: string) => {
        await $.fs.rename(from, to)
        if (!to.startsWith(`${data}/written/`)) return
        const { kind, value } = JSON.parse(engine.files.get(to) ?? '') as WrittenThing
        steps.push(`note ${kind}${typeof value === 'string' ? ` ${value}` : ''}`)
      },
    },
    process: {
      run: (argv: readonly string[], init: { readonly timeoutMs?: number }) => {
        const command = argv.slice(1).join(' ')
        if (doesChange(argv)) {
          steps.push(command)
          limits.add(init.timeoutMs)
        }
        return answers(command, () => void $.clock.sleep(init.timeoutMs ?? 30_000)) ?? call(argv, init)
      },
    },
  })
  return { ...engine, $: planted, git, steps, limits }
}

const setUp = async ({ $ }: Pick<ReturnType<typeof plain>, '$'>) => setUpGit($, await makeScope($, run))
const messages = ({ git }: Pick<ReturnType<typeof plain>, 'git'>) =>
  git.run('/shop', ['log', '--format=%s']).stdout.trim().split('\n')

const steps = [
  'note git',
  'init -b main',
  'note gitConfig core.autocrlf=false',
  'config core.autocrlf false',
  'note gitConfig core.longpaths=true',
  'config core.longpaths true',
  'note gitConfig user.name=Orchestra',
  'config user.name Orchestra',
  'note gitConfig user.email=orchestra@localhost',
  'config user.email orchestra@localhost',
  'note excludeLine .claude/worktrees/',
  ...['.env*', '*.pem', '*.p12', '*.pfx', '*.jks', '*.keystore', '*.kdbx'].map((line) => `note excludeLine ${line}`),
  ...['id_rsa', 'id_dsa', 'id_ecdsa', 'id_ed25519'].map((line) => `note excludeLine ${line}`),
  ...['.netrc', '.pgpass', '.git-credentials', 'credentials.json', '~$*'].map((line) => `note excludeLine ${line}`),
  'read-tree --empty',
  'add -A --pathspec-from-file=- --pathspec-file-nul',
  'commit --allow-empty -m The folder as it was',
]

test('each step is noted before it is made, the settings before the commit, and what is left out is named', async () => {
  const key = '-----BEGIN PRIVATE KEY-----\n'
  const cases: [Files, string[]][] = [
    [
      {
        '/shop/.gitignore': 'packages/\nbuild.log\n',
        '/shop/packages/one/server.pem': key,
        '/shop/build.log': '1\n',
        '/shop/.env.local': 'KEY=1\n',
        '/shop/certs/server.pem': key,
        '/shop/passwords.kdbx': 'x',
        '/shop/.npmrc': '//registry.npmjs.org/:_authToken=abc\n',
        '/shop/a.key': key,
        '/shop/denied.txt': '1\n',
      },
      // What the folder's own `.gitignore` keeps out is no news.
      ['.env.local', '.npmrc', 'a.key', 'certs/server.pem', 'denied.txt', 'passwords.kdbx'],
    ],
    // An empty folder gets its commit too.
    [{}, []],
  ]
  for (const [files, left] of cases) {
    const folder = plain(files)
    if (left.length === 0) await folder.$.fs.remove('/shop/a.txt')
    expect(await setUp(folder)).toEqual({
      kind: 'goes',
      said: [gitSetUpTexts.done, ...(left.length === 0 ? [] : [gitSetUpTexts.leftOut(left)])],
    })
    expect(folder.steps).toEqual(steps)
    expect([...folder.limits]).toEqual([600_000])
    expect(messages(folder)).toEqual(['The folder as it was'])
    expect(folder.state.get('gitSetUp')).toBe(true)
  }
})

test('a folder with a git of its own is named, since the commit holds none of its files', async () => {
  // The made-up git adds no such folder, so only the first list names it.
  const listed = { exitCode: 0, stdout: '?? a.txt\0?? parts/inner/\0', stderr: '' }
  const folder = plain({}, (command) => (/^status .*-uall$/.test(command) ? Promise.resolve(listed) : null))
  expect(await setUp(folder)).toEqual({
    kind: 'goes',
    said: [gitSetUpTexts.done, openWorkspaceTexts.innerProjects(['parts/inner/'])],
  })
})

test('the name and the address that git lacks are written, and no other', async () => {
  const cases: [Files, string[]][] = [
    [{}, ['config user.name Orchestra', 'config user.email orchestra@localhost']],
    [{ 'user.name': 'Ada' }, ['config user.email orchestra@localhost']],
    [{ 'user.name': '', 'user.email': 'ada@example.com' }, ['config user.name Orchestra']],
    [{ 'user.name': 'Ada', 'user.email': 'ada@example.com' }, []],
  ]
  for (const [known, written] of cases) {
    const folder = plain({})
    // The made-up git keeps no setting of the person's before there is a repository, so an earlier set-up began one.
    folder.git.run('/shop', ['init', '-b', 'main'])
    for (const [key, value] of Object.entries(known)) folder.git.run('/shop', ['config', '--global', key, value])
    expect(await setUp(folder)).toMatchObject({ kind: 'goes' })
    expect(folder.steps.filter((step) => step.startsWith('config user.'))).toEqual(written)
  }
})

test('a set-up that was cut short at any step ends with one commit and notes nothing twice', async () => {
  let cuts = 0
  for (let isWhole = false; !isWhole; cuts += 1) {
    let left = cuts
    const folder = plain({ '/shop/.env': 'KEY=1\n' })
    const { $ } = folder
    /** Lets so many changes through, and none after. */
    const counted = <T>(change: () => Promise<T>): Promise<T> => {
      left -= 1
      return left < 0 ? Promise.reject(new Error('killed')) : change()
    }
    const killed = standIn($, {
      fs: { rename: (from: string, to: string) => counted(() => $.fs.rename(from, to)) },
      process: {
        run: (argv: readonly string[], init: object) =>
          doesChange(argv) ? counted(() => $.process.run(argv, init)) : $.process.run(argv, init),
      },
      state: { set: () => counted(() => $.state.set({ plugin: 'orchestra', key: 'gitSetUp' }, true)) },
    })
    isWhole = await setUp({ $: killed }).then(
      () => true,
      () => false,
    )
    // `open` gives no folder here that has a commit.
    const isCommitted = folder.git.commitOf('HEAD') !== null
    if (!isCommitted) expect(await setUp(folder)).toMatchObject({ kind: 'goes' })
    expect(messages(folder)).toEqual(['The folder as it was'])
    expect(folder.steps.filter((step) => step.startsWith('note ')).sort()).toEqual(
      steps.filter((step) => step.startsWith('note ')).sort(),
    )
    for (const key of ['core.autocrlf', 'core.longpaths']) {
      expect(folder.git.run('/shop', ['config', '--get', key]).exitCode).toBe(0)
    }
    expect(folder.git.run('/shop', ['ls-files']).stdout).not.toContain('.env')
    if (!isCommitted) expect(folder.state.get('gitSetUp')).toBe(true)
  }
  expect(cuts).toBeGreaterThan(steps.length)
})

test('a step that fails ends the set-up with the words of git and no commit, and the same call goes on', async () => {
  const no = (exitCode: number, stderr: string) => Promise.resolve({ exitCode, stdout: '', stderr })
  const cases: [string, Answers, string][] = [
    ['init', () => no(128, 'fatal: cannot mkdir .git: Permission denied'), '> fatal: cannot mkdir .git'],
    ['read-tree', () => no(128, "fatal: Unable to create '/shop/.git/index.lock': File exists."), 'index.lock'],
    ['add', () => no(128, "error: 'inner/' does not have a commit checked out"), "'inner/' does not have a commit"],
    ['commit', () => no(128, 'error: gpg failed to sign the data'), '> error: gpg failed to sign the data'],
    [
      'add',
      (_command, runOut) => {
        runOut()
        return Promise.reject(new Error('$.process.run(git) aborted: still running after 600000ms'))
      },
      commitOwnTexts.tooLong,
    ],
  ]
  for (const [failing, answer, said] of cases) {
    let isBroken = true
    const folder = plain({}, (command, runOut) =>
      isBroken && command.startsWith(failing) ? answer(command, runOut) : null,
    )
    const ended = await setUp(folder)
    expect(ended).toMatchObject({ kind: 'stops', text: expect.stringContaining(said) as unknown })
    expect(folder.state.get('gitSetUp')).toBeUndefined()
    if (failing !== 'init') expect(folder.git.commitOf('HEAD')).toBeNull()
    isBroken = false
    expect(await setUp(folder)).toMatchObject({ kind: 'goes' })
    expect(messages(folder)).toEqual(['The folder as it was'])
  }
})
