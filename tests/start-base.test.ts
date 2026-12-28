// What `begin` does with the branch the next session begins at, and what it says of the work of the session before.
import type { EngineInterface, ProcessRunInit } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Session, Work } from '../mod/core/records.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { folderTexts } from '../mod/text/folder.ts'
import { planReadingTexts, requirementsOrder } from '../mod/text/plan-reading.ts'
import { startViewTexts } from '../mod/text/start-view.ts'
import { agentFiles, callOf, cutAt, data, inProject, makeCaller, recorded, run } from './caller.ts'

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
  /** Whether the pull request got a commit on GitHub behind that one, or lacks the last one here. */
  readonly isUpdated?: true
  readonly isLacking?: true
  /** What a fetch from the remote prints as it fails, or `null` where it does not come back. */
  readonly fetchFails?: string | null
}

/** The work `shop` between two sessions, in the project `/shop` on `main`, whose first commit the remotes have. */
function makeShop(given: Case) {
  const { after, before = {}, folder = '/shop', remotes = ['origin'], pull, isUpdated, isLacking, fetchFails, ...how } = given
  const engine = inProject(makeCaller({ root: folder, files: { '/shop/b.txt': 'one\n' } }))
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
  const commits = [made.commitOf(isLacking ? 'main' : 'refs/heads/shop-1'), ...(isUpdated ? ['f'.repeat(40)] : [])].map((oid) => ({ oid }))
  const [session] = recorded.sessions
  const sessions = before === null ? [] : [{ ...session, end: recorded.createdAt, ...before }]
  files.set(`${data}/shop/work.json`, JSON.stringify({ ...recorded, workspace: folder, sessions }))
  const next = { number: 2, name: 'shop-2', state: 'planned', specification: null, preconditions: [] }
  files.set(`${data}/shop/plan.json`, JSON.stringify({ format: 1, sessions: [next] }))

  const fetches: { readonly words: string; readonly init: ProcessRunInit | undefined }[] = []
  const $ = {
    ...engine.$,
    process: {
      run: (argv: string[], init?: ProcessRunInit) => {
        if (argv[0] === 'gh' && pull !== undefined) {
          const stdout = JSON.stringify({ state: pull, headRefOid: commits.at(-1)?.oid, commits })
          return Promise.resolve({ exitCode: 0, stdout, stderr: '' })
        }
        if (argv.includes('fetch') && !argv.includes('.')) {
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
  const openNext = () =>
    answerCall($, makeRegistry($), callOf('open', 'coordinator', { work: 'shop', session: 'shop-2' }), run)
  const sessionsNow = () => (JSON.parse(files.get(`${data}/shop/work.json`) ?? '') as Work).sessions
  const call = (operation: string, input: JsonObject = {}) => {
    const own = { ...$, plugin: { name: 'orchestra', root: '/plugin' }, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface
    return answerCall(own, makeRegistry(own), callOf(operation, 'coordinator', input), run)
  }
  return { files, made, git, begin, openNext, call, fetches, sessionsNow }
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
    { readonly moves?: true; readonly fails?: true; readonly said: string | RegExp | null; readonly stays?: string },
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
      { fails: true, said: 'and has 1 commit that the server lacks. Git can only join them by a merge' },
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
    ['not typed', { after: behind, isUntyped: true }, { said: 'open brings it up before the session begins' }],
    ['new work', { after: behind, input: { new: true } }, { said: 'ask nothing about it: call open with "base" at "main", so that the work begins on the newest state' }],
    [
      'new work in a folder orchestra set up',
      {
        after: (git, files) => {
          behind(git, files)
          files.set(`${data}/written/0001.json`, JSON.stringify(setUp))
        },
        input: { new: true },
      },
      { said: '"Your work goes on in the Git branch main itself.' },
    ],
    [
      'checked out in another tree',
      {
        after: (git, files) => {
          behind(git, files)
          git('switch', '-c', 'side')
          git('worktree', 'add', '/till', 'main')
        },
      },
      { said: 'The session begins at origin/main all the same.' },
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
      { said: 'This folder has a Git branch of its own, so it was left alone.' },
    ],
    [
      'the remote out of reach',
      { fetchFails: 'fatal: no such host\n' },
      { fails: true, said: 'fetched from the server (origin), so work may be missing here. Git said:\n> fatal: no such host' },
    ],
    [
      'the only remote under another name',
      { remotes: ['hub'], after: (git, files) => { behind(git, files, 'hub') } },
      { moves: true, said: 'was 2 commits behind hub/main, and was brought up to it' },
    ],
    ['new work, out of reach', { fetchFails: 'fatal: no such host\n', input: { new: true } }, { said: /no such host$/ }],
    [
      'new work, out of reach and behind what was fetched before',
      {
        fetchFails: 'fatal: no such host\n',
        input: { new: true },
        after: (git, files) => {
          behind(git, files)
          git('fetch', '--no-tags', 'origin', '+refs/heads/main:refs/remotes/origin/main')
        },
      },
      { said: 'call open with "base" at "main", which leaves that branch as it is' },
    ],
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
      [`-c fetch.recurseSubmodules=false fetch --no-tags ${remote} +refs/heads/main:refs/remotes/${remote}/main`],
    ])
    const tip = moves ? shop.made.commitOf(`refs/remotes/${remote}/main`) : before[0]
    const now = [shop.made.commitOf('refs/heads/main'), stays === undefined ? null : shop.files.get(stays)]
    expect([name, now]).toEqual([name, [tip, before[1]]])
    expect([name, text.includes(failed)]).toEqual([name, fails === true])
    expect([name, /origin|upstream|hub/.test(text)]).toEqual([name, said !== null])
    expect(text).toMatch(said ?? '')
    expect(shop.git('branch', '--show-current')).toBe(on)
  }
  // With Git and nothing beside it the part on the folder, which also says where a work without a plan puts this, is left out.
  const { text } = await makeShop({ after: behind, input: { new: true } }).begin()
  expect([text.includes(folderTexts.found), text.includes('or in "Shall I build this?"')]).toEqual([false, true])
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

test('where no branch is the default one, a session branch that is checked out stands for the one it was cut from', async () => {
  const shop = makeShop({
    before: cutAt('0a1b2c3', { base: 'work', end: recorded.createdAt }),
    pull: 'OPEN',
    after: (git, files) => {
      git('switch', '-c', 'work')
      git('push', 'origin', 'work')
      git('branch', '-D', 'main')
      git('push', 'origin', '--delete', 'main')
      git('switch', '-c', 'shop-1')
      commit(git, files, 'of the session\n')
    },
  })
  await shop.begin()
  expect(shop.fetches.map(({ words }) => words)).toEqual([expect.stringContaining('refs/heads/work:')])
  expect((await shop.openNext()).exitCode).toBe(0)
  expect(shop.sessionsNow()[1]).toMatchObject({ name: 'shop-2', branch: 'shop-2', base: 'work' })
  expect(shop.made.commitOf('shop-2')).toBe(shop.made.commitOf('work'))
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
  const isOpen = 'the pull request of its Git branch shop-1 is still open'
  const isMissing = 'no merged pull request of its Git branch shop-1 was found'
  const cases: readonly (readonly [string, Case, string | null])[] = [
    ['merged as one squashed commit', { pull: 'MERGED', after: branch }, null],
    ['merged with a commit made on GitHub behind it', { pull: 'MERGED', isUpdated: true, after: branch }, null],
    ['open', { pull: 'OPEN', after: branch }, isOpen],
    ['closed', { pull: 'CLOSED', after: branch }, 'its Git branch shop-1 was closed without a merge'],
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
    [
      'no remote, and not merged',
      { remotes: [], after: branch },
      'git switch --no-overwrite-ignore --detach shop-1, then git switch --no-overwrite-ignore main, then git merge shop-1. Where',
    ],
    [
      'no remote, and not merged into the one other branch, with the folder still on it',
      {
        remotes: [],
        before: { base: 'work', isBranchOurs: false },
        after: (git, files) => {
          git('switch', '-c', 'work')
          git('branch', '-D', 'main')
          git('switch', '-c', 'shop-1')
          commit(git, files, 'of the session\n')
        },
      },
      'is only on its own Git branch shop-1 and not yet in work',
    ],
    ['the one branch of the folder', { before: { base: null, isBranchOurs: false }, pull: 'OPEN', after: branch }, null],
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
    // Without a server Claude merges it on the person's answer, and nobody types the start again.
    expect(text.includes('/orchestra:start after the merge')).toBe(given.remotes?.length !== 0)
    expect(shop.sessionsNow()).toHaveLength(sessions)
  }

  // What Claude offers first, by what became of the work. Nobody merges what a person closed.
  const first = 'to have you put the finished part into main now and begin, which you recommend, '
  const asks = 'nothing of theirs is lost by any answer. Use the word merge only behind that explanation.'
  const again = 'Then call begin again, and ask nothing anew that they have answered already.'
  const alone = 'Merge on the first answer alone: a typed start is no yes to it.'
  const online = 'whether a push to main publishes the project, '
  const unsure = [
    'gh pr view shop-1 --json state too. Where it shows a pull request, call begin again and go by that. Where begin still finds none, leave the first answer out and say what gh shows, and where that is a merged one, offer in its place to begin at main, by open without "base". Where gh neither shows one nor',
    'do not recommend the first answer, which then says that a pull request may be open or closed there',
  ]
  const back = (branch: string): string =>
    `then git merge shop-1. Where one refuses, run no other: git merge --abort takes back a merge that stopped at a conflict, git switch --no-overwrite-ignore ${branch} takes`
  const goesAlong = 'main then goes to the server (origin), and names each commit that git log origin/main..main shows'
  const onServer = [
    ...unsure,
    'Once it is merged, run git push origin main. Where that is refused, force nothing: main holds the finished part on this computer',
  ]
  const raises = 'then git merge --ff-only --no-overwrite-ignore origin/main, then'
  const onGitHub = [
    'Run gh pr checks shop-1 and gh pr view shop-1 --json baseRefName,isDraft too. Where a check has failed, or the pull ' +
      'request goes into another branch than main, leave the first answer out',
    'No checks reported is no failure.',
    'run gh pr merge shop-1 with',
  ]
  const waits = 'to wait until it is merged some other way, or to build on'
  const lacks = 'GitHub lacks commits of the branch here'
  const apart = (git: Git, files: Map<string, string>): void => {
    behind(git, files)
    commit(git, files, 'mine\n')
    branch(git, files)
  }
  const isBehind = (git: Git, files: Map<string, string>): void => {
    behind(git, files)
    branch(git, files)
    git('switch', 'shop-1')
  }
  const neverPushed = (git: Git, files: Map<string, string>): void => {
    branch(git, files)
    git('push', 'origin', '--delete', 'main')
  }
  const offers: readonly (readonly [string, Case, readonly string[], readonly string[]])[] = [
    ['open', { pull: 'OPEN' }, [first, asks, again, alone, waits, online, ...onGitHub], ['git switch', 'git push', lacks]],
    ['open, with a commit here that GitHub lacks', { pull: 'OPEN', isLacking: true }, [first, `${lacks}: the first answer names`, 'Where git log does not know that commit, GitHub has commits that are missing here: leave the first answer out', 'On the first push shop-1, let'], []],
    ['none seen', {}, [first, asks, alone, waits, online, goesAlong, back('main'), ...onServer], ['gh pr merge', raises]],
    ['none seen, the base behind', { after: isBehind, isUntyped: true }, [raises, back('shop-1')], []],
    ['none seen, the base come apart', { after: apart }, [back('main'), ...onServer], [raises]],
    ['none seen, the base never pushed', { after: neverPushed }, ['with all that it holds', ...onServer], [raises, 'git log']],
    ['no server', { remotes: [] }, [`${first}or to build on`, asks, alone, back('main')], ['gh pr', 'git push', 'to wait', 'origin', online]],
    ['closed', { pull: 'CLOSED' }, ['Give two answers: to wait until the pull request is opened again'], [first, 'git merge', 'gh pr', online]],
  ]
  for (const [name, given, says, never] of offers) {
    const shop = makeShop({ after: branch, ...given, before: cutAt('0a1b2c3', { end: recorded.createdAt }) })
    const { text } = await shop.begin()
    for (const words of says) expect([name, text]).toEqual([name, expect.stringContaining(words)])
    for (const words of never) expect([name, words, text.includes(words)]).toEqual([name, words, false])
  }

  // A commit made after the merge is in no pull request, and waiting for that merge would lead nowhere.
  const later = makeShop({ pull: 'MERGED', after: branch, before: cutAt('0a1b2c3', { end: recorded.createdAt }) })
  later.git('switch', 'shop-1')
  commit(later.git, later.files, 'later\n')
  const { text } = await later.begin()
  expect(text).toContain('is merged, but the branch on this computer ends at another commit')
  expect(text).toContain('to begin at main, which holds the merged work, or to build on shop-1. On the first call open without')
  expect(text).not.toContain('to wait')
})

test('a later session gets its specification as it begins, which one agent reads before anybody builds', async () => {
  const shop = `${data}/shop`
  const planning = { name: 'shop-plan', branch: null, base: null, way: 'thorough' } as const
  const { files, begin, openNext, call } = makeShop({ before: planning })
  for (const name of ['conformance', 'words', 'logic'])
    files.set(`/plugin/checklists/${name}.md`, `---\napplies: always\nperspective: [${name === 'logic' ? 'code' : 'plan'}]\n---\n\n1. Is it so?\n`)
  const requirement = { id: 'REQ-1', statement: 'It prints.', source: 'derived: the till', proof: 'pnpm test', kind: 'test', session: 'shop-2' }
  const next = { number: 2, name: 'shop-2', state: 'planned', specification: null, preconditions: [], builds: 'The printer.' }
  files.set(`${shop}/request.md`, '1. Good day.\n')
  // The one behind it has none yet either.
  const last = { ...next, number: 3, name: 'shop-3', builds: 'The drawer.' }
  const requirements = [requirement, { ...requirement, id: 'REQ-2', session: 'shop-3' }]
  files.set(`${shop}/plan.json`, JSON.stringify({ format: 1, sessions: [next, last], requirements, context: [1] }))
  const ran = async (operation: string, input: JsonObject = {}): Promise<string> => {
    const { exitCode, text } = await call(operation, input)
    expect([operation, exitCode, text]).toEqual([operation, 0, text])
    return text
  }

  expect((await begin()).text).toContain(startViewTexts.planned('shop-2', null, 'The printer.'))
  const path = `${shop}/specs/shop-2.md`
  files.set(path, '# The printer\n')
  const item = { title: 'The printer', paths: ['src/printer.ts'], requirements: [{ id: 'REQ-1' }], premises: [], tier: false, face: false, flows: [] }
  await ran('plan', { sessions: [{ name: 'shop-2', specification: path }] })
  expect((await begin()).text).toContain(startViewTexts.planned('shop-2', path))
  expect((await openNext()).exitCode).toBe(0)
  await ran('plan', { items: [item] })
  const early = await call('brief', { item: 'S1', job: 'build' })
  expect([early.exitCode, early.text.includes(planReadingTexts.due)]).toEqual([1, true])
  const reader = 'shop-2-REQUIREMENTS-READ-PLAN'
  expect(await ran('plan-show')).toContain(`"name": "${reader}"`)
  const order = files.get(`${shop}/briefs/${reader}.md`) ?? ''
  expect(order).toContain(`## ${requirementsOrder.specification}\n\n${requirementsOrder.unread(path, `${shop}/design`)}\n\n`)

  const about = { session: 'shop-2', state: 'reported', type: 'orchestra:reviewer', job: 'read-plan', item: 'shop-2-REQUIREMENTS', tree: null, branch: null } as const
  for (const [file, text] of Object.entries(agentFiles('a1', reader, about))) files.set(file, text)
  const lists = { done: [], requirements: [], findings: [], questions: [], notVerified: [], wrongInBrief: [], besides: [] }
  files.set(`${shop}/reports/${reader}.1.json`, JSON.stringify({ name: reader, round: 1, at: recorded.createdAt, status: 'done', summary: 'It holds.', ...lists }))
  await ran('judge', { agent: reader, verdict: 'accepted' })
  expect(await ran('plan-show')).not.toContain('"name"')
  expect(await ran('brief', { item: 'S1', job: 'build' })).toContain('"name": "S1-BUILD"')
  // A requirement of a session without a specification changes in the plan alone, and no line of a file is missed.
  const change = { changes: [{ requirement: 'REQ-2', statement: 'It locks.' }], reason: 'So.', evidence: 'Seen.', costOfReversal: 'None.' }
  expect(await ran('amend', change)).not.toContain('holds no line of REQ-2')
})
