// What `begin` does with the branch the next session begins at, and what it says of the work of the session before.
import type { EngineInterface, ProcessRunInit } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Session, Work } from '../mod/core/records.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { callOf, cutAt, data, inProject, makeCaller, recorded, run } from './caller.ts'

type Git = (...args: readonly string[]) => string

interface Case {
  /** What happens in the project once its first commit is pushed. */
  readonly after?: (git: Git, files: Map<string, string>) => void
  /** What the record holds of the session before, which has ended, or `null` where there was none. */
  readonly before?: Partial<Session> | null
  readonly input?: JsonObject
  /** Whether the model called it without a typed `start`. */
  readonly isUntyped?: true
  readonly folder?: string
  readonly remotes?: readonly string[]
  /** What GitHub says of the pull request, whose last commit is that of `shop-1` as `after` left it, and `null` without `gh`. */
  readonly pull?: 'MERGED' | 'OPEN' | 'CLOSED'
  /** What a fetch from the remote prints as it fails, or `null` where it does not come back. */
  readonly fetchFails?: string | null
}

/** The work `shop` between two sessions, in the project `/shop` on `main`, whose first commit the remotes have. */
function makeShop({ after, before = {}, folder = '/shop', remotes = ['origin'], pull, fetchFails, ...how }: Case) {
  const engine = inProject(makeCaller({ files: { '/shop/b.txt': 'one\n' } }))
  const { files, made } = engine
  const git: Git = (...args) => {
    const { exitCode, stdout, stderr } = made.run('/shop', args)
    if (exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${stderr}`)
    return stdout.trim()
  }
  for (const remote of remotes) {
    git('remote', 'add', remote, `../${remote}.git`)
    git('push', remote, 'main')
  }
  after?.(git, files)
  const head = made.commitOf('refs/heads/shop-1')
  const [session] = recorded.sessions
  const sessions = before === null ? [] : [{ ...session, end: recorded.createdAt, ...before }]
  files.set(`${data}/shop/work.json`, JSON.stringify({ ...recorded, workspace: folder, sessions }))
  const next = { number: 2, name: 'shop-2', state: 'planned', specification: null, preconditions: [] }
  files.set(`${data}/shop/plan.json`, JSON.stringify({ format: 1, sessions: [next] }))

  const fetches: { readonly words: string; readonly init: ProcessRunInit | undefined }[] = []
  const $ = {
    ...engine.$,
    session: { ...engine.$.session, root: () => Promise.resolve(folder) },
    process: {
      run: (argv: string[], init?: ProcessRunInit) => {
        if (argv[0] === 'gh' && pull !== undefined) {
          return Promise.resolve({ exitCode: 0, stdout: JSON.stringify({ state: pull, headRefOid: head }), stderr: '' })
        }
        if (argv[1] === 'fetch' && !argv.includes('.')) {
          fetches.push({ words: argv.slice(1).join(' '), init })
          if (fetchFails === null) return Promise.reject(new Error('$.process.run(git) aborted: still running after 60000'))
          if (fetchFails !== undefined) return Promise.resolve({ exitCode: 128, stdout: '', stderr: fetchFails })
        }
        return engine.$.process.run(argv, init)
      },
    },
  } as unknown as EngineInterface
  const begin = () =>
    answerCall($, makeRegistry($), callOf('begin', how.isUntyped ? 'coordinator' : 'person', how.input), run)
  const sessionsNow = () => (JSON.parse(files.get(`${data}/shop/work.json`) ?? '') as Work).sessions
  return { files, made, git, begin, fetches, sessionsNow }
}

/** One more commit on the branch that is checked out. */
function commit(git: Git, files: Map<string, string>, text: string): void {
  files.set('/shop/a.txt', text)
  git('add', '-A')
  git('commit', '-m', text)
}

/** Two commits come to `main` on the remote, and nothing here knows of them. */
function behind(git: Git, files: Map<string, string>, remote = 'origin'): void {
  for (const text of ['two\n', 'three\n']) commit(git, files, text)
  git('push', remote, 'main')
  git('update-ref', '-d', `refs/remotes/${remote}/main`, 'main')
  git('switch', '--detach', 'main~2')
  git('branch', '-D', 'main')
  git('switch', '-c', 'main')
}

/** How the answer opens the checks that failed. */
const failed = 'was checked for the planned session, and failed:'
const setUp = {
  kind: 'git',
  target: '/shop/.git',
  value: null,
  work: 'shop',
  session: 'shop-1',
  at: recorded.createdAt,
  takenBack: null,
}

test('begin fetches the base, brings it up by a fast-forward where the start was typed, and names what stops that', async () => {
  const raised = 'was 2 commits behind origin/main, and was brought up to it'
  const cases: readonly (readonly [
    string,
    Case,
    /** Whether the base moves, whether a check failed, and the words of the answer, `null` where it says nothing. */
    { readonly moves?: true; readonly fails?: true; readonly said: string | null; readonly stays?: string },
  ])[] = [
    ['behind', { after: behind }, { moves: true, said: raised }],
    ['level', {}, { said: null }],
    [
      'a commit of its own',
      {
        after: (git, files) => {
          behind(git, files)
          commit(git, files, 'mine\n')
        },
      },
      { fails: true, said: 'and has 1 commit that origin/main lacks' },
    ],
    [
      'ahead',
      {
        after: (git, files) => {
          commit(git, files, 'mine\n')
        },
      },
      { said: null },
    ],
    [
      'a change in the way',
      {
        after: (git, files) => {
          behind(git, files)
          files.set('/shop/a.txt', 'mine\n')
        },
      },
      { fails: true, said: 'could not be brought up to it. Git stopped with these words:\n> error', stays: '/shop/a.txt' },
    ],
    [
      'a change beside it',
      {
        after: (git, files) => {
          behind(git, files)
          files.set('/shop/b.txt', 'mine\n')
        },
      },
      { moves: true, said: raised, stays: '/shop/b.txt' },
    ],
    [
      'another branch checked out, with a change',
      {
        after: (git, files) => {
          behind(git, files)
          git('switch', '-c', 'side')
          files.set('/shop/a.txt', 'mine\n')
        },
      },
      { moves: true, said: raised, stays: '/shop/a.txt' },
    ],
    ['not typed', { after: behind, isUntyped: true }, { said: "open brings it up before it makes the session's branch" }],
    ['new work', { after: behind, input: { new: true } }, { said: 'offer in the playback to bring it up to origin/main' }],
    [
      'new work in a folder orchestra set up',
      {
        after: (git, files) => {
          behind(git, files)
          files.set(`${data}/written/0001.json`, JSON.stringify(setUp))
        },
        input: { new: true },
      },
      { said: 'open makes no branch in this folder' },
    ],
    [
      'a linked worktree',
      {
        after: (git, files) => {
          behind(git, files)
          git('worktree', 'add', '-b', 'till', '/till')
        },
        folder: '/till',
      },
      { said: 'open makes no branch in this folder' },
    ],
    [
      'the remote out of reach',
      { fetchFails: 'fatal: no such host\n' },
      { fails: true, said: 'fetched from the server (origin), so work may be missing here. Git said:\n> fatal: no such host' },
    ],
    ['new work, out of reach', { fetchFails: 'fatal: no such host\n', input: { new: true } }, { said: 'no such host' }],
    ['the fetch does not come back', { fetchFails: null }, { fails: true, said: 'did not answer within a minute' }],
    [
      'a base nobody has pushed',
      { after: (git) => git('push', 'origin', '--delete', 'main') },
      { said: null },
    ],
    [
      'a base that the server had and has no more',
      { fetchFails: "fatal: couldn't find remote ref refs/heads/main\n" },
      { fails: true, said: "couldn't find remote ref" },
    ],
    [
      "in a fork, a base of the other project's",
      {
        remotes: ['origin', 'upstream'],
        after: (git, files) => {
          behind(git, files, 'upstream')
          git('fetch', '--no-tags', 'upstream', '+refs/heads/main:refs/remotes/upstream/main')
          files.set('/shop/.claude/orchestra/config.json', JSON.stringify({ base: 'upstream/main' }))
        },
      },
      { said: null },
    ],
  ]
  for (const [name, given, { moves, fails, said, stays }] of cases) {
    const shop = makeShop(given)
    const before = [shop.made.commitOf('refs/heads/main'), stays === undefined ? null : shop.files.get(stays)]
    const on = shop.git('branch', '--show-current')
    const { text } = await shop.begin()
    const remote = given.remotes?.at(-1) ?? 'origin'
    expect([name, shop.fetches.map(({ words }) => words)]).toEqual([
      name,
      [`fetch --no-tags ${remote} +refs/heads/main:refs/remotes/${remote}/main`],
    ])
    const tip = moves ? shop.made.commitOf('refs/remotes/origin/main') : before[0]
    const now = [shop.made.commitOf('refs/heads/main'), stays === undefined ? null : shop.files.get(stays)]
    expect([name, now]).toEqual([name, [tip, before[1]]])
    expect([name, text.includes(failed)]).toEqual([name, fails === true])
    expect([name, /origin|upstream/.test(text)]).toEqual([name, said !== null])
    expect(text).toContain(said ?? '')
    expect(shop.git('branch', '--show-current')).toBe(on)
  }
  // Nobody is there to type a password, and a fetch has longer than a question to the remote.
  const { begin, fetches } = makeShop({})
  await begin()
  expect(fetches[0]?.init).toMatchObject({ timeoutMs: 60_000, env: { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'false' } })
})

test('begin asks no remote where there is none, and none for a session that goes on', async () => {
  for (const given of [{ remotes: [] }, { before: { end: null }, after: behind }] as const) {
    const shop = makeShop(given)
    const { text } = await shop.begin()
    expect(shop.fetches).toEqual([])
    expect(text).not.toContain(failed)
  }
})

test('the work of the session before is asked about where it is not merged, and nowhere else', async () => {
  const branch = (git: Git, files: Map<string, string>): void => {
    git('switch', '-c', 'shop-1')
    commit(git, files, 'of the session\n')
    git('switch', 'main')
  }
  const merged = (git: Git, files: Map<string, string>): void => {
    branch(git, files)
    git('merge', '--no-ff', '--no-edit', 'shop-1')
  }
  const gone = (git: Git, files: Map<string, string>): void => {
    branch(git, files)
    git('push', 'origin', 'shop-1')
    git('branch', '-D', 'shop-1')
  }
  const isOpen = 'the pull request of its Git branch shop-1 is open, or was closed without a merge'
  const isMissing = 'no merged pull request of its Git branch shop-1 was found'
  const cases: readonly (readonly [string, Case, string | null])[] = [
    ['merged as one squashed commit', { pull: 'MERGED', after: branch }, null],
    ['open', { pull: 'OPEN', after: branch }, isOpen],
    ['closed', { pull: 'CLOSED', after: branch }, isOpen],
    ['open, and gone from here', { pull: 'OPEN', after: gone }, isOpen],
    ['no gh, and gone from here', { after: gone }, null],
    ['no gh, and not in the base', { after: branch }, isMissing],
    [
      'no gh, and in the base as it was just fetched',
      {
        after: (git, files) => {
          merged(git, files)
          git('push', 'origin', 'main')
          git('update-ref', '-d', 'refs/remotes/origin/main', 'main')
          git('switch', '--detach', 'main~1')
          git('branch', '-D', 'main')
          git('switch', '-c', 'main')
        },
      },
      null,
    ],
    ['no remote, and merged', { remotes: [], after: merged }, null],
    ['no remote, and not merged', { remotes: [], after: branch }, isMissing],
    ['no branch', { before: { branch: null, isBranchOurs: undefined }, after: branch }, null],
    ['the one branch of the folder', { before: { isBranchOurs: false }, pull: 'OPEN', after: branch }, null],
    ['no session before', { before: null }, null],
  ]
  for (const [name, given, said] of cases) {
    const before = given.before === null ? null : cutAt('0a1b2c3', { end: recorded.createdAt, ...given.before })
    const shop = makeShop({ ...given, before })
    const sessions = shop.sessionsNow().length
    const { text } = await shop.begin()
    expect([name, text.includes(failed)]).toEqual([name, said !== null])
    if (said === null) continue
    expect(text).toContain(said)
    expect(text).toContain('call open with "base" at "shop-1"')
    expect(text).toContain('/orchestra:start after the merge')
    expect(shop.sessionsNow()).toHaveLength(sessions)
  }

  // A commit made after the merge is in no pull request.
  const later = makeShop({ pull: 'MERGED', after: branch, before: cutAt('0a1b2c3', { end: recorded.createdAt }) })
  later.git('switch', 'shop-1')
  commit(later.git, later.files, 'later\n')
  expect((await later.begin()).text).toContain(isMissing)
})
