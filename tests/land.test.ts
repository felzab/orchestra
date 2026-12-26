// The operation `land`: the order of its phases, and what it decides itself. The phases that other modules build are
// stand-ins here, which merge by the made-up git.
import type { AgentSpawnInput, AgentSpawnResult, EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Helper, PlannedItem, Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Answer, LandingCheck, LandingFacts, Phase, Refusal } from '../mod/core/types.ts'
import { answerSpawn } from '../mod/events/dispatch.ts'
import { makeScope } from '../mod/events/session.ts'
import { nameChanges, noteListing } from '../mod/io/outside-changes.ts'
import { answerCall } from '../mod/ops/do.ts'
import { findOpenLanding } from '../mod/io/land-again.ts'
import { land, landHold, type LandingSteps } from '../mod/ops/land.ts'
import { makeRegistry, startSteps } from '../mod/ops/registry.ts'
import { coveredTexts } from '../mod/text/covered.ts'
import { landTexts } from '../mod/text/land.ts'
import {
  agentFiles,
  callOf,
  cutAt,
  data,
  held,
  logged,
  makeCaller,
  me,
  run,
  shownIn,
  withGit,
  worked,
} from './caller.ts'
import { makeGit } from './git.ts'

const tree = '/shop/.claude/worktrees/agent-a7'
const branch = 'worktree-agent-a7'
const recordOf = (name: string): string => `${data}/shop/agents/${name}.json`
const plan = `${data}/shop/plan.json`
const log = `${data}/shop/log/0001.jsonl`
const work = `${data}/shop/work.json`
const item: PlannedItem = { id: 'S1', title: 'The till', paths: ['src/till.ts'], requirements: [], premises: [] }

const goes = <T extends object>(more: T): Phase<T> => ({ kind: 'goes', said: [], ...more })
const stopped = (text: string): Phase<never> => ({ kind: 'stops', text })

/** A folder with git whose agent S1-BUILD has reported, its tree cut from the session's branch and nothing done in it. */
function shop() {
  const made = makeCaller(worked(me, cutAt('0a1b2c3', { way: 'quick' })))
  const git = makeGit(made.files)
  const { files } = made
  const does = (folder: string, ...args: readonly string[]): string => {
    const { exitCode, stdout } = git.run(folder, args)
    expect([args, exitCode]).toEqual([args, 0])
    return stdout.trim()
  }
  const commit = (folder: string, changed: Readonly<Record<string, string>>): string => {
    for (const [path, text] of Object.entries(changed)) files.set(`${folder}/${path}`, text)
    does(folder, 'add', '-A')
    does(folder, 'commit', '-m', `Change ${Object.keys(changed).join(', ')}`)
    return does(folder, 'rev-parse', 'HEAD')
  }
  does('/shop', 'init', '-b', 'main')
  files.set('/shop/.git/info/exclude', '/.claude/worktrees/\n')
  const began = commit('/shop', { 'b.txt': 'b\n' })
  does('/shop', 'switch', '-c', 'shop-1')
  does('/shop', 'worktree', 'add', '-b', branch, tree)
  const record = (change: Partial<Helper> = {}, name = 'S1-BUILD'): void => {
    const created = [{ kind: 'tree', path: tree, commit: began }]
    for (const [path, text] of Object.entries(agentFiles('a7', name, { state: 'reported', created, ...change }))) {
      files.set(path, text)
    }
  }
  record()
  const planned = (change: Partial<PlannedItem> = {}): void => {
    files.set(plan, JSON.stringify({ format: 1, sessions: [], items: [{ ...item, ...change }] }))
  }
  planned()

  /** What was asked of the other modules, in its order. */
  const asked: string[] = []
  const listed: { id: string; status: string }[] = []
  const agent = { list: () => Promise.resolve(listed) }
  const engine = withGit({ ...made, $: { ...made.$, agent } as unknown as EngineInterface }, git)
  const steps: LandingSteps = {
    findOpenLanding: () => {
      asked.push('open')
      return Promise.resolve(goes({ commit: null }))
    },
    changedBeyondSetUp: () => Promise.resolve([]),
    askChecks: async (checks, facts) => {
      asked.push(`checks: ${checks.map(({ name }) => name).join(', ')}`)
      const refusals: Refusal[] = []
      for (const { isPassable, ask } of checks) {
        const reason = await ask(facts)
        if (reason !== null) refusals.push({ reason, instead: null, isPassable })
      }
      return refusals
    },
    mergeInTree: ({ sessionBranch }) => {
      asked.push('merge in the tree')
      does(tree, 'merge', '--no-ff', '--no-edit', sessionBranch)
      return Promise.resolve(goes({}))
    },
    runSteps: () => {
      asked.push('steps')
      return Promise.resolve(goes({ steps: [{ command: 'make', exitCode: 0 }], paths: [] }))
    },
    mergeLast: ({ scope }) => {
      asked.push('last merge')
      does(scope.place.workspace, 'merge', '--no-ff', '--no-edit', branch)
      return Promise.resolve(goes({ commit: does(scope.place.workspace, 'rev-parse', 'HEAD') }))
    },
    endClaims: (_scope, { name, why }) => {
      asked.push(`claims of ${name}, ${why}, behind ${logged({ files }).at(-1) ?? 'nothing'}`)
      return Promise.resolve()
    },
    clearLanded: () => {
      asked.push('clear')
      return Promise.resolve([])
    },
  }
  return {
    ...engine,
    git,
    does,
    commit,
    record,
    planned,
    asked,
    listed,
    steps,
    tips: () => [git.commitOf('shop-1'), git.commitOf(branch)],
    landedLines: () =>
      (files.get(log) ?? '')
        .split('\n')
        .filter((line) => line.includes('"landed"'))
        .map((line) => JSON.parse(line) as Record<string, unknown>),
    itemLanded: () => (JSON.parse(files.get(plan) ?? '') as { items: PlannedItem[] }).items[0]?.landed ?? null,
  }
}
type Shop = ReturnType<typeof shop>

const landAs = (
  { $, steps }: Pick<Shop, '$' | 'steps'>,
  change: Partial<LandingSteps> = {},
  checks: readonly LandingCheck[] = [],
  agent = 'S1-BUILD',
): Promise<Answer> =>
  answerCall(
    $,
    { operations: [land($, checks, { ...steps, ...change })] },
    callOf('land', 'coordinator', { agent }),
    run,
  )

/** A call that ends with 1, its text holding each of these, and that lands and records nothing. */
async function expectNoLanding(
  made: Shop,
  words: readonly string[],
  change: Partial<LandingSteps> = {},
  checks: readonly LandingCheck[] = [],
  agent?: string,
): Promise<void> {
  const before = made.tips()
  const { text, exitCode } = await landAs(made, change, checks, agent)
  for (const word of words) expect(text).toContain(word)
  expect([exitCode, made.tips(), made.landedLines(), made.itemLanded()]).toEqual([1, before, [], null])
}

test('a landing is one commit with two parents, which the log, the item and the answer name', async () => {
  // The writer's branch holds the session's last commit already, or the session has gone on since.
  for (const goesOn of [false, true]) {
    const made = shop()
    const own = made.commit(tree, { 'src/till.ts': 'till\n' })
    const tip = goesOn ? made.commit('/shop', { 'c.txt': 'c\n' }) : made.git.commitOf('shop-1')
    const { text, exitCode } = await landAs(made)
    const commit = made.git.commitOf('shop-1') ?? ''
    const [first, second] = made.does('/shop', 'log', '-1', '--format=%P').split(' ')
    expect([first, second]).toEqual([tip, made.git.commitOf(branch)])
    expect(second === own).toBe(!goesOn)
    expect(made.landedLines()).toMatchObject([
      { agent: 'S1-BUILD', commit, item: 'S1', paths: ['src/till.ts'], steps: [{ command: 'make', exitCode: 0 }] },
    ])
    expect(made.itemLanded()).toBe(commit)
    expect(exitCode).toBe(0)
    expect(text).toContain(commit)
    expect(text).toContain('make: exit code 0')
    expect(made.asked).toEqual([
      'open',
      'checks: ',
      'merge in the tree',
      'steps',
      'checks: carried changes',
      'last merge',
      'claims of S1-BUILD, landed, behind landed',
      'clear',
    ])
  }
})

test('the answer names each path beyond what the item declares, a name that only begins alike among them', async () => {
  const made = shop()
  made.planned({ paths: ['src/a.ts', './docs/'] })
  made.commit(tree, { 'src/a.ts': '', 'src/a.tsx': '', 'docs/deep/page.md': '', 'other.txt': '' })
  const { text, exitCode } = await landAs(made)
  expect(text.split('\n').filter((line) => line.startsWith('- ') && !line.includes('make'))).toEqual([
    '- other.txt',
    '- src/a.tsx',
  ])
  expect(exitCode).toBe(0)
})

test('the answer names only what changed since the report was accepted, as the judgement named the rest', async () => {
  const made = shop()
  made.commit(tree, { 'src/till.ts': '', 'other.txt': '' })
  const at = timeAt(made.git.clock.now + 60_000)
  const judged = (agent: string, verdict: string, time: string) => JSON.stringify({ at: time, kind: 'judged', session: 'shop-1', conversation: me, agent, round: 1, verdict, reason: null })
  made.git.clock.now += 120_000
  made.commit(tree, { 'since.txt': '' })
  const later = timeAt(made.git.clock.now + 60_000)
  made.files.set(log, `${[judged('S1-BUILD', 'accepted', at), judged('S1-BUILD', 'sent-back', later), judged('S2-BUILD', 'accepted', later)].join('\n')}\n`)
  made.state.set('passOnce', 'The person agreed.')
  expect((await landAs(made)).text).toContain(landTexts.undeclared('S1', ['since.txt']))
})

test('a file that the steps alone changed is named as theirs and not once more, and the log holds it', async () => {
  const made = shop()
  made.commit(tree, { 'src/till.ts': 'till\n', 'both.txt': 'by the agent\n' })
  const { text } = await landAs(made, {
    runSteps: () => {
      made.commit(tree, { 'both.txt': 'by both\n', 'made.txt': 'by a step\n' })
      return Promise.resolve(goes({ steps: [], paths: ['both.txt', 'made.txt'], said: ['The planted sentence.'] }))
    },
  })
  expect(text.split('\n').filter((line) => line.startsWith('- '))).toEqual(['- both.txt'])
  expect(made.landedLines()).toMatchObject([{ paths: ['both.txt', 'made.txt', 'src/till.ts'] }])
})

test('an agent without an item lands with none in the line, and a plan that cannot be read stops the landing', async () => {
  const made = shop()
  made.record({ item: 'S9' })
  made.commit(tree, { 'src/till.ts': 'till\n' })
  const { text, exitCode } = await landAs(made)
  expect([exitCode, made.landedLines()[0]?.item, text.includes('does not name')]).toEqual([0, null, false])

  const broken = shop()
  broken.commit(tree, { 'src/till.ts': 'till\n' })
  broken.files.set(plan, '{')
  const before = broken.tips()
  const answer = await landAs(broken)
  expect(answer.text).toContain(plan)
  expect([answer.exitCode, broken.tips(), broken.asked]).toEqual([1, before, []])
})

test('a branch without a commit of its own and a tree with something uncommitted are not landed', async () => {
  const cases: readonly (readonly [boolean, readonly string[], readonly string[]])[] = [
    [false, ['Kasse für alle.ts'], ['- Kasse für alle.ts']],
    [true, ['left.ts'], ['- left.ts']],
    [true, Array.from({ length: 23 }, (_, count) => `left-${String(count)}.ts`), ['- left-19.ts\n- and 3 more\n']],
    [false, [], ['committed nothing beyond']],
  ]
  for (const [hasCommit, uncommitted, words] of cases) {
    const made = shop()
    // The session has gone on, so that a merge would have something to do.
    made.commit('/shop', { 'c.txt': 'c\n' })
    if (hasCommit) made.commit(tree, { 'src/till.ts': 'till\n' })
    await expectNoLanding(made, words, { changedBeyondSetUp: () => Promise.resolve(uncommitted) })
    expect(made.asked).toEqual(['open'])
  }

  // Somebody merged the branch by hand, and git moved the session's branch forward without a commit.
  const made = shop()
  made.commit(tree, { 'src/till.ts': 'till\n' })
  made.does('/shop', 'switch', 'main')
  made.does('/shop', 'branch', '-d', 'shop-1')
  made.does('/shop', 'switch', '-c', 'shop-1', branch)
  await expectNoLanding(made, ['on the Git branch "shop-1" already'])
})

test("a tree that is gone, is no checkout of its own or stands elsewhere is not landed, and the record's branch is named", async () => {
  const cases: readonly (readonly [(made: Shop) => void, readonly string[]])[] = [
    [
      ({ files }) => {
        for (const path of [...files.keys()]) if (path.startsWith(`${tree}/`)) files.delete(path)
      },
      [branch],
    ],
    [({ files }) => files.delete(`${tree}/.git`), [branch]],
    [({ does }) => does(tree, 'switch', '-c', 'feature'), [branch, '"feature"']],
    [({ does }) => does(tree, 'switch', '--detach', branch), [branch, 'no Git branch']],
  ]
  for (const [spoil, words] of cases) {
    const made = shop()
    made.commit(tree, { 'src/till.ts': 'till\n' })
    spoil(made)
    await expectNoLanding(made, words)
    expect(made.asked).toEqual(['open'])
  }
})

test('a name that leads to no agent with a tree lands nothing, and the name in the record is the one written down', async () => {
  const made = shop()
  made.commit(tree, { 'src/till.ts': 'till\n' })
  made.record({ tree: null, branch: null }, 'S2-REVIEW')
  // A record one folder further up, which no name may reach. The made-up disk takes a path as it is written.
  made.files.set(`${data}/shop/agents/../x.json`, made.files.get(recordOf('S1-BUILD')) ?? '')
  for (const [name, words] of [
    ['S7-BUILD', 'No agent of this name'],
    ['../x', 'No agent of this name'],
    ['S2-REVIEW', 'without a tree'],
  ] as const) {
    await expectNoLanding(made, [words], {}, [], name)
  }
  // Of drafts in the work's own folder it says what is done with them instead.
  made.planned({ paths: [`${data}/shop/design/look`] })
  made.record({ tree: null, branch: null }, 'S1-DRAWS')
  await expectNoLanding(made, [landTexts.onlyDrafts('S1-DRAWS', 'S1')], {}, [], 'S1-DRAWS')
  made.planned()
  // As Windows opens the record under other letters.
  made.files.set(recordOf('s1-build'), made.files.get(recordOf('S1-BUILD')) ?? '')
  expect((await landAs(made, {}, [], 's1-build')).exitCode).toBe(0)
  expect(made.landedLines()[0]?.agent).toBe('S1-BUILD')
  expect(made.asked).toContain('claims of S1-BUILD, landed, behind landed')
})

test('an agent that runs, is no writer, or whose record cannot be read, is not landed', async () => {
  const made = shop()
  made.commit(tree, { 'src/till.ts': 'till\n' })
  made.listed.push({ id: 'a7', status: 'running' })
  await expectNoLanding(made, ['S1-BUILD still runs'])
  made.listed.pop()
  made.record({ type: 'orchestra:runner' })
  await expectNoLanding(made, ['S1-BUILD is no writer', '"discard"'])
  made.files.set(recordOf('S1-BUILD'), '{')
  await expectNoLanding(made, [recordOf('S1-BUILD'), 'counts as running'])
  expect(made.asked).toEqual([])
})

/**
 * The agent's tree on top of the branch `shop-0` of an earlier session, which made `earlier.txt`. The agent belongs to that
 * session, or is a successor in the open one, which can have taken the work up without a commit. `merged` says how the open
 * session's branch came to hold the earlier one, if it does.
 */
function onEarlier(merged: 'no' | 'whole' | 'squashed', whose: 'its own' | 'successor' | 'fast successor' = 'its own') {
  const made = shop()
  const { files, does, commit, record } = made
  does('/shop', 'switch', '-c', 'shop-0', 'main')
  const end = commit('/shop', { 'earlier.txt': 'earlier\n' })
  const began = { state: 'reported', session: 'shop-0', created: [{ kind: 'tree', path: tree, commit: end }] } as const
  if (whose === 'its own') record(began)
  else {
    record({ session: 'shop-1', succeeds: 'S0-BUILD' })
    files.set(recordOf('S0-BUILD'), agentFiles('a0', 'S0-BUILD', began)[recordOf('S0-BUILD')] ?? '')
  }
  if (whose === 'successor') {
    commit(tree, { 'first.txt': '' })
    does(tree, 'merge', '--no-ff', '--no-edit', 'shop-0')
  } else does(tree, 'merge', '--ff-only', 'shop-0')
  does('/shop', 'switch', 'shop-1')
  if (merged === 'whole') does('/shop', 'merge', '--no-ff', '--no-edit', 'shop-0')
  if (merged === 'squashed') commit('/shop', { 'earlier.txt': 'earlier\n' })
  const { sessions, ...rest } = JSON.parse(files.get(work) ?? '') as Work
  const earlier = { ...sessions[0], name: 'shop-0', branch: 'shop-0', end: '2026-01-02T03:04:05+00:00' }
  files.set(work, JSON.stringify({ ...rest, sessions: [earlier, ...sessions] }))
  commit(tree, { 'src/till.ts': 'till\n' })
  return made
}

test("work on top of an earlier session's lands only where the session's branch has that one, merged whole or squashed", async () => {
  for (const whose of ['its own', 'successor', 'fast successor'] as const) {
    // GitHub has merged the earlier branch, orchestra has deleted it, and nobody has pulled yet.
    for (const isGone of [false, true]) {
      const made = onEarlier('no', whose)
      const name = isGone ? made.does('/shop', 'rev-parse', 'shop-0') : 'shop-0'
      if (isGone) made.does('/shop', 'branch', '-D', 'shop-0')
      const take = `git cherry-pick --no-merges ${name}..${branch} ^shop-1`
      await expectNoLanding(made, [`"${name}"`, `git merge --no-ff --no-edit ${name}`, take])
      expect(made.asked).toEqual([])
    }
  }
  // The agent settled a conflict with its own session's branch, and holds nothing of the other one.
  const own = shop()
  own.does('/shop', 'switch', '-c', 'shop-0', 'main')
  own.commit('/shop', { 'earlier.txt': 'earlier\n' })
  own.does('/shop', 'switch', 'shop-1')
  own.commit('/shop', { 'c.txt': 'c\n' })
  own.commit(tree, { 'src/till.ts': 'till\n' })
  own.does(tree, 'merge', '--no-ff', '--no-edit', 'shop-1')
  own.files.set(work, onEarlier('no').files.get(work) ?? '')
  // The agent took that work's end in, and the squash holds the end alone: the state it began on is found nowhere.
  const grown = onEarlier('no')
  grown.does('/shop', 'switch', 'shop-0')
  grown.commit('/shop', { 'earlier.txt': 'later\n' })
  grown.does(tree, 'merge', '--no-ff', '--no-edit', 'shop-0')
  grown.does('/shop', 'switch', 'shop-1')
  grown.commit('/shop', { 'earlier.txt': 'later\n' })
  const cases = [
    { made: own, isOldGit: true },
    { made: grown, isOldGit: false },
    { made: onEarlier('whole'), isOldGit: true },
    { made: onEarlier('squashed'), isOldGit: false },
  ]
  for (const { made, isOldGit } of cases) {
    // A git before 2.38 knows no `merge-tree --write-tree`, which the squashed one alone needs.
    const run: EngineInterface['process']['run'] = async (argv, init) => ({
      ...(await made.$.process.run(argv, init)),
      ...(argv.includes('merge-tree') && isOldGit ? { exitCode: 129 } : {}),
    })
    const $ = { ...made.$, process: { ...made.$.process, run } }
    expect((await landAs({ ...made, $ })).exitCode).toBe(0)
    expect(made.landedLines()).toMatchObject([{ paths: ['src/till.ts'] }])
  }
})

/**
 * An agent of the earlier session `shop-0`, which began before that session had a commit and merged its branch in later:
 * by itself, or in a `land` that then failed. With `successor` another one took its work up since. That branch is gone.
 */
function onLater(how: 'by hand' | 'by land' | 'successor', change: (made: Shop) => readonly Readonly<Record<string, unknown>>[]) {
  const made = shop()
  const { files, does, commit, record, tips } = made
  does('/shop', 'switch', '-c', 'shop-0', 'main')
  const lines = change(made)
  commit(tree, { 'src/till.ts': 'till\n' })
  does(tree, 'merge', '--no-ff', '--no-edit', 'shop-0')
  const created = [{ kind: 'tree', path: tree, commit: does('/shop', 'rev-parse', 'shop-1') }]
  const landCommits = how === 'by hand' ? [] : [tips()[1] ?? '']
  const before = { state: 'reported', session: 'shop-0', created, landCommits } as Partial<Helper>
  record(before)
  if (how === 'successor') {
    record({ session: 'shop-1', succeeds: 'S0-BUILD' })
    files.set(recordOf('S0-BUILD'), agentFiles('a0', 'S0-BUILD', before)[recordOf('S0-BUILD')] ?? '')
  }
  does('/shop', 'switch', 'shop-1')
  does('/shop', 'branch', '-D', 'shop-0')
  const about = { at: '2026-01-02T03:04:05+00:00', session: 'shop-0', conversation: me }
  files.set(log, lines.map((line) => `${JSON.stringify({ ...about, ...line })}\n`).join(''))
  return made
}
const landingAt = (commit: string) => ({ kind: 'landed', agent: 'S1-OTHER', commit, item: null, paths: [], steps: [] })

test("work of an earlier session that the agent merged in after its start counts too, where that session's branch is gone", async () => {
  for (const how of ['by hand', 'by land', 'successor'] as const) {
    let [landed, last] = ['', '']
    const made = onLater(how, ({ commit }) => {
      landed = commit('/shop', { 'earlier.txt': 'earlier\n' })
      // The person's own commit, which no line of the log names.
      last = commit('/shop', { 'own.txt': 'own\n' })
      return [landingAt(landed)]
    })
    const { text, exitCode } = await landAs(made)
    const named = how === 'by hand' ? landed : last
    expect([exitCode, text]).toEqual([1, landTexts.onEarlier('S1-BUILD', branch, named, 'shop-1')])
  }
})

test('a landing of an earlier session that was undone there stops nothing', async () => {
  const made = onLater('by hand', ({ commit, files }) => {
    const landed = commit('/shop', { 'earlier.txt': 'earlier\n' })
    files.delete('/shop/earlier.txt')
    return [landingAt(landed), { kind: 'undone', landing: landed, revert: commit('/shop', {}) }]
  })
  expect((await landAs(made)).exitCode).toBe(0)
})

test("what the agent took out of an earlier session's work is not left out behind a squashed merge", async () => {
  for (const isGone of [false, true]) {
    const made = onEarlier('squashed')
    const name = isGone ? made.does('/shop', 'rev-parse', 'shop-0') : 'shop-0'
    if (isGone) made.does('/shop', 'branch', '-D', 'shop-0')
    made.files.delete(`${tree}/earlier.txt`)
    made.commit(tree, {})
    await expectNoLanding(made, ['No question to the person is needed', `git merge --no-ff --no-edit ${name}`])
    made.does('/shop', 'merge', '--no-ff', '--no-edit', name)
    expect((await landAs(made)).exitCode).toBe(0)
    expect(made.files.has('/shop/earlier.txt')).toBe(false)
  }
  // Another agent changed the file after this one had begun, so what the squash holds is the end of that work alone.
  const later = onEarlier('no')
  later.does('/shop', 'switch', 'shop-0')
  later.commit('/shop', { 'earlier.txt': 'later\n' })
  later.does('/shop', 'switch', 'shop-1')
  later.commit('/shop', { 'earlier.txt': 'later\n' })
  await expectNoLanding(later, ['No question to the person is needed', 'git merge --no-ff --no-edit shop-0'])
})

test('behind a squashed merge a file counts only where the agent changed it, whatever the person has in the others', async () => {
  /** Lands beside an unsaved edit of the person's in the earlier session's file, which a rule of theirs denies too. */
  const landBeside = (made: Shop) => {
    made.files.set('/shop/earlier.txt', 'unsaved\n')
    const check = ({ input }: { readonly input: { readonly file_path: string } }) =>
      Promise.resolve({ decision: input.file_path === '/shop/earlier.txt' ? 'deny' : 'allow' })
    const $ = { ...made.$, tool: { ...made.$.tool, check } } as unknown as EngineInterface
    return landAs({ ...made, $ }, {}, makeRegistry($).landingChecks)
  }
  const beside = onEarlier('squashed')
  beside.files.delete(`${tree}/b.txt`)
  beside.commit(tree, {})
  expect((await landBeside(beside)).exitCode).toBe(0)
  expect(beside.landedLines()).toMatchObject([{ paths: ['b.txt', 'src/till.ts'] }])
  expect(beside.files.get('/shop/earlier.txt')).toBe('unsaved\n')

  // The agent changed that work, and git joins it rightly only once it knows that the session's branch holds it.
  const same = onEarlier('squashed')
  same.commit(tree, { 'earlier.txt': 'in other words\n' })
  same.does('/shop', 'merge', '--no-ff', '--no-edit', 'shop-0')
  const { text, exitCode } = await landBeside(same)
  expect([exitCode, text]).toEqual([1, expect.stringContaining('earlier.txt')])
  expect(same.asked).toEqual(['open', 'checks: denied paths, carried changes, whether anybody read this work, whether something in it that matters is still open'])
})

test("in a linked worktree the landing goes to that checkout's branch, and the main checkout stays", async () => {
  const made = shop()
  made.commit(tree, { 'src/till.ts': 'till\n' })
  made.does('/shop', 'switch', 'main')
  made.does('/shop', 'worktree', 'add', '/linked', 'shop-1')
  // The folder's file bears the folder's own key.
  made.files.set(held.replace(await keyOf('/shop'), await keyOf('/linked')), made.files.get(held) ?? '')
  made.files.set(work, (made.files.get(work) ?? '').replace('"workspace":"/shop"', '"workspace":"/linked"'))
  const main = made.git.commitOf('main')
  const $ = { ...made.$, session: { ...made.$.session, root: () => Promise.resolve('/linked') } }
  expect((await landAs({ ...made, $ })).exitCode).toBe(0)
  expect([
    made.git.commitOf('main'),
    made.files.has('/linked/src/till.ts'),
    made.files.has('/shop/src/till.ts'),
  ]).toEqual([main, true, false])
})

test('what changes while a step runs stops the landing before the last merge', async () => {
  const cases: readonly (readonly [(made: Shop) => void, string])[] = [
    [({ files }) => files.set(held, JSON.stringify({ conversation: 'other', title: null, work: 'shop' })), 'taken'],
    [({ does }) => does('/shop', 'switch', 'main'), '"main"'],
    [({ commit }) => commit('/shop', { 'c.txt': 'c\n' }), 'got another commit'],
    // Started just as the hold began, so that Claude Code listed it as ended still.
    [({ listed }) => listed.push({ id: 'a7', status: 'running' }), 'S1-BUILD still runs'],
  ]
  for (const [meanwhile, word] of cases) {
    const made = shop()
    made.commit(tree, { 'src/till.ts': 'till\n' })
    let tips = made.tips()
    const { text, exitCode } = await landAs(made, {
      runSteps: () => {
        meanwhile(made)
        tips = made.tips()
        return Promise.resolve(goes({ steps: [], paths: [] }))
      },
    })
    expect(text).toContain(word)
    expect([exitCode, made.tips(), made.landedLines()]).toEqual([1, tips, []])
    expect(made.asked).not.toContain('last merge')
    if (word !== 'got another commit') continue
    expect((await landAs(made)).exitCode).toBe(0)
    expect(made.does('/shop', 'log', '-1', '--format=%P').split(' ')[0]).toBe(tips[0])
  }
})

const planted = (reason: string, isPassable: boolean): LandingCheck => ({
  name: reason,
  isPassable,
  ask: () => Promise.resolve(reason),
})

test("a check refuses before anything is merged, and the one on the person's changes once more behind the steps", async () => {
  const made = shop()
  made.commit(tree, { 'src/till.ts': 'till\n' })
  await expectNoLanding(made, ['One.'], {}, [planted('One.', false)])
  expect(made.asked).toEqual(['open', 'checks: One.'])
  await expectNoLanding(made, ['It meets made.txt.'], {
    runSteps: () => Promise.resolve(goes({ steps: [], paths: ['made.txt'] })),
    askChecks: async (checks, facts, notes) => {
      const [path] = facts.stepPaths
      const refusals = await made.steps.askChecks(checks, facts, notes)
      return path === undefined ? refusals : [{ reason: `It meets ${path}.`, instead: null, isPassable: false }]
    },
  })
  expect(made.asked.at(-1)).toBe('checks: carried changes')

  // Without a step a hook of the merge in the tree can have taken minutes all the same.
  const moved = shop()
  moved.commit(tree, { 'src/till.ts': 'till\n' })
  moved.commit('/shop', { 'c.txt': 'c\n' })
  await landAs(moved, { runSteps: () => Promise.resolve(goes({ steps: [], paths: [] })) })
  expect(moved.asked).toContain('checks: carried changes')
})

test('one "override" passes what may be passed for the whole landing, and no other refusal', async () => {
  const made = shop()
  made.commit(tree, { 'src/till.ts': 'till\n' })
  const passable = planted('Three.', true)
  made.state.set('passOnce', 'The person agreed.')
  await expectNoLanding(made, ['One.'], {}, [planted('One.', false), passable])
  await expectNoLanding(made, ['Three.', 'override'], {}, [passable])
  made.state.set('passOnce', 'The person agreed.')
  expect((await landAs(made, {}, [passable])).exitCode).toBe(0)
  expect(logged(made).filter((kind) => kind === 'overridden' || kind === 'landed')).toEqual(['overridden', 'landed'])
})

test('work of which all was left out while it was built is not merged, unless the person agrees', async () => {
  const made = shop()
  made.commit(tree, { 'src/till.ts': 'till\n' })
  const requirement = { id: 'REQ-1', statement: 'It adds up.', source: 'sentence 1', proof: 'A test', kind: 'test', dropped: { ruling: 1 } }
  const items = [{ ...item, requirements: ['REQ-1'] }]
  made.files.set(plan, JSON.stringify({ format: 1, sessions: [], requirements: [requirement], items }))
  await expectNoLanding(made, [coveredTexts.unwanted('S1', 'S1-BUILD'), 'override'])
  made.state.set('passOnce', 'The person agreed.')
  expect((await landAs(made)).exitCode).toBe(0)
})

test('a phase that stops ends the landing there with its text', async () => {
  const phases = ['findOpenLanding', 'mergeInTree', 'runSteps', 'mergeLast'] as const
  const before = [
    [],
    ['open', 'checks: '],
    ['open', 'checks: ', 'merge in the tree'],
    ['open', 'checks: ', 'merge in the tree', 'steps', 'checks: carried changes'],
  ]
  for (const [index, phase] of phases.entries()) {
    const made = shop()
    made.commit(tree, { 'src/till.ts': 'till\n' })
    await expectNoLanding(made, ['The planted end.'], { [phase]: () => Promise.resolve(stopped('The planted end.')) })
    expect(made.asked).toEqual(before[index])
    // By this line a message to the agent about it is told from one for a further round of small things.
    expect([phase, logged(made)]).toEqual([phase, phase === 'findOpenLanding' ? [] : ['notLanded']])
  }
  const dirty = shop()
  dirty.commit(tree, { 'src/till.ts': 'till\n' })
  await expectNoLanding(dirty, ['src/more.ts'], { changedBeyondSetUp: () => Promise.resolve(['src/more.ts']) })
  expect(logged(dirty)).toEqual(['notLanded'])
})

test('a landing that was cut short gets what is missing, once, and says that its steps are not known', async () => {
  const line = (commit: string, agent = 'S1-BUILD') => ({
    at: '2026-01-02T03:04:05+00:00',
    kind: 'landed',
    session: 'shop-1',
    conversation: me,
    ...{ agent, commit, item: 'S1', paths: ['src/till.ts'], steps: [] },
  })
  const cases = [
    { hasLine: false, hasItem: false, isUnknown: true },
    { hasLine: true, hasItem: false, isUnknown: false },
    { hasLine: true, hasItem: true, isUnknown: false },
  ]
  for (const { hasLine, hasItem, isUnknown } of cases) {
    const made = shop()
    made.commit(tree, { 'src/till.ts': 'till\n' })
    made.does('/shop', 'merge', '--no-ff', '--no-edit', branch)
    const commit = made.git.commitOf('shop-1') ?? ''
    // Without its line the landing was found by the branch, and with it the branch has gone.
    if (hasLine) {
      made.does('/shop', 'worktree', 'remove', tree)
      made.does('/shop', 'branch', '-d', branch)
      made.files.set(log, `${JSON.stringify(line(commit))}\n`)
    }
    if (hasItem) made.planned({ landed: commit })
    const { text, exitCode } = await landAs(made, { findOpenLanding: () => Promise.resolve(goes({ commit })) })
    expect(exitCode).toBe(0)
    expect(text).toContain(commit)
    expect(text.includes('was not kept')).toBe(isUnknown)
    expect(made.landedLines()).toMatchObject([{ commit, paths: ['src/till.ts'], steps: [] }])
    expect(made.itemLanded()).toBe(commit)
    expect(made.asked).toEqual(['claims of S1-BUILD, landed, behind landed', 'clear'])
    expect(made.git.commitOf('shop-1')).toBe(commit)
  }

  // A later agent has landed the same item since, and the item goes on naming that landing.
  const made = shop()
  made.commit(tree, { 'src/till.ts': 'till\n' })
  made.does('/shop', 'merge', '--no-ff', '--no-edit', branch)
  const commit = made.git.commitOf('shop-1') ?? ''
  made.files.set(log, `${JSON.stringify(line(commit))}\n${JSON.stringify(line('later', 'S1-BUILD-2'))}\n`)
  made.planned({ landed: 'later' })
  await landAs(made, { findOpenLanding: () => Promise.resolve(goes({ commit })) })
  expect(made.itemLanded()).toBe('later')
})

test('a landing that cannot be recorded is named with the file, and without its line the branch stays', async () => {
  for (const [path, isCleared] of [
    [log, false],
    [plan, true],
  ] as const) {
    const made = shop()
    made.commit(tree, { 'src/till.ts': 'till\n' })
    made.holdFile(path, 'EPERM', 1000)
    const { text, exitCode } = await landAs(made)
    const commit = made.git.commitOf('shop-1') ?? ''
    expect(exitCode).toBe(1)
    expect(text).toContain(commit)
    expect(text).toContain(path)
    expect(made.asked.includes('clear')).toBe(isCleared)
    // The same call, once the file is free.
    made.holdFile(path, 'EPERM', 0)
    const again = await landAs(made, { findOpenLanding: () => Promise.resolve(goes({ commit })) })
    expect([again.exitCode, made.landedLines().length, made.itemLanded()]).toEqual([0, 1, commit])
  }
})

test('a fault behind the last merge names the landing and the same call, and no merge to make by hand', async () => {
  const breaks = () => Promise.reject(new Error('planted'))
  for (const change of [{ endClaims: breaks }, { clearLanded: breaks }]) {
    const made = shop()
    made.commit(tree, { 'src/till.ts': 'till\n' })
    const { text, exitCode } = await landAs(made, change)
    const commit = made.git.commitOf('shop-1') ?? ''
    expect([exitCode, text]).toEqual([1, expect.stringContaining(commit)])
    expect(text).toContain('Make the same call again')
    expect(text).not.toContain('git merge')
    // The look itself, by what this module hands it of the branch.
    const look: LandingSteps['findOpenLanding'] = (landing, stand) => findOpenLanding(made.$, landing, stand)
    const again = await landAs(made, { findOpenLanding: look })
    expect([again.exitCode, made.git.commitOf('shop-1'), made.landedLines().length]).toEqual([0, commit, 1])
  }
})

/** A message that would start the ended S1-BUILD again, through the registry's own holds, and whether it went out. */
async function send({ $ }: Pick<Shop, '$'>) {
  const e = {
    tool_use_id: 'u2',
    prompt: 'Blue.',
    description: 'build of S1',
    subagentType: 'orchestra:writer',
    provider: { plugin: 'orchestra@inline', tier: 'user' },
    parentModel: 'claude-opus-5-5',
    background: true,
    fork: false,
    resume: { agentId: 'a7' },
  } as AgentSpawnInput
  let isOut = false
  const goOn = (): Promise<AgentSpawnResult> => {
    isOut = true
    return Promise.resolve({ model: 'claude-opus-5-5', agentId: 'a7' })
  }
  const { deny = null } = await answerSpawn($, e, { ...run, goOn }, makeRegistry($).dispatchHolds, startSteps($))
  return { deny, isOut }
}

test('while a landing runs a message starts its agent not, and once it has ended, however it did, it goes out', async () => {
  const ends: readonly {
    readonly runSteps?: () => ReturnType<LandingSteps['runSteps']>
    readonly checks?: readonly LandingCheck[]
    readonly exitCode: number
  }[] = [
    { exitCode: 0 },
    { runSteps: () => Promise.resolve(stopped('The planted end.')), exitCode: 1 },
    { runSteps: () => Promise.reject(new Error('planted')), exitCode: 1 },
    // Passed by `override`, behind which the landing goes on.
    { checks: [planted('One.', true)], exitCode: 0 },
  ]
  for (const { runSteps, checks = [], exitCode } of ends) {
    const made = shop()
    made.commit(tree, { 'src/till.ts': 'till\n' })
    if (checks.length > 0) made.state.set('passOnce', 'The person agreed.')
    const during: unknown[] = []
    const { exitCode: code } = await landAs(
      made,
      {
        runSteps: async (landing) => {
          during.push(await send(made))
          // The person's stop cannot be read at this moment, so that asking for it breaks.
          const read = made.files.get(work) ?? ''
          made.files.set(work, '{')
          during.push(await send(made))
          made.files.set(work, read)
          return runSteps === undefined ? made.steps.runSteps(landing) : runSteps()
        },
      },
      checks,
    )
    const isHeld = { deny: landTexts.held('S1-BUILD'), isOut: false }
    expect(during).toEqual([isHeld, isHeld])
    expect(shownIn(made)).toContain(landTexts.heldForPerson('S1-BUILD'))
    expect(code).toBe(exitCode)
    expect(await send(made)).toEqual({ deny: null, isOut: true })
  }
})

test('a landing holds its agent back before it asks whether the agent runs', async () => {
  const made = shop()
  made.commit(tree, { 'src/till.ts': 'till\n' })
  const scope = await makeScope(made.$, run)
  const asked: ReturnType<ReturnType<typeof landHold>['ask']>[] = []
  const list = () => {
    asked.push(landHold(made.$).ask(scope, 'S1-BUILD'))
    return Promise.resolve([])
  }
  await landAs({ ...made, $: { ...made.$, agent: { list } } as unknown as EngineInterface })
  expect(await asked[0]).toMatchObject({ sentence: landTexts.held('S1-BUILD') })
})

test("where git's answer is longer than what comes back, nothing lands", async () => {
  const made = shop()
  made.commit(tree, { 'src/till.ts': 'till\n' })
  const run: EngineInterface['process']['run'] = async (argv, init) => ({
    ...(await made.$.process.run(argv, init)),
    ...(argv.includes('diff') ? { isStdoutTruncated: true } : {}),
  })
  const $ = { ...made.$, process: { ...made.$.process, run } }
  await expectNoLanding({ ...made, $ }, ['did not finish'])
  expect(made.asked).toEqual([])
})

test('the checks see every path the landing would change and the commits of the agent alone', async () => {
  /** What the checks are given once `work` has been done in the tree. */
  const factsAfter = async (work: (made: Shop) => readonly string[]) => {
    const made = shop()
    const commits = work(made)
    const seen: LandingFacts[] = []
    const check: LandingCheck = {
      name: 'planted',
      isPassable: false,
      ask: (facts) => {
        seen.push(facts)
        return Promise.resolve('The planted reason.')
      },
    }
    await landAs(made, {}, [check])
    expect(seen[0]?.commits).toEqual(commits)
    return { paths: seen[0]?.paths, stepPaths: seen[0]?.stepPaths }
  }

  // A file that was moved counts with both names, and a name git would quote is the name itself.
  expect(
    await factsAfter(({ files, commit }) => {
      files.delete(`${tree}/b.txt`)
      return [commit(tree, { 'Kasse für\nalle.txt': 'b\n' })]
    }),
  ).toEqual({ paths: ['Kasse für\nalle.txt', 'b.txt'], stepPaths: [] })

  // What came from the session's branch is not the agent's, what came from an earlier agent's is, and a change that was
  // taken back is none.
  expect(
    await factsAfter(({ commit, does }) => {
      does('/shop', 'worktree', 'add', '-b', 'earlier', '/trees/earlier')
      const earlier = commit('/trees/earlier', { 'earlier.txt': '' })
      commit('/shop', { 'session.txt': '' })
      const first = commit(tree, { 'b.txt': 'changed\n' })
      const back = commit(tree, { 'b.txt': 'b\n' })
      does(tree, 'merge', '--no-ff', '--no-edit', 'shop-1')
      const merged = does(tree, 'rev-parse', 'HEAD')
      does(tree, 'merge', '--no-ff', '--no-edit', 'earlier')
      return [does(tree, 'rev-parse', 'HEAD'), merged, earlier, back, first]
    }),
  ).toEqual({ paths: ['earlier.txt'], stepPaths: [] })

  // An earlier call of `land` merged in the tree and committed what its steps changed, one of them a file of the agent's.
  expect(
    await factsAfter(({ commit, does, record }) => {
      const own = commit(tree, { 'src/till.ts': 'till\n' })
      commit('/shop', { 'session.txt': '' })
      does(tree, 'merge', '--no-ff', '--no-edit', 'shop-1')
      const merged = does(tree, 'rev-parse', 'HEAD')
      record({ landCommits: [merged, commit(tree, { 'made.txt': '', 'src/till.ts': 'till, made\n' })] })
      return [own]
    }),
  ).toEqual({ paths: ['src/till.ts'], stepPaths: ['made.txt', 'src/till.ts'] })
})

test("work that came in with another agent's landing gets no line, and that landing is named", async () => {
  const made = shop()
  made.commit(tree, { 'src/till.ts': 'till\n' })
  made.does('/shop', 'worktree', 'add', '-b', 'successor', '/trees/successor', branch)
  made.commit('/trees/successor', { 'more.txt': '' })
  made.does('/shop', 'merge', '--no-ff', '--no-edit', 'successor')
  const commit = made.git.commitOf('shop-1') ?? ''
  const { text, exitCode } = await landAs(made, { findOpenLanding: () => Promise.resolve(goes({ commit })) })
  expect([exitCode, made.landedLines()]).toEqual([0, []])
  expect(text).toContain(commit)
  expect(text).toContain('another agent')
  expect(text).not.toContain('was not kept')
})

test('what the look for an open landing says stands in the answer, however the call ends', async () => {
  const says: Partial<LandingSteps> = {
    findOpenLanding: () => Promise.resolve({ kind: 'goes', said: ['Your edit is kept.'], commit: null }),
  }
  const ends: readonly Partial<LandingSteps>[] = [
    { changedBeyondSetUp: () => Promise.resolve(['left.ts']) },
    { askChecks: () => Promise.resolve([{ reason: 'No.', instead: null, isPassable: false }]) },
    { runSteps: () => Promise.reject(new Error('planted')) },
    {},
  ]
  for (const [index, end] of ends.entries()) {
    const made = shop()
    made.commit(tree, { 'src/till.ts': 'till\n' })
    const { text, exitCode } = await landAs(made, { ...says, ...end })
    expect([exitCode, text.split('Your edit is kept.').length]).toEqual([index === ends.length - 1 ? 0 : 1, 2])
  }
})

test('through the real modules the work lands, what the set-up left stays out, and a check that broke is named', async () => {
  const made = shop()
  const own = made.commit(tree, { 'src/till.ts': 'till\n' })
  // The set-up made one file and changed a tracked one, which another landing changed too.
  made.files.set(`${tree}/made-by-set-up.txt`, 'set up\n')
  made.files.set(`${tree}/b.txt`, 'set up\n')
  const files = [
    { path: 'made-by-set-up.txt', isNew: true, size: 7, mtimeMs: 0 },
    { path: 'b.txt', isNew: false, size: 7, mtimeMs: 0 },
  ]
  const setUp = '/home/ada/.cache/orchestra/shop/shop-1/scratch/agent-a7/set-up.json'
  made.files.set(setUp, JSON.stringify({ files }))
  const tip = made.commit('/shop', { 'b.txt': 'landed\n' })
  const tool = { ...made.$.tool, check: () => Promise.reject(new Error('planted')) }
  const scope = await makeScope(made.$, run)
  const named: (string | null)[] = []
  const merging: EngineInterface['process']['run'] = async (argv, init) => {
    if (argv.includes('merge') && init?.cwd === '/shop') {
      // As the last merge stands until git commits it, while another agent ends.
      made.files.set('/shop/src/till.ts', 'till\n')
      named.push(await nameChanges(made.$, scope, 'a8'))
      made.files.delete('/shop/src/till.ts')
    }
    return made.$.process.run(argv, init)
  }
  const $ = { ...made.$, tool, process: { ...made.$.process, run: merging } } as unknown as EngineInterface
  for (const [path, text] of Object.entries(agentFiles('a8', 'S2-BUILD'))) made.files.set(path, text)
  await noteListing($, scope, 'a8')
  const { landingChecks } = makeRegistry($)
  const answer = await answerCall(
    $,
    { operations: [land($, landingChecks)] },
    callOf('land', 'coordinator', { agent: 'S1-BUILD' }),
    run,
  )
  const commit = made.git.commitOf('shop-1') ?? ''
  expect([answer.exitCode, answer.text]).toEqual([0, expect.stringContaining(commit)])
  expect(answer.text).toContain('The check "denied paths" broke and was skipped.')
  // What the landing itself changed is no change made outside orchestra.
  expect(named).toEqual([null])
  expect(made.landedLines()).toMatchObject([{ commit, paths: ['src/till.ts'], steps: [] }])
  const [first, second = ''] = made.does('/shop', 'log', '-1', '--format=%P').split(' ')
  // The session's branch was merged in the tree first.
  expect([first, made.does('/shop', 'log', '-1', '--format=%P', second)]).toEqual([tip, `${own} ${tip}`])
  expect(['src/till.ts', 'b.txt', 'made-by-set-up.txt'].map((path) => made.files.get(`/shop/${path}`))).toEqual([
    'till\n',
    'landed\n',
    undefined,
  ])
})
