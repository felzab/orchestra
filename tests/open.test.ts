// What `open` does to a record that stands, by which the check knows what it has to look at.
import { expect, test } from 'claude-code/testing'
import { placeLine } from '../mod/core/check.ts'
import type { Check, Work } from '../mod/core/work.ts'
import { askFor } from '../mod/io/approval.ts'
import { end } from '../mod/ops/end.ts'
import { open, type OpenInput } from '../mod/ops/open.ts'
import { awayTexts } from '../mod/text/away.ts'
import { checkTexts } from '../mod/text/check.ts'
import { approvalTexts, gateTexts } from '../mod/text/gate.ts'
import { workTexts } from '../mod/text/work.ts'
import { checkRecord, data, inProject, lookRecord, makeCaller, me, recordPath, shownIn, workRecord } from './caller.ts'
import { now, standIn } from './engine.ts'

const later = new Date(now + 3_600_000).toISOString()
const looked: readonly Check[] = [checkRecord({ looks: [lookRecord({ askedAt: later, commit: 'c2', answeredAt: later })] })]

/** What the record holds after `open` was called so, two hours after the work began, and the commit the folder stands on. */
async function reopen(work: Partial<Work>, input: Omit<OpenInput, 'work'> = {}) {
  const { $, made, record } = inProject(makeCaller({ now: now + 7_200_000, work: { from: 'c1', ...work } }))
  const { isDone } = await open($, { work: 'shop', ...input })
  const { wishAt, from, level, conversations, endedAt, isStage } = record()
  return { isDone, isMoved: wishAt !== workRecord().wishAt, from, level, conversations, endedAt, isStage, head: made.commitOf('main') }
}

test('a wish on the way moves the wish, and the state before stays until somebody has looked at all of it', async () => {
  expect(await reopen({}, { wish: true })).toMatchObject({ isMoved: true, from: 'c1', level: 'simple' })
  expect(await reopen({ checks: looked }, { wish: true })).toMatchObject({ isMoved: true, from: 'c2' })
  const harm = looked.map((check) => ({ ...check, errand: 'harm' as const }))
  expect(await reopen({ checks: harm }, { wish: true })).toMatchObject({ from: 'c1' })
})

test('a wish lowers the level of nothing that nobody has looked at', async () => {
  expect((await reopen({ level: 'thorough' }, { wish: true })).level).toBe('thorough')
  expect((await reopen({}, { wish: true, unchecked: true })).level).toBe('simple')
  expect((await reopen({}, { wish: true, way: 'thorough' })).level).toBe('thorough')
  expect((await reopen({ level: 'thorough' }, { wish: true, way: 'simple' })).level).toBe('thorough')
  expect((await reopen({ level: 'thorough', checks: looked }, { wish: true, way: 'simple' })).level).toBe('simple')
  expect((await reopen({ level: 'unchecked' }, { wish: true })).level).toBe('simple')
})

test('a wish that nobody checks leaves what was due as it was, and is told as unchecked where no check is to come', async () => {
  const wish = async (work: Partial<Work>) => {
    const engine = inProject(makeCaller({ now: now + 7_200_000, work: { from: 'c1', ...work } }))
    const before = engine.record()
    const { text } = await open(engine.$, { work: 'shop', wish: true, unchecked: true })
    const { wishAt, from, level } = engine.record()
    expect({ wishAt, from, level }).toEqual({ wishAt: before.wishAt, from: before.from, level: before.level })
    return text.split('\n')[0]
  }
  const unseen = workTexts.wishTaken('shop', 'unchecked')
  expect(await wish({ level: 'thorough', checks: looked })).toBe(unseen)
  expect(await wish({ level: 'unchecked' })).toBe(unseen)
  // The check that is still to go out sees it too: the first one, or the look at an earlier wish.
  expect(await wish({})).toBe(workTexts.wishTaken('shop', 'simple'))
  const earlier = [checkRecord({ looks: [lookRecord({ askedAt: '2026-01-02T00:00:00.000Z' })] })]
  expect(await wish({ checks: earlier })).toBe(workTexts.wishTaken('shop', 'simple'))
})

test('a wish on the way in a review sets how it is read, and a small question in one sends nobody out', async () => {
  const wish = async (level: Work['level'], input: Omit<OpenInput, 'work' | 'wish'>) => {
    const { $, record } = inProject(makeCaller({ work: { kind: 'question', level, checks: [checkRecord()] } }))
    const { text } = await open($, { work: 'shop', wish: true, ...input })
    const { level: set } = record()
    return [set, text.startsWith(workTexts.wishTaken('shop', input.unchecked === true ? 'unchecked' : set)), text.includes(checkTexts.callForReview(''))]
  }
  expect(await wish('unchecked', { way: 'thorough' })).toEqual(['thorough', true, true])
  expect(await wish('thorough', {})).toEqual(['thorough', true, true])
  expect(await wish('thorough', { unchecked: true })).toEqual(['thorough', true, false])
})

test('while an agent checks all of the work, a wish sends nobody else out', async () => {
  const wish = async (errand: Check['errand']) => {
    const checks = [checkRecord({ errand, looks: [lookRecord({ answeredAt: null, status: null })] })]
    const { $, agents } = inProject(makeCaller({ work: { from: 'c1', checks } }))
    agents.push({ id: 'a1', type: 'orchestra:check', status: 'running' })
    const { text } = await open($, { work: 'shop', wish: true })
    return [text.includes(checkTexts.isChecking), text.includes('"orchestra:check"')]
  }
  expect(await wish('all')).toEqual([true, false])
  expect(await wish('harm')).toEqual([false, true])
})

test('whoever opens a work takes the folder from every other conversation, and gives none of its own away', async () => {
  const other = (name: string, change: Partial<Work>) => ({ [`${data}/works/${name}/work.json`]: JSON.stringify(workRecord({ name, ...change })) })
  const theirs = { conversations: ['another'] }
  const files = { ...other('till', theirs), ...other('old', { ...theirs, endedAt: later }), ...other('mine', {}), ...other('far', { ...theirs, folder: '/far' }) }
  const { $, record } = inProject(makeCaller({ files }))
  await open($, { work: 'shop' })
  expect(['till', 'old', 'mine', 'far', 'shop'].map((name) => record(name).gaveWayTo)).toEqual(['shop', null, null, null, null])
  await open($, { work: 'till' })
  expect([record('till').gaveWayTo, record('till').conversations]).toEqual([null, ['another', me]])
})

test('an answer or a review takes the folder from nobody, and a build does not end one', async () => {
  for (const [theirs, own, isTaken] of [
    ['build', 'question', false],
    ['question', 'build', false],
    ['build', 'build', true],
  ] as const) {
    const till = workRecord({ name: 'till', kind: theirs, conversations: ['another'] })
    const { $, record } = inProject(makeCaller({ files: { [`${data}/works/till/work.json`]: JSON.stringify(till) } }))
    await open($, { work: 'shop', kind: own })
    expect([theirs, own, record('till').gaveWayTo === 'shop']).toEqual([theirs, own, isTaken])
  }
})

test('a stage stays one until somebody has looked at it, whoever goes on with it and whatever they wish on the way', async () => {
  const stage = { endedAt: later, nextStage: 'The letters.', checks: looked }
  const isWhole = (text: string): boolean => text.includes(checkTexts.furtherPart) && !text.includes(placeLine('a1'))
  const begun = async (checks = looked) => {
    const engine = inProject(makeCaller({ now: now + 7_200_000, work: { from: 'c1', ...stage, checks } }))
    return { ...engine, text: (await open(engine.$, { work: 'shop' })).text }
  }
  const { $, text, state, files, record } = await begun()
  expect([isWhole(text), isWhole((await open($, { work: 'shop', wish: true })).text)]).toEqual([true, true])
  expect((await end($, {})).text).toContain(checkTexts.furtherPart)
  // Nobody is told that what stood before was checked where it was not.
  expect((await begun([])).text).not.toContain(checkTexts.furtherPart)
  files.set(recordPath, JSON.stringify({ ...record(), conversations: ['another'] }))
  state.delete('heldWork')
  expect(isWhole((await open($, { work: 'shop' })).text)).toBe(true)
  // A wish behind the check of the stage is a small one again, and so is a later wish behind a work without stages.
  const askedAt = new Date(now + 7_300_000).toISOString()
  const seen = [checkRecord({ looks: [lookRecord({ askedAt, commit: 'c3', answeredAt: askedAt })] })]
  files.set(recordPath, JSON.stringify({ ...record(), checks: seen }))
  expect([isWhole((await open($, { work: 'shop', wish: true })).text), record().isStage]).toEqual([false, false])
  expect(await reopen({ endedAt: later, checks: looked })).toMatchObject({ isStage: false })
})

test('what one agent found before the check is named to whoever goes on, ahead of the call', async () => {
  const opened = async (errand: Check['errand'], work: Partial<Work> = {}) => {
    const checks = [...(work.checks ?? []), checkRecord({ errand, looks: [lookRecord({ askedAt: later, answeredAt: later })] })]
    return (await open(inProject(makeCaller({ work: { from: 'c1', conversations: ['another'], ...work, checks } })).$, { work: 'shop' })).text
  }
  const found = workTexts.wasFound([`${data}/works/shop/reports/a1.1.md`])
  for (const errand of ['made', 'harm'] as const) {
    const text = await opened(errand)
    expect([errand, text.includes(`${found}\n${checkTexts.makeCall('')}`)]).toEqual([errand, true])
  }
  // What was found before the last wish has been seen, and behind a whole check all reports are named together.
  expect(await opened('made', { wishAt: new Date(now + 7_200_000).toISOString() })).not.toContain(found)
  expect(await opened('all')).toContain(workTexts.wasChecked([`${data}/works/shop/reports/a1.1.md`]))
})

test('a review is sent out at once, without a state before, and an answer needs nobody', async () => {
  const { text } = await open(inProject(makeCaller()).$, { work: 'shop', kind: 'question' })
  expect(text).toContain(checkTexts.callForReview('{').slice(0, -1))
  expect([text.includes('Once all is built'), text.includes('The state before')]).toEqual([false, false])
})

test("the yes to the project's own check is asked for as the work opens, and of nobody who said it or is away", async () => {
  const says = async (work?: Partial<Work>, command: string | null = 'make test') => {
    const files = { '/shop/.claude/orchestra/config.json': JSON.stringify(command === null ? {} : { gate: command }) }
    const { $ } = inProject(makeCaller({ files, ...(work === undefined ? {} : { work }) }))
    if (command === 'make all') await askFor(standIn($, { ui: { ask: () => Promise.resolve(approvalTexts.yes) } }), { folder: '/shop', awaySince: null }, command)
    return (await open($, { work: 'shop' })).text.includes(gateTexts.notAsked(command ?? ''))
  }
  expect([await says(), await says(undefined, 'make all'), await says(undefined, null)]).toEqual([true, false, false])
  expect(await says({ awaySince: later })).toBe(false)
})

test('going on after a break changes no more than whose work it is', async () => {
  const gone = await reopen({ conversations: [me, 'another'], level: 'thorough' })
  expect(gone).toMatchObject({ isDone: true, isMoved: false, from: 'c1', level: 'thorough', conversations: ['another', me] })
})

test('a wish or a stage after the end begins at the commit that stands then, at its own level', async () => {
  const again = await reopen({ endedAt: later, level: 'thorough', checks: looked })
  expect(again).toMatchObject({ isMoved: true, from: again.head, level: 'simple', endedAt: null })
})

test('a stage and a later wish begin anew what a person was told and asked, and a wish on the way keeps it', async () => {
  const work = { told: ['done'], mayUseCredits: true, weekAt: 12, endedAt: later, nextStage: 'The letters.', leftToDo: 'Print.' }
  const { $, record } = inProject(makeCaller({ work: { ...work, checks: looked } }))
  await open($, { work: 'shop' })
  const { told, mayUseCredits, weekAt, nextStage, leftToDo } = record()
  expect([told, mayUseCredits, weekAt, nextStage, leftToDo]).toEqual([[], null, null, null, null])
  const same = inProject(makeCaller({ work: { ...work, endedAt: null } }))
  await open(same.$, { work: 'shop', wish: true })
  expect(same.record()).toMatchObject({ told: ['done'], mayUseCredits: true, weekAt: 12 })
})

test('a work that builds goes on doing so, and one that only answered begins to be checked once it builds', async () => {
  const { $, record } = inProject(makeCaller({ work: { from: 'c1' } }))
  await open($, { work: 'shop', kind: 'question' })
  expect(record().kind).toBe('build')
  expect(await reopen({ kind: 'question' }, { kind: 'build' })).toMatchObject({ isMoved: true })
  expect(await reopen({ kind: 'question' })).toMatchObject({ isMoved: false })
  // What was reviewed is no part of what is built, and the state before it is the one at which its branch begins.
  const built = await reopen({ kind: 'question', checks: looked }, { kind: 'build' })
  expect([built.from, built.level]).toEqual([built.head, 'simple'])
  expect((await reopen({ kind: 'question' }, { kind: 'build', unchecked: true })).level).toBe('unchecked')
  expect((await reopen({ kind: 'question', level: 'thorough' }, { kind: 'build' })).level).toBe('thorough')
})

test('a work is checked from where its branch begins, also where the folder stands on the branch of the last one', async () => {
  const till = { [`${data}/works/till/work.json`]: JSON.stringify(workRecord({ name: 'till', endedAt: later, stoodOn: 'main' })) }
  const { $, made, files, record } = inProject(makeCaller({ files: till }))
  made.run('/shop', ['switch', '-c', 'till'])
  files.set('/shop/till.ts', 'one')
  made.run('/shop', ['add', 'till.ts'])
  made.run('/shop', ['commit', '-m', 'till'])
  const { text } = await open($, { work: 'shop' })
  expect(record().from).toBe(made.commitOf('main'))
  expect(text).toContain(`The state before: commit ${made.commitOf('main') ?? ''}.`)
})

test("a branch of the person's own keeps its name, and the work and its branch get the next one", async () => {
  for (const calls of [
    [['switch', '-c', 'shop'], ['switch', 'main']],
    // One that only the server has.
    [['remote', 'add', 'origin', 'x'], ['switch', '-c', 'shop'], ['push', 'origin', 'shop'], ['switch', 'main'], ['branch', '-D', 'shop']],
  ]) {
    const { $, made, state, record } = inProject(makeCaller())
    for (const call of calls) expect([call, made.run('/shop', call).exitCode]).toEqual([call, 0])
    const { text } = await open($, { work: 'shop' })
    expect([state.get('heldWork'), record('shop2').name]).toEqual(['shop2', 'shop2'])
    expect([text.includes(workTexts.nameTaken('shop', 'shop2')), text.includes('-c shop2 ')]).toEqual([true, true])
  }
})

test('whoever takes over a work hears that its person counts as away, and the conversation that had it does not', async () => {
  const awaySince = '2026-01-02T03:00:00.000Z'
  const opened = async (work: Partial<Work>) =>
    (await open(inProject(makeCaller({ work })).$, { work: 'shop' })).text.includes(awayTexts.forClaude(awaySince))
  expect(await opened({ conversations: ['another'], awaySince })).toBe(true)
  expect(await opened({ awaySince })).toBe(false)
  expect(await opened({ conversations: ['another'] })).toBe(false)
})

test('the person is shown once how they leave, and where Claude Code asks for each permission how it asks less', async () => {
  const shown = async (mode: string, work?: Partial<Work>) => {
    const engine = inProject(makeCaller(work === undefined ? {} : { work }))
    engine.state.set('mode', mode)
    await open(engine.$, { work: 'shop' })
    return shownIn(engine)
  }
  expect(await shown('default')).toEqual([workTexts.begins(true)])
  expect(await shown('acceptEdits')).toEqual([workTexts.begins(true)])
  expect(await shown('auto')).toEqual([workTexts.begins(false)])
  expect(await shown('default', {})).toEqual([])
  expect(await shown('default', { endedAt: later })).toEqual([])
})

test('what they said for one work alone holds in its next stage, and ends with it', async () => {
  const settings = { usageStopPercent: 90 }
  const kept = async (work: Partial<Work>) => {
    const { $, record } = inProject(makeCaller({ work: { settings, ...work } }))
    await open($, { work: 'shop' })
    return record().settings
  }
  expect(await kept({ endedAt: later })).toEqual({})
  expect(await kept({ endedAt: later, nextStage: 'The letters.' })).toEqual(settings)
  expect(await kept({})).toEqual(settings)
})

test("a name that somebody else's ended work has gets the next number, and one that is open or waits for its stage is meant", async () => {
  const taken = async (work: Partial<Work>) => {
    const { $, state } = inProject(makeCaller({ work }))
    state.delete('heldWork')
    const { text } = await open($, { work: 'shop' })
    return [state.get('heldWork'), text.includes(workTexts.nameTaken('shop', 'shop2'))]
  }
  const theirs = { conversations: ['another'] }
  expect(await taken({ ...theirs, endedAt: later })).toEqual(['shop2', true])
  expect(await taken({ endedAt: later })).toEqual(['shop', false])
  expect(await taken({ ...theirs, endedAt: later, nextStage: 'The letters.' })).toEqual(['shop', false])
  expect(await taken(theirs)).toEqual(['shop', false])
  expect(await taken({ ...theirs, folder: '/other' })).toEqual(['shop2', true])
})

test('a later wish goes by one message to the check that this conversation started, and in any other a new one goes out', async () => {
  const wish = async (isStarted: boolean, work: Partial<Work> = {}) => {
    const checks = looked.map((check) => ({ ...check, startedIn: isStarted ? me : 'another' }))
    const { $ } = inProject(makeCaller({ now: now + 7_200_000, work: { from: 'c1', endedAt: later, checks, ...work } }))
    return (await open($, { work: 'shop' })).text
  }
  const message = checkTexts.sendWish('a1', `${data}/works/shop/answers.jsonl`)
  expect(await wish(true)).toContain(message)
  const call = await wish(false)
  expect([call.includes(message), call.includes('This check takes the place of a1.')]).toEqual([false, true])
  // Without Git nobody has a copy. Who only answers needs none, and what is built is tried by somebody who has one.
  const review = { checks: [checkRecord({ looks: [lookRecord({ askedAt: later, answeredAt: later })] })] }
  const again = await wish(true, { ...review, kind: 'question' })
  expect([again.includes(message), again.includes(checkTexts.callForReview('')), again.includes('correct')]).toEqual([false, true, false])
  expect(await wish(true, review)).not.toContain(message)
  // A stage is far more than a wish: somebody fresh looks at all of it.
  const stage = await wish(true, { nextStage: 'The letters.' })
  expect([stage.includes(message), stage.includes('takes the place'), stage.includes('"orchestra:check"')]).toEqual([false, false, true])
})

test('a dear agent is woken within five minutes of its answer and no later', async () => {
  const asked = async (minutes: number, tokens: number | null) => {
    const checks = [checkRecord({ looks: [lookRecord({ askedAt: later, commit: 'c2', answeredAt: later, tokens })] })]
    const { $ } = inProject(makeCaller({ now: Date.parse(later) + minutes * 60_000, work: { endedAt: later, checks } }))
    return (await open($, { work: 'shop' })).text.includes('send a1')
  }
  expect([await asked(4, 200_000), await asked(6, 200_000), await asked(6, 90_000)]).toEqual([true, false, true])
  // Without a figure it is asked, since it alone knows what it found.
  expect(await asked(6, null)).toBe(true)
})

test('what they agreed to is written down, without a key in it', async () => {
  const key = `ghp_${'a1B2'.repeat(9)}`
  const { $, files } = inProject(makeCaller())
  await open($, { work: 'shop', agreed: `First the till, with ${key}.` })
  const line = JSON.parse(files.get(`${data}/works/shop/answers.jsonl`) ?? '') as unknown
  expect(line).toMatchObject({ by: 'agreed', words: expect.stringContaining('First the till') })
  expect(JSON.stringify(line).includes(key)).toBe(false)
})

test('a new work keeps the branch that the folder stood on, and a later wish on its own branch the first one', async () => {
  const { $, made, record } = inProject(makeCaller())
  made.run('/shop', ['switch', '-c', 'hers'])
  await open($, { work: 'shop' })
  expect(record()).toMatchObject({ stoodOn: 'hers', from: made.commitOf('hers'), checks: [], conversations: [me] })
  const again = { endedAt: later, stoodOn: 'hers' }
  for (const [branch, stoodOn] of [
    ['shop', 'hers'],
    ['main', 'main'],
  ] as const) {
    const engine = inProject(makeCaller({ work: again }))
    if (branch !== 'main') engine.made.run('/shop', ['switch', '-c', branch])
    await open(engine.$, { work: 'shop' })
    expect([branch, engine.record().stoodOn]).toEqual([branch, stoodOn])
  }
})
