// The workspace of a session: when `open` needs git, what it refuses before its first write, and what it makes and records.
import { expect, test } from 'claude-code/testing'
import type { Session, Work } from '../mod/core/records.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { timeAt } from '../mod/core/time.ts'
import { briefGitTexts } from '../mod/text/brief-git.ts'
import { openWorkspaceTexts } from '../mod/text/open-workspace.ts'
import { workTexts } from '../mod/text/work.ts'
import { callOf, data, inProject, makeCaller, me, recorded, run, withGit } from './caller.ts'
import type { Given } from './engine.ts'
import { makeGit, type MadeUpGit } from './git.ts'

const cloud = '/home/ada/Library/CloudStorage/OneDrive-Personal/shop'
const trace = '.stfolder/mark'

interface Place extends Pick<Given, 'platform'> {
  readonly folder?: string
  /** By their paths from the folder. */
  readonly files?: Readonly<Record<string, string>>
  /** `has` for a repository with a commit of these files, `none` for a folder without one. */
  readonly git?: 'has' | 'none' | 'missing' | 'refuses'
  readonly records?: Readonly<Record<string, string>>
  /** The file a rule of the person's closes to Claude, by its path from the folder. */
  readonly denied?: string
  /** So many files with a name of 220 letters come into a folder of their own once git is there. */
  readonly added?: number
}

/** The made-up git, which also takes a call for the folder above, as `git -C ..` is. */
const alsoAbove = (made: MadeUpGit): MadeUpGit => ({
  ...made,
  run: (folder, args, stdin) =>
    args[0] === '-C'
      ? made.run(folder.replace(/\/[^/]+$/, '') || '/', args.slice(2), stdin)
      : made.run(folder, args, stdin),
})

/** A folder in which this conversation runs, `/shop` unless another is named. */
function placeOf({
  folder = '/shop',
  files = { 'a.txt': 'one\n' },
  git = 'none',
  records,
  added = 0,
  denied,
  platform,
}: Place = {}) {
  const own = Object.entries(files).map(([path, text]) => [`${folder}/${path}`, text])
  const caller = makeCaller({
    ...(platform === undefined ? {} : { platform }),
    // The one data folder on every system.
    env: { HOME: '/home/ada', XDG_DATA_HOME: '/home/ada/.local/share' },
    files: {
      '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}',
      ...records,
      ...(Object.fromEntries(own) as Record<string, string>),
    },
  })
  if (folder !== '/shop') caller.files.delete('/shop/a.txt')
  caller.state.set('heldWork', null)
  const made = git === 'has' ? inProject(caller, folder).made : makeGit(caller.files)
  for (let count = 0; count < added; count += 1) {
    caller.files.set(`${folder}/more/${String(count).padStart(220, 'a')}`, '')
  }
  const refusing: MadeUpGit = {
    ...made,
    run: () => ({ exitCode: 128, stdout: '', stderr: 'fatal: detected dubious ownership\n' }),
  }
  const engine = git === 'missing' ? caller : withGit(caller, git === 'refuses' ? refusing : alsoAbove(made))
  const $ = {
    ...engine.$,
    plugin: { name: 'orchestra', root: '/plugin' },
    tool: {
      ...engine.$.tool,
      check: ({ input }: { readonly input: { readonly file_path?: string } }) =>
        Promise.resolve({ decision: input.file_path === `${folder}/${denied ?? ''}` ? 'deny' : 'allow' }),
    },
    session: { ...engine.$.session, root: () => Promise.resolve(folder) },
  }
  return { ...engine, $: $ as unknown as typeof engine.$, made, folder }
}
type Shop = ReturnType<typeof placeOf>

const open = async ({ $ }: Pick<Shop, '$'>, input: JsonObject) =>
  answerCall($, makeRegistry($), callOf('open', 'coordinator', { work: 'shop', ...input }), run)

const asked = (kind: Work['kind']) => ({ kind, request: ['Make a shop.'] })
const workIn = ({ files }: Pick<Shop, 'files'>): Work =>
  JSON.parse(files.get(`${data}/shop/work.json`) ?? 'null') as Work

/** A work whose plan session has ended, with its first session planned. */
const planned = (workspace: string): Readonly<Record<string, string>> => {
  const [session] = recorded.sessions
  return {
    [`${data}/shop/work.json`]: JSON.stringify({
      ...recorded,
      kind: 'plan',
      workspace,
      sessions: [{ ...session, name: 'shop-plan', end: recorded.createdAt }],
    }),
    [`${data}/shop/plan.json`]: JSON.stringify({
      format: 1,
      sessions: [{ number: 1, name: 'shop-1', state: 'planned', specification: null, preconditions: [] }],
    }),
  }
}

test('where nothing can be built open ends with 1, says why and changes nothing', async () => {
  const synced = { folder: cloud, platform: 'macos' } as const
  const traced = { files: { [trace]: '' } }
  const cases: readonly (readonly [Place, JsonObject, string | RegExp])[] = [
    [{ git: 'missing' }, asked('build'), 'Git is not installed on this computer'],
    [{ git: 'missing', records: planned('/shop') }, { session: 'shop-1' }, 'Git is not installed on this computer'],
    [{ git: 'refuses', records: planned('/shop') }, { session: 'shop-1' }, '> fatal: detected dubious ownership'],
    // The person's word does not count against the system's.
    [synced, { ...asked('build'), place: 'stay' }, 'OneDrive syncs this folder'],
    [{ ...synced, git: 'has' }, asked('plan'), 'OneDrive syncs this folder'],
    [{ ...synced, records: planned(cloud) }, { session: 'shop-1' }, 'OneDrive syncs this folder'],
    [traced, asked('build'), 'with "place" at "stay"'],
    [{ ...traced, git: 'has' }, asked('plan'), 'with "place" at "stay"'],
    [{ folder: '/home/ada' }, asked('build'), 'where orchestra never sets up Git'],
    [{ git: 'has', added: 5000 }, asked('build'), 'into a file named .gitignore'],
    // The lock stands before the first commit, so git has written none of the files and none is offered for deletion.
    [
      { git: 'has', files: { 'a.txt': '', '.git/index.lock': '' } },
      asked('build'),
      'delete that one lock file, nothing else',
    ],
  ]
  for (const [place, input, words] of cases) {
    const shop = placeOf(place)
    const before = [new Map(shop.files), shop.made.checkouts()]
    const { text, exitCode } = await open(shop, input)
    expect([place, input, exitCode]).toEqual([place, input, 1])
    expect(text).toContain(words)
    expect([new Map(shop.files), shop.made.checkouts()]).toEqual(before)
  }

  // Its top is the home folder, which is not the folder the person opened.
  const covered = placeOf({ folder: '/home/ada', git: 'has' })
  covered.files.set('/home/ada/projects/shop/a.txt', 'one\n')
  const root = () => Promise.resolve('/home/ada/projects/shop')
  const { text, exitCode } = await open(
    { $: { ...covered.$, session: { ...covered.$.session, root } } },
    asked('build'),
  )
  expect(exitCode).toBe(1)
  expect(text).toContain('a Git repository that covers your home folder, at /home/ada/.git')
  expect(text).not.toContain('This folder is your home folder')
})

test('a work that only reads, and a plan outside a synced folder, is opened anywhere and leaves the folder alone', async () => {
  const cases: readonly (readonly [Place, Work['kind'], JsonObject?])[] = [
    [{ git: 'missing' }, 'research'],
    [{ folder: cloud, platform: 'macos' }, 'question'],
    [{ files: { [trace]: '' } }, 'review'],
    [{ git: 'has' }, 'research'],
    [{ git: 'missing' }, 'plan'],
    [{ folder: '/home/ada' }, 'plan'],
    [{ files: { [trace]: '' } }, 'plan', { place: 'stay' }],
  ]
  for (const [place, kind, more] of cases) {
    const shop = placeOf(place)
    const project = () =>
      [...shop.files].filter(([path]) => path.startsWith(`${shop.folder}/`) && !path.startsWith(data))
    const before = [project(), shop.made.checkouts()]
    expect([place, kind, (await open(shop, { ...asked(kind), ...more })).exitCode]).toEqual([place, kind, 0])
    expect([project(), shop.made.checkouts()]).toEqual(before)
    expect(workIn(shop).sessions[0]).toEqual(sessionOf(kind === 'plan' ? 'shop-plan' : 'shop-1'))
  }
})

test('the answer on a new work ends with the order to write the playback, and no other answer of open holds it', async () => {
  const shop = placeOf()
  expect((await open(shop, asked('build'))).text).toEndWith(workTexts.playbackNow)
  expect((await open(shop, { request: ['It sells tea.'] })).text).not.toContain(workTexts.playbackNow)
  const next = placeOf({ records: planned('/shop') })
  const begun = await open(next, { session: 'shop-1' })
  expect([begun.exitCode, begun.text.includes(workTexts.playbackNow)]).toEqual([0, false])
})

const at = timeAt(Date.UTC(2026, 0, 2, 3, 4, 5))

/** The record of a session this conversation opened. */
const sessionOf = (name: string, change: Partial<Session> = {}): Session => ({
  number: 1,
  name,
  branch: null,
  base: null,
  conversations: [{ id: me, title: null, since: at }],
  start: at,
  end: null,
  way: 'thorough',
  wayReason: null,
  stoppedAt: null,
  ...change,
})

test("a repository of the person's without a commit is left to them, and one that open made is finished", async () => {
  const files = {
    'a.txt': 'one\n',
    '.env.local': 'a',
    'server.pem': 'b',
    'my.key': '-----BEGIN KEY-----\n',
    'half.txt': 'one\n',
    'closed.txt': 'c',
    // A name that is no UTF-8, which git would not know again.
    'n\uFFFD.key': '-----BEGIN KEY-----\n',
  }
  const shop = placeOf({ files, denied: 'closed.txt' })
  shop.made.run('/shop', ['init', '-b', 'main'])
  shop.made.run('/shop', ['add', '-A', '--', 'half.txt', 'server.pem'])
  shop.files.set('/shop/half.txt', 'two\n')
  const before = [new Map(shop.files), shop.made.run('/shop', ['status', '--porcelain', '-z']).stdout]
  const { text, exitCode } = await open(shop, asked('build'))
  expect(exitCode).toBe(1)
  expect(text).toContain('Make a first Git commit')
  expect(text).toContain('\n- ".env.local"\n- "closed.txt"\n- "my.key"\n- "n\uFFFD.key"\n- "server.pem"\n')
  expect(text).toMatch(/the folder holds another[^\n]*\n- "half\.txt"$/)
  expect(text).not.toContain('a.txt')
  expect([new Map(shop.files), shop.made.run('/shop', ['status', '--porcelain', '-z']).stdout]).toEqual(before)

  const made = {
    kind: 'git',
    target: '/shop/.git',
    value: null,
    work: 'shop',
    session: 'shop-1',
    at: recorded.createdAt,
  }
  shop.files.delete('/shop/n\uFFFD.key')
  shop.files.set(`${data}/written/0001.json`, JSON.stringify({ ...made, takenBack: null }))
  expect((await open(shop, asked('build'))).exitCode).toBe(0)
  expect(shop.made.commitOf('main')).not.toBeNull()
})

test('the record holds what open made of each folder, and nothing of git for a work that only reads', async () => {
  const project = placeOf({ git: 'has', files: { 'a.txt': 'one\n', '.env': 'a' }, denied: 'closed.txt' })
  project.made.run('/shop', ['remote', 'add', 'origin', 'https://example.com/a.git'])
  const changed = {
    'a.txt': 'two\n',
    '.env': 'b',
    '.env.local': 'c',
    'closed.txt': 'k',
    'my.key': '-----BEGIN KEY-----\n',
    'n/ä b.txt': 'd',
  }
  for (const [path, text] of Object.entries(changed)) project.files.set(`/shop/${path}`, text)
  // One of them is staged, and changed once more since.
  project.made.run('/shop', ['add', '-A', '--', 'a.txt'])
  project.files.set('/shop/a.txt', 'three\n')
  const status = () => project.made.run('/shop', ['status', '--porcelain', '-z', '-uall']).stdout
  const before = status()
  const tip = project.made.commitOf('main') ?? ''
  const opened = await open(project, { ...asked('build'), place: 'stay' })
  expect(opened.exitCode).toBe(0)
  expect(status()).toBe(before)
  // A file git holds already is no new secret, so its change is not among them.
  expect(opened.text).toMatch(/Never put these [^\n]*\n- "\.env\.local"\n- "closed\.txt"\n- "my\.key"\n/)
  expect(workIn(project)).toMatchObject({ kind: 'build', remote: 'https://example.com/a.git' })
  expect(workIn(project).sessions).toEqual([
    sessionOf('shop-1', {
      branch: 'shop-1',
      base: 'main',
      isBranchOurs: true,
      beganAt: tip,
      carried: ['.env', 'a.txt', '.env.local', 'closed.txt', 'my.key', 'n/ä b.txt'],
    }),
  ])

  // The set-up itself names what it left out, so nothing names it a second time.
  const plain = placeOf({ files: { 'a.txt': 'one\n', 'my.key': '-----BEGIN KEY-----\n' } })
  const setUp = await open(plain, asked('build'))
  expect(setUp.exitCode).toBe(0)
  expect(setUp.text.split('my.key')).toHaveLength(2)
  expect(setUp.text).toContain(briefGitTexts.gitSince)
  expect(opened.text).not.toContain(briefGitTexts.gitSince)
  const first = plain.made.commitOf('main') ?? ''
  const ofSetUp = { branch: 'main', base: null, isBranchOurs: false, beganAt: first, carried: [] }
  expect(workIn(plain)).toMatchObject({ kind: 'build', remote: null })
  expect(workIn(plain).sessions).toEqual([sessionOf('shop-1', ofSetUp)])

  // A fault behind the set-up takes none of that with it, since no later call says it.
  const broken = placeOf({ files: { 'a.txt': 'one\n', 'my.key': '-----BEGIN KEY-----\n' } })
  const breaking: MadeUpGit = {
    ...broken.made,
    run: (folder, args, stdin) => {
      if (args[0] === 'remote') throw new Error('planted')
      return broken.made.run(folder, args, stdin)
    },
  }
  const cutShort = await open(withGit(broken, alsoAbove(breaking)), asked('build'))
  expect(cutShort.exitCode).toBe(1)
  expect(cutShort.text).toContain('my.key')
  expect(cutShort.text).toContain(openWorkspaceTexts.callAgain)

  const main = placeOf({ git: 'has' })
  main.made.run('/shop', ['worktree', 'add', '-b', 'till', '/trees/till'])
  const linked = {
    ...main,
    $: { ...main.$, session: { ...main.$.session, root: () => Promise.resolve('/trees/till') } },
  }
  expect((await open(linked, asked('build'))).exitCode).toBe(0)
  const ofTree = { ...ofSetUp, branch: 'till', beganAt: main.made.commitOf('till') ?? '' }
  expect(workIn(linked).sessions).toEqual([sessionOf('shop-1', ofTree)])
  expect(main.made.checkouts()[0]?.branch).toBe('main')

  // The made-up git holds one repository, so the folder an outer one ignores has a git of its own.
  const outer = placeOf({ folder: '/outer', git: 'has', files: { '.gitignore': 'site/\n', 'site/a.txt': 'one\n' } })
  const inner = makeGit(outer.files)
  const both: MadeUpGit = {
    ...inner,
    run: (folder, args, stdin) => {
      const isInner = folder === '/outer/site' && (args[0] === 'init' || inner.checkouts().length > 0)
      return (isInner ? inner : outer.made).run(folder, args, stdin)
    },
  }
  const { $ } = withGit(outer, alsoAbove(both))
  const ignored = { ...outer, $: { ...$, session: { ...$.session, root: () => Promise.resolve('/outer/site') } } }
  // Git is there already at the second call, and the outer one is asked all the same.
  inner.unreadable.add('/outer/site/a.txt')
  expect((await open(ignored, asked('build'))).exitCode).toBe(1)
  inner.unreadable.clear()
  const { text, exitCode } = await open(ignored, asked('build'))
  expect(exitCode).toBe(0)
  expect(text).toContain(briefGitTexts.newSessionNeeded)
  expect(workIn(ignored)).toMatchObject({ workspace: '/outer/site', sessions: [{ branch: 'main' }] })
})

test('a planned session builds, after a work that was a plan until then', async () => {
  for (const [git, branch] of [
    ['has', 'shop-1'],
    ['none', 'main'],
  ] as const) {
    const shop = placeOf({ git, records: planned('/shop') })
    expect((await open(shop, { session: 'shop-1' })).exitCode).toBe(0)
    expect(workIn(shop)).toMatchObject({ kind: 'build', sessions: [{}, { name: 'shop-1', branch }] })
    expect(shop.made.checkouts()).toEqual([{ path: '/shop', branch }])
  }
  // Named by its session, one that only read until now builds as well.
  const reading = placeOf({ git: 'has' })
  expect((await open(reading, asked('research'))).exitCode).toBe(0)
  expect((await open(reading, { session: 'shop-1' })).exitCode).toBe(0)
  expect(workIn(reading)).toMatchObject({ kind: 'build', sessions: [{ name: 'shop-1', branch: 'shop-1' }] })
})

test('what git did is said though the record then stops, and a call that lost the folder is not to be made again', async () => {
  /** The folder with something that happens as git is called with this word. */
  const at = (shop: Shop, word: string, happens: () => void): Shop => {
    const run = ((argv, init) => {
      if (argv.includes(word)) happens()
      return shop.$.process.run(argv, init)
    }) as Shop['$']['process']['run']
    return { ...shop, $: { ...shop.$, process: { ...shop.$.process, run } } }
  }
  const files = { 'a.txt': 'one\n', 'my.key': '-----BEGIN KEY-----\n' }
  const plain = placeOf({ files })
  const held = at(plain, 'commit', () => {
    plain.holdFile(`${data}/shop/work.json`, 'EPERM', 1000)
  })
  const stopped = await open(held, asked('build'))
  expect(stopped.exitCode).toBe(1)
  expect(stopped.text).toContain('my.key')
  expect(stopped.text).toEndWith(openWorkspaceTexts.callAgain)

  const project = placeOf({ git: 'has' })
  const taken = at(project, 'switch', () => {
    for (const path of project.files.keys()) {
      if (path.startsWith(`${data}/held/`))
        project.files.set(path, JSON.stringify({ conversation: 'other', title: null, work: 'shop' }))
    }
  })
  const lost = await open(taken, asked('build'))
  expect(lost.exitCode).toBe(1)
  expect(lost.text).toEndWith(workTexts.stopped)
})

test('a session that only read builds once the person has answered, and goes on where git stopped it', async () => {
  const shop = placeOf({ git: 'has', files: { 'a.txt': 'one\n', [trace]: '' } })
  for (const kind of ['research', 'question'] as const) {
    expect((await open(shop, asked(kind))).exitCode).toBe(0)
    expect(workIn(shop).kind).toBe('research')
  }
  const before = new Map(shop.files)
  const unasked = await open(shop, asked('build'))
  expect(unasked.exitCode).toBe(1)
  expect(unasked.text).toContain('"place"')
  expect(new Map(shop.files)).toEqual(before)

  // Git stops behind the look at the folder, as where another program begins at that moment.
  const run = shop.$.process.run
  const busy = { exitCode: 128, stdout: '', stderr: "fatal: Unable to create '/shop/.git/index.lock': File exists.\n" }
  shop.$.process.run = (argv, init) => (argv.includes('switch') ? Promise.resolve(busy as never) : run(argv, init))
  const stopped = await open(shop, { ...asked('build'), place: 'stay' })
  expect(stopped.exitCode).toBe(1)
  expect(stopped.text).toContain('is open')
  expect(stopped.text).toContain('index.lock')
  expect(stopped.text).toContain('call open again with the same fields')
  shop.$.process.run = run
  // The person has answered, so the same call needs no second word of theirs.
  expect((await open(shop, asked('build'))).exitCode).toBe(0)
  expect(workIn(shop)).toMatchObject({ kind: 'build', sessions: [{ name: 'shop-1', branch: 'shop-1', carried: [] }] })
  expect(workIn(shop).sessions).toHaveLength(1)
  // A work that builds is not turned back by words that only ask.
  expect((await open(shop, asked('question'))).exitCode).toBe(0)
  expect(workIn(shop).kind).toBe('build')
})

test('a second call leaves where the session began, and one that was cut short finds it behind later commits', async () => {
  // The base's local branch alone, one that the remote's is ahead of, one that is ahead of the remote's, and the branch of
  // another remote, which is ahead of the local one.
  for (const [remote, start] of [
    ['none', 'main'],
    ['ahead', 'origin/main'],
    ['behind', 'main'],
    ['other', 'fork/main'],
  ] as const) {
    const shop = placeOf({ git: 'has' })
    const git = (...args: readonly string[]) => {
      expect([args, shop.made.run('/shop', args).exitCode]).toEqual([args, 0])
    }
    const commit = (text: string) => {
      shop.files.set('/shop/a.txt', text)
      git('add', '-A')
      git('commit', '-m', text)
    }
    const name = remote === 'other' ? 'fork' : 'origin'
    const input = { ...asked('build'), ...(remote === 'other' ? { base: 'fork/main' } : {}) }
    if (remote !== 'none') git('remote', 'add', name, 'https://example.com/a.git')
    if (remote === 'behind') git('push', 'origin', 'main')
    if (remote !== 'none') commit('two\n')
    if (remote === 'ahead' || remote === 'other') {
      git('push', name, 'main')
      git('switch', '-c', 'old', 'main~1')
      git('branch', '-D', 'main')
      git('switch', '-c', 'main')
    }
    const tip = shop.made.commitOf(start) ?? ''
    shop.files.set('/shop/c.txt', 'mine\n')
    expect((await open(shop, input)).exitCode).toBe(0)
    commit('landed\n')
    shop.files.set('/shop/b.txt', 'mine\n')
    const before = workIn(shop)
    expect(before.sessions).toMatchObject([{ beganAt: tip, carried: ['c.txt'] }])
    expect((await open(shop, { ...input, request: ['More.'] })).exitCode).toBe(0)
    expect(workIn(shop)).toEqual(before)

    const cut = sessionOf('shop-1', { branch: 'shop-1', base: 'main', isBranchOurs: true })
    shop.files.set(`${data}/shop/work.json`, JSON.stringify({ ...before, sessions: [cut] }))
    expect((await open(shop, asked('build'))).exitCode).toBe(0)
    expect([remote, workIn(shop).sessions]).toEqual([remote, [{ ...cut, beganAt: tip, carried: ['b.txt'] }]])
  }
})

test('open brings the base up to what was fetched before it cuts the branch, and nowhere else', async () => {
  const written = { kind: 'git', target: '/shop/.git', value: null, work: 'shop', session: 'shop-1' }
  const own = JSON.stringify({ ...written, at: recorded.createdAt, takenBack: null })
  const cut = sessionOf('shop-1', { branch: 'shop-1', base: 'main', isBranchOurs: true })
  const begun = JSON.stringify({ ...recorded, sessions: [cut] })
  const cases: readonly {
    readonly name: string
    readonly input?: JsonObject
    readonly records?: Readonly<Record<string, string>>
    /** Whether the base here has a commit of its own. */
    readonly isApart?: true
    readonly folder?: string
    readonly moves?: true
    readonly said: string | null
    /** Where the session begins. */
    readonly at?: 'main' | 'origin/main'
  }[] = [
    { name: 'new work', moves: true, said: 'was 2 commits behind origin/main', at: 'origin/main' },
    {
      name: 'a planned session',
      input: { session: 'shop-1' },
      records: planned('/shop'),
      moves: true,
      said: 'was 2 commits behind origin/main',
      at: 'origin/main',
    },
    { name: 'a commit of its own', isApart: true, said: 'does not have those 2 commits', at: 'main' },
    { name: 'the person said no', input: { ...asked('build'), base: 'main' }, said: null, at: 'origin/main' },
    { name: 'a session that has its branch in the record', records: { [`${data}/shop/work.json`]: begun }, said: null },
    { name: 'it only reads', input: asked('research'), said: null },
    {
      name: 'a folder orchestra set up',
      records: { [`${data}/written/0001.json`]: own },
      moves: true,
      said: 'was 2 commits behind origin/main',
    },
    {
      name: 'a no in a folder orchestra set up',
      records: { [`${data}/written/0001.json`]: own },
      input: { ...asked('build'), base: 'main' },
      said: null,
    },
    { name: 'a linked worktree', folder: '/till', said: null },
  ]
  for (const { name, input = asked('build'), records, isApart, folder = '/shop', moves, said, at } of cases) {
    const shop = placeOf({ git: 'has', records })
    const git = (...args: readonly string[]) => {
      expect([args, shop.made.run('/shop', args).exitCode]).toEqual([args, 0])
    }
    const commit = (text: string) => {
      shop.files.set('/shop/a.txt', text)
      git('commit', '-am', text)
    }
    git('remote', 'add', 'origin', 'https://example.com/a.git')
    for (const text of ['two\n', 'three\n']) commit(text)
    git('push', 'origin', 'main')
    for (const words of ['switch --detach main~2', 'branch -D main', 'switch -c main']) git(...words.split(' '))
    if (isApart) commit('mine\n')
    if (folder !== '/shop') git('worktree', 'add', '-b', 'till', folder)
    const before = shop.made.commitOf('refs/heads/main')
    const calls: string[] = []
    const run = ((argv, init) => {
      calls.push(argv.join(' '))
      return shop.$.process.run(argv, init)
    }) as Shop['$']['process']['run']
    const root = () => Promise.resolve(folder)
    const $ = { ...shop.$, session: { ...shop.$.session, root }, process: { ...shop.$.process, run } }
    const { text, exitCode } = await open({ $ }, input)
    expect([name, exitCode, text.includes('origin/main')]).toEqual([name, 0, said !== null])
    expect(text).toContain(said ?? '')
    expect([name, shop.made.commitOf('refs/heads/main')]).toEqual([
      name,
      moves ? shop.made.commitOf('refs/remotes/origin/main') : before,
    ])
    if (at !== undefined) expect([name, shop.made.commitOf('shop-1')]).toEqual([name, shop.made.commitOf(at)])
    expect(calls.filter((words) => words.startsWith('git fetch'))).toEqual([])
  }
})
