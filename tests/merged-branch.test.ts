// The branch of a session once its work is merged: on the remote, here, and in `status`.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/records.ts'
import type { Call } from '../mod/core/types.ts'
import { fetchBase } from '../mod/io/base-level.ts'
import { settleBranch } from '../mod/io/merged-branch.ts'
import { makeScope } from '../mod/io/scope.ts'
import { branchSection } from '../mod/ops/branch-section.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { branchTexts } from '../mod/text/merged-branch.ts'
import { callOf, cutAt, data, makeCaller, me, run, withGit, worked } from './caller.ts'
import { standIn } from './engine.ts'
import { makeGit, type MadeUpGit } from './git.ts'

type Run = (...args: string[]) => string

interface Case {
  /** What GitHub says of the pull request, and `null` where `gh` cannot be started. */
  readonly pull: 'MERGED' | 'OPEN' | 'CLOSED' | null
  readonly session?: Partial<Work['sessions'][0]>
  readonly remotes?: readonly string[]
  /** What happens once the pull request has its last commit. */
  readonly after?: (git: Run, files: Map<string, string>, made: MadeUpGit) => void
  /** What happens right before this program or git command runs. */
  readonly meanwhile?: readonly [string, (git: Run, files: Map<string, string>) => void]
  /** The git command that is refused, as by a protected branch, or that does not come back. */
  readonly refused?: string
  readonly silent?: string
  /** Whether the same call has fetched the base before, as `begin` does and `end` does not. */
  readonly isFetched?: true
  /** Whether the pull request got a commit on GitHub that is not here. */
  readonly isUpdated?: true
}

const ended = { end: '2026-01-03T03:04:05+00:00' }

/** A folder on `shop-1`, one commit ahead of `main` and pushed, beside a branch whose name ends with the same word. */
function makeShop({ pull, session, remotes = ['origin'], after, meanwhile, refused, silent, isUpdated }: Case) {
  const engine = makeCaller()
  const { files } = engine
  const git: MadeUpGit = makeGit(files)
  const call: Run = (...args) => {
    const { exitCode, stdout, stderr } = git.run('/shop', args)
    if (exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${stderr}`)
    return stdout
  }
  const commit = (text: string): void => {
    files.set('/shop/a.txt', text)
    call('commit', '-am', text)
  }
  call('init', '-b', 'main')
  call('add', '-A')
  call('commit', '-m', 'first')
  const began = git.commitOf('main') ?? ''
  call('switch', '-c', 'feature/shop-1')
  commit('of the person')
  call('switch', '-c', 'shop-1', 'main')
  commit('of the session')
  for (const remote of remotes) {
    call('remote', 'add', remote, '../origin.git')
    call('push', remote, 'feature/shop-1')
    call('push', remote, 'shop-1')
  }
  const commits = [git.commitOf('shop-1'), ...(isUpdated ? ['f'.repeat(40)] : [])].map((oid) => ({ oid }))
  after?.(call, files, git)
  for (const [path, text] of Object.entries(worked(me, cutAt(began, session)).files ?? {})) files.set(path, text)
  // A session ends with its work.
  if (session?.end) {
    const work = JSON.parse(files.get(`${data}/shop/work.json`) ?? '') as Work
    files.set(`${data}/shop/work.json`, JSON.stringify({ ...work, end: { at: session.end, how: 'done' } }))
  }

  const calls: string[] = []
  const inGit = withGit(engine, git).$
  const $ = standIn(inGit, {
    process: {
      run: (argv: readonly string[], init?: object) => {
        const command = argv[0] === 'git' ? argv[1] : argv[0]
        calls.push(argv.join(' '))
        if (command === meanwhile?.[0]) meanwhile?.[1](call, files)
        if (command === silent) return Promise.reject(new Error('timed out'))
        if (command === refused) {
          return Promise.resolve({ exitCode: 1, stdout: '', stderr: 'error: protected\nbranch\n' })
        }
        if (argv[0] !== 'gh' || pull === null) return inGit.process.run(argv, init)
        return Promise.resolve({ exitCode: 0, stdout: JSON.stringify({ state: pull, headRefOid: commits.at(-1)?.oid, commits }), stderr: '' })
      },
    },
  })
  const isThere = (): boolean =>
    remotes.every((remote) => call('ls-remote', '--heads', remote, 'refs/heads/shop-1') !== '')
  /** Where the branch still stands, whether it is remembered of the remote, and what is checked out. */
  const look = () => ({
    here: git.commitOf('refs/heads/shop-1') !== null,
    there: isThere(),
    isRemembered: remotes.every((remote) => git.commitOf(`refs/remotes/${remote}/shop-1`) !== null),
    on: git.checkouts()[0]?.branch,
  })
  return { $, files, calls, look }
}

const settle = async (
  { $, files }: { readonly $: EngineInterface; readonly files: ReadonlyMap<string, string> },
  isFetched = false,
) => {
  const { sessions } = JSON.parse(files.get(`${data}/shop/work.json`) ?? '') as Work
  const scope = await makeScope($, run)
  if (isFetched) await fetchBase($, scope, sessions)
  return settleBranch($, scope, sessions[0] as Work['sessions'][0])
}

const commitMore = (git: Run, files: Map<string, string>): void => {
  files.set('/shop/a.txt', 'added later')
  git('commit', '-am', 'later')
}

test('on the remote the branch goes once its pull request is merged as it stands there, and nothing goes here', async () => {
  const cases: readonly (readonly [string, Case, boolean, string | null])[] = [
    ['merged', { pull: 'MERGED' }, false, 'branch shop-1 is left to merge, so it was deleted on the server (origin).'],
    [
      'merged, the only remote of another name',
      { pull: 'MERGED', remotes: ['hub'] },
      false,
      'deleted on the server (hub).',
    ],
    ['two remotes and no origin', { pull: 'MERGED', remotes: ['hub', 'lab'] }, true, null],
    [
      'a commit pushed after the merge',
      {
        pull: 'MERGED',
        after: (git, files) => {
          commitMore(git, files)
          git('push', 'origin', 'shop-1')
        },
      },
      true,
      'stays on the server (origin)',
    ],
    ['open', { pull: 'OPEN' }, true, null],
    ['closed', { pull: 'CLOSED' }, true, null],
    ['no gh', { pull: null }, true, null],
    ["the person's own branch", { pull: 'MERGED', session: { isBranchOurs: false, ...ended } }, true, null],
    ['no branch recorded', { pull: 'MERGED', session: { branch: null, ...ended } }, true, null],
    [
      'deleted by the host',
      {
        pull: 'MERGED',
        after: (_git, _files, made) => {
          made.dropOnRemote('origin', 'shop-1')
        },
      },
      false,
      null,
    ],
    ['refused by the host', { pull: 'MERGED', refused: 'push' }, true, 'Git said:\n> error: protected\n> branch'],
    ['the push does not come back', { pull: 'MERGED', silent: 'push' }, true, 'did not answer in time'],
    ['the remote lets nobody read', { pull: 'MERGED', refused: 'ls-remote' }, true, 'Git said:\n> error: protected'],
  ]
  for (const [name, given, there, said] of cases) {
    const shop = makeShop(given)
    const answer = await settle(shop)
    expect([name, shop.look()]).toEqual([name, { here: true, there, isRemembered: there, on: 'shop-1' }])
    if (said === null) expect([name, answer]).toEqual([name, null])
    else expect(answer).toContain(said)
  }
})

test('after the end the branch goes here where nothing on it can be lost, and the checkout moves only off that branch', async () => {
  const onMain = (git: Run): void => {
    git('switch', 'main')
  }
  const gone = 'branch shop-1 is left to merge, so it was deleted on this computer.'
  const twice = 'Nothing on the Git branch shop-1 is left to merge, so it was deleted on the server (origin) and on this computer.'
  const goneTwice = new RegExp(`^${twice.replace(/[().]/g, '\\$&')}$`)
  const cases: readonly (readonly [string, Case, { here: boolean; on: string | null }, string | RegExp])[] = [
    [
      'merged as one squashed commit',
      { pull: 'MERGED' },
      { here: false, on: 'main' },
      `${twice} The folder now stands on main; work merged`,
    ],
    [
      "the base level with the remote's, as begin has just found it",
      { pull: 'MERGED', isFetched: true, after: (git) => git('push', 'origin', 'main') },
      { here: false, on: 'main' },
      /now stands on main\.$/,
    ],
    [
      "the base level with the remote's as last fetched, at the end",
      { pull: 'MERGED', after: (git) => git('push', 'origin', 'main') },
      { here: false, on: 'main' },
      'now stands on main. Work merged on GitHub is not in it yet: it comes with the next session',
    ],
    [
      'a commit made on GitHub behind the last one here',
      { pull: 'MERGED', isUpdated: true },
      { here: false, on: 'main' },
      'now stands on main',
    ],
    [
      'the older branch it was cut from is gone',
      { pull: 'MERGED', session: { base: 'shop-0' } },
      { here: false, on: 'main' },
      'now stands on main',
    ],
    [
      'the remote branch gone already',
      {
        pull: 'MERGED',
        after: (_git, _files, made) => {
          made.dropOnRemote('origin', 'shop-1')
        },
      },
      { here: false, on: 'main' },
      'now stands on main',
    ],
    [
      'a commit that was never pushed',
      { pull: 'MERGED', after: commitMore },
      { here: true, on: 'shop-1' },
      'may hold work that is not merged',
    ],
    [
      'a commit made while GitHub is asked',
      { pull: 'MERGED', meanwhile: ['gh', commitMore] },
      { here: true, on: 'shop-1' },
      'may hold work that is not merged',
    ],
    [
      'a commit made right before the checkout moves',
      { pull: 'MERGED', meanwhile: ['switch', commitMore] },
      { here: true, on: 'main' },
      'may hold work that is not merged',
    ],
    ['open', { pull: 'OPEN' }, { here: true, on: 'shop-1' }, 'not merged'],
    ['closed', { pull: 'CLOSED' }, { here: true, on: 'shop-1' }, 'not merged'],
    [
      'no gh, and the base holds it',
      {
        pull: null,
        after: (git) => {
          onMain(git)
          git('merge', '--no-ff', '--no-edit', 'shop-1')
          git('switch', 'shop-1')
        },
      },
      { here: false, on: 'main' },
      /now stands on main\.$/,
    ],
    [
      'no gh, and the base as last fetched holds it',
      {
        pull: null,
        session: { base: 'trunk' },
        after: (git) => {
          git('switch', '-c', 'trunk')
          git('push', 'origin', 'trunk')
          onMain(git)
          git('branch', '-D', 'trunk')
        },
      },
      { here: false, on: 'main' },
      gone,
    ],
    ['no gh, and the base lacks it', { pull: null }, { here: true, on: 'shop-1' }, 'main does not hold'],
    [
      'a change in no commit',
      { pull: 'MERGED', after: (_git, files) => files.set('/shop/a.txt', 'unsaved') },
      { here: true, on: 'shop-1' },
      'in no Git commit',
    ],
    [
      'a new file',
      { pull: 'MERGED', after: (_git, files) => files.set('/shop/new.txt', 'unsaved') },
      { here: true, on: 'shop-1' },
      'in no Git commit',
    ],
    [
      'another branch checked out, with changes',
      {
        pull: 'MERGED',
        after: (git, files) => {
          git('switch', 'feature/shop-1')
          files.set('/shop/a.txt', 'unsaved')
        },
      },
      { here: false, on: 'feature/shop-1' },
      goneTwice,
    ],
    [
      'no branch checked out',
      { pull: 'MERGED', after: (git) => git('switch', '--detach', 'shop-1') },
      { here: false, on: null },
      goneTwice,
    ],
    [
      'the base checked out in another tree',
      { pull: 'MERGED', after: (git) => git('worktree', 'add', '/other', 'main') },
      { here: true, on: 'shop-1' },
      'already used by worktree\n\nIf Git names files of yours here',
    ],
    [
      'a file that another program holds',
      { pull: 'MERGED', after: (_git, _files, made) => made.held.add('/shop/a.txt') },
      { here: false, on: 'main' },
      "replace these files, since another program holds them open:\n> error: unable to unlink old 'a.txt'",
    ],
    [
      'the branch checked out in another tree',
      {
        pull: 'MERGED',
        after: (git) => {
          onMain(git)
          git('worktree', 'add', '/other', 'shop-1')
        },
      },
      { here: true, on: 'main' },
      'used by worktree',
    ],
  ]
  for (const [name, given, left, said] of cases) {
    const shop = makeShop({ ...given, session: { ...ended, ...given.session } })
    const answer = await settle(shop, given.isFetched)
    const { here, there, on } = shop.look()
    // The end changes nothing for the remote.
    const isThere = given.pull !== 'MERGED' || given.isUpdated === true
    expect([name, { here, there, on }]).toEqual([name, { ...left, there: isThere }])
    expect(answer ?? '').toMatch(said)
  }
})

test('a start says how work that is not merged gets into the base, and the end leaves that to its closing message', async () => {
  const shop = makeShop({ pull: null, session: ended })
  const { text } = await answerCall(shop.$, makeRegistry(shop.$), callOf('begin', 'coordinator'), run)
  expect(text).toContain(`main does not hold all its commits. ${branchTexts.toMerge('main')}`)
  expect(await settle(shop)).toEndWith('main does not hold all its commits.')
})

test('status names the branch of an ended session that stands here, and asks neither GitHub nor the remote', async () => {
  const cases: readonly (readonly [string, Omit<Case, 'pull'>, readonly string[]])[] = [
    ['it stands', { session: ended }, ['- shop-1, of the session shop-1']],
    [
      'with changes',
      { session: ended, after: (_git, files) => files.set('/shop/a.txt', 'unsaved') },
      [
        '- shop-1, of the session shop-1; it stays while the folder stands on it and holds changes that are in no Git commit yet',
      ],
    ],
    [
      'gone',
      {
        session: ended,
        after: (git) => {
          git('switch', 'main')
          git('branch', '-D', 'shop-1')
        },
      },
      [],
    ],
    ["the person's own", { session: { ...ended, isBranchOurs: false } }, []],
    ['its session goes on', {}, []],
  ]
  for (const [name, given, lines] of cases) {
    const { $, files, calls } = makeShop({ ...given, pull: 'MERGED' })
    const work = JSON.parse(files.get(`${data}/shop/work.json`) ?? '') as Work
    const elsewhere = { ...work, workspace: '/till' }
    const works = Promise.resolve({ items: [work, elsewhere], unreadable: [] })
    const said = await branchSection($, works).lines((await makeScope($, run)) as Call)
    expect([name, said.slice(1)]).toEqual([name, lines])
    expect(calls.filter((line) => /^gh|ls-remote|push|fetch/.test(line))).toEqual([])
  }
})
