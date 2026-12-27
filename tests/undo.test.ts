// The operation `undo`: which landing it takes, what it writes down, and where it asks. What a revert that fails leaves
// stands in tests/revert.test.ts.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { PlannedItem, Session } from '../mod/core/records.ts'
import type { Answer, Caller, JsonObject, UndoPart } from '../mod/core/types.ts'
import { findSteps } from '../mod/core/due.ts'
import { answerCommand } from '../mod/events/command.ts'
import { readDue } from '../mod/events/due.ts'
import { findLiveSession } from '../mod/io/holder.ts'
import { answerCall } from '../mod/ops/do.ts'
import { roundsHold } from '../mod/ops/fix-rounds.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { itemPart } from '../mod/ops/undo-parts.ts'
import { undo } from '../mod/ops/undo.ts'
import { coveredTexts } from '../mod/text/covered.ts'
import { undoTexts } from '../mod/text/undo.ts'
import { workTexts } from '../mod/text/work.ts'
import { agentFiles, callOf, cutAt, data, faultsIn, held, inProject, makeCaller, me, run, worked } from './caller.ts'
import { reviewed } from './reviewed.ts'

const plan = `${data}/shop/plan.json`
const log = `${data}/shop/log/0001.jsonl`

type Files = Readonly<Record<string, string | null>>

/** The folder /shop on the session's branch, in which work of agents lands. `change` is of the session's record. */
function shop(change: Partial<Session> = {}, answers: readonly string[] = []) {
  const given = worked(me, cutAt('0a1b2c3', change))
  const files = { ...given.files, '/shop/a.txt': '1\n2\n3\n', '/shop/b.txt': 'b\n' }
  const engine = inProject(makeCaller({ ...given, files, answers }))
  const { made } = engine
  const git = (...args: string[]): string => {
    const { exitCode, stdout } = made.run('/shop', args)
    expect([args, exitCode]).toEqual([args, 0])
    return stdout.trim()
  }
  git('switch', '-c', 'shop-1')
  const tip = (): string => git('rev-parse', 'HEAD')
  const work = `${data}/shop/work.json`
  engine.files.set(work, (engine.files.get(work) ?? '').replace('0a1b2c3', tip()))
  const commit = (changes: Files, message = 'Work'): string => {
    for (const [path, text] of Object.entries(changes)) {
      if (text === null) engine.files.delete(`/shop/${path}`)
      else engine.files.set(`/shop/${path}`, text)
    }
    git('add', '-A')
    git('commit', '-m', message)
    return tip()
  }
  const items = (): readonly PlannedItem[] =>
    (JSON.parse(engine.files.get(plan) ?? '{"items":[]}') as { items: PlannedItem[] }).items
  const lines = (kind: string): readonly JsonObject[] =>
    (engine.files.get(log) ?? '')
      .split('\n')
      .filter((line) => line.includes(`"kind":"${kind}"`))
      .map((line) => JSON.parse(line) as JsonObject)
  let count = 0
  /** Lands the work of an agent as `land` does. Without a line it is one that a kill cut off behind its merge. */
  const land = (agent: string, changes: Files, { item = null as string | null, hasLine = true } = {}): string => {
    count += 1
    const branch = `worktree-agent-a${String(count)}`
    for (const [path, text] of Object.entries(agentFiles(`a${String(count)}`, agent, { state: 'reported' })))
      engine.files.set(path, text)
    git('switch', '-c', branch)
    commit(changes)
    git('switch', 'shop-1')
    git('merge', '--no-ff', '--no-edit', branch)
    const landing = tip()
    if (!hasLine) return landing
    const about = { at: '2026-01-02T03:04:05+00:00', session: 'shop-1', conversation: me }
    const line = { ...about, kind: 'landed', agent, commit: landing, item, paths: Object.keys(changes), steps: [] }
    engine.files.set(log, `${engine.files.get(log) ?? ''}${JSON.stringify(line)}\n`)
    if (item !== null) {
      const others = items().filter(({ id }) => id !== item)
      const own = { id: item, title: 'The till', paths: [], requirements: [], premises: [], landed: landing }
      engine.files.set(plan, JSON.stringify({ format: 1, sessions: [], items: [...others, own] }))
    }
    return landing
  }
  /** Commits a change of the coordinator's own for S1. `record` writes its line, as `land` does. */
  const own = (changes: Files, message: string): { readonly id: string; readonly record: (session?: string) => void } => {
    const id = commit(changes, message)
    const record = (session = 'shop-1'): void => {
      const about = { at: '2026-01-02T03:04:05+00:00', session, conversation: me }
      const line = { ...about, kind: 'landed', agent: null, commit: id, item: 'S1', paths: Object.keys(changes), steps: [] }
      engine.files.set(log, `${engine.files.get(log) ?? ''}${JSON.stringify(line)}\n`)
    }
    return { id, record }
  }
  const call = ($: EngineInterface, landing?: string, caller: Caller = 'coordinator'): Promise<Answer> =>
    answerCall($, makeRegistry($), callOf('undo', caller, landing === undefined ? {} : { landing }), run)
  /** All that an undo may change, so that one which changes nothing leaves it equal. */
  const state = () => ({
    tip: tip(),
    files: [...engine.files].filter(([path]) => path.startsWith('/shop/')).sort(),
    log: engine.files.get(log),
    plan: engine.files.get(plan),
  })
  return {
    ...engine,
    conversation: engine.state,
    git,
    tip,
    commit,
    land,
    own,
    lines,
    state,
    undo: (landing?: string, caller?: Caller) => call(engine.$, landing, caller),
    landedOf: (id: string) => items().find((one) => one.id === id)?.landed,
    texts: () => ['a.txt', 'b.txt', 'new.txt'].map((path) => engine.files.get(`/shop/${path}`)),
  }
}

test('the last landing goes and its item opens, the undo of the undo gives both back, and so on', async () => {
  const { undo, land, landedOf, lines, tip, state, texts, files } = shop()
  const first = land('S1-BUILD', { 'a.txt': 'till\n' }, { item: 'S1' })
  const second = land('S2-BUILD', { 'new.txt': 'new\n' }, { item: 'S2' })
  files.set('/shop/b.txt', 'unsaved\n')

  const undone = await undo()
  const revert = tip()
  expect(undone.exitCode).toBe(0)
  for (const words of [second, revert, 'S2-BUILD', 'S2 is open again', 'The log of the work holds']) {
    expect(undone.text).toContain(words)
  }
  expect(texts()).toEqual(['till\n', 'unsaved\n', undefined])
  expect([landedOf('S1'), landedOf('S2')]).toEqual([first, undefined])
  expect(lines('undone')).toMatchObject([{ landing: second, revert, session: 'shop-1', conversation: me }])

  // It does not go on to the landing before.
  const before = state()
  const again = await undo()
  expect(again).toEqual({ exitCode: 0, text: expect.stringMatching(/^The last landing.* is taken back already/) })
  expect(again.text).toContain(`undo landing=${revert}`)
  expect(state()).toEqual(before)

  // What goes wrong on the way back never reads as if the work stood in the project.
  files.set('/shop/new.txt', 'mine\n')
  const inTheWay = await undo(revert)
  expect(inTheWay.exitCode).toBe(1)
  expect(inTheWay.text).toContain(`S2-BUILD was not brought back. Its undo, the Git commit ${revert}, still stands.`)
  // The text is for Claude, so a person who typed the command learns that Claude can do what it says.
  const typed = await undo(revert, 'person')
  expect(typed.text).toBe(`${inTheWay.text}\n\nYou can tell Claude to put this right and then to bring the work back.`)
  files.delete('/shop/new.txt')

  const back = await undo(revert)
  const reapplied = tip()
  expect(back).toEqual({ exitCode: 0, text: expect.stringContaining(`landed as ${second}, is back`) })
  expect([texts()[2], landedOf('S2')]).toEqual(['new\n', second])
  expect(lines('undone')).toMatchObject([{}, { landing: revert, revert: reapplied }])
  expect((await undo(revert)).text).toMatch(
    new RegExp(`S2-BUILD was brought back already, by the Git commit ${reapplied}`),
  )

  // The commit that brought it back can go too, and so can the landing, which stands again.
  const once = await undo(reapplied)
  expect(once.text).toContain('S2 is open again')
  // It is named by its own commit, and not by the one that brought it back.
  expect(once.text).toContain(`The work of S2-BUILD, landed as ${second}, was taken back`)
  expect([texts()[2], landedOf('S2')]).toEqual([undefined, undefined])
  expect((await undo(tip())).exitCode).toBe(0)
  expect((await undo()).text).toContain('S2 is open again')
  expect(texts()[2]).toBe(undefined)
})

test('an undo opens again what the landing closed, and what a reading of the landed commits had closed before it', async () => {
  const { undo, land, own, git, files } = shop()
  const ledger = `${data}/shop/ledger/0001.jsonl`
  const at = '2026-01-02T03:04:05+00:00'
  const finding = (id: string, evidence: string): string =>
    [
      { id, at, event: 'open', kind: 'finding', text: `Finding ${id}.`, holder: 'coordinator', class: 'minor' },
      { id, at, event: 'close', how: 'fixed', evidence },
    ]
      .map((line) => `${JSON.stringify(line)}\n`)
      .join('')
  const before = own({ 'b.txt': 'own\n' }, 'Own')
  before.record()
  const landing = land('S1-BUILD', { 'a.txt': 'till\n' }, { item: 'S1' })
  const read = git('rev-parse', `${landing}^2`)
  files.set(ledger, [finding('L-1', landing), finding('L-2', read), finding('L-3', read.slice(0, 7)), finding('L-4', before.id)].join(''))
  const opened = (): readonly string[] =>
    (files.get(ledger) ?? '')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { event: string; text?: string })
      .slice(8)
      .map(({ text = '' }) => text)
  expect((await undo()).exitCode).toBe(0)
  expect([...opened()].sort()).toEqual(['L-1', 'L-2', 'L-3'].map((id) => `${workTexts.openAgain(id)}Finding ${id}.`))
})

test('an item whose work was taken back behind its last round of fixes is called ready and gets its order, and a fix of it still asks', async () => {
  const made = await reviewed({ files: { '/shop/.claude/orchestra/config.json': '{"reviewFixRounds":1}' } })
  const { $, scope } = made
  const canBuild = async (): Promise<readonly unknown[]> => {
    const live = await findLiveSession($, scope)
    if (live === null) throw new Error('no live session')
    const { ready } = findSteps({ ...(await readDue($, scope, live)), isWeekHeld: false })
    const written = await made.call('brief', { item: 'S1', job: 'build' })
    return [ready.some(({ item }) => item === 'S1'), written.exitCode, await roundsHold($).ask(scope, 'S1-BUILD')]
  }
  await made.read(['R1'], await made.change('src/S1.ts'))
  await made.find('L-1', 'R1')
  await made.readAgain('R1', await made.change('src/S1.ts', 'S1', 'mended\n'), ['L-1'], 'open')
  made.give('L-1', { item: 'S1' })
  expect((await canBuild()).slice(0, 2)).toEqual([false, 1])

  expect((await made.call('undo')).exitCode).toBe(0)
  expect(await canBuild()).toEqual([true, 0, null])
  expect((await made.call('brief', { item: 'S1', job: 'fix', findings: ['L-1'] })).text).toContain(coveredTexts.mended('S1'))
  // Once it is built, a message to its writer is the next fix, and so is whoever takes the work up. Behind an undo the
  // session's branch still holds the writer's commits, so the message mends them as before.
  await made.build('S1-BUILD')
  await made.find('L-9', 'R1')
  const asks = async (): Promise<unknown> => (await roundsHold($).ask(scope, 'S1-BUILD'))?.trigger
  expect(await asks()).toBe('rounds')
  expect((await made.call('brief', { item: 'S1', job: 'build', after: 'S1-BUILD' })).text).toContain(coveredTexts.mended('S1'))
  made.git('/shop', 'merge', '--no-ff', '--no-edit', 'worktree-agent-a2')
  expect(await asks()).toBe('rounds')
})

test('a landing is named by its commit, its first digits or its agent, whose last one counts', async () => {
  const cases: readonly (readonly [(landings: readonly string[]) => string, number])[] = [
    [([first = '']) => first, 0],
    [([first = '']) => first.slice(0, 7), 0],
    [() => 'S1-BUILD', 1],
    [() => 'S2-BUILD', 2],
  ]
  for (const [word, index] of cases) {
    const { undo, land, lines } = shop()
    const landings = [
      land('S1-BUILD', { 'a.txt': 'till\n' }, { item: 'S1' }),
      land('S1-BUILD', { 'b.txt': 'till\n' }),
      land('S2-BUILD', { 'new.txt': 'new\n' }),
    ]
    expect((await undo(word(landings))).exitCode).toBe(0)
    expect(lines('undone')).toMatchObject([{ landing: landings[index] }])
  }
})

test('what names no landing, and a landing that was cut off, end with 1 and change nothing', async () => {
  const landed = shop()
  landed.land('S1-BUILD', { 'a.txt': 'till\n' })
  const own = landed.commit({ 'b.txt': 'mine\n' })
  const empty = shop()
  empty.files.set(`${data}/shop/plan.json`, '{"format":1,"sessions":[]}')
  const unplanned = shop()
  const cutOff = shop()
  cutOff.land('S1-BUILD', { 'a.txt': 'till\n' })
  cutOff.land('S2-BUILD', { 'new.txt': 'new\n' })
  cutOff.land('S2-BUILD', { 'b.txt': 'till\n' }, { hasLine: false })
  const cases: readonly (readonly [typeof landed, string | undefined, string])[] = [
    [landed, own, 'fits what you gave'],
    [landed, '--abort', 'fits what you gave'],
    [empty, undefined, 'Nothing has landed in the work "shop"'],
    [unplanned, undefined, 'Claude can take its commits back with Git'],
    [cutOff, undefined, '/orchestra:do land agent=S2-BUILD finishes it'],
    [cutOff, 'S2-BUILD', '/orchestra:do land agent=S2-BUILD finishes it'],
  ]
  for (const [made, landing, says] of cases) {
    const before = made.state()
    expect(await made.undo(landing)).toEqual({ exitCode: 1, text: expect.stringContaining(says) })
    expect(made.state()).toEqual(before)
  }
})

test('an item that holds another landing keeps it when an earlier one goes or comes back', async () => {
  const { undo, land, landedOf, tip, files } = shop()
  const first = land('S1-BUILD', { 'a.txt': 'till\n' }, { item: 'S1' })
  const fix = land('S1-FIX', { 'b.txt': 'till\n' }, { item: 'S1' })
  await undo(first)
  expect(landedOf('S1')).toBe(fix)
  await undo(tip())
  expect(landedOf('S1')).toBe(fix)
  // Without the later one the item holds the earlier again, and with it what was proven for that one.
  expect((await undo(fix)).text).toContain(`Another part of S1 still stands, by the Git commit ${first}, so the plan goes on counting S1 as done: "The till".`)
  expect(landedOf('S1')).toBe(first)
  expect((await undo(tip())).text).toContain(`The plan counts S1 as done again, by the Git commit ${fix}: "The till".`)
  expect(landedOf('S1')).toBe(fix)

  // One that was landed by hand stands in no line of the log.
  const byHand = 'f'.repeat(40)
  files.set(plan, (files.get(plan) ?? '').replace(fix, byHand))
  await undo(first)
  expect(landedOf('S1')).toBe(byHand)
})

/** Two commits of one change of the coordinator's, with a commit of the person's between, on a landing of the same item. */
function ownChange() {
  const made = shop()
  const { land, own, commit, files } = made
  const landing = land('S1-BUILD', { 'b.txt': 'till\n' }, { item: 'S1' })
  const first = own({ 'a.txt': 'one\n2\n3\n', 'new.txt': 'new\n' }, 'Till: Open')
  const theirs = commit({ 'theirs.txt': 'theirs\n' }, 'By the person')
  const second = own({ 'a.txt': 'one\n2\nthree\n' }, 'Till: Close')
  // The coordinator recorded the older one later.
  second.record()
  first.record()
  files.set(plan, (files.get(plan) ?? '').replace(landing, second.id))
  files.set('/shop/own.txt', 'unsaved\n')
  return { ...made, landing, theirs, first: first.id, second: second.id }
}

test('a change of the coordinator goes whole in one commit, by whichever of its commits, and comes back whole', async () => {
  const cases: readonly ((made: ReturnType<typeof ownChange>) => string | undefined)[] = [
    () => undefined,
    ({ first }) => first,
    ({ second }) => second,
  ]
  for (const word of cases) {
    const made = ownChange()
    const { undo, tip, git, texts, files, landedOf, lines, landing, first, second } = made
    const before = tip()
    const { exitCode, text } = await undo(word(made), 'person')
    const revert = tip()
    expect(exitCode).toBe(0)
    expect(text).toContain(`The change Claude made itself, landed as ${second} and ${first}, was taken back by`)
    expect(text).toContain(`Another part of S1 still stands, by the Git commit ${landing}`)
    // What nobody recorded is named, since it may be a part of the change.
    expect(text).toContain(`no note of them:\n- ${made.theirs} By the person`)
    expect([texts(), git('rev-parse', 'HEAD^')]).toEqual([['1\n2\n3\n', 'till\n', undefined], before])
    expect(['own.txt', 'theirs.txt'].map((path) => files.get(`/shop/${path}`))).toEqual(['unsaved\n', 'theirs\n'])
    expect(git('log', '-1', '--format=%B')).toBe(
      `Revert "Till: Open"\n\nThis reverts commit ${second}.\nThis reverts commit ${first}.`,
    )
    expect(landedOf('S1')).toBe(landing)
    expect(lines('undone')).toMatchObject([
      { landing: second, revert },
      { landing: first, revert },
    ])
    for (const one of [first, second]) expect((await undo(one)).text).toContain('is taken back already')
    expect(tip()).toBe(revert)

    const back = await undo(revert)
    expect(back.text).toContain(`The change Claude made itself, landed as ${second} and ${first}, is back`)
    expect([texts(), landedOf('S1')]).toEqual([['one\n2\nthree\n', 'till\n', 'new\n'], second])
    expect(lines('undone').slice(2)).toMatchObject([{ landing: revert, revert: tip() }])
  }
})

test('what is taken back or brought back is named as tried by nobody, with what the one who reads it can do', async () => {
  const gate = { '.claude/orchestra/config.json': JSON.stringify({ gate: 'pnpm test' }) }
  for (const [files, caller, does] of [
    [gate, 'person', "tell Claude to run the project's check"],
    [gate, 'coordinator', "run the project's check"],
    [{}, 'person', 'try it out once'],
  ] as const) {
    const made = shop()
    made.commit({ 'c.txt': 'c\n', ...files })
    made.land('S1-BUILD', { 'a.txt': 'till\n' }, { item: 'S1' })
    expect((await made.undo(undefined, caller)).text).toContain(`\n\nNobody has tried the project since, and other parts may use what is gone: ${does}.\n\n`)
    expect((await made.undo(made.tip(), caller)).text).toContain(`\n\nNobody has tried the project since, and other parts may not fit what is back: ${does}.\n\n`)
  }
})

test('an undo takes no commit that a change of an earlier session made for the same item', async () => {
  const { undo, own, texts, lines } = shop()
  own({ 'a.txt': 'one\n2\n3\n' }, 'Till: Open').record('shop-0')
  const { id, record } = own({ 'new.txt': 'new\n' }, 'Till: Mend')
  record()
  await undo()
  expect([texts()[0], texts()[2], lines('undone')]).toMatchObject(['one\n2\n3\n', undefined, [{ landing: id }]])
})

test('a commit nobody recorded is named where nothing has landed, and a landing between two of one change in the way', async () => {
  const none = shop()
  const id = none.commit({ 'a.txt': 'one\n' }, 'Till: Open')
  expect(await none.undo()).toEqual({ exitCode: 1, text: expect.stringContaining(`- ${id} Till: Open`) })

  const { land, own, undo, state } = shop()
  own({ 'a.txt': 'one\n2\n3\n' }, 'Till: Open').record()
  const between = land('S2-BUILD', { 'a.txt': 'more\n2\n3\n' })
  own({ 'new.txt': 'new\n' }, 'Till: Close').record()
  const before = state()
  const { exitCode, text } = await undo()
  expect([exitCode, state()]).toEqual([1, before])
  expect(text).toContain(`the work of S2-BUILD, by /orchestra:do undo landing=${between}`)
})

test('a change of the coordinator in several commits is named once where it is in the way', async () => {
  const { land, own, undo } = shop()
  const landing = land('S1-BUILD', { 'a.txt': 'till\n2\n3\n' })
  for (const text of ['one\n2\n3\n', 'uno\n2\n3\n']) own({ 'a.txt': text }, 'Till').record()
  const { text } = await undo(landing)
  expect(text.split('the change Claude made itself, by').length).toBe(2)
})

test('at a later change a change of the coordinator stays whole, and the landing in the way is named', async () => {
  const made = ownChange()
  made.land('S2-BUILD', { 'a.txt': 'one\n2\nmore\n' })
  const before = made.state()
  const { exitCode, text } = await made.undo(made.second)
  expect(exitCode).toBe(1)
  expect(text).toContain(`The change Claude made itself, landed as ${made.second} and ${made.first}, was not taken back.`)
  expect(text.split('\n').filter((line) => line.startsWith('- '))).toEqual([
    '- a.txt',
    expect.stringContaining('the work of S2-BUILD, by'),
  ])
  expect(made.state()).toEqual(before)
})

test('an undo that is in no line is written down by the next call, which reverts nothing twice', async () => {
  // By a kill, by the person's own hand with a shortened name, and with the item written and the line not.
  const cases: readonly ((made: ReturnType<typeof shop>, landing: string) => void)[] = [
    ({ git }, landing) => git('revert', '--no-edit', '-m', '1', landing),
    ({ commit }, landing) => {
      commit({ 'new.txt': null }, `Take it out\n\nThis reverts commit ${landing.slice(0, 9)} (Till)`)
    },
    ({ git, files }, landing) => {
      git('revert', '--no-edit', '-m', '1', landing)
      files.set(plan, (files.get(plan) ?? '').replace(`,"landed":"${landing}"`, ''))
    },
  ]
  for (const make of cases) {
    const made = shop()
    const first = made.land('S1-BUILD', { 'a.txt': 'till\n' }, { item: 'S1' })
    const second = made.land('S2-BUILD', { 'new.txt': 'new\n' }, { item: 'S2' })
    make(made, second)
    const revert = made.tip()
    const { exitCode, text } = await made.undo()
    expect([exitCode, made.tip()]).toEqual([0, revert])
    expect(text).toContain(`The Git commit ${revert} had taken back ${second}`)
    expect([made.landedOf('S1'), made.landedOf('S2')]).toEqual([first, undefined])
    expect(made.lines('undone')).toMatchObject([{ landing: second, revert }])
  }

  // Of a change of two commits the line of one is missing, or that of both.
  for (const kept of [1, 0]) {
    const own = ownChange()
    await own.undo()
    const revert = own.tip()
    const written = (own.files.get(log) ?? '').trimEnd().split('\n')
    own.files.set(log, `${written.slice(0, written.length - 2 + kept).join('\n')}\n`)
    expect((await own.undo()).exitCode).toBe(0)
    expect([own.tip(), own.landedOf('S1'), own.lines('undone').length]).toEqual([revert, own.landing, 2])
  }

  // Its undo was taken back by hand, which is one line though that undo has two.
  const twice = ownChange()
  await twice.undo()
  twice.git('revert', '--no-edit', 'HEAD')
  await twice.undo(twice.landing)
  expect(twice.lines('undone').length).toBe(4)

  // The undo of an undo is missing, and the next call names another landing.
  const made = shop()
  const first = made.land('S1-BUILD', { 'a.txt': 'till\n' }, { item: 'S1' })
  const second = made.land('S2-BUILD', { 'new.txt': 'new\n' }, { item: 'S2' })
  await made.undo()
  const undone = made.tip()
  made.git('revert', '--no-edit', undone)
  const back = made.tip()
  expect((await made.undo('S1-BUILD')).text).toContain(`The Git commit ${back} had brought the work of S2-BUILD back`)
  expect([made.landedOf('S1'), made.landedOf('S2')]).toEqual([undefined, second])
  expect(made.lines('undone')).toMatchObject([{}, { landing: undone, revert: back }, { landing: first }])
})

test('where git has cleared the oldest landing away the undo of a later one is found all the same', async () => {
  const { undo, land, files, git, tip } = shop()
  land('S1-BUILD', { 'a.txt': 'till\n' })
  files.set(log, (files.get(log) ?? '').replace(tip(), '0123456789'.repeat(4)))
  const second = land('S2-BUILD', { 'new.txt': 'new\n' })
  git('revert', '--no-edit', '-m', '1', second)
  expect((await undo()).text).toContain(`${second}, with the work of S2-BUILD, is taken back already`)
})

test('a commit that speaks of another one takes back that one alone', async () => {
  const { undo, land, commit, lines } = shop()
  const first = land('S1-BUILD', { 'a.txt': 'till\n' })
  const second = land('S2-BUILD', { 'new.txt': 'new\n' })
  commit({ 'a.txt': '1\n2\n3\n' }, `Not ${second}\n\nThis reverts commit ${first}.`)
  expect((await undo()).text).toContain(`landed as ${second}, was taken back`)
  expect(lines('undone')).toMatchObject([{ landing: first }, { landing: second }])
})

test('an undo that cannot be written down stands, and the next call writes it', async () => {
  const { undo, land, holdFile, landedOf, lines, tip, texts } = shop()
  const landing = land('S1-BUILD', { 'new.txt': 'new\n' }, { item: 'S1' })
  holdFile(plan, 'EPERM', 1000)
  const { exitCode, text } = await undo()
  const revert = tip()
  expect([exitCode, texts()[2]]).toEqual([1, undefined])
  expect(text).toContain(plan)
  expect(text).toContain(`The Git commit ${revert} stands`)
  expect([landedOf('S1'), lines('undone').length]).toEqual([landing, 0])

  holdFile(plan, 'EPERM', 0)
  expect((await undo()).exitCode).toBe(0)
  expect([landedOf('S1'), lines('undone').length, tip()]).toEqual([undefined, 1, revert])
})

test('a part that breaks is one fault and ends the call, the undo stands and the next call makes the rest', async () => {
  const made = shop()
  const { $, land, landedOf, lines, texts } = made
  const landing = land('S1-BUILD', { 'new.txt': 'new\n' }, { item: 'S1' })
  const broken: UndoPart = { name: 'planted', run: () => Promise.reject(new Error('planted')) }
  const registry = { operations: [undo($, [broken, itemPart($)])] }
  const { exitCode, text } = await answerCall($, registry, callOf('undo', 'coordinator'), run)
  expect([exitCode, texts()[2], landedOf('S1')]).toEqual([1, undefined, landing])
  expect(text).toContain('The part "planted" of the undo did not finish.')
  expect([lines('undone').length, faultsIn(made).length]).toEqual([0, 1])
  expect((await made.undo()).exitCode).toBe(0)
  expect([lines('undone').length, landedOf('S1')]).toEqual([1, undefined])
})

test('at a later change both landings are named, and the later one can go first', async () => {
  const { undo, land, state, files, asked } = shop()
  const first = land('S1-BUILD', { 'a.txt': '1\ntill\n3\n' })
  const second = land('S2-BUILD', { 'a.txt': '1\ntill\nmore\n' })
  land('S3-BUILD', { 'b.txt': 'till\n' })
  files.set('/shop/own.txt', 'unsaved\n')
  const before = state()
  const { exitCode, text } = await undo(first)
  expect(exitCode).toBe(1)
  for (const words of [
    '- a.txt\n',
    `The work of S1-BUILD, landed as ${first}, was not taken back.`,
    `S2-BUILD, by /orchestra:do undo landing=`,
  ]) {
    expect(text).toContain(words)
  }
  expect(text).not.toContain('S3-BUILD')
  expect(text).toEndWith('make that change by hand.')
  const typed = await undo(first, 'person')
  expect(typed).toEqual({ exitCode: 1, text: expect.stringMatching(/You can tell Claude which .* to keep\.$/) })
  expect([state(), asked]).toEqual([before, []])

  expect((await undo(second)).exitCode).toBe(0)
  expect((await undo(first)).exitCode).toBe(0)
})

test('with only a later commit of the person in the way no landing is named beside it', async () => {
  const { undo, land, commit } = shop()
  land('S1-BUILD', { 'a.txt': '1\ntill\n3\n' })
  commit({ 'a.txt': '1\ntill\nmine\n' })
  const { exitCode, text } = await undo()
  expect([exitCode, text.includes('Later landings')]).toEqual([1, false])
})

test("a person's own unsaved change in the way is named to them before Git's words, and stays", async () => {
  const { undo, land, files, state } = shop()
  const landing = land('S1-BUILD', { 'a.txt': '1\ntill\n3\n' })
  files.set('/shop/a.txt', '1\ntill\nmine\n')
  files.set('/shop/b.txt', 'unsaved\n')
  const before = state()
  const called = await undo()
  const own = undoTexts.ownChange(['a.txt'])
  // To Claude the change is not its own.
  expect([called.exitCode, called.text.includes(own)]).toEqual([1, false])
  const typed = await undo(undefined, 'person')
  const not = `The work of S1-BUILD, landed as ${landing}, was not taken back.\n\n`
  expect(typed.text).toBe(
    `${called.text.replace(not, `${not}${own}\n\n`)}\n\nYou can tell Claude to put this right and then to take the work back.`,
  )
  expect(state()).toEqual(before)
})

test('with another branch than the open session has checked out nothing is taken back', async () => {
  const { undo, land, git, state } = shop()
  land('S1-BUILD', { 'a.txt': 'till\n' })
  git('switch', 'main')
  const before = state()
  expect(await undo()).toEqual({ exitCode: 1, text: expect.stringMatching(/"main".*"shop-1"/) })
  expect(state()).toEqual(before)
})

const ended = { end: '2026-01-03T03:04:05+00:00' }
const item = { id: 'S1', title: 'The till', paths: [], requirements: [], premises: [] }
const yes = 'Take it back'

/** The folder after the last session's end, its branch merged and deleted, with an older work beside it, on the base. */
function between(answers: readonly string[], isWorkOver: boolean) {
  const made = shop(ended, answers)
  const { files, land, git } = made
  const record = files.get(`${data}/shop/work.json`) ?? ''
  files.set(
    `${data}/older/work.json`,
    record
      .replaceAll('shop-1', 'older-1')
      .replace('"name":"shop"', '"name":"older"')
      .replace(ended.end, '2026-01-02T04:04:05+00:00'),
  )
  if (isWorkOver) {
    files.set(`${data}/shop/work.json`, record.replace('"end":null', `"end":{"at":"${ended.end}","how":"done"}`))
    files.delete(held)
  }
  land('S2-BUILD', { 'b.txt': 'tax\n' }, { item: 'S2' })
  const landing = land('S1-BUILD', { 'a.txt': 'till\n' }, { item: 'S1' })
  git('switch', 'main')
  git('merge', '--no-ff', '--no-edit', 'shop-1')
  git('branch', '-D', 'shop-1')
  return { ...made, landing }
}

test('where no session is open the person is asked, and a yes takes back the landing of the last one', async () => {
  for (const isWorkOver of [false, true]) {
    const { undo, asked, landing, lines, landedOf, tip, texts, conversation } = between([yes], isWorkOver)
    // The conversation held a work before that was removed since.
    if (isWorkOver) conversation.set('heldWork', 'gone')
    const { exitCode, text } = await undo()
    expect([exitCode, texts()[0]]).toEqual([0, '1\n2\n3\n'])
    expect(text).toContain(tip())
    expect(asked).toEqual([expect.stringMatching(`^Take "The till".* S1-BUILD in "shop".* ${landing}\\..* "main"`)])
    // The older work's log gets nothing, and the line bears the session that ended.
    expect([landedOf('S1'), lines('undone')]).toMatchObject([undefined, [{ landing, session: 'shop-1' }]])
    // It is taken back already, so there is nothing to ask.
    expect((await undo()).exitCode).toBe(0)
    expect(asked.length).toBe(1)
  }
})

test('where another landing of the item stands, the question says that the rest of it stays', async () => {
  const made = shop(ended, [yes, 'Bring it back'])
  made.land('S1-BUILD', { 'a.txt': 'till\n' }, { item: 'S1' })
  const { id, record } = made.own({ 'b.txt': 'mended\n' }, 'Till: Mend')
  record()
  const theirs = made.commit({ 'new.txt': 'mine\n' }, 'By the person')
  expect((await made.undo(undefined, 'person')).exitCode).toBe(0)
  const revert = made.tip()
  expect((await made.undo(revert, 'person')).exitCode).toBe(0)
  const [question = '', back = ''] = made.asked
  expect(question).toStartWith(
    'Take the change Claude made itself to "The till" out of your project? The rest of "The till" stays. What goes was landed as',
  )
  expect(back).toContain(`The rest of "The till" stays. What comes back was taken back by the Git commit ${revert} in`)
  for (const words of [id, theirs, '"shop"', '"shop-1"']) expect(question).toContain(words)
})

test('the question says where more goes than one change, also once that was brought back, and else it does not', async () => {
  const all = 'This takes out all of it, and not only the last change. For one change alone, choose "Change nothing" and tell'
  const its = 'It is the change Claude made itself in "shop",'
  const several = shop(ended, ['Take all of it out', 'Bring it back', 'Take all of it out'])
  const before = several.texts()
  const changes: readonly Files[] = [{ 'a.txt': 'one\n' }, { 'b.txt': 'two\n' }]
  const commits = changes.map((change) => {
    const { id, record } = several.own(change, 'Till')
    record()
    return id
  })
  several.files.set(plan, JSON.stringify({ format: 1, sessions: [], items: [item] }))
  expect((await several.undo()).exitCode).toBe(0)
  expect(several.texts()).toEqual(before)
  const revert = several.tip()
  expect((await several.undo(revert)).exitCode).toBe(0)
  expect(several.texts().slice(0, 2)).toEqual(['one\n', 'two\n'])
  expect((await several.undo(several.tip())).exitCode).toBe(0)
  expect(several.texts()).toEqual(before)
  const [out = '', back = '', again = ''] = several.asked
  expect(out).toStartWith(`Take "The till" out of your project again? ${all} Claude which one. ${its} landed as`)
  for (const id of commits) expect(out).toContain(id)
  expect(back).toStartWith(`Bring "The till" back into your project? ${its} taken back by the Git commit ${revert}.`)
  expect(again).toStartWith(`Take "The till" out of your project again? ${all}`)

  const single = shop(ended, ['Take it back'])
  single.own({ 'a.txt': 'one\n' }, 'Till').record()
  single.files.set(plan, JSON.stringify({ format: 1, sessions: [], items: [item] }))
  expect((await single.undo()).exitCode).toBe(0)
  expect(single.asked).toEqual([expect.stringMatching(`^Take "The till" out of your project again\\? ${its}`)])

  // All of Claude's own changes go, and what an agent built of the same item stays.
  const mended = shop(ended, ['Take all of it out'])
  mended.land('S1-BUILD', { 'new.txt': 'new\n' }, { item: 'S1' })
  for (const change of changes) mended.own(change, 'Till: Mend').record()
  expect((await mended.undo()).exitCode).toBe(0)
  expect(mended.texts()).toEqual([before[0], before[1], 'new\n'])
  const [mends = ''] = mended.asked
  expect(mends).toStartWith(
    'Take the changes Claude made itself to "The till" out of your project? All of these changes go, and not only the last one.',
  )
  expect(mends).toContain('Everything else built for "The till" stays. The changes that go were landed as')
  expect(mends).not.toMatch(/all of it|The rest of/)

  // Of what agents landed on one item each part goes by itself.
  const part = shop(ended, ['Take it back'])
  part.land('S1-BUILD', { 'a.txt': 'till\n' }, { item: 'S1' })
  part.land('S1-FIX', { 'b.txt': 'till\n' }, { item: 'S1' })
  expect((await part.undo()).exitCode).toBe(0)
  expect(part.asked).toEqual([
    expect.stringMatching(/^Take the work of S1-FIX on "The till" out of your project\? The rest of "The till" stays\./),
  ])
})

test('one commit of a change that Claude took back by hand is written down by its name, asks nothing and leaves the rest', async () => {
  for (const change of [{}, ended]) {
    const { undo, own, git, tip, texts, lines, landedOf, files, asked } = shop(change, [yes])
    const first = own({ 'a.txt': 'one\n' }, 'Till: Open')
    const second = own({ 'b.txt': 'two\n' }, 'Till: Close')
    for (const { record } of [first, second]) record()
    files.set(plan, JSON.stringify({ format: 1, sessions: [], items: [{ ...item, landed: second.id }] }))
    git('revert', '--no-edit', second.id)
    const revert = tip()
    expect(await undo(second.id)).toEqual({ exitCode: 0, text: expect.stringContaining('was not written down') })
    expect([tip(), texts().slice(0, 2), landedOf('S1'), asked]).toEqual([revert, ['one\n', 'b\n'], first.id, []])
    expect(lines('undone')).toMatchObject([{ landing: second.id, revert }])
    // One commit is left of it, so the question on that one speaks of no other.
    expect([(await undo()).exitCode, texts()[0]]).toEqual([0, '1\n2\n3\n'])
    expect(asked.map((question) => question.includes('all of it'))).toEqual(change === ended ? [false] : [])
  }
})

test('any other answer than the yes, or none, changes nothing', async () => {
  for (const answers of [['Change nothing'], ['yes, take it back'], []]) {
    const { undo, state } = between(answers, false)
    const before = state()
    expect(await undo()).toEqual({
      exitCode: 1,
      text: expect.stringMatching(/nothing was changed|Nothing was changed/),
    })
    expect(state()).toEqual(before)
  }
})

test('with no session open and no branch checked out nobody is asked and nothing is taken back', async () => {
  const { undo, git, state, asked } = between([yes], false)
  git('switch', '--detach', 'HEAD')
  const before = state()
  expect(await undo()).toEqual({ exitCode: 1, text: expect.stringContaining('no branch checked out') })
  expect([state(), asked]).toEqual([before, []])
})

test("beside git's own lock nobody is asked, as while a session is open", async () => {
  const { undo, files, asked } = between([yes], false)
  files.set('/shop/.git/index.lock', '')
  expect(await undo()).toEqual({ exitCode: 1, text: workTexts.gitCutOff('/shop', '/shop/.git/index.lock', 'person') })
  expect(asked).toEqual([])
})

test('what changed while the dialog stood open is seen after the yes', async () => {
  // The person reverts it by hand, or opens a session.
  const cases: readonly (readonly [(made: ReturnType<typeof between>) => void, 0 | 1, string])[] = [
    [({ git, landing }) => git('revert', '--no-edit', '-m', '1', landing), 0, 'is taken back already'],
    [
      ({ files }) => {
        const path = `${data}/shop/work.json`
        files.set(path, (files.get(path) ?? '').replace(`"end":"${ended.end}"`, '"end":null'))
      },
      1,
      'works on "shop-1"',
    ],
  ]
  for (const [change, exitCode, says] of cases) {
    const made = between([], false)
    let tip = ''
    const ask = () => {
      change(made)
      tip = made.tip()
      return Promise.resolve(yes)
    }
    const $ = { ...made.$, ui: { ...made.$.ui, ask } } as unknown as EngineInterface
    const answer = await answerCall($, makeRegistry($), callOf('undo', 'person'), run)
    expect(answer).toEqual({ exitCode, text: expect.stringContaining(says) })
    expect(made.tip()).toBe(tip)
  }
})

test('/orchestra:do undo as the person types it takes the last landing back', async () => {
  const { $, land, texts } = shop()
  land('S1-BUILD', { 'a.txt': 'till\n' })
  const presentation = { isFullscreen: false, columns: 80 }
  const typed = { command: 'orchestra:do', args: 'undo', origin: { kind: 'composer' as const }, presentation }
  expect((await answerCommand($, typed, run))?.exitCode).toBe(0)
  expect(texts()[0]).toBe('1\n2\n3\n')
})

test('a folder in which no work has a session that ended says so', async () => {
  const { $ } = makeCaller()
  const answer = await answerCall($, makeRegistry($), callOf('undo', 'coordinator'), run)
  expect(answer).toEqual({ exitCode: 1, text: expect.stringContaining('nothing to take back') })
})
