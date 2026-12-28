// What keeps work from landing where nobody read it as it is or something important on it is open, and how the person's
// word after the last round of fixes is asked for and followed.
import type { AgentSpawnInput, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { fixRefusal, roundsHold } from '../mod/ops/fix-rounds.ts'
import { findUnreadItems, lookAhead } from '../mod/ops/landing-reading.ts'
import { readStand } from '../mod/io/readings.ts'
import { frozenTexts } from '../mod/text/frozen-copy.ts'
import { fixMessageTexts } from '../mod/text/review-message.ts'
import { startSteps } from '../mod/ops/registry.ts'
import { lastRepair } from '../mod/core/covered.ts'
import { type Job, typeOf } from '../mod/core/jobs.ts'
import { readFacts } from '../mod/core/order.ts'
import { fixReadingOf } from '../mod/core/review-message.ts'
import type { RefusalFacts } from '../mod/core/types.ts'
import { briefTexts } from '../mod/text/brief.ts'
import { coveredTexts as texts } from '../mod/text/covered.ts'
import { landTexts } from '../mod/text/land.ts'
import { partTexts } from '../mod/text/long-question.ts'
import { pieceTexts, readerTexts } from '../mod/text/review-orders.ts'
import { agentFiles, faultsIn, run } from './caller.ts'
import { loadLimit } from './engine.ts'
import { planned, type Reviewed, reviewed, shop } from './reviewed.ts'
import { answerAgentCall, answerSpawn } from '../mod/events/dispatch.ts'
import { dueLine } from '../mod/events/due.ts'
import type { Helper, LedgerEntry, Plan, PlannedItem } from '../mod/core/records.ts'
import { matchQuestion } from '../mod/core/questions.ts'
import { findLiveSession } from '../mod/io/holder.ts'
import { asDialogRuling } from '../mod/io/kept-answers.ts'
import { newestFixReading } from '../mod/io/messages.ts'
import { closeByRuling, holdForPerson, leaveUnanswered } from '../mod/io/questions.ts'
import { recordRulings } from '../mod/io/rulings.ts'
import { dueTexts } from '../mod/text/due.ts'
import { headTexts } from '../mod/text/simple.ts'

/** The tip of the session's branch. */
const tipOf = ({ git }: Reviewed): string => git('/shop', 'rev-parse', 'shop-1')

/** Lands the work of an agent, or is refused with these words and leaves the session's branch where it was. */
async function expectLanding(made: Reviewed, name: string, agent: string, refusal: string | null): Promise<void> {
  const before = tipOf(made)
  const { exitCode, text } = await made.call('land', { agent })
  const said: unknown = refusal === null ? text : expect.stringContaining(refusal)
  expect([name, exitCode, text]).toEqual([name, refusal === null ? 0 : 1, said])
  expect([name, tipOf(made) === before]).toEqual([name, refusal !== null])
}

const unread = texts.gap({ kind: 'unread', item: 'S1', stage: 'slice' }, { by: 'S1-BUILD' })
const changedBy = (by: string): string => texts.gap({ kind: 'changed', item: 'S1' }, { by })

test('work lands only once it was read as it is now', async () => {
  const cases: readonly (readonly [string, Parameters<typeof reviewed>[0], (made: Reviewed) => Promise<unknown>, string | null])[] = [
    ['nobody read it', {}, () => Promise.resolve(), unread],
    ['at quick nobody has to', { session: { way: 'quick' } }, () => Promise.resolve(), null],
    [
      'one commit more',
      {},
      async (made) => {
        await made.read(['R1'], made.further('S1-BUILD', 'read'))
        made.further('S1-BUILD', 'more')
      },
      changedBy('S1-BUILD'),
    ],
    [
      'the coordinator changed the same item, and only that was read',
      {},
      async (made) => {
        await made.read(['R1'], await made.change('src/S1/own.ts'))
      },
      unread,
    ],
    [
      'a commit made anew with the same content',
      {},
      async (made) => {
        await made.read(['R1'], made.further('S1-BUILD', 'read'))
        made.git(made.treeOf('S1-BUILD'), 'commit', '--allow-empty', '-m', 'The same')
      },
      null,
    ],
    [
      'a landing before it stopped behind its merge',
      {},
      async (made) => {
        await made.read(['R1'], made.further('S1-BUILD', 'read'))
        made.commit('/shop', 'theirs.txt')
        const tree = made.treeOf('S1-BUILD')
        made.git(tree, 'merge', '--no-ff', '--no-edit', 'shop-1')
        const path = `${shop}/agents/S1-BUILD.json`
        const record = JSON.parse(made.files.get(path) ?? '') as object
        made.files.set(path, JSON.stringify({ ...record, landCommits: [made.git(tree, 'rev-parse', 'HEAD')] }))
      },
      null,
    ],
    [
      'the same, read only after that',
      {},
      async (made) => {
        made.commit('/shop', 'theirs.txt')
        const tree = made.treeOf('S1-BUILD')
        made.git(tree, 'merge', '--no-ff', '--no-edit', 'shop-1')
        const path = `${shop}/agents/S1-BUILD.json`
        const record = JSON.parse(made.files.get(path) ?? '') as object
        const merged = made.git(tree, 'rev-parse', 'HEAD')
        made.files.set(path, JSON.stringify({ ...record, landCommits: [merged] }))
        await made.read(['R1'], merged)
      },
      null,
    ],
    [
      'the high tier asks for a second reader',
      { session: { way: 'thorough' }, plan: { items: [planned('S1', 'The till', { tier: 'high' }), planned('S2', 'The drawer')] } },
      (made) => made.read(['R1'], made.further('S1-BUILD', 'read')),
      unread,
    ],
    ...[1, 2].map((count) => [
      `the one part of a work at \`thorough\` was read by ${String(count)}`,
      { session: { way: 'thorough' }, plan: { items: [planned('S1', 'The till', { tier: 'high' })] } },
      (made: Reviewed) => made.read(['R1', 'R2'].slice(0, count), made.further('S1-BUILD', 'read')),
      count === 1 ? unread : null,
    ] as const),
    [
      'the report of its reader cannot be read',
      {},
      async (made) => {
        await made.read(['R1'], made.further('S1-BUILD', 'read'))
        made.files.set(`${shop}/reports/R1.1.json`, '{')
      },
      'R1.1.json',
    ],
  ]
  for (const [name, given, arrange, refusal] of cases) {
    const made = await reviewed(given)
    await made.build('S1-BUILD')
    await arrange(made)
    await expectLanding(made, name, 'S1-BUILD', refusal)
  }
  // The coordinator answers for a refusal by rule with its reason.
  const passed = await reviewed()
  await passed.build('S1-BUILD')
  passed.state.set('passOnce', 'The person agreed.')
  await expectLanding(passed, 'passed', 'S1-BUILD', null)
})

test('work whose newest report was sent back is not landed, until it is accepted, a further round began or the person agrees', async () => {
  const ways: readonly (readonly [string, (made: Reviewed) => unknown])[] = [
    ['accepted anew', (made) => { made.log('judged', { agent: 'S1-BUILD', round: 1, verdict: 'accepted', reason: null }) }],
    ['a further round', (made) => { made.log('messaged', { agent: 'S1-BUILD', round: 2 }); made.files.set(record, (made.files.get(record) ?? '').replace('"rounds":1', '"rounds":2')) }],
    ['the person agrees', (made) => made.state.set('passOnce', 'The person agreed.')],
  ]
  const record = `${shop}/agents/S1-BUILD.json`
  for (const [name, change] of ways) {
    const made = await reviewed()
    await made.read(['R1'], await made.build('S1-BUILD'))
    made.log('judged', { agent: 'S1-BUILD', round: 1, verdict: 'sent-back', reason: 'A check fails.' })
    const { exitCode, text } = await made.call('land', { agent: 'S1-BUILD' })
    expect([name, exitCode, text.includes(landTexts.sentBack('S1-BUILD', 'A check fails.')), text.includes('override')]).toEqual([name, 1, true, true])
    change(made)
    expect([name, await made.call('land', { agent: 'S1-BUILD' })]).toEqual([name, { exitCode: 0, text: expect.stringContaining('is in your project now') as unknown }])
  }
})

test('a requirement that an item was given behind its reading keeps it from landing until a reader has it in the order', async () => {
  const first = { id: 'REQ-1', statement: 'It adds up.', source: 'sentence 1', proof: 'node --test ends with 0', kind: 'test' }
  const wish = { ...first, id: 'REQ-2', statement: 'A sum below nothing is refused.' }
  const cases: readonly (readonly [string, object, boolean, string | null])[] = [
    ['in no order', {}, false, texts.gap({ kind: 'unread', item: 'S1', stage: 'slice', given: [wish.id] }, { by: 'S1-BUILD' })],
    ['in the order of its reader', {}, true, null],
    ['dropped again', { dropped: { ruling: 1 } }, false, null],
  ]
  for (const [name, fields, isNamed, refusal] of cases) {
    const made = await reviewed()
    await made.read(['R1'], await made.build('S1-BUILD'))
    const items = [planned('S1', 'The till', { requirements: [first.id, wish.id] }), planned('S2', 'The drawer')]
    made.write('plan.json', { format: 1, sessions: [], items, requirements: [first, { ...wish, ...fields }] })
    const path = `${shop}/briefs/R1.md`
    const ordered = [first, ...(isNamed ? [wish] : [])].map(({ id, statement, source, proof }) => `- ${briefTexts.requirement(id, statement, source, `test: ${proof}`)}`)
    made.files.set(path, `${made.files.get(path) ?? ''}## ${briefTexts.requirements}\n\n${ordered.join('\n')}\n\n`)
    await expectLanding(made, name, 'S1-BUILD', refusal)
  }
})

test('a fault in the question whether work was read lets it land and is told once, and a file that cannot be read does not', async () => {
  const made = await reviewed()
  await made.build('S1-BUILD')
  const { run: goOn } = made.$.process
  const process = Object.assign(made.$.process, {
    run: (...given: Parameters<typeof goOn>) =>
      given[0].includes('rev-list') && given[0].some((word) => word.startsWith('refs/heads/shop-1..')) ? Promise.reject(new Error('planted')) : goOn(...given),
  })
  made.files.set(`${shop}/agents/S9-BUILD.json`, '{')
  await expectLanding(made, 'shut', 'S1-BUILD', 'S9-BUILD.json')
  made.files.delete(`${shop}/agents/S9-BUILD.json`)
  const before = tipOf(made)
  const { exitCode, text } = await made.call('land', { agent: 'S1-BUILD' })
  Object.assign(process, { run: goOn })
  expect([exitCode, tipOf(made) === before, text]).toEqual([0, false, expect.stringContaining('The check "whether anybody read this work" broke and was skipped.')])
  expect(faultsIn(made).length).toBe(1)
})

// What a writer met, or the coordinator opened, has no reader of its own, so whoever reads the repair is asked about it too.
for (const from of ['R1 1 B1', 'S1-BUILD 1 B1', undefined]) test(`what ${from ?? 'the coordinator'} found is read before it lands, once it is weighed`, async () => {
  const made = await reviewed()
  await made.read(['R1'], await made.build('S1-BUILD'))
  await made.find('L-1', 'R1')
  const stage = from?.startsWith('R1') === true ? { stage: 'slice' as const } : { stage: undefined }
  await made.find('L-2', 'R1', { ...stage, from, class: undefined, item: undefined, text: 'Where the disk is full, the last bookings are gone.' })
  expect(await made.call('settle', { weigh: [{ id: 'L-2', class: 'important' }], fix: [{ id: 'L-2', item: 'S1' }] })).toMatchObject({ exitCode: 0 })
  expect((await made.entries())[1]).toMatchObject({ id: 'L-2', class: 'important', item: 'S1', ...(from === undefined ? {} : { from }) })
  await made.pass()
  made.log('messaged', { agent: 'S1-BUILD', round: 2 })
  made.write('agents/S1-BUILD.json', { ...(JSON.parse(made.files.get(`${shop}/agents/S1-BUILD.json`) ?? '') as object), rounds: 2 })
  const fix = made.further('S1-BUILD', 'mended')
  expect(fixReadingOf((await made.call('review', { stage: 'slice', item: 'S1', fix: 'S1-BUILD' })).text)?.entries).toEqual(['L-1', 'L-2'])
  await made.readAgain('R1', fix, ['L-1'])
  await expectLanding(made, 'one of two', 'S1-BUILD', texts.gap({ kind: 'changed', item: 'S1', ids: ['L-2'] }, { by: 'S1-BUILD' }))
  await made.readAgain('R1', fix, ['L-2'])
  await expectLanding(made, 'both', 'S1-BUILD', null)
})

/** What the first round of this reader found, each of class `minor`, in these files, as the ledger numbers them. */
function placeIn(made: Reviewed, reader: string, paths: readonly string[]): void {
  const about = { title: 'It is off', class: 'minor', harm: 'A sum is off', likelihood: 'low', repair: 'Mend it.', proof: 'node --test' }
  const report = JSON.parse(made.files.get(`${shop}/reports/${reader}.1.json`) ?? '') as object
  made.write(`reports/${reader}.1.json`, { ...report, findings: paths.map((path) => ({ ...about, place: { path, symbol: 'sum' } })) })
}

test('a small finding keeps work from landing only where a part that nobody has begun changes the same file', async () => {
  const held = texts.openBelow('S1', { ids: ['L-1'], parts: ['S2'] })
  const cases: readonly (readonly [string, string, Partial<PlannedItem>, string | null])[] = [
    ['in a file of the next part', 'src/S2.ts', {}, held],
    ['with its line', 'src/S2.ts:14', {}, held],
    ['with several lines', './src/S2.ts:14-20', {}, held],
    ['by its whole path', '/shop/src/S2.ts', {}, held],
    ["in a writer's copy", String.raw`\shop\.claude\worktrees\agent-a1\src\S2.ts`, {}, held],
    ["in a reader's copy", '/home/ada/.cache/orchestra/shop/shop-1/review/slice-1/tree/src/S2.ts:14:3', {}, held],
    ['in a folder of it', 'src/S2.ts', { paths: ['src'] }, held],
    ['in no file of it', 'src/S1.ts', {}, null],
    ['of one given up', 'src/S2.ts', { dropped: 'No.' }, null],
    ['of one that has landed', 'src/S2.ts', { landed: '0a1b2c3' }, null],
  ]
  for (const [name, path, more, refusal] of cases) {
    const made = await reviewed({ plan: { items: [planned('S1', 'The till'), planned('S2', 'The drawer', more)] } })
    await made.read(['R1'], await made.build('S1-BUILD'))
    placeIn(made, 'R1', [path])
    await made.find('L-1', 'R1', { class: 'minor' })
    await expectLanding(made, name, 'S1-BUILD', refusal)
    expect((await made.entries()).map(({ id }) => id)).toEqual(['L-1'])
  }
  // The way that the refusal names: the part is given it, whose writer then has it in the order.
  const passed = await reviewed()
  await passed.read(['R1'], await passed.build('S1-BUILD'))
  placeIn(passed, 'R1', ['src/S2.ts'])
  await passed.find('L-1', 'R1', { class: 'minor' })
  await expectLanding(passed, 'not given yet', 'S1-BUILD', 'Give it with "fix" of `settle` to S2')
  expect((await passed.call('settle', { fix: [{ id: 'L-1', item: 'S2' }] })).exitCode).toBe(0)
  await expectLanding(passed, 'given to the next part', 'S1-BUILD', null)
  expect((await passed.call('brief', { item: 'S2', job: 'build' })).exitCode).toBe(0)
  expect(readFacts(passed.files.get(`${shop}/briefs/S2-BUILD.md`) ?? '', 'S2-BUILD')?.findings).toEqual(['L-1'])
  // Its writer has begun on what stands there now, and learns of it no more by waiting.
  const begun = await reviewed()
  await begun.read(['R1'], await begun.build('S1-BUILD'))
  placeIn(begun, 'R1', ['src/S2.ts'])
  await begun.find('L-1', 'R1', { class: 'minor' })
  await begun.build('S2-BUILD', { item: 'S2' })
  await expectLanding(begun, 'its writer is out', 'S1-BUILD', null)
})

test('an idea of a writer goes to nobody before the yes of the person, and once it is kept to be offered its part lands', async () => {
  for (const [weight, path] of [['optional', 'src/S2.ts'], ['minor', 'src/S2.ts'], ['optional', 'src/S1.ts'], ['minor', 'src/S1.ts']] as const) {
    const made = await reviewed()
    await made.read(['R1'], await made.build('S1-BUILD'))
    placeIn(made, 'S1-BUILD', [path])
    await made.find('L-1', 'S1-BUILD', { class: weight, stage: undefined, item: undefined })
    const isHeld = path === 'src/S2.ts'
    const said = [await lineOf(made) ?? '', ...(isHeld ? [(await made.call('land', { agent: 'S1-BUILD' })).text] : [])]
    // It stands in front of what gives the finding on.
    const isFirst = said.map((one) => /would add something nobody asked for, give it to nobody before the person's yes: .* Give it /.test(one))
    expect([weight, path, isFirst]).toEqual([weight, path, said.map(() => weight === 'optional')])
    if (weight !== 'optional' || !isHeld) continue
    // The call that it names.
    const open = [{ kind: 'action', text: 'Offer them a drawer that counts itself.', holder: 'coordinator', trigger: 'landed:S2' }]
    const close = [{ id: 'L-1', how: 'not a defect', evidence: 'It adds something, and is kept to be offered.' }]
    expect(await made.call('settle', { open, close })).toMatchObject({ exitCode: 0 })
    await expectLanding(made, 'kept to be offered', 'S1-BUILD', null)
    expect((await made.entries()).map(({ kind, trigger }) => [kind, trigger])).toEqual([['action', 'landed:S2']])
  }
})

// A finding without a class may matter, so its finder reads the repair as well.
for (const weight of ['minor', undefined] as const) test(`each who found something that is ${weight ?? 'not weighed'} reads the repair before it lands, and it lands though one calls it open`, async () => {
  const made = await reviewed()
  await made.read(['R1'], await made.build('S1-BUILD'))
  await expectLanding(made, 'first', 'S1-BUILD', null)
  await made.read(['W1'], tipOf(made), { stage: 'whole', item: 'S9', job: 'review-intent' })
  await made.find('L-1', 'R1', { class: weight })
  await made.find('L-2', 'W1', { stage: 'whole', class: weight })
  await made.pass()
  const fix = await made.build('S1-FIX', { job: 'fix', findings: ['L-1', 'L-2'] })
  await made.readAgain('W1', fix, ['L-2'])
  await expectLanding(made, 'one of two', 'S1-FIX', texts.gap({ kind: 'changed', item: 'S1', ids: ['L-1'] }, { by: 'S1-FIX' }))
  await made.readAgain('R1', fix, ['L-1'], 'open')
  await expectLanding(made, 'both', 'S1-FIX', null)
  expect((await made.entries()).map(({ id }) => id)).toEqual(['L-1'])
})

test("a turn's end names the small ones before the first repair, and behind it only where a person sees the change", async () => {
  const lineOn = async (face: boolean, isRepaired: boolean, isUnweighed = false): Promise<string | null> => {
    const made = await reviewed({ plan: { items: [planned('S1', 'The till', { face })] } })
    await made.read(['R1'], await made.build('S1-BUILD'))
    await made.find('L-1', 'R1', { class: 'minor' })
    if (isRepaired) {
      await made.pass()
      made.log('messaged', { agent: 'S1-BUILD', round: 2 })
      const path = `${shop}/agents/S1-BUILD.json`
      made.files.set(path, JSON.stringify({ ...(JSON.parse(made.files.get(path) ?? '') as object), rounds: 2 }))
      await made.pass()
      made.write('reports/S1-BUILD.2.json', { ...(JSON.parse(made.files.get(`${shop}/reports/S1-BUILD.1.json`) ?? '') as object), round: 2 })
      made.log('judged', { agent: 'S1-BUILD', round: 2, verdict: 'accepted', reason: null })
      await made.readAgain('R1', made.git(made.treeOf('S1-BUILD'), 'rev-parse', 'HEAD'), ['L-1'], 'open')
    }
    if (isUnweighed) await made.find('L-2', 'R1', { class: undefined })
    return lineOf(made)
  }
  const small = ['S1', 'S1-BUILD', ['L-1']] as const
  expect(await lineOn(false, false)).toContain(dueTexts.lesser(...small))
  expect(await lineOn(false, true)).toContain(dueTexts.accepted('S1', 'S1-BUILD'))
  expect(await lineOn(true, true)).toContain(dueTexts.seen(...small))
  // What nobody has weighed does not wait as what is small does.
  expect(await lineOn(false, true, true)).toContain(dueTexts.lesser('S1', 'S1-BUILD', ['L-2']))
})

test('where a writer found nothing to mend the refusal names a way that its own call does not close', async () => {
  const made = await reviewed()
  await made.read(['R1'], await made.build('S1-BUILD'))
  await made.find('L-1', 'R1', { class: 'minor' })
  await made.pass()
  made.log('messaged', { agent: 'S1-BUILD', round: 2 })
  made.write('agents/S1-BUILD.json', { ...(JSON.parse(made.files.get(`${shop}/agents/S1-BUILD.json`) ?? '') as object), rounds: 2 })
  await expectLanding(made, 'nothing was changed', 'S1-BUILD', 'Where that call finds nothing new')
  made.append('ledger/0001.jsonl', { id: 'L-1', at: made.now(), event: 'close', how: 'not a defect', evidence: 'S1-CHECK' })
  await expectLanding(made, 'as it says', 'S1-BUILD', null)
})

test('what nobody here could see keeps nothing from landing, and what is not met does', async () => {
  for (const [verdict, refusal] of [['not-seen', null], ['not-met', texts.open('S1', ['L-1'])]] as const) {
    const made = await reviewed()
    await made.read(['R1'], await made.build('S1-BUILD'), { report: { requirements: [{ id: 'REQ-1', verdict, evidence: 'Is the page friendly enough?' }] } })
    expect((await made.call('judge', { agent: 'R1', verdict: 'accepted' })).exitCode).toBe(0)
    await expectLanding(made, verdict, 'S1-BUILD', refusal)
    expect([verdict, await made.entries()]).toEqual([verdict, refusal === null ? [] : [expect.objectContaining({ requirement: 'REQ-1' })]])
  }
})

test('a round that changed nothing closes nothing the person or the coordinator named, and forgets no reading of the round before', async () => {
  const made = await reviewed()
  await made.read(['R1'], await made.build('S1-BUILD'))
  await made.find('L-1', '', { from: undefined, stage: undefined })
  await goOn(made, 'S1-BUILD')
  const gap = texts.gap({ kind: 'changed', item: 'S1', ids: ['L-1'] }, { by: 'S1-BUILD' })
  await expectLanding(made, 'nothing was changed', 'S1-BUILD', gap)
  expect(await lineOf(made)).toContain(gap)
  // Whoever reads the item from the start once that is mended stands for it, also behind one round more without a commit.
  await made.read(['R2'], made.further('S1-BUILD', 'mended'))
  await goOn(made, 'S1-BUILD', 3)
  await expectLanding(made, 'read in the round before', 'S1-BUILD', null)
  expect(await made.entries()).toEqual([])

  const quick = await reviewed({ session: { way: 'quick' } })
  await quick.build('S1-BUILD')
  await quick.find('L-1', '', { from: undefined, stage: undefined })
  await goOn(quick, 'S1-BUILD')
  await expectLanding(quick, 'at quick nobody reads', 'S1-BUILD', null)
})

/** What a turn's end names. */
async function lineOf(made: Reviewed): Promise<string | null> {
  const live = await findLiveSession(made.$, made.scope)
  if (live === null) throw new Error('no session is open')
  return (await dueLine(made.$, made.scope, live)).line
}
/** The next round of a writer, which has reported by now. */
async function goOn(made: Reviewed, name: string, round = 2): Promise<void> {
  await made.pass()
  made.log('messaged', { agent: name, round })
  made.write(`agents/${name}.json`, { ...(JSON.parse(made.files.get(`${shop}/agents/${name}.json`) ?? '') as object), rounds: round })
  await made.pass()
  made.write(`reports/${name}.${String(round)}.json`, { ...(JSON.parse(made.files.get(`${shop}/reports/${name}.1.json`) ?? '') as object), round })
  made.log('judged', { agent: name, round, verdict: 'accepted', reason: null })
}

test('what is mended and waits for the second of its finders is named with that reader, and not as something to mend', async () => {
  const made = await reviewed()
  await made.read(['R1'], await made.build('S1-BUILD'))
  await expectLanding(made, 'first', 'S1-BUILD', null)
  await made.read(['W1'], tipOf(made), { stage: 'whole', item: 'S9', job: 'review-intent' })
  await made.read(['U1'], tipOf(made), { stage: 'exercise', item: 'S9', job: 'exercise' })
  await made.find('L-1', 'W1', { stage: 'whole' })
  await made.find('L-2', 'U1', { stage: 'exercise' })
  const fix = await made.build('S1-FIX', { job: 'fix', findings: ['L-1', 'L-2'] })
  await made.readAgain('W1', fix, ['L-1'])
  expect(await lineOf(made)).toContain(texts.gap({ kind: 'changed', item: 'S1', ids: ['L-2'] }, { by: 'S1-FIX' }))
  await made.readAgain('U1', fix, ['L-2'])
  await expectLanding(made, 'both', 'S1-FIX', null)
})

test('a repair that was asked for by a message alone counts as the first one, so what its reading brings waits for the end', async () => {
  const made = await reviewed()
  await made.read(['R1'], await made.build('S1-BUILD'))
  await made.find('L-1', 'R1', { item: undefined, class: 'minor' })
  await goOn(made, 'S1-BUILD')
  await made.readAgain('R1', made.further('S1-BUILD', 'mended'), ['L-1'])
  await made.find('L-2', 'R1', { item: undefined, class: 'minor', from: 'R1 2 F1' })
  expect(await lineOf(made)).toContain(dueTexts.accepted('S1', 'S1-BUILD'))
})

test('a landing closes what its writer got by a message beside what its order names', async () => {
  const made = await landedOnce()
  await made.build('S1-FIX', { job: 'fix', findings: ['L-1'] })
  await made.find('L-9', '', { from: undefined, stage: undefined })
  await goOn(made, 'S1-FIX')
  await made.readAgain('W1', made.further('S1-FIX', 'the change as well'), ['L-1', 'L-9'], 'closed')
  // Its reader said so, and here the ledger says it first by the landing.
  const ledger = `${shop}/ledger/0001.jsonl`
  made.files.set(ledger, (made.files.get(ledger) ?? '').split('\n').filter((line) => !(line.includes('"L-9"') && line.includes('"close"'))).join('\n'))
  made.raise(() => ({ way: 'quick' }))
  await expectLanding(made, 'both causes', 'S1-FIX', null)
  // What another repair is to mend stays open.
  expect((await made.entries()).map(({ id }) => id)).toEqual(['L-2'])
})

test('where a finder cannot go on, whoever then reads the item from the start stands for it', async () => {
  const made = await reviewed()
  await made.read(['R1'], await made.build('S1-BUILD'))
  await made.find('L-1', 'R1')
  await goOn(made, 'S1-BUILD')
  const fix = made.further('S1-BUILD', 'mended')
  await expectLanding(made, 'nobody has read the repair', 'S1-BUILD', changedBy('S1-BUILD'))
  made.raise(({ stages = [] }) => ({ stages: stages.map((one) => ({ ...one, endedAt: made.now() })) }))
  await made.read(['R2'], fix)
  await expectLanding(made, 'read anew', 'S1-BUILD', null)
  expect(await made.entries()).toEqual([])

  // The same for a change of the coordinator's own, which closes what it mends before anybody has read it.
  const own = await reviewed()
  await own.read(['R1'], await own.change('src/S1.ts'))
  await own.find('L-1', 'R1')
  await own.pass()
  own.made.clock.now = Date.parse(own.now())
  const mend = await own.change('src/S1.ts', 'S1', 'mended\n')
  const missing = async () => (await lookAhead(own.$, own.scope, shop, [], true)).own?.map(({ gap }) => gap)
  expect([await own.entries(), await missing()]).toEqual([[], [{ kind: 'changed', item: 'S1' }]])
  await own.read(['R2'], mend)
  expect(await missing()).toEqual([])
  // The reading that found something says nothing of what is closed behind it.
  await own.find('L-2', 'R2')
  await own.pass()
  own.append('ledger/0001.jsonl', { id: 'L-2', at: own.now(), event: 'close', how: 'fixed', evidence: mend })
  expect(await missing()).toEqual([{ kind: 'changed', item: 'S1', ids: ['L-2'] }])
})

test('of a whole read in pieces a repair counts as read once each piece has its report, and else once one reader has reported', async () => {
  for (const isInPieces of [true, false]) {
    const made = await landedOnce()
    const repair = await made.change('src/S1.ts')
    await made.read(['P1', 'P2'], repair, { stage: 'whole', item: 'S9', job: 'review-proof', silent: ['P2'] })
    for (const number of isInPieces ? [1, 2] : []) {
      const path = `${shop}/briefs/P${String(number)}.md`
      made.files.set(path, `${made.files.get(path) ?? ''}## ${readerTexts.questions}\n\n${pieceTexts.piece({ number, count: 2 })}\n\n`)
    }
    // The first reads a later repair, so that the one before is all that is asked about.
    await made.find('L-8', 'P1', { stage: 'whole' })
    await made.readAgain('P1', await made.change('src/S1.ts', 'S1', 'mended\n'), ['L-8'])
    const gaps = async () => (await lookAhead(made.$, made.scope, shop, [], true)).own?.map(({ gap, by }) => [gap.kind, by])
    expect([isInPieces, await gaps()]).toEqual([isInPieces, isInPieces ? [['changed', repair]] : []])
    made.files.set(`${shop}/reports/P2.1.json`, (made.files.get(`${shop}/reports/P1.1.json`) ?? '').replace('"P1"', '"P2"'))
    made.log('judged', { agent: 'P2', round: 1, verdict: 'accepted', reason: null })
    expect([isInPieces, await gaps()]).toEqual([isInPieces, []])
  }
})

test('a turn that ends asks git as often about a repair, however much was read before', async () => {
  const count = async (readers: number): Promise<number> => {
    const made = await landedOnce()
    for (let index = 0; index < readers; index += 1) await made.read([`X${String(index)}`], tipOf(made), { stage: 'whole', item: 'S9', job: 'review-intent' })
    await made.readAgain('W1', await made.build('S1-FIX', { job: 'fix', findings: ['L-1'] }), ['L-1'])
    const { run } = made.$.process
    let calls = 0
    Object.assign(made.$.process, { run: (...given: Parameters<typeof run>) => ((calls += 1), run(...given)) })
    expect((await lookAhead(made.$, made.scope, shop, [{ item: 'S1', name: 'S1-FIX' }], false)).landings?.get('S1')?.gap).toBeNull()
    return calls
  }
  expect(await count(30)).toBe(await count(3))
})

test('whoever found something in a repair is asked about it too, also where the session has no branch', async () => {
  for (const branch of ['shop-1', null]) {
    const made = await landedOnce()
    const fix = await made.build('S1-FIX', { job: 'fix', findings: ['L-1'] })
    await made.read(['R2'], fix)
    await made.find('L-5', 'R2', { item: undefined })
    made.further('S1-FIX', 'mended')
    made.raise(() => ({ branch }))
    const { text } = await made.call('review', { stage: 'slice', item: 'S1', fix: 'S1-FIX' })
    expect([branch, fixReadingOf(text)?.entries]).toEqual([branch, ['L-5']])
  }
})

test("a commit of the coordinator's own is read for each thing it closed, also for what no reader found", async () => {
  const made = await reviewed()
  await made.read(['R1', 'R2'], await made.build('S1-BUILD'))
  await expectLanding(made, 'first', 'S1-BUILD', null)
  await made.find('L-1', 'R1', { class: 'minor' })
  await made.find('L-2', 'S1-BUILD', { stage: undefined })
  await made.find('L-3', 'R2', { class: 'minor' })
  await made.pass()
  made.made.clock.now = Date.parse(made.now())
  const fix = await made.change('src/S1.ts', 'S1', 'mended\n')
  expect(await made.entries()).toEqual([])
  const { text } = await made.call('review', { stage: 'slice', item: 'S1', fix })
  const messages = text.split('Reading of a fix').slice(1).map((part) => fixReadingOf(`Reading of a fix${part}`)?.entries)
  // Both are small, so one of the two finders answers for all of it.
  expect(messages).toEqual([['L-1', 'L-3', 'L-2']])
})

/** The names an answer of `review` has messages for, each with the findings and the page. */
const askedIn = (made: Reviewed, text: string) =>
  text.split(/(?=^Send \S+ this message)/m).flatMap((part) => {
    const [, to] = /^Send (\S+) this message/.exec(part) ?? []
    return to === undefined ? [] : [{ to, ids: fixReadingOf(part)?.entries ?? [], page: made.files.get(/`([^`]+\.md)`/.exec(part)?.[1] ?? '') ?? '' }]
  })

test('of all who found something small in a repair one who ran the program and one who only read answer for it', async () => {
  const shown = { harm: 'A sale is lost.', proof: 'node till.js prints 0.' }
  for (const weight of ['minor', 'important'] as const) {
    const made = await reviewed()
    await made.read(['R1'], await made.build('S1-BUILD'))
    await expectLanding(made, 'first', 'S1-BUILD', null)
    const at = tipOf(made)
    await made.read(['W1', 'W2'], at, { stage: 'whole', item: 'S9' })
    await made.read(['U1', 'U2'], at, { stage: 'exercise', item: 'S8', job: 'exercise' })
    const small = { class: 'minor' } as const
    for (const id of ['L-1', 'L-2']) await made.find(id, 'W1', { ...small, stage: 'whole' })
    await made.find('L-3', 'W2', { ...shown, class: weight, stage: 'whole' })
    await made.find('L-4', 'R1', small)
    await made.find('L-5', 'U1', { ...small, stage: 'exercise' })
    for (const id of ['L-6', 'L-7']) await made.find(id, 'U2', { ...small, stage: 'exercise' })
    await made.pass()
    made.made.clock.now = Date.parse(made.now())
    // The page says what was decided on one's own finding and on another one's.
    const as = ['L-1', 'L-3'].map((id) => ({ id, item: 'S1', as: `No lock for ${id}, one line in the readme.` }))
    expect(await made.call('settle', { fix: as })).toMatchObject({ exitCode: 0 })
    await made.pass()
    const fix = await made.change('src/S1.ts', 'S1', 'mended\n')

    // Whoever found the most answers for the others, and who found something that matters reads whatever the count.
    const [reader, own, handed, other] = weight === 'minor' ? (['W1', ['L-1', 'L-2'], ['L-3', 'L-4'], 'W2'] as const) : (['W2', ['L-3'], ['L-1', 'L-2', 'L-4'], 'W1'] as const)
    const first = await made.call('review', { stage: 'slice', fix })
    expect([weight, first.exitCode, askedIn(made, first.text)]).toEqual([weight, 1, []])
    const said = [fixMessageTexts.spared(['R1', other, 'U1']), fixMessageTexts.elsewhere(fix, [{ name: 'U2', stage: 'exercise' }, { name: reader, stage: 'whole' }])]
    expect([weight, first.text]).toEqual([weight, said.join(' ')])
    const { text } = await made.call('review', { stage: 'whole', fix })
    const [message, ...more] = askedIn(made, text)
    expect([weight, message?.to, [...(message?.ids ?? [])].toSorted(), more]).toEqual([weight, reader, [...own, ...handed].toSorted(), []])
    // The finder knows its own, and what somebody else found stands there with what shows it.
    expect([weight, message?.page.includes(fixMessageTexts.shownBy(shown.harm, shown.proof))]).toEqual([weight, weight === 'minor'])
    expect([weight, as.map((one) => message?.page.includes(fixMessageTexts.mendedAs(one.as)))]).toEqual([weight, [true, true]])

    // Their answer ends it for all of them, and nobody is asked a second time.
    await made.readAgain(reader, fix, [...own, ...handed])
    expect([weight, other, (await made.call('review', { stage: 'whole', fix })).text.includes('this message')]).toEqual([weight, other, false])
    const users = await made.call('review', { stage: 'exercise', fix })
    expect([weight, askedIn(made, users.text).map(({ to, ids }) => [to, [...ids].toSorted()])]).toEqual([weight, [['U2', ['L-5', 'L-6', 'L-7']]]])
    const lacks = async () => (await findUnreadItems(made.$, made.scope, await readStand(made.$, shop))).flatMap(({ gap }) => (gap?.kind === 'changed' ? (gap.ids ?? []) : []))
    expect([weight, [...(await lacks())].toSorted()]).toEqual([weight, ['L-5', 'L-6', 'L-7']])
    await made.readAgain('U2', fix, ['L-5', 'L-6', 'L-7'])
    expect([weight, await lacks()]).toEqual([weight, []])
  }
})

/** Claude Code lists these agents as ended, with a conversation of this size and their last request so long ago. */
async function letRest(made: Reviewed, names: readonly string[], { minutesAgo = 6, tokenCount = 100_001 } = {}): Promise<void> {
  const lastRequest = { at: (await made.$.clock.now()) - minutesAgo * 60_000 }
  const idOf = (name: string) => (JSON.parse(made.files.get(`${shop}/agents/${name}.json`) ?? '{}') as Partial<Helper>).agentId
  Object.assign(made.$, { agent: { list: () => Promise.resolve(names.map((name) => ({ id: idOf(name), status: 'completed', tokenCount, lastRequest }))) } })
}
/** The call of a new agent that an answer gives. */
const callIn = (text: string) => JSON.parse(/^\{\n[^]*?\n\}$/m.exec(text)?.[0] ?? '{}') as { readonly name?: string; readonly subagent_type?: string; readonly isolation?: string }
/** The new agent has gone out and calls these closed at this commit, or has not reported yet. */
async function heirReads(made: Reviewed, heir: string, fix: string, ids: readonly string[] | null): Promise<void> {
  const { job } = readFacts(made.files.get(`${shop}/briefs/${heir}.md`) ?? '', heir) ?? {}
  await made.pass()
  const record = { state: 'reported', type: `orchestra:${typeOf(job ?? 'build')}`, job: job ?? null, tree: null, branch: null, dispatchedAt: made.now() } as const
  for (const [file, text] of Object.entries(agentFiles(`of-${heir}`, heir, record))) made.files.set(file, text)
  if (ids === null) return
  const report = JSON.parse(made.files.get(`${shop}/reports/R1.1.json`) ?? '') as object
  made.write(`reports/${heir}.1.json`, { ...report, name: heir, at: made.now(), commit: fix, reread: ids.map((entry) => ({ entry, state: 'closed', evidence: 'Seen.' })) })
  expect(await made.call('judge', { agent: heir, verdict: 'accepted' })).toMatchObject({ exitCode: 0 })
}

test('a new agent on the job of the finder reads a repair in place of one whose conversation is long and rested for over five minutes, and the landing takes its report', { timeoutMs: loadLimit }, async () => {
  interface Kind { readonly job: Job; readonly stage?: 'exercise'; readonly path?: string; readonly isUser?: true }
  const kinds: Readonly<Record<string, Kind>> = {
    'who read code': { job: 'review-code' },
    'who read a text': { job: 'review-words', path: 'docs/till.md' },
    'who read for the intent': { job: 'review-intent' },
    'who tried it out': { job: 'exercise', stage: 'exercise' },
    'who read it and used it too': { job: 'review-proof', isUser: true },
  }
  const rests: readonly { readonly rest: string; readonly isFresh?: true; readonly isLate?: true; readonly given?: Parameters<typeof letRest>[2] }[] = [
    { rest: 'long and rested', isFresh: true },
    { rest: 'one more commit before anybody went out', isFresh: true, isLate: true },
    { rest: 'rested for four minutes', given: { minutesAgo: 4 } },
    { rest: 'short', given: { tokenCount: 100_000 } },
  ]
  for (const [kind, { job, stage = 'slice', path = 'src/S1.ts', isUser }] of Object.entries(kinds)) for (const { rest, isFresh, isLate, given } of rests) {
    // What does not depend on the job is seen on one.
    if ((isLate === true || rest === 'short') && job !== 'review-code') continue
    const name = `${kind}, ${rest}`
    const made = await reviewed()
    const built = await made.build('S1-BUILD')
    if (stage === 'exercise') await made.read(['R0'], built)
    await made.read(['R1'], built, { job, stage })
    const order = `${shop}/briefs/R1.md`
    const [flows, list] = [`- ${readerTexts.flows(['"Buy tea"'])}`, '/plugin/checklists/own.md']
    made.files.set(order, `${made.files.get(order) ?? ''}${flows}\n\n## ${briefTexts.checklists}\n\n- \`${list}\`\n\n${isUser === true ? `${readerTexts.useFirst}\n` : ''}`)
    await made.find('L-1', 'R1', { stage, harm: 'A sale is lost.', proof: 'node till.js prints 0.' })
    await goOn(made, 'S1-BUILD')
    const fix = made.commit(made.treeOf('S1-BUILD'), path, 'mended\n')
    await letRest(made, ['R1'], given)
    const { exitCode, text } = await made.call('review', { stage, fix: 'S1-BUILD' })
    expect([name, exitCode, askedIn(made, text).map(({ to }) => to)]).toEqual([name, 0, isFresh === true ? [] : ['R1']])
    if (isFresh !== true) continue

    // Its order and its first message ask what R1 would have been asked, and the page says all that R1 knew.
    const sent = callIn(text)
    const { name: heir = '' } = sent
    const own = made.files.get(`${shop}/briefs/${heir}.md`) ?? ''
    const reading = newestFixReading(made.files.get(`${shop}/messages/${heir}.md`) ?? '', null)
    expect(reading).toMatchObject({ commit: fix, entries: ['L-1'] })
    expect([own.includes(headTexts.succeeds('R1')), own.includes(briefTexts.readFor('R1')), own.includes(`Diff: ${reading?.diff ?? ''}`)]).toEqual([true, true, true])
    const page = made.files.get(/`([^`]+fix-\d+\.md)`/.exec(own)?.[1] ?? '')
    expect(page).toContain(fixMessageTexts.shownBy('A sale is lost.', 'node till.js prints 0.'))

    // It goes out as what R1 was, and who has a shell has a tree at that commit too. Whoever has used nothing yet is told how.
    const [isRunner, isUse] = [typeOf(job) === 'runner', job === 'exercise' || isUser === true]
    expect([name, sent]).toEqual([name, expect.objectContaining({ subagent_type: `orchestra:${typeOf(job)}` })])
    expect([name, sent.isolation]).toEqual([name, isRunner ? 'worktree' : undefined])
    expect([name, readFacts(own, heir)]).toEqual([name, expect.objectContaining({ job, commit: fix, checklists: [list] })])
    const has = [flows, frozenTexts.tryThere, frozenTexts.useFor('/plugin/jobs/exercise.md')].map((one) => own.includes(one))
    expect([name, has, page?.includes(fixMessageTexts.useAgain)]).toEqual([name, [true, isRunner, isUse], false])

    // Before it has gone out the same call names it again and orders nobody else.
    const orders = (): number => [...made.files.keys()].filter((file) => file.startsWith(`${shop}/briefs/`)).length
    const count = orders()
    const again = await made.call('review', { stage, fix: 'S1-BUILD' })
    expect([name, again.exitCode, callIn(again.text), orders()]).toEqual([name, 0, sent, count])

    // One more commit before it has gone out leaves its order behind, and the answer names what takes that back.
    if (isLate === true) {
      made.further('S1-BUILD', 'mended better')
      const next = () => made.call('review', { stage, fix: 'S1-BUILD' })
      expect(await next()).toEqual({ exitCode: 1, text: frozenTexts.finderReads([heir], [heir]) })
      expect(frozenTexts.finderReads([heir], [heir])).toContain('`discard`')
      expect(await made.call('discard', { agent: heir, reason: 'One more commit came.' })).toMatchObject({ exitCode: 0 })
      expect(await next()).toMatchObject({ exitCode: 0 })
      continue
    }

    // Its report counts as that of R1 would, and nothing lands without one.
    await expectLanding(made, `${name}: nobody has read the repair`, 'S1-BUILD', changedBy('S1-BUILD'))
    await heirReads(made, heir, fix, null)
    await expectLanding(made, `${name}: it has gone out and not reported`, 'S1-BUILD', changedBy('S1-BUILD'))
    await heirReads(made, heir, fix, ['L-1'])
    await expectLanding(made, `${name}: it has read the repair`, 'S1-BUILD', null)
    expect(await made.entries()).toEqual([])
  }
})

test('a repair of what one read and another tried out has a new agent in place of each, and lands once both have reported', async () => {
  const made = await reviewed()
  const built = await made.build('S1-BUILD')
  await made.read(['R1'], built)
  await made.read(['U1'], built, { job: 'exercise', stage: 'exercise' })
  await made.find('L-1', 'R1')
  await made.find('L-2', 'U1', { stage: 'exercise' })
  await goOn(made, 'S1-BUILD')
  const fix = made.further('S1-BUILD', 'mended')
  await letRest(made, ['R1', 'U1'])
  const readers = [['slice', 'orchestra:reviewer', 'L-1', texts.gap({ kind: 'changed', item: 'S1', ids: ['L-2'] }, { by: 'S1-BUILD' })], ['exercise', 'orchestra:runner', 'L-2', null]] as const
  for (const [stage, type, id, refusal] of readers) {
    const { name = '', subagent_type: own } = callIn((await made.call('review', { stage, fix: 'S1-BUILD' })).text)
    expect([stage, own]).toEqual([stage, type])
    await heirReads(made, name, fix, [id])
    await expectLanding(made, stage, 'S1-BUILD', refusal)
  }
})

test('before a part lands one who ran it and one who read it answer for all too, and it waits for both', async () => {
  for (const [name, isTried] of [['tried out', true], ['only read', false]] as const) {
    const made = await reviewed({ session: { way: 'thorough' } })
    const built = await made.build('S1-BUILD')
    await made.read(['R1', 'R2'], built)
    if (isTried) await made.read(['U1'], built, { stage: 'exercise', job: 'exercise' })
    const small = { class: 'minor' } as const
    await made.find('L-1', 'R1', small)
    for (const id of ['L-2', 'L-3']) await made.find(id, 'R2', small)
    if (isTried) await made.find('L-4', 'U1', { ...small, stage: 'exercise' })
    // A message has the writer mend them, so its landing would close all four.
    await made.pass()
    made.log('messaged', { agent: 'S1-BUILD', round: 2 })
    made.write('agents/S1-BUILD.json', { ...(JSON.parse(made.files.get(`${shop}/agents/S1-BUILD.json`) ?? '') as object), rounds: 2 })
    await made.pass()
    const fix = made.further('S1-BUILD', 'mended')
    made.write('reports/S1-BUILD.2.json', { ...(JSON.parse(made.files.get(`${shop}/reports/S1-BUILD.1.json`) ?? '') as object), round: 2, at: made.now() })
    made.log('judged', { agent: 'S1-BUILD', round: 2, verdict: 'accepted', reason: null })
    const readers = [['slice', 'R2', ['L-1', 'L-2', 'L-3']], ...(isTried ? [['exercise', 'U1', ['L-4']] as const] : [])] as const
    const left = isTried ? texts.gap({ kind: 'changed', item: 'S1', ids: ['L-4'] }, { by: 'S1-BUILD' }) : null
    for (const [stage, reader, ids] of readers) {
      const { text } = await made.call('review', { stage, fix: 'S1-BUILD' })
      expect([name, askedIn(made, text).map((one) => [one.to, [...one.ids].toSorted()])]).toEqual([name, [[reader, ids]]])
      await made.readAgain(reader, fix, ids)
      await expectLanding(made, `${name}, ${reader}`, 'S1-BUILD', reader === 'R2' ? left : null)
    }
  }
})

/** S1 has landed, a person sees it, and these small findings of W1's are mended a last time, but what the report names. */
async function mendLast(ids: readonly string[], report: object = {}, more: Partial<LedgerEntry> = {}, job: 'fix' | 'build' = 'fix'): Promise<Reviewed> {
  const made = await reviewed({ plan: { items: [planned('S1', 'The till', { face: true })] } })
  await made.read(['R1'], await made.build('S1-BUILD'))
  await expectLanding(made, 'first', 'S1-BUILD', null)
  await made.read(['W1'], tipOf(made), { stage: 'whole', item: 'S9', job: 'review-intent' })
  for (const id of ids) {
    await made.find(id, 'W1', { stage: 'whole', class: 'minor', ...(id === 'L-2' ? more : {}) })
    made.give(id, { repair: lastRepair })
  }
  await made.build('S1-FIX', { job, findings: job === 'fix' ? ids : [] })
  made.write('reports/S1-FIX.1.json', { ...(JSON.parse(made.files.get(`${shop}/reports/S1-FIX.1.json`) ?? '') as object), ...report })
  return made
}

test('the last repair lands unread, but for what its writer did not mend, which no landing closes', { timeoutMs: loadLimit }, async () => {
  const idsOf = async (made: Reviewed): Promise<readonly string[]> => (await made.entries()).map(({ id }) => id)
  const all = await mendLast(['L-1', 'L-2'])
  expect(await lineOf(all)).toContain(dueTexts.accepted('S1', 'S1-FIX'))
  await expectLanding(all, 'all of it is mended', 'S1-FIX', null)
  expect(await idsOf(all)).toEqual([])

  for (const field of ['wrongInBrief', 'notVerified', 'questions']) {
    const made = await mendLast(['L-1', 'L-2'], { [field]: ['L-2: its proof does not show the fault.'] })
    await expectLanding(made, field, 'S1-FIX', changedBy('S1-FIX'))
    const fix = made.git(made.treeOf('S1-FIX'), 'rev-parse', 'HEAD')
    await made.readAgain('W1', fix, ['L-1'])
    await expectLanding(made, field, 'S1-FIX', texts.gap({ kind: 'changed', item: 'S1', ids: ['L-2'] }, { by: 'S1-FIX' }))
    await made.readAgain('W1', fix, ['L-2'], 'open')
    await expectLanding(made, field, 'S1-FIX', null)
    expect(await idsOf(made)).toEqual(['L-2'])
  }

  // A question that was answered since keeps nothing, once the next round has reported.
  const answered = await mendLast(['L-1'], { questions: ['May L-1 be a line of its own?'] })
  answered.log('messaged', { agent: 'S1-FIX', round: 2 })
  answered.write('agents/S1-FIX.json', { ...(JSON.parse(answered.files.get(`${shop}/agents/S1-FIX.json`) ?? '') as object), rounds: 2 })
  await expectLanding(answered, 'the round of the answer has not reported', 'S1-FIX', changedBy('S1-FIX'))
  answered.write('reports/S1-FIX.2.json', { ...(JSON.parse(answered.files.get(`${shop}/reports/S1-FIX.1.json`) ?? '') as object), round: 2, questions: [] })
  await expectLanding(answered, 'mended behind the answer', 'S1-FIX', null)

  // Without its fields nobody can say what was mended.
  const lost = await mendLast(['L-1', 'L-2'])
  lost.write('reports/S1-FIX.1.json', { name: 'S1-FIX', round: 1, at: lost.now(), unstructured: 'I mended the first one.' })
  await expectLanding(lost, 'its last text alone', 'S1-FIX', changedBy('S1-FIX'))
  lost.files.delete(`${shop}/reports/S1-FIX.1.json`)
  await expectLanding(lost, 'no report', 'S1-FIX', changedBy('S1-FIX'))

  // No reader answers for what the coordinator opened itself, so whoever reads this is asked, or the landing says it.
  const coordinators = () => mendLast(['L-1', 'L-2'], { notVerified: ['L-2: no proof of it could be made.'] }, { from: undefined, stage: undefined })
  const asked = await coordinators()
  await expectLanding(asked, 'of the coordinator', 'S1-FIX', changedBy('S1-FIX'))
  await asked.readAgain('W1', asked.git(asked.treeOf('S1-FIX'), 'rev-parse', 'HEAD'), ['L-1'])
  await expectLanding(asked, 'nobody was asked', 'S1-FIX', texts.gap({ kind: 'changed', item: 'S1', ids: ['L-2'] }, { by: 'S1-FIX' }))

  const own = await coordinators()
  const said = texts.unmended('S1', 'S1-FIX', ['L-2'])
  const tip = own.git(own.treeOf('S1-FIX'), 'rev-parse', 'HEAD')
  await own.readAgain('W1', tip, ['L-1'])
  await own.read(['R9'], tip)
  await expectLanding(own, 'read, and not mended', 'S1-FIX', said)
  expect(await lineOf(own)).toContain(dueTexts.heldBack('S1', said))
  own.give('L-2', { item: null })
  await expectLanding(own, 'taken off the item', 'S1-FIX', null)
  expect(await idsOf(own)).toEqual(['L-2'])
})

const bill = 'It prints a bill.'
/** The person wants one thing more of S1, from this source, or that in other words. */
function wish(made: Reviewed, source = 'sentence 1', statement = bill): void {
  const { requirements = [], items = [], ...plan } = JSON.parse(made.files.get(`${shop}/plan.json`) ?? '') as Plan
  const asked = items.map((one) => (one.id === 'S1' ? { ...one, requirements: [...new Set([...one.requirements, 'REQ-9'])] } : one))
  made.write('plan.json', { ...plan, items: asked, requirements: [...requirements.filter(({ id }) => id !== 'REQ-9'), { id: 'REQ-9', statement, source, proof: 'node --test', kind: 'test' }] })
}
/** The order of this reader has it in its first words. */
function hold(made: Reviewed, reader: string): void {
  const path = `${shop}/briefs/${reader}.md`
  made.files.set(path, `${made.files.get(path) ?? ''}## ${briefTexts.heldLines}\n\n- ${briefTexts.requirement('REQ-9', bill, 'sentence 1', 'test: node --test')}\n\n`)
}
/** The last report of this reader has a verdict on it. */
function answers(made: Reviewed, reader: string, round: number): void {
  const path = `reports/${reader}.${String(round)}.json`
  const report = JSON.parse(made.files.get(`${shop}/${path}`) ?? '') as object
  made.write(path, { ...report, requirements: [{ id: 'REQ-9', verdict: 'met', evidence: 'Line 4.' }] })
}

test('a repair is no last one where its writer was to do more than mend, or it was named so in an earlier session', async () => {
  const cases: readonly (readonly [string, 'fix' | 'build', (made: Reviewed) => Promise<void> | void, boolean])[] = [
    ['it was sent out to build', 'build', () => undefined, false],
    ['the person asked for more since', 'fix', (made) => { wish(made) }, false],
    ['what it is to meet was read', 'fix', (made) => { wish(made); hold(made, 'W1') }, true],
    ['that has other words since', 'fix', (made) => { hold(made, 'W1'); wish(made, 'sentence 1', 'It prints a bill in euros.') }, false],
    // The repair before this one was read with it.
    ['its finder has answered for it', 'fix', async (made) => { wish(made); await made.readAgain('W1', tipOf(made), []); answers(made, 'W1', 2) }, true],
    ['a finding asks for it', 'fix', (made) => { wish(made, 'derived: L-1') }, true],
    ['the session began since', 'fix', (made) => { made.raise(() => ({ start: made.now() })) }, false],
  ]
  for (const [name, job, arrange, isLast] of cases) {
    const made = await mendLast(['L-1'], {}, {}, job)
    await arrange(made)
    await expectLanding(made, name, 'S1-FIX', isLast ? null : changedBy('S1-FIX'))
    expect([name, (await made.entries()).length]).toEqual([name, isLast ? 0 : 1])
  }
})

test('a repair is no last one where something that matters was closed by hand with a commit of its branch', async () => {
  for (const weight of ['minor', 'important'] as const) {
    const made = await mendLast(['L-1'])
    await made.find('L-2', 'W1', { stage: 'whole', class: weight, item: undefined })
    if (weight === 'minor') made.give('L-2', { repair: lastRepair })
    const evidence = made.git(made.treeOf('S1-FIX'), 'rev-parse', 'HEAD').slice(0, 7)
    made.append('ledger/0001.jsonl', { id: 'L-2', at: made.now(), event: 'close', how: 'fixed', evidence })
    await expectLanding(made, weight, 'S1-FIX', weight === 'minor' ? null : changedBy('S1-FIX'))
  }
})

test('an important finding keeps work from landing until it is mended and read, or the person lets it stand', async () => {
  const cases: readonly (readonly [string, object, string | null])[] = [
    ['open', {}, texts.open('S1', ['L-1'])],
    ['asked and not answered', { holder: 'person' }, texts.open('S1', ['L-1'])],
    ['decided and not left so', { ruling: 1 }, texts.open('S1', ['L-1'])],
    ['let stand', { holder: 'person', ruling: 1 }, null],
    ['a requirement that is not met', { from: 'R1 1 REQ-7', requirement: 'REQ-7' }, texts.open('S1', ['L-1'])],
    ['a minor one', { class: 'minor' }, null],
  ]
  for (const [name, fields, refusal] of cases) {
    const made = await reviewed()
    await made.read(['R1'], await made.build('S1-BUILD'))
    await made.find('L-1', 'R1')
    if (Object.keys(fields).length > 0) made.give('L-1', fields)
    await expectLanding(made, name, 'S1-BUILD', refusal)
    // What the person let stand stays open.
    expect((await made.entries()).map(({ id }) => id)).toEqual(['L-1'])
  }
})

/** S1 has landed, and a reader of the whole found two things in it, each with a cause of its own. */
async function landedOnce(given?: Parameters<typeof reviewed>[0]): Promise<Reviewed> {
  const made = await reviewed(given)
  await made.read(['R1'], await made.build('S1-BUILD'))
  await expectLanding(made, 'first', 'S1-BUILD', null)
  await made.read(['W1'], tipOf(made), { stage: 'whole', item: 'S9', job: 'review-intent' })
  await made.find('L-1', 'W1', { stage: 'whole' })
  await made.find('L-2', 'W1', { stage: 'whole' })
  return made
}

test("a repair of what has landed waits for the finder's own reading, and its landing closes the findings it names alone", async () => {
  const items = [planned('S1', 'The till', { tier: 'high' }), planned('S2', 'The drawer')]
  for (const given of [{}, { plan: { items } }]) {
    const made = await landedOnce(given)
    if ('plan' in given) made.raise(() => ({ way: 'thorough' }))
    const fix = await made.build('S1-FIX', { job: 'fix', findings: ['L-1'] })
    await expectLanding(made, 'nobody read the fix', 'S1-FIX', changedBy('S1-FIX'))
    await made.readAgain('W1', fix, ['L-1'])
    await expectLanding(made, 'read by its finder', 'S1-FIX', null)
    expect((await made.entries()).map(({ id }) => id)).toEqual(['L-2'])
  }
})

test('a change to what somebody was sent to try out before asks for its flow once more, and nothing else does', async () => {
  const exercise = { stage: 'exercise', job: 'exercise', item: 'S9' } as const
  const items = [planned('S1', 'The till', { flows: ['Buy'] }), planned('S2', 'The drawer', { flows: ['Count'] })]
  /** S1 has landed, and somebody was sent to try out all of the session unless `isTried` says otherwise. */
  const begin = async (isTried = true, plan = { items }): Promise<Reviewed> => {
    const made = await landedOnce({ session: { way: 'thorough' }, plan })
    if (isTried) await made.read(['U1'], tipOf(made), { ...exercise, silent: ['U1'] })
    return made
  }
  const mend = async (made: Reviewed): Promise<string> => {
    await made.readAgain('W1', await made.build('S1-FIX', { job: 'fix', findings: ['L-1'] }), ['L-1'])
    return (await made.call('land', { agent: 'S1-FIX' })).text
  }
  const change = async (made: Reviewed, item: string): Promise<string> =>
    (await made.call('land', { commit: made.commit('/shop', `src/${item}.ts`, 'more\n'), item })).text
  const cases: readonly (readonly [string, () => Promise<string>, boolean])[] = [
    ['a repair', async () => mend(await begin()), true],
    ["the coordinator's own", async () => change(await begin(), 'S1'), true],
    ['nobody was sent', async () => mend(await begin(false)), false],
    ['an item on no flow', async () => mend(await begin(true, { items: [planned('S1', 'The till'), planned('S2', 'The drawer')] })), false],
    // The end asks for all of it to be tried out then.
    ['an item that came since', async () => change(await begin(), 'S2'), false],
    [
      'its writer went on after it was tried out by itself',
      async () => {
        const made = await reviewed({ session: { way: 'thorough' }, plan: { items } })
        await made.read(['U1'], await made.build('S1-BUILD'), { ...exercise, item: 'S1' })
        await made.read(['R1'], made.further('S1-BUILD', 'more'))
        return (await made.call('land', { agent: 'S1-BUILD' })).text
      },
      true,
    ],
    [
      'its writer made one commit more behind that, which changes no file',
      async () => {
        const made = await reviewed({ session: { way: 'thorough' }, plan: { items } })
        await made.read(['U1'], await made.build('S1-BUILD'), { ...exercise, item: 'S1' })
        const tree = made.treeOf('S1-BUILD')
        made.git(tree, 'commit', '--allow-empty', '-m', 'The till adds up')
        await made.read(['R1'], made.git(tree, 'rev-parse', 'HEAD'))
        return (await made.call('land', { agent: 'S1-BUILD' })).text
      },
      false,
    ],
  ]
  for (const [name, land, isAsked] of cases) {
    const text = await land()
    expect([name, text]).toEqual([name, expect.stringMatching(/ is in your project now: | is recorded as your own /)])
    expect([name, text.includes(landTexts.tryAgain('S1')) || text.includes(landTexts.tryAgain('S2'))]).toEqual([name, isAsked])
  }
  // Whoever tried it out found a fault and is sent its repair, so a second one would only try the same again.
  const found = await begin()
  await found.find('L-3', 'U1', { stage: 'exercise' })
  expect(await change(found, 'S1')).toContain('reads this repair by `review` with "fix" has tried it again')
})

test('in a review what an agent repairs lands once whoever found it has read it, also outside the part', async () => {
  const items = [planned('S1', 'The till', { stage: 'slice' }), planned('S2', 'The sum')]
  const made = await reviewed({ kind: 'review', plan: { items } })
  await made.read(['R1'], tipOf(made))
  // An open finding is the result of a review, and holds nothing.
  await made.find('L-1', 'R1', { item: 'S2' })
  const built = await made.build('S2-BUILD', { item: 'S2' })
  const span = { range: `${made.began.slice(0, 12)}..${built.slice(0, 12)}` }
  await expectLanding(made, 'not read', 'S2-BUILD', texts.gap({ kind: 'changed', item: 'S2', span }, { by: 'S2-BUILD', isReview: true }))
  await made.readAgain('R1', built, ['L-9'])
  await expectLanding(made, 'read for something else', 'S2-BUILD', texts.gap({ kind: 'changed', item: 'S2', ids: ['L-1'] }, { by: 'S2-BUILD', isReview: true }))
  // One it calls open is not mended, and what it found besides, which nobody chose, stays the result alone.
  await made.readAgain('R1', built, ['L-1'], 'open')
  await made.find('L-3', 'R1', { item: undefined, from: 'R1 3 F1' })
  await expectLanding(made, 'called open', 'S2-BUILD', texts.open('S2', ['L-1']))
  made.give('L-1', { item: 'S2' })
  await goOn(made, 'S2-BUILD')
  await made.readAgain('R1', made.further('S2-BUILD', 'mended'), ['L-1'])
  await expectLanding(made, 'read', 'S2-BUILD', null)
  expect((await made.entries()).map(({ id }) => id)).toEqual(['L-3'])
})

test("in a review a small thing the person chose is mended before its repair lands, and a commit of the coordinator's own waits for its finder", async () => {
  const items = [planned('S1', 'The till', { stage: 'slice' }), planned('S2', 'The sum')]
  const made = await reviewed({ kind: 'review', plan: { items } })
  await made.read(['R1'], tipOf(made))
  await made.find('L-1', 'R1', { item: 'S2', class: 'minor' })
  await made.readAgain('R1', await made.build('S2-BUILD', { item: 'S2' }), ['L-1'], 'open')
  // No repair of all that is small comes at the end of a review.
  expect(await lineOf(made)).toContain(dueTexts.lesser('S2', 'S2-BUILD', ['L-1']))

  const own = await reviewed({ kind: 'review', plan: { items } })
  await own.read(['R1', 'R2'], tipOf(own))
  await own.find('L-1', 'R1', { item: 'S2' })
  await own.find('L-2', 'R2', { item: 'S2' })
  await own.pass()
  own.made.clock.now = Date.parse(own.now())
  const mend = await own.change('src/S2.ts', 'S2')
  await own.readAgain('R1', mend, ['L-1'])
  const missing = async () => (await lookAhead(own.$, own.scope, shop, [], true)).own?.map(({ gap }) => (gap.kind === 'changed' ? gap.ids : gap))
  expect(await missing()).toEqual([['L-2']])
  await own.readAgain('R2', mend, ['L-2'])
  expect(await missing()).toEqual([])
})

test('a repair whose own reader calls the finding open does not land, and one of another cause does', async () => {
  const made = await landedOnce()
  const fix = await made.build('S1-FIX', { job: 'fix', findings: ['L-1'] })
  // Its reader is asked for what this order names, and for what the agent was given behind it.
  const askedFor = async (): Promise<readonly string[] | undefined> => {
    const { text } = await made.call('review', { stage: 'whole', fix: 'S1-FIX' })
    return fixReadingOf(text)?.entries
  }
  expect(await askedFor()).toEqual(['L-1'])
  await made.find('L-3', 'W1', { stage: 'whole' })
  expect(await askedFor()).toEqual(['L-1', 'L-3'])
  made.append('ledger/0001.jsonl', { id: 'L-3', at: made.now(), event: 'close', how: 'moot', evidence: 'It was none.' })
  // A reading that was sent back read nothing, so the same is asked again.
  await made.readAgain('W1', fix, [])
  expect(await askedFor()).toBeUndefined()
  made.log('judged', { agent: 'W1', round: 2, verdict: 'sent-back', reason: 'Look once more.' })
  expect(await askedFor()).toEqual(['L-1'])
  await made.readAgain('W1', fix, ['L-1'], 'open')
  await expectLanding(made, 'read as open', 'S1-FIX', texts.open('S1', ['L-1']))
  // Nor does what was known before, though nobody has given it to the item yet.
  await made.find('L-4', 'R1', { item: undefined })
  const other = await made.build('S1-FIX-B', { job: 'fix', findings: ['L-2'] })
  await made.readAgain('W1', other, ['L-2'])
  await expectLanding(made, 'another cause', 'S1-FIX-B', null)

  // Who takes a failed repair up holds it too, whatever its own order names.
  const heir = await landedOnce()
  await heir.readAgain('W1', await heir.build('S1-FIX', { job: 'fix', findings: ['L-1', 'L-2'] }), ['L-1', 'L-2'], 'open')
  const taken = await heir.build('S1-FIX-2', { job: 'fix', findings: ['L-2'] })
  const order = `${shop}/briefs/S1-FIX-2.md`
  heir.files.set(order, (heir.files.get(order) ?? '').replace('\n\n', `\n${headTexts.succeeds('S1-FIX')}\n\n`))
  await heir.readAgain('W1', taken, ['L-2'])
  await expectLanding(heir, 'a repair taken up', 'S1-FIX-2', texts.open('S1', ['L-1']))

  // And what the reader of a repair finds in it keeps it, though another order names it.
  const broken = await landedOnce()
  await broken.readAgain('W1', await broken.build('S1-FIX', { job: 'fix', findings: ['L-1'] }), ['L-1'])
  await broken.find('L-7', 'W1', { from: 'W1 2 F1', stage: 'whole' })
  await broken.build('S1-FIX-B', { job: 'fix', findings: ['L-7'] })
  await expectLanding(broken, 'a fault the repair brought', 'S1-FIX', texts.open('S1', ['L-7']))

  // What was closed and is open again has another id and is on no item, and its finder is asked about it all the same.
  const again = await landedOnce()
  await again.build('S1-FIX', { job: 'fix', findings: ['L-1'] })
  again.append('ledger/0001.jsonl', { id: 'L-1', at: again.now(), event: 'close', how: 'fixed', evidence: 'It reads right.' })
  await again.find('L-5', 'W1', { from: 'W1 1 F1', stage: 'whole', item: undefined })
  expect(fixReadingOf((await again.call('review', { stage: 'whole', fix: 'S1-FIX' })).text)?.entries).toEqual(['L-5'])
})

/** S1 was mended and read again so often, and L-1 is open on it each time. The dialog is given these answers. */
async function mended(rounds: number, answers: readonly string[] = [], files: Readonly<Record<string, string>> = {}): Promise<Reviewed> {
  const made = await reviewed({ answers, files })
  await made.read(['R1'], await made.build('S1-BUILD'))
  await made.find('L-1', 'R1')
  for (let round = 1; round <= rounds; round += 1) await mendOnce(made, `round ${String(round)}`)
  return made
}
const mendOnce = (made: Reviewed, text: string): Promise<void> =>
  made.readAgain('R1', made.further('S1-BUILD', text), ['L-1'], 'open')

/** What a question lists below its first line, but what an answer does. */
const listIn = (text = ''): readonly string[] => text.split('\n').filter((line) => line.startsWith('- ') || line.includes(' noted here. '))

const holds = ({ $, scope }: Reviewed) => roundsHold($).ask(scope, 'S1-BUILD')
const refuses = ({ $, scope }: Reviewed, findings?: readonly string[]) =>
  fixRefusal($).ask({ job: 'fix', item: planned('S1', 'The till'), folder: shop, scope, input: { job: 'fix', item: 'S1', findings } } as unknown as RefusalFacts)

/** The question on S1 behind its second round, with these lines. */
const asked = (...lines: readonly string[]) => ({ head: texts.asks('S1', 'The till', 2), lines, rest: null, unweighed: [] })
/** How `find` words what a finding does. */
const off = (id: string): string => `- The sum is off (${id}) (${id})`

/**
 * Claude puts the question on S1 in words of its own, with a line for each of these findings, and this comes of the dialog as
 * `mod/events/questions.ts` writes it. `null` is one that the person closes, and `away` one that never opens.
 */
async function claudeAsks(made: Reviewed, lines: readonly string[], answer: string | null, isAway = false): Promise<void> {
  const { $, scope } = made
  await made.pass()
  const question = [asked().head, texts.still, ...lines, texts.means].join('\n')
  const put = { question, options: [texts.another, texts.accept], recommended: null, note: null }
  if (answer === null) {
    await (isAway ? holdForPerson : leaveUnanswered)($, scope, { ...put, meanings: 'Another round: once more.' })
    return
  }
  const waiting = matchQuestion(await made.entries(), question)
  const recorded = await recordRulings($, scope, [asDialogRuling({ ...put, answer })])
  const [ruling = 0] = recorded?.kind === 'recorded' ? recorded.numbers : []
  if (waiting !== null) await closeByRuling($, scope, [{ id: waiting.id, ruling }])
}

test('behind the first repair a message for what is small alone is refused, and one about anything else goes', async () => {
  /** S1 was mended and read once, by which L-1 is closed, and the small L-2 came with that reading. */
  const begin = async (plan?: Partial<Plan>): Promise<Reviewed> => {
    const made = await reviewed(plan === undefined ? {} : { plan })
    await made.read(['R1'], await made.build('S1-BUILD'))
    await made.find('L-1', 'R1')
    await goOn(made, 'S1-BUILD')
    await made.readAgain('R1', made.further('S1-BUILD', 'mended'), ['L-1'])
    await made.find('L-2', 'R1', { item: undefined, class: 'minor', from: 'R1 2 F1' })
    return made
  }
  /** What the writer met beside its task, as `judge` enters it. */
  const met = (made: Reviewed) => made.find('L-3', 'S1-BUILD', { class: undefined, stage: undefined, item: undefined, from: 'S1-BUILD 2 B1' })
  const stops = (made: Reviewed): void => { made.log('notLanded', { agent: 'S1-BUILD' }) }
  const ruled = (made: Reviewed): void => {
    const line = { id: 'L-9', at: made.now() }
    made.append('ledger/0001.jsonl', { ...line, event: 'open', kind: 'question', text: 'Which sum?', holder: 'coordinator', agent: 'S1-BUILD' })
    made.append('ledger/0001.jsonl', { ...line, event: 'close', how: 'ruled', evidence: 'ruling 1' })
  }
  const passing: readonly (readonly [string, (made: Reviewed) => unknown])[] = [
    ['something that matters is open', (made) => made.find('L-3', 'R1', { item: undefined, from: 'R1 2 F2' })],
    ['a requirement is not met', (made) => made.find('L-3', 'R1', { item: undefined, from: 'R1 2 REQ-1', requirement: 'REQ-1' })],
    ['the coordinator weighed it anew', (made) => made.call('settle', { weigh: [{ id: 'L-2', class: 'important' }], fix: [{ id: 'L-2', item: 'S1' }] })],
    ['nobody has weighed one that it was given', async (made) => { await met(made); await made.call('settle', { fix: [{ id: 'L-3', item: 'S1' }] }) }],
    ['the coordinator weighed what was met beside the task', async (made) => { await met(made); await made.call('settle', { weigh: [{ id: 'L-3', class: 'important' }] }) }],
    ['the landing stopped at its work', stops],
    ['another check keeps it from landing', (made) => made.files.set('/shop/src/S1.ts', 'mine\n')],
    ['its report was sent back', (made) => { made.log('judged', { agent: 'S1-BUILD', round: 2, verdict: 'sent-back', reason: 'A check fails.' }) }],
    ['it asks something', (made) => { made.append('ledger/0001.jsonl', { id: 'L-9', at: made.now(), event: 'open', kind: 'question', text: 'Which sum?', holder: 'coordinator', agent: 'S1-BUILD' }) }],
    ['the person has answered what it asks', ruled],
    ["it waited for the person's word on another round", (made) => { made.append('ledger/0001.jsonl', { id: 'L-9', at: made.now(), event: 'open', kind: 'message', text: 'Mend it.', holder: 'coordinator', agent: 'S1-BUILD', trigger: 'rounds' }) }],
    ['another check would keep back what nobody has read', (made) => { made.further('S1-BUILD', 'more'); made.files.set('/shop/src/S1.ts', 'mine\n') }],
    ['a requirement has new words', (made) => { hold(made, 'R1'); wish(made, 'sentence 1', 'It prints a bill in euros.') }],
    ['nothing small is left', (made) => { made.append('ledger/0001.jsonl', { id: 'L-2', at: made.now(), event: 'close', how: 'moot', evidence: 'It was none.' }) }],
    ['a report cannot be read', (made) => made.files.set(`${shop}/reports/R1.1.json`, '{')],
  ]
  for (const [name, arrange] of passing) {
    const made = await begin()
    const refused = await holds(made)
    expect([name, refused?.trigger, refused?.sentence]).toEqual([name, 'landed:S1-BUILD', expect.stringContaining(texts.smallWait({ item: 'S1', ids: ['L-2'], agent: 'S1-BUILD' }, true))])
    await made.pass()
    await arrange(made)
    const after = await holds(made)
    // A file nobody can read holds each message, as before.
    expect([name, after?.trigger]).toEqual([name, name === 'a report cannot be read' ? 'rounds' : undefined])
  }

  // One about a requirement goes until a reader has answered for that with the repair, and the hold is back then.
  for (const isNew of [true, false]) {
    const late = await begin()
    if (!isNew) hold(late, 'R1')
    wish(late, 'sentence 1', isNew ? bill : 'It prints a bill in euros.')
    expect([isNew, await holds(late)]).toEqual([isNew, null])
    await goOn(late, 'S1-BUILD', 3)
    await late.readAgain('R1', late.further('S1-BUILD', 'with a bill'), ['L-1'])
    expect([isNew, await holds(late)]).toEqual([isNew, null])
    answers(late, 'R1', 3)
    expect([isNew, (await holds(late))?.trigger]).toEqual([isNew, 'landed:S1-BUILD'])
  }

  // Another one repairs what a writer met beside its task, so by itself it lets no message through.
  const beside = await begin()
  await met(beside)
  expect((await holds(beside))?.trigger).toBe('landed:S1-BUILD')

  // Once passed it goes, and the next one is refused again. What the refusal names is taken.
  const made = await begin()
  expect(await made.call('override', { reason: 'The person agreed.' })).toMatchObject({ exitCode: 0 })
  expect([await holds(made), (await holds(made))?.trigger]).toEqual([null, 'landed:S1-BUILD'])
  await expectLanding(made, 'as it says', 'S1-BUILD', null)
  expect((await made.entries()).map(({ id }) => id)).toEqual(['L-2'])

  // A landing that stopped before the last round was mended by that one, which had the person's answer too.
  const settled = await begin()
  stops(settled)
  ruled(settled)
  await goOn(settled, 'S1-BUILD', 3)
  expect((await holds(settled))?.trigger).toBe('landed:S1-BUILD')

  // Behind a repair that somebody has still to read the next step is that reading, which the refusal names.
  const unseen = await begin()
  unseen.further('S1-BUILD', 'more')
  expect(await holds(unseen)).toMatchObject({ trigger: 'landed:S1-BUILD', sentence: expect.stringContaining(changedBy('S1-BUILD')) as unknown })
  // So it is where S1 mends what two found on another part, in all of the session, and where nobody has read S1 by itself.
  for (const isRead of [true, false]) {
    const joint = await reviewed()
    const built = await joint.build('S1-BUILD')
    if (isRead) await joint.read(['R1'], built)
    await joint.read(['W1', 'W2'], tipOf(joint), { stage: 'whole', item: 'S9', job: 'review-intent' })
    for (const [id, reader] of [['L-1', 'W1'], ['L-2', 'W2']] as const) {
      await joint.find(id, reader, { stage: 'whole', class: 'minor', item: 'S2' })
      joint.give(id, { item: 'S1' })
    }
    await goOn(joint, 'S1-BUILD')
    const fix = joint.further('S1-BUILD', 'mended')
    const refused = async () => (await holds(joint))?.sentence
    await joint.readAgain('W1', fix, ['L-1'])
    expect([isRead, await refused()]).toEqual([isRead, expect.stringContaining(isRead ? texts.gap({ kind: 'changed', item: 'S1', ids: ['L-2'] }, { by: 'S1-BUILD' }) : unread)])
    await joint.readAgain('W2', fix, ['L-2'])
    await joint.find('L-3', 'W2', { stage: 'whole', class: 'minor', item: undefined, from: 'W2 2 F1' })
    expect([isRead, await refused()]).toEqual([isRead, expect.stringContaining(isRead ? texts.smallWait({ item: 'S1', ids: ['L-3'], agent: 'S1-BUILD' }, true) : unread)])
  }

  // The first repair takes in the small ones, and so does one before a part that builds on them.
  const first = await reviewed()
  await first.read(['R1'], await first.build('S1-BUILD'))
  await first.find('L-1', 'R1', { class: 'minor' })
  expect(await holds(first)).toBeNull()
  const below = await begin()
  placeIn(below, 'R1', ['src/S2.ts'])
  below.give('L-2', { item: 'S1' })
  below.append('ledger/0001.jsonl', { id: 'L-3', at: below.now(), event: 'open', kind: 'finding', text: 'It is off', holder: 'coordinator', class: 'minor', stage: 'slice', from: 'R1 1 F1' })
  expect(await holds(below)).toBeNull()

  // On an item that has landed, what the person asked for since stands in no order of a reader.
  const landed = await landedOnce()
  landed.give('L-2', { class: 'minor' })
  await landed.readAgain('W1', await landed.build('S1-FIX', { job: 'fix', findings: ['L-1', 'L-2'] }), ['L-1'])
  await landed.readAgain('W1', landed.git(landed.treeOf('S1-FIX'), 'rev-parse', 'HEAD'), ['L-2'], 'open')
  const on = async (agent: string) => (await roundsHold(landed.$).ask(landed.scope, agent))?.trigger
  expect(await on('S1-FIX')).toBe('landed:S1-FIX')
  // Of two on one item each is asked about by its own work.
  await landed.readAgain('W1', await landed.build('S1-FIX-B', { job: 'fix', findings: ['L-2'] }), ['L-2'], 'open')
  expect([await on('S1-FIX'), await on('S1-FIX-B')]).toEqual([undefined, 'landed:S1-FIX-B'])
  wish(landed)
  expect(await on('S1-FIX-B')).toBeUndefined()
})

test('an item that was taken back behind its last round starts anew, and nobody is asked about another round of it any more', async () => {
  const made = await reviewed({ files: { '/shop/.claude/orchestra/config.json': '{"reviewFixRounds":1}' } })
  const { $, scope } = made
  await made.read(['R1'], await made.change('src/S1.ts'))
  await made.find('L-1', 'R1')
  await made.readAgain('R1', await made.change('src/S1.ts', 'S1', 'mended\n'), ['L-1'], 'open')
  made.give('L-1', { item: 'S1' })
  const questions = async (): Promise<number> => (await made.entries()).filter(({ kind }) => kind === 'question').length
  expect([(await refuses(made)) === null, await questions()]).toEqual([false, 1])
  expect((await made.call('undo')).exitCode).toBe(0)
  expect((await made.call('brief', { item: 'S1', job: 'build' })).exitCode).toBe(0)
  expect(await questions()).toBe(0)

  // The call asks before the agent has a record, and its start once more behind it.
  const going = <E, R>(goOn: (e: E) => Promise<R>) => ({ ...run, know: () => undefined, goOn })
  const [holdsAsked, steps] = [[roundsHold($)], startSteps($)]
  const spawn = {
    ...{ tool_use_id: 'u1', prompt: 'Your order.', description: 'build of S1', subagentType: 'orchestra:writer', name: 'S1-BUILD' },
    ...{ provider: { plugin: 'orchestra@inline', tier: 'user' }, parentModel: 'claude-opus-5-5', background: true, fork: false },
  } as unknown as AgentSpawnInput
  const denied: (string | null)[] = []
  const start = async (): Promise<ToolCallResult> => {
    const { deny = null } = await answerSpawn($, spawn, going(() => Promise.resolve({ model: 'claude-opus-5-5', agentId: 'a7' })), holdsAsked, steps)
    denied.push(deny)
    return { result: 'started' }
  }
  const call = { tool: 'Agent', tool_use_id: 'u1', subagent_type: 'orchestra:writer', name: 'S1-BUILD', description: 'build of S1', prompt: 'Your order.' }
  const { deny = null } = await answerAgentCall($, call as unknown as ToolCallInput, going(start), holdsAsked, steps)
  expect([deny, denied]).toEqual([null, [null]])
  // Whoever has begun is sent on another round by a message.
  expect((await roundsHold($).ask(scope, 'S1-BUILD'))?.trigger).toBe('rounds')
})

test('the last round of fixes ends where the settings say, and the person is asked once a round', async () => {
  const settings = (reviewFixRounds: number) => ({ '/shop/.claude/orchestra/config.json': JSON.stringify({ reviewFixRounds }) })
  const ruling = {
    ...{ number: 1, at: '2026-01-02T03:04:05+00:00', session: 'shop-1', question: null, options: [], recommended: null },
    ...{ answer: 'Three', reach: 'session', source: 'chat', withdraws: null, sets: { reviewFixRounds: 3 }, note: null, replaces: null },
  }
  const ruled = { ...settings(1), [`${shop}/rulings.jsonl`]: `${JSON.stringify(ruling)}\n` }
  for (const [name, rounds, files, asked] of [
    ['one round by default', 1, {}, 0],
    ['two by default', 2, {}, 1],
    ['one in the project', 1, settings(1), 1],
    ['two by the ruling', 2, ruled, 0],
    ['three by the ruling', 3, ruled, 1],
  ] as const) {
    const made = await mended(rounds, ['Ask my sister'], files)
    // The call of an agent and its start ask one behind the other.
    const held = [await holds(made), await holds(made), await refuses(made)]
    expect([name, made.asked.length, held.filter((one) => one !== null).length]).toEqual([name, asked, asked * 3])
  }

  // What holds the part stands there by what it does to somebody, and the rest as a number, but for what an agent met
  // beside its task. Claude gets it to say it in plain words. Where it asks nobody, the same call puts the program's own.
  const many = await mended(1)
  many.give('L-1', { class: 'minor' })
  await many.find('L-2', 'R1', { harm: 'A customer pays the fee twice' })
  await many.find('L-3', 'S1-BUILD', { class: undefined, item: undefined, stage: undefined })
  await mendOnce(many, 'round 2')
  const lines = ['- A customer pays the fee twice (L-2)', texts.rest(1)]
  expect([listIn((await holds(many))?.sentence), many.asked]).toEqual([lines, []])
  await holds(many)
  expect(many.asked.map(listIn)).toEqual([lines])

  // What does not fit into one dialog comes in several, and neither answer is offered before the last.
  const { next } = partTexts
  const harms = Array.from({ length: 12 }, (_one, at) => `${String(at)} ${'It adds a fee nobody owes. '.repeat(14).trim()}`)
  const long = async (answers: readonly string[]) => {
    const made = await mended(2, answers)
    made.give('L-1', { class: 'minor' })
    for (const [at, harm] of harms.entries()) await made.find(`L-${String(at + 2)}`, 'R1', { harm })
    await holds(made)
    return { made, sentence: (await holds(made))?.sentence }
  }
  const all = await long([next, next, next, texts.accept])
  expect(all.sentence).toBe(texts.accepted('S1', 1))
  expect(all.made.asked.flatMap(listIn)).toEqual([...harms.map((harm, at) => `- ${harm} (L-${String(at + 2)})`), texts.rest(1)])
  const waits = await long([next, texts.later])
  expect([waits.made.asked.length, waits.sentence]).toEqual([2, expect.stringContaining('the person has not said yet')])
  const rulingsOf = (made: Reviewed) => made.files.get(`${shop}/rulings.jsonl`)
  expect(rulingsOf(waits.made)).toBeUndefined()
  // An answer typed before the last part shows the next one, also with a remark behind it, and other words decide nothing.
  for (const typed of ['Accept what is left (all of it)', 'Another round (only the fee)', 'Another round', 'Show the next part.']) {
    const { made, sentence } = await long([typed, 'Decide later '])
    expect([typed, made.asked.length, sentence]).toEqual([typed, 2, expect.stringMatching(/^S1 has had its last round of fixes, and the person has not said yet/)])
    expect([typed, rulingsOf(made)]).toEqual([typed, undefined])
  }
  const words = await long([next, 'What is this?'])
  expect([words.made.asked.length, words.sentence, rulingsOf(words.made)]).toEqual([2, expect.stringMatching(/^Before they had seen the whole question, the person wrote "What is this\?"\..* the person has not said yet/), undefined])
  expect(await words.made.entries()).toContainEqual(expect.objectContaining({ kind: 'question', holder: 'person' }))

  // A small one holds it only where a part nobody has begun changes the file it lies in.
  for (const [path, isAsked] of [['src/S1.ts', false], ['src/S2.ts', true]] as const) {
    const small = await mended(2)
    small.give('L-1', { class: 'minor' })
    placeIn(small, 'R1', [path])
    expect([path, listIn((await holds(small))?.sentence)]).toEqual([path, isAsked ? ['- The sum is off (L-1) (L-1)'] : []])
  }

  // What a writer has had since is only not read again, and counts among the rest.
  const since = await mended(2)
  await since.find('L-4', 'R1')
  for (const kind of ['messaged', 'reported']) {
    await since.pass()
    since.log(kind, { agent: 'S1-BUILD', round: 2 })
  }
  await since.find('L-5', 'R1')
  expect(listIn((await holds(since))?.sentence)).toEqual(['- The sum is off (L-1) (L-1)', '- The sum is off (L-5) (L-5)', texts.rest(1)])

  // With nothing left open, or for whoever only reads, nobody is asked.
  const closed = await mended(2)
  closed.give('L-1', { holder: 'person', ruling: 1 })
  expect([await holds(closed), closed.asked]).toEqual([null, []])
})

test('each answer of the person is followed, whichever way the next fix would begin and however often it is asked', async () => {
  const question = [texts.asks('S1', 'The till', 2), texts.still, '- The sum is off (L-1) (L-1)', texts.means].join('\n')
  const once = await mended(2, [texts.another, texts.accept])
  expect([await refuses(once), once.asked]).toEqual([expect.stringContaining('stands in the ledger as L-2'), []])
  expect([await refuses(once), await holds(once), once.asked]).toEqual([null, null, [question]])
  expect((await once.entries()).map(({ id }) => id)).toEqual(['L-1'])
  await mendOnce(once, 'another')
  // The round granted is over, so the next one is asked for anew, and what is left then stands.
  await holds(once)
  expect(await holds(once)).toEqual({ trigger: 'rounds', sentence: texts.accepted('S1', 2) })
  expect(once.asked).toHaveLength(2)
  expect(await once.entries()).toMatchObject([{ id: 'L-1', holder: 'person', ruling: 2 }])
  // With nothing left open the writer can be sent a message again, as to settle a conflict.
  expect(await holds(once)).toBeNull()
  await expectLanding(once, 'accepted', 'S1-BUILD', null)

  // A message that was held for their answer asks for the very fix they decided against.
  const held = { kind: 'message', trigger: 'rounds', agent: 'S1-BUILD', text: 'It waits.', holder: 'coordinator' }
  once.append('ledger/0001.jsonl', { id: 'L-8', at: once.now(), event: 'open', ...held })
  expect(await holds(once)).toEqual({ trigger: 'rounds', sentence: texts.accepted('S1', 2) })
  once.append('ledger/0001.jsonl', { id: 'L-8', at: once.now(), event: 'close', how: 'moot', evidence: 'ruling 2' })
  expect(await holds(once)).toBeNull()

  const own = await mended(2, ['Ask my sister'])
  await holds(own)
  expect(await holds(own)).toEqual({ trigger: 'rounds', sentence: texts.ownWords('S1', 1, 'Ask my sister', asked(off('L-1'))) })
  expect(await refuses(own)).toBe(texts.ownWords('S1', 1, 'Ask my sister', asked(off('L-1'))))
  expect(own.asked).toHaveLength(1)

  // Nobody can answer, so the question waits in the ledger, and nothing lands or begins meanwhile.
  const away = await mended(2)
  await refuses(away)
  expect(await refuses(away)).toBe(texts.unanswered('S1', 'L-2', asked(off('L-1'))))
  expect(await holds(away)).toMatchObject({ sentence: texts.unanswered('S1', 'L-2', asked(off('L-1'))) })
  expect([away.asked.length, (await away.entries()).map(({ id }) => id)]).toEqual([1, ['L-1', 'L-2']])
  await expectLanding(away, 'not answered', 'S1-BUILD', texts.open('S1', ['L-1']))
  // Their yes holds for what the question named, and for what was found since they are asked anew.
  await away.find('L-5', 'R1')
  const line = { number: 1, at: '2026-01-02T04:00:00+00:00', session: 'shop-1', options: [], recommended: null, reach: 'question' }
  const chat = { source: 'chat', withdraws: null, sets: null, note: null, replaces: null }
  // Claude has put it in its own words, by which each finding is still found.
  const plain = [texts.asks('S1', 'The till', 2), texts.still, '- The till adds one coin too many (L-1)', texts.means].join('\n')
  away.append('rulings.jsonl', { ...line, ...chat, question: plain, answer: texts.accept })
  away.append('ledger/0001.jsonl', { id: 'L-2', at: line.at, event: 'close', how: 'answered', evidence: 'ruling 1' })
  await expectLanding(away, 'found since', 'S1-BUILD', texts.open('S1', ['L-5']))
  expect(await holds(away)).toMatchObject({ trigger: 'rounds' })
  await holds(away)
  expect(away.asked.slice(1)).toEqual([[texts.asks('S1', 'The till', 2), texts.still, '- The sum is off (L-5) (L-5)', texts.means].join('\n')])
})

test('the rounds of a part do not count against what was found in the whole, and a message goes once the hold lets it', async () => {
  const made = await mended(2, [texts.another])
  made.append('ledger/0001.jsonl', { id: 'L-1', at: made.now(), event: 'close', how: 'moot', evidence: 'It was none.' })
  await expectLanding(made, 'first', 'S1-BUILD', null)
  await made.read(['W1'], tipOf(made), { stage: 'whole', item: 'S9', job: 'review-intent' })
  await made.find('L-2', 'W1', { stage: 'whole' })
  expect(await refuses(made)).toBeNull()
  const fix = await made.build('S1-FIX', { job: 'fix', findings: ['L-2'] })
  // Its finder calls it open each time, by which it lies on no item any more.
  await made.readAgain('W1', fix, ['L-2'], 'open')
  await made.readAgain('W1', made.further('S1-FIX', 'more'), ['L-2'], 'open')
  const held = { kind: 'message', trigger: 'rounds', agent: 'S1-FIX', text: 'Mend it.', holder: 'coordinator' }
  await made.pass()
  made.append('ledger/0001.jsonl', { id: 'L-8', at: made.now(), event: 'open', ...held })
  const free = async () => (await lookAhead(made.$, made.scope, shop, [], false)).rounds
  expect(await free()).toEqual([])
  expect(await refuses(made)).toContain(texts.asks('S1', 'The till', 2, true))
  expect([await refuses(made), await free()]).toEqual([null, ['L-8']])
  // With nothing left that it could mend, it is not named.
  made.append('ledger/0001.jsonl', { id: 'L-2', at: made.now(), event: 'close', how: 'moot', evidence: 'It was none.' })
  expect(await free()).toEqual([])
})

test('the question on another round holds what it is about, whichever way it goes', async () => {
  const about = async (made: Reviewed) => (await made.entries()).filter(({ kind }) => kind === 'question').map(({ about: ids, calls }) => [ids, calls])
  /** L-1 and L-2 hold S1 back, and Claude is told to ask. */
  const begin = async (answers: readonly string[] = []): Promise<Reviewed> => {
    const made = await mended(2, answers)
    await made.find('L-2', 'R1')
    expect(await refuses(made)).toBe(texts.toWord('S1', 'L-3', asked(off('L-1'), off('L-2'))))
    expect(await about(made)).toEqual([[['L-1', 'L-2'], ['fix']]])
    return made
  }
  const plain = ['- The till adds one coin too many (L-1)', '- A bill has no date (L-2)']
  const stands = async (made: Reviewed) => (await made.entries()).flatMap(({ id, ruling }) => (ruling === undefined ? [] : [id]))
  const accepted = { sentence: texts.accepted('S1', 1) }

  // Answered at once, however Claude closes the lines. What it left out was not accepted, and what it only mentions neither.
  for (const [lines, all] of [
    [plain, ['L-1', 'L-2']],
    [plain.map((line) => `${line}. `), ['L-1', 'L-2']],
    [['- Two sums are wrong (L-1, L-2).'], ['L-1', 'L-2']],
    [['- The till adds one coin too many (L-1), as L-9 did'], ['L-1']],
  ] as const) {
    const made = await begin()
    await made.find('L-9', 'R1', { class: 'minor' })
    await claudeAsks(made, lines, texts.accept)
    const sentence = await holds(made)
    expect([lines, sentence, await stands(made)]).toEqual([lines, all.length === 2 ? expect.objectContaining(accepted) : expect.objectContaining({ trigger: 'rounds' }), all])
    if (all.length === 1) expect(listIn(sentence?.sentence)).toEqual([off('L-2'), texts.rest(1)])
  }
  const another = await begin()
  await claudeAsks(another, plain, texts.another)
  expect([await holds(another), await refuses(another)]).toEqual([null, null])

  // Closed, never opened, or answered in their own words: whoever asks again has the whole question.
  for (const isAway of [false, true]) {
    const made = await begin()
    await claudeAsks(made, plain, null, isAway)
    expect([await refuses(made), made.asked]).toEqual([texts.unanswered('S1', 'L-3', asked(off('L-1'), off('L-2'))), []])
    // A finding that came since is asked about too, and one that went is not.
    await made.find('L-4', 'R1')
    made.append('ledger/0001.jsonl', { id: 'L-1', at: made.now(), event: 'close', how: 'moot', evidence: 'It was none.' })
    expect((await holds(made))?.sentence).toBe(texts.unanswered('S1', 'L-3', asked(off('L-2'), off('L-4'))))
    await claudeAsks(made, ['- A bill has no date (L-2)', '- The door is open (L-4)'], texts.accept)
    expect([await holds(made), await stands(made)]).toEqual([expect.objectContaining(accepted), ['L-2', 'L-4']])
  }
  const own = await begin()
  await claudeAsks(own, plain, 'Ask my sister')
  expect(await refuses(own)).toBe(texts.ownWords('S1', 1, 'Ask my sister', asked(off('L-1'), off('L-2'))))

  // Another call at the same moment opens no dialog, and neither does one that comes with a finding Claude has not read of.
  const two = await mended(2, [texts.another])
  await two.find('L-2', 'R1')
  const first = texts.toWord('S1', 'L-3', asked(off('L-1'), off('L-2')))
  expect(await Promise.all([refuses(two, ['L-1']), refuses(two, ['L-2'])])).toEqual([first, first])
  expect([two.asked, await about(two)]).toEqual([[], [[['L-1', 'L-2'], ['fix L-1', 'fix L-2']]]])
  await two.find('L-4', 'R1')
  expect([await refuses(two, ['L-1']), two.asked]).toEqual([texts.toWord('S1', 'L-3', asked(off('L-1'), off('L-2'), off('L-4'))), []])
  expect([await refuses(two, ['L-1']), two.asked.length]).toEqual([null, 1])

  // Gone before the answer: nobody is asked any more, and an answer that comes all the same changes nothing.
  for (const look of [refuses, async (made: Reviewed) => (await lookAhead(made.$, made.scope, shop, [], false)).rounds?.join() ?? null]) {
    const gone = await begin()
    for (const id of ['L-1', 'L-2']) gone.append('ledger/0001.jsonl', { id, at: gone.now(), event: 'close', how: 'moot', evidence: 'It was none.' })
    expect([(await look(gone)) ?? '', await gone.entries()]).toEqual(['', []])
    await claudeAsks(gone, plain, texts.accept)
    expect([await refuses(gone), await gone.entries()]).toEqual([null, []])
  }
  // One on an earlier round is over as well once another round was read.
  const passed = await begin()
  await mendOnce(passed, 'round 3')
  await holds(passed)
  expect((await passed.entries()).filter(({ kind }) => kind === 'question').map(({ text }) => text)).toEqual([texts.asks('S1', 'The till', 3)])

  // A new start in between knows what the files say, and nothing else.
  const before = await begin()
  const later = await reviewed({ answers: [texts.accept] })
  for (const [path, text] of before.files) if (path.startsWith(`${shop}/`)) later.files.set(path, text)
  expect([await refuses(later), later.asked.map(listIn)]).toEqual([texts.accepted('S1', 1), [[off('L-1'), off('L-2')]]])
})

test('a finding of another cause is none that a writer had, and one that nobody weighed is not called small', async () => {
  const made = await mended(2)
  await made.find('L-2', 'R1')
  made.append('ledger/0001.jsonl', { id: 'L-1', at: made.now(), event: 'change', item: 'S1' })
  await made.build('S1-FIX', { job: 'fix', findings: ['L-1'] })
  made.log('reported', { agent: 'S1-FIX', round: 1 })
  expect(listIn((await refuses(made)) ?? '')).toEqual([off('L-2'), texts.rest(1)])

  // Of the largest real run: a lost booking and a name in the files, each met beside a task.
  const real = await mended(2)
  const lost = "Two commands at the same moment: the later save drops the other's change."
  await real.find('L-28', 'R1', { from: 'R1 1 B2', class: undefined, text: lost })
  await real.find('L-29', 'R1', { class: 'minor' })
  const said = (await refuses(real)) ?? ''
  expect(said).toContain('Nobody has weighed L-28 yet')
  expect(listIn(said)).toEqual([off('L-1'), texts.rest(2, 1)])
  // Weighed as it says, before anybody was asked: the same call gives the whole question anew, and opens no dialog.
  for (const [weight, lines] of [['minor', [off('L-1'), texts.rest(2)]], ['important', [off('L-1'), `- ${lost} (L-28)`, texts.rest(1)]]] as const) {
    expect(await real.call('settle', { weigh: [{ id: 'L-28', class: weight }] })).toMatchObject({ exitCode: 0 })
    expect([weight, listIn((await refuses(real)) ?? ''), real.asked]).toEqual([weight, lines, []])
  }
  expect([texts.rest(1, 1), texts.rest(2, 2)].filter((line) => line.includes('small'))).toEqual([])
})
