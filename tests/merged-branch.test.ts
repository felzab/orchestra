// The branch of a session once its work is merged: on the remote, here, and in `status`.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/records.ts'
import { makeScope } from '../mod/events/session.ts'
import { settleBranch } from '../mod/io/merged-branch.ts'
import { branchSection } from '../mod/ops/branch-section.ts'
import { cutAt, data, makeCaller, me, run, withGit, worked } from './caller.ts'
import { makeGit, type MadeUpGit } from './git.ts'

type Run = (...args: string[]) => string

interface Case {
  /** What GitHub says of the pull request, and `null` where `gh` cannot be started. */
  readonly pull: 'MERGED' | 'OPEN' | 'CLOSED' | null
  readonly session?: Partial<Work['sessions'][0]>
  readonly remotes?: readonly string[]
  /** What happens once the pull request has its last commit. */
  readonly after?: (git: Run, files: Map<string, string>) => void
  /** The git command that is refused, as by a protected branch. */
  readonly refused?: string
}

const ended = { end: '2026-01-03T03:04:05+00:00' }

/** A folder on `shop-1`, one commit ahead of `main` and pushed, beside a branch whose name ends with the same word. */
function makeShop({ pull, session, remotes = ['origin'], after, refused }: Case) {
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
  const head = git.commitOf('shop-1')
  after?.(call, files)
  for (const [path, text] of Object.entries(worked(me, cutAt(began, session)).files ?? {})) files.set(path, text)

  const calls: string[] = []
  const inGit = withGit(engine, git).$
  const $ = {
    ...inGit,
    process: {
      run: (argv: readonly string[], init?: object) => {
        calls.push(argv.join(' '))
        if (argv[0] === 'git' && argv[1] === refused) {
          return Promise.resolve({ exitCode: 1, stdout: '', stderr: 'error: protected\nbranch\n' })
        }
        if (argv[0] !== 'gh' || pull === null) return inGit.process.run(argv, init)
        return Promise.resolve({ exitCode: 0, stdout: JSON.stringify({ state: pull, headRefOid: head }), stderr: '' })
      },
    },
  } as unknown as EngineInterface
  const isThere = (): boolean =>
    remotes.every((remote) => call('ls-remote', '--heads', remote, 'refs/heads/shop-1') !== '')
  /** Where the branch still stands, and what is checked out. */
  const look = () => ({
    here: git.commitOf('refs/heads/shop-1') !== null,
    there: isThere(),
    on: git.checkouts()[0]?.branch,
  })
  return { $, files, calls, look }
}

const settle = async ({ $ }: { readonly $: EngineInterface }) =>
  settleBranch($, await makeScope($, run), { work: 'shop', name: 'shop-1' })

const commitMore = (git: Run, files: Map<string, string>): void => {
  files.set('/shop/a.txt', 'added later')
  git('commit', '-am', 'later')
}

test('on the remote the branch goes once its pull request is merged as it stands there, and nothing goes here', async () => {
  const cases: readonly (readonly [string, Case, boolean, string | null])[] = [
    ['merged', { pull: 'MERGED' }, false, null],
    ['merged, the only remote of another name', { pull: 'MERGED', remotes: ['hub'] }, false, null],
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
      'stays on origin',
    ],
    ['open', { pull: 'OPEN' }, true, null],
    ['closed', { pull: 'CLOSED' }, true, null],
    ['no gh', { pull: null }, true, null],
    ["the person's own branch", { pull: 'MERGED', session: { isBranchOurs: false, ...ended } }, true, null],
    ['no branch recorded', { pull: 'MERGED', session: { branch: null, ...ended } }, true, null],
    [
      'deleted by the host',
      { pull: 'MERGED', after: (git) => git('push', 'origin', '--delete', 'shop-1') },
      false,
      null,
    ],
    ['refused by the host', { pull: 'MERGED', refused: 'push' }, true, 'protected\\nbranch'],
  ]
  for (const [name, given, there, said] of cases) {
    const shop = makeShop(given)
    const answer = await settle(shop)
    expect([name, shop.look()]).toEqual([name, { here: true, there, on: 'shop-1' }])
    if (said === null) expect([name, answer]).toEqual([name, null])
    else expect(answer).toContain(said)
    expect(shop.calls.filter((line) => line.includes('force'))).toEqual([])
  }
})

test('status names the branch of an ended session that stands here, and asks neither GitHub nor the remote', async () => {
  const cases: readonly (readonly [string, Omit<Case, 'pull'>, readonly string[]])[] = [
    ['it stands', { session: ended }, ['- shop-1, of the session shop-1']],
    [
      'with changes',
      { session: ended, after: (_git, files) => files.set('/shop/a.txt', 'unsaved') },
      ['- shop-1, of the session shop-1; it stays while it is checked out with changes that are in no commit'],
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
    const said = await branchSection($, works).lines(await makeScope($, run))
    expect([name, said.slice(1)]).toEqual([name, lines])
    expect(calls.filter((line) => /^gh|ls-remote|push|fetch/.test(line))).toEqual([])
  }
})
