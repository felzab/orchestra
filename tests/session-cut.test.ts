// The branch of a session.
import type { ProcessRunInit } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Session, Work, WrittenThing } from '../mod/core/records.ts'
import type { JsonObject, Phase } from '../mod/core/types.ts'
import { makeScope } from '../mod/io/scope.ts'
import { cutBranch } from '../mod/io/session-cut.ts'
import { sessionCutTexts } from '../mod/text/session-cut.ts'
import { at, data, makeCaller, me, run, withGit, worked } from './caller.ts'
import { standIn } from './engine.ts'
import { makeGit } from './git.ts'

const goes: Phase = { kind: 'goes', said: [] }
/** The answer where the branch `shop-1` was made, from a folder on this branch or on none. */
const isCut = (standing: string | null): Phase => ({
  kind: 'goes',
  said: [sessionCutTexts.isCut(standing, 'shop-1')],
})
/** One more commit on the branch that is checked out. */
const more = 'commit --allow-empty -m more'
const record = `${data}/shop/work.json`
/** Calls of git in `/shop`, each by its words. A name alone makes that branch and one commit on it. */
type Steps = readonly string[]

/** The project `/shop` with one commit on `first`, and its session `shop-1`, whose record holds `change` besides. */
function shopOn(first: string, steps: Steps = [], change: Partial<Session> = {}) {
  const engine = makeCaller(worked(me, change))
  const git = makeGit(engine.files)
  const call = (words: string, folder = '/shop'): string => {
    const { exitCode, stdout, stderr } = git.run(folder, words.split(' '))
    if (exitCode !== 0) throw new Error(`git ${words}: ${stderr}`)
    return stdout.trim()
  }
  call(`init -b ${first}`)
  call('add -A')
  call('commit -m first')
  for (const step of steps) {
    if (step.includes(' ')) call(step)
    else for (const words of [`switch -c ${step}`, more]) call(words)
  }
  const session = (): Partial<Session> => {
    const { branch, base, isBranchOurs } =
      (JSON.parse(engine.files.get(record) ?? '') as Work).sessions.find(({ name }) => name === 'shop-1') ?? {}
    return { branch, base, isBranchOurs }
  }
  /** Each call of git the program made: its words, its folder, its time, and what the record held then. */
  const calls: { words: string; cwd?: string; timeoutMs?: number; held: Partial<Session> }[] = []
  const made = withGit(engine, git)
  /** What GitHub says of the pull request of the branch that is checked out, and `null` without `gh`. */
  const hub: { pull: JsonObject | null } = { pull: null }
  const runProgram = (argv: readonly string[], init: ProcessRunInit) => {
    if (argv[0] === 'gh' && hub.pull !== null) return Promise.resolve({ exitCode: 0, stdout: JSON.stringify(hub.pull), stderr: '' })
    const { cwd, timeoutMs } = init
    calls.push({ words: argv.slice(1).join(' '), cwd, timeoutMs, held: session() })
    return made.$.process.run(argv, init)
  }
  const cut = async (base: string | null = null, folder = '/shop'): Promise<Phase> => {
    engine.files.set(record, (engine.files.get(record) ?? '').replace('"workspace":"/shop"', `"workspace":"${folder}"`))
    // Claude Code's own guess at the default branch, by which no session is cut.
    const detect = async (at: { path: string }) => ({ ...(await made.$.vcs.detect(at)), defaultBranch: 'guessed' })
    const $ = standIn(made.$, {
      process: { run: runProgram },
      session: { root: () => Promise.resolve(folder) },
      vcs: { detect },
    })
    return cutBranch($, await makeScope($, run), 'shop-1', base)
  }
  const switches = (): readonly string[] =>
    calls.map(({ words }) => words).filter((words) => words.startsWith('switch'))
  return { files: engine.files, git, call, calls, hub, cut, session, switches }
}

const ours = (branch: string, base: string | null): Partial<Session> => ({ branch, base, isBranchOurs: true })
const emptied: Partial<Session> = { branch: null, base: null, isBranchOurs: undefined }

/** What stands behind `switch --no-overwrite-ignore` where the branch is made, before the ref it begins at. */
const cutBy = '--no-track -c shop-1'
/** What `written/` holds once orchestra has set the git of `/shop` up. */
const setUp: WrittenThing = {
  kind: 'git',
  target: '/shop/.git',
  value: null,
  work: 'shop',
  at,
  takenBack: null,
}

const remote = 'remote add origin https://example.com/shop.git'
/** The remote's default branch is `trunk`, which holds a commit more there than here. */
const behind = [remote, more, 'push origin trunk', 'remote set-head origin trunk', 'switch --detach HEAD~1']
const back = ['branch -D trunk', 'switch -c trunk']
const ofHub = (steps: Steps): Steps => steps.map((step) => step.replace('origin', 'hub'))

test('a session begins at the branch that was given, else at the one that is set, else at the default one', async () => {
  const cases: readonly {
    readonly first: string
    readonly steps?: Steps
    readonly given?: string
    readonly set?: string
    readonly base: string
    /** The commit it begins at, where that is not the tip of the local branch. */
    readonly at?: string
  }[] = [
    { first: 'main', steps: ['given', 'set'], given: 'given', set: 'set', base: 'given' },
    { first: 'main', steps: ['set'], set: 'origin/set', base: 'set' },
    { first: 'trunk', steps: [remote, 'push origin trunk', 'remote set-head origin trunk', 'main'], base: 'trunk' },
    { first: 'master', steps: ['main'], base: 'main' },
    { first: 'master', steps: ['side'], base: 'master' },
    { first: 'work', base: 'work' },
    // The remote has renamed `old`, and its `HEAD` goes on naming it.
    {
      first: 'old',
      steps: [
        remote,
        'push origin old',
        'remote set-head origin old',
        'main',
        'push origin --delete old',
        'branch -D old',
      ],
      base: 'main',
    },
    // Commits nobody pushed.
    { first: 'trunk', steps: [remote, 'push origin trunk', 'remote set-head origin trunk', more], base: 'trunk' },
    { first: 'trunk', steps: [...behind, ...back], base: 'trunk', at: 'origin/trunk' },
    { first: 'trunk', steps: [...behind, ...back, more], base: 'trunk' },
    // In a fork, the branch of the project it comes from.
    {
      first: 'main',
      steps: [
        'remote add upstream https://example.com/up.git',
        more,
        'push upstream main',
        'switch --detach HEAD~1',
        'branch -D main',
        'switch -c main',
      ],
      set: 'upstream/main',
      base: 'main',
      at: 'upstream/main',
    },
    // The project's only remote has another name.
    { first: 'trunk', steps: ofHub([...behind, ...back]), base: 'trunk', at: 'hub/trunk' },
    { first: 'trunk', steps: ofHub([...behind, ...back]), set: 'hub/trunk', base: 'trunk', at: 'hub/trunk' },
    { first: 'trunk', steps: ofHub([...behind, 'branch -D trunk']), base: 'trunk', at: 'hub/trunk' },
    // The branch stands on the remote alone.
    { first: 'trunk', steps: [...behind, 'branch -D trunk'], base: 'trunk', at: 'origin/trunk' },
  ]
  for (const { first, steps = [], given, set, base, at = base } of cases) {
    const shop = shopOn(first, steps)
    if (set !== undefined) shop.files.set('/shop/.claude/orchestra/config.json', JSON.stringify({ base: set }))
    const tip = shop.git.commitOf(at)
    const standing = shop.call('branch --show-current')
    // What stands on another branch leaves the folder with the switch, so the answer names both.
    const isLeft = standing !== '' && standing !== base
    const said = isLeft
      ? { kind: 'goes', said: [sessionCutTexts.leftBehind(standing, 'shop-1', base)] }
      : isCut(standing === '' ? null : standing)
    expect([base, await shop.cut(given)]).toEqual([base, said])
    expect([shop.session(), shop.call('branch --show-current')]).toEqual([ours('shop-1', base), 'shop-1'])
    expect(shop.git.commitOf('shop-1')).toBe(tip)
    // A plain `git push` of the person's would aim at the base.
    expect(shop.git.run('/shop', ['config', 'branch.shop-1.merge']).exitCode).toBe(1)
  }
})

test('the branch the folder stood on is to be merged only where the base is not seen to hold its work', async () => {
  const squashed = ['side', 'switch main', more, 'switch side']
  for (const [name, steps, pull, isHeld] of [
    ['squashed on GitHub', squashed, { state: 'MERGED', merge: 'main' }, true],
    ['merged on this computer', ['side', 'switch main', 'merge --no-ff --no-edit side', 'switch side'], null, true],
    ['squashed, and a commit here behind it', [...squashed, more], { state: 'MERGED', head: 'side~1', merge: 'main' }, false],
    ['squashed into another branch, or not fetched yet', [...squashed, 'switch main', 'other', 'switch side'], { state: 'MERGED', merge: 'other' }, false],
    ['closed', squashed, { state: 'CLOSED', merge: null }, false],
    ['without gh', squashed, null, false],
  ] as readonly (readonly [string, Steps, { readonly state: string; readonly head?: string; readonly merge: string | null } | null, boolean])[]) {
    const shop = shopOn('main', [remote, ...steps])
    if (pull !== null) {
      const oid = shop.call(`rev-parse ${pull.head ?? 'side'}`)
      const mergeCommit = pull.merge === null ? null : { oid: shop.call(`rev-parse ${pull.merge}`) }
      shop.hub.pull = { state: pull.state, headRefOid: oid, commits: [{ oid }], mergeCommit }
    }
    const said = isHeld ? sessionCutTexts.isCut('side', 'shop-1') : sessionCutTexts.leftBehind('side', 'shop-1', 'main')
    expect([name, await shop.cut()]).toEqual([name, { kind: 'goes', said: [said] }])
  }
})

test('the record names the branch before git makes it, and git has ten minutes and spares ignored files', async () => {
  const shop = shopOn('main')
  expect(await shop.cut()).toEqual(isCut('main'))
  expect(shop.calls.at(-1)).toEqual({
    words: 'switch --no-overwrite-ignore --no-track -c shop-1 refs/heads/main',
    cwd: '/shop',
    timeoutMs: 600_000,
    held: ours('shop-1', 'main'),
  })
})

test('the record keeps where the folder stood, a branch or the commit where it stood on none', async () => {
  for (const [steps, standing] of [[['switch -c side'], 'side'], [['switch --detach HEAD'], null]] as const) {
    const shop = shopOn('main', steps)
    const commit = shop.call('rev-parse HEAD')
    await shop.cut()
    const { sessions } = JSON.parse(shop.files.get(record) ?? '') as Work
    expect(sessions[0]?.stoodOn).toBe(standing ?? commit)
  }
})

test('where git makes no branch the call stops with its words, and neither checkout nor record name one', async () => {
  const shop = shopOn('main', ['switch -c side'])
  shop.files.set('/shop/a.txt', 'side')
  shop.call('commit -am side')
  shop.files.set('/shop/a.txt', 'mine')
  // The second can stand in a project's file. Taken for an option, it would throw the person's changes away.
  for (const [base, ref] of [
    ['main', 'refs/heads/main'],
    ['--discard-changes', 'refs/heads/--discard-changes'],
  ] as const) {
    const { stderr } = shop.git.run('/shop', ['switch', '-c', 'shop-1', ref])
    const text = sessionCutTexts.notCut('shop-1', stderr.trim())
    expect(await shop.cut(base)).toEqual({ kind: 'stops', text })
    expect(shop.session()).toEqual(emptied)
    expect([shop.call('branch --show-current'), shop.files.get('/shop/a.txt')]).toEqual(['side', 'mine'])
  }
})

test('beside git, which proposes to forget a merge or names a branch that stands, the answer warns of the loss', async () => {
  const merging = shopOn('main', ['switch -c side'])
  for (const [text, next] of [
    ['side', 'switch main'],
    ['main', 'branch --show-current'],
  ] as const) {
    merging.files.set('/shop/a.txt', text)
    merging.call(`commit -am ${text}`)
    merging.call(next)
  }
  merging.git.run('/shop', ['merge', '--no-ff', 'side'])
  for (const [shop, reason, advice] of [
    [merging, 'while merging', /never end it by --quit/],
    [shopOn('main', ['shop-1', 'switch main']), "'shop-1' already exists", /delete that one only after the yes/],
    // As in the middle of a rebase, where git refuses the branch this proposes and names `--quit` too.
    [shopOn('main', ['switch --detach HEAD', more]), 'are on no Git branch', /never end it by --quit/],
  ] as const) {
    const { text } = (await shop.cut()) as { readonly text: string }
    expect(text).toContain(reason)
    expect(text).toMatch(advice)
  }
})

test('a second call makes the branch that is missing, checks out the one that stands, and else does nothing', async () => {
  const cases: readonly (readonly [string, Steps, Partial<Session>, readonly string[]])[] = [
    ['it is checked out', ['switch -c shop-1'], ours('shop-1', 'main'), []],
    ['another one is', ['switch -c shop-1', 'switch main'], ours('shop-1', 'main'), ['shop-1']],
    ['a kill came before git made it', ['switch -c dev'], ours('shop-1', 'dev'), [`${cutBy} refs/heads/dev`]],
  ]
  for (const [, steps, before, expected] of cases) {
    const shop = shopOn('main', steps, before)
    expect(await shop.cut()).toEqual(expected[0]?.startsWith(cutBy) === true ? isCut('dev') : goes)
    expect(shop.switches()).toEqual(expected.map((words) => `switch --no-overwrite-ignore ${words}`))
    expect([shop.call('branch --show-current'), shop.session()]).toEqual(['shop-1', before])
  }
})

test('a branch that stands and that git does not check out stays in the record', async () => {
  const shop = shopOn('main', ['switch -c shop-1'], ours('shop-1', 'main'))
  shop.files.set('/shop/a.txt', 'session')
  shop.call('commit -am session')
  shop.call('switch main')
  shop.files.set('/shop/a.txt', 'mine')
  expect(await shop.cut()).toMatchObject({ kind: 'stops' })
  expect(shop.session()).toEqual(ours('shop-1', 'main'))
})

test('no switch leaves commits behind that stand on no branch, and a session without a base begins at them', async () => {
  const mine = ['switch --detach HEAD', more]
  const stops: Phase = { kind: 'stops', text: sessionCutTexts.onNoBranch }
  for (const [first, steps, before, ended] of [
    ['main', mine, emptied, stops],
    ['main', ['switch -c shop-1', ...mine], ours('shop-1', 'main'), stops],
    ['work', mine, emptied, isCut(null)],
  ] as const) {
    const shop = shopOn(first, steps, before)
    const commit = shop.call('rev-parse HEAD')
    expect(await shop.cut()).toEqual(ended)
    expect(shop.call('rev-parse HEAD')).toBe(commit)
    expect(shop.session()).toEqual(ended.kind === 'goes' ? ours('shop-1', null) : before)
  }
})

test('a file another program holds is named with the way back, and the branch stands in the record', async () => {
  const shop = shopOn('main', ['switch -c side'])
  shop.files.set('/shop/a.txt', 'side')
  shop.call('commit -am side')
  shop.git.held.add('/shop/a.txt')
  const text = [
    sessionCutTexts.leftBehind('side', 'shop-1', 'main'),
    sessionCutTexts.filesHeld("error: unable to unlink old 'a.txt': Invalid argument"),
  ].join('\n\n')
  expect(await shop.cut()).toEqual({ kind: 'stops', text })
  // What the person saved as they closed the program would go with a checkout that nobody looked before.
  expect(text).toMatch(/look at each file with git diff -- <its path>[^]*Only where nothing in it is the person's, bring the file back by git checkout -- <its path>/)
  expect([shop.session(), shop.call('branch --show-current')]).toEqual([ours('shop-1', 'main'), 'shop-1'])
})

test('a linked worktree and a folder orchestra set up keep their branch and say so once, and no main checkout is changed for a worktree', async () => {
  const mine = 'worktree add -b mine /tree'
  const own = (branch: string): Partial<Session> => ({ branch, base: null, isBranchOurs: false })
  const stays = (branch: string): Phase => ({ kind: 'goes', said: [sessionCutTexts.stays(branch)] })
  for (const { steps, inTree = [], before = emptied, folder = '/tree', after, switches = [], said } of [
    { steps: [mine], after: own('mine'), said: stays('mine') },
    { steps: ['worktree add --detach /tree'], after: ours('shop-1', 'main'), switches: [`${cutBy} refs/heads/main`], said: isCut(null) },
    // Somebody switched it since the first call.
    { steps: [mine], inTree: ['switch -c other'], before: own('mine'), after: own('mine'), switches: ['mine'], said: goes },
    { steps: [], folder: '/shop', after: own('main'), said: stays('main') },
  ] as readonly {
    readonly steps: Steps
    readonly inTree?: Steps
    readonly before?: Partial<Session>
    readonly folder?: string
    readonly after: Partial<Session>
    readonly switches?: readonly string[]
    readonly said: Phase
  }[]) {
    const shop = shopOn('main', steps, before)
    for (const step of inTree) shop.call(step, '/tree')
    if (folder === '/shop') shop.files.set(`${data}/written/one.json`, JSON.stringify(setUp))
    const status = shop.call('status --porcelain')
    expect(await shop.cut(null, folder)).toEqual(said)
    expect(await shop.cut(null, folder)).toEqual(goes)
    expect([shop.session(), shop.call('branch --show-current', folder)]).toEqual([after, after.branch])
    expect(shop.switches()).toEqual(switches.map((words) => `switch --no-overwrite-ignore ${words}`))
    expect([shop.call('branch --show-current'), shop.call('status --porcelain')]).toEqual(['main', status])
    expect(shop.calls.filter(({ cwd }) => cwd !== folder)).toEqual([])
  }
})

test('a folder that keeps its branch begins no session until that branch holds the base that was given', async () => {
  for (const [steps, folder, branch] of [
    [['worktree add -b mine /tree', 'other'], '/tree', 'mine'],
    [['other', 'switch main'], '/shop', 'main'],
  ] as const) {
    const shop = shopOn('main', steps)
    if (folder === '/shop') shop.files.set(`${data}/written/one.json`, JSON.stringify(setUp))
    expect(await shop.cut('other', folder)).toEqual({ kind: 'stops', text: sessionCutTexts.notIn('other', branch) })
    expect(shop.session()).toEqual(emptied)
    shop.call('merge --ff-only other', folder)
    expect(await shop.cut('other', folder)).toEqual({ kind: 'goes', said: [sessionCutTexts.stays(branch)] })
    expect(shop.session()).toEqual({ branch, base: null, isBranchOurs: false })
  }
})
