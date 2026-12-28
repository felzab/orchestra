// What keeps a session from ending as done: what nobody read, what is open, a repair that has not landed, and the project's
// own check. And what the handback says of what nobody read.
import { expect, test } from 'claude-code/testing'
import type { Plan } from '../mod/core/records.ts'
import type { EndFacts, EndPart } from '../mod/core/types.ts'
import { dueLine } from '../mod/events/due.ts'
import { findLiveSession } from '../mod/io/holder.ts'
import { readOwn } from '../mod/io/likely.ts'
import { answerCall } from '../mod/ops/do.ts'
import { describeUnread, reviewParts } from '../mod/ops/end-review.ts'
import { type Group, lastRepair } from '../mod/core/covered.ts'
import { fixMessage, fixReadingOf } from '../mod/core/review-message.ts'
import { briefTexts } from '../mod/text/brief.ts'
import { messageTexts } from '../mod/text/messages.ts'
import { fixMessageTexts } from '../mod/text/review-message.ts'
import { planTexts } from '../mod/text/plan.ts'
import { end } from '../mod/ops/end.ts'
import { coveredTexts as texts } from '../mod/text/covered.ts'
import { gateTexts } from '../mod/text/gate.ts'
import { pieceTexts, readerTexts, reviewAnswers } from '../mod/text/review-orders.ts'
import { checkOrderTexts } from '../mod/text/simple.ts'
import { callOf, run } from './caller.ts'
import { loadLimit } from './engine.ts'
import { planned, type Reviewed, reviewed, shop } from './reviewed.ts'

/** The part of the end on its own, so that no other one answers before it. The way out for a person who has had enough is tried in final.test.ts. */
async function ask(made: Reviewed): Promise<string | null> {
  const parts: readonly EndPart[] = reviewParts(made.$)
  const { exitCode, text } = await answerCall(made.$, { operations: [end(made.$, parts)] }, callOf('end', 'coordinator'), run)
  return exitCode === 0 ? null : text.replace(` ${texts.enough}`, '')
}
const tip = ({ git }: Reviewed): string => git('/shop', 'rev-parse', 'shop-1')
const stays = (...whys: readonly string[]): string => texts.stays('shop-1', whys)
const whole = { stage: 'whole', item: 'S9', job: 'review-words' } as const
/** One read the whole and another one used it, as `simple` asks where a work has several parts. */
async function readAll(made: Reviewed, reader: string): Promise<void> {
  await made.read([reader], tip(made), whole)
  await made.read([`${reader}-USER`], tip(made), { stage: 'exercise', item: 'S9', job: 'exercise' })
}
const settings = (gate: unknown) => ({ '/shop/.claude/orchestra/config.json': JSON.stringify({ gate }) })
const ranOn = (made: Reviewed, commit: string, exitCode: number, notRun: readonly string[] = []): void => {
  made.log('gateRan', { commit, commands: [{ command: 'pnpm test', exitCode, seconds: 1, output: 'o' }], notRun })
}
const gapOf = (kind: 'unread' | 'changed', by = ''): string =>
  texts.gap(kind === 'unread' ? { kind, item: 'S1', stage: 'slice' } : { kind, item: 'S1' }, { by })

/** What the handback is asked with. */
function factsOf(made: Reviewed): EndFacts {
  const read = (name: string): unknown => JSON.parse(made.files.get(`${shop}/${name}.json`) ?? '')
  const facts = { call: { ...made.scope }, folder: shop, plan: read('plan'), session: (read('work') as EndFacts['work']).sessions.at(-1) }
  return facts as unknown as EndFacts
}

type Case = readonly [string, Parameters<typeof reviewed>[0], (made: Reviewed) => Promise<unknown>, (made: Reviewed) => string | null]

async function expectEnds(cases: readonly Case[]): Promise<void> {
  for (const [name, given, arrange, expected] of cases) {
    const made = await reviewed(given)
    await arrange(made)
    const said = expected(made)
    expect([name, await ask(made)]).toEqual([name, said])
  }
}

/** S1 was built, read and landed, and the whole read after it. */
async function done(made: Reviewed): Promise<void> {
  await made.read(['R1'], await made.build('S1-BUILD'))
  expect(await made.call('land', { agent: 'S1-BUILD' })).toMatchObject({ exitCode: 0 })
  await readAll(made, 'W1')
}

test('a part that comes in behind the reading of the whole has all of it read and tried out anew in the count too', async () => {
  const made = await reviewed()
  await add(made, 'S1', 'R1')
  await add(made, 'S2', 'R2')
  await readAll(made, 'W1')
  const count = async (): Promise<number> => {
    // Each of them has reported, which the count reads in its record.
    for (const [path, text] of made.files) if (path.startsWith(`${shop}/agents/`)) made.files.set(path, text.replace('"report":null', '"report":"a.md"'))
    return (await readOwn(made.$, made.scope))?.outlook.forecast.toCome.length ?? -1
  }
  expect(await count()).toBe(0)
  const wish = { items: [{ title: 'The order', paths: ['src/S3.ts'], requirements: [], premises: [] }] }
  // Its builder, its reader, one who reads the whole and one who tries it out.
  expect((await made.call('plan', wish)).text).toContain(planTexts.callsFor(4))
  await add(made, 'S3', 'R3')
  expect([await count(), await ask(made)]).toEqual([2, unreadAt('whole', 'exercise')])
  await readAll(made, 'W2')
  expect([await count(), await ask(made)]).toEqual([0, null])
})

test('a change is not named as due while the reader of the whole that was sent it is at work', async () => {
  const made = await reviewed()
  await done(made)
  await made.find('L-1', 'W1', { stage: 'whole', class: 'minor' })
  const commit = await mendOwn(made)
  const live = await findLiveSession(made.$, made.scope)
  if (live === null) throw new Error('no session is open')
  const { agentId } = JSON.parse(made.files.get(`${shop}/agents/W1.json`) ?? '') as { readonly agentId: string }
  Object.assign(made.$, { agent: { list: () => Promise.resolve([{ id: agentId, type: 'orchestra:reviewer', status: 'running' }]) } })
  const isDue = async (sent: string): Promise<boolean> => {
    made.state.set('toldDue', [])
    const message = fixMessage({ commit: sent, tree: '/tree', diff: '/diff', entries: ['L-1'] })
    made.files.set(`${shop}/messages/W1.md`, `${messageTexts.heading(made.now(), 2, 'W1', false)}\n\n\`\`\`\n${message}\n\`\`\`\n`)
    return (await dueLine(made.$, made.scope, live)).line?.includes(gapOf('changed', commit)) === true
  }
  expect([await isDue(made.began), await isDue(commit)]).toEqual([true, false])
})

/** An item was built, read by a reader of its own and landed. */
async function add(made: Reviewed, item: string, reader: string): Promise<void> {
  await made.read([reader], await made.build(`${item}-BUILD`, { item }), { item })
  expect(await made.call('land', { agent: `${item}-BUILD` })).toMatchObject({ exitCode: 0 })
}
/** The coordinator mends all that S1 was given so far, by one commit, whose landing closes that. */
async function mendWith(made: Reviewed, path: string, text: string): Promise<string> {
  await made.pass()
  made.made.clock.now = Date.parse(made.now())
  return made.change(path, 'S1', text)
}
const mendOwn = (made: Reviewed, lines = 1): Promise<string> => mendWith(made, 'src/S1.ts', `mended at ${made.now()}\n`.repeat(lines))
const notUsed = texts.gap({ kind: 'unread', item: null, stage: 'exercise' }, { by: '' })
const unreadAt = (...stages: readonly ('whole' | 'exercise')[]): string => stays(...stages.map((stage) => texts.gap({ kind: 'unread', item: null, stage }, { by: '' })))

test('a session ends once each of the four conditions holds, and names the one that does not', { timeoutMs: loadLimit }, async () => {
  await expectEnds([
    ['all is done', { files: settings('pnpm test') }, async (made) => { await done(made); ranOn(made, tip(made), 0) }, () => null],
    [
      'the whole was not read',
      {},
      async (made) => {
        await made.read(['R1'], await made.build('S1-BUILD'))
        expect(await made.call('land', { agent: 'S1-BUILD' })).toMatchObject({ exitCode: 0 })
      },
      () => unreadAt('whole', 'exercise'),
    ],
    ['an item landed after the whole was read', {}, async (made) => { await done(made); await add(made, 'S2', 'R2') }, () => unreadAt('whole', 'exercise')],
    [
      'a repair of an item, and one made as an item of its own, landed after it',
      {},
      async (made) => {
        await done(made)
        for (const [id, item] of [['L-1', 'S1'], ['L-2', 'S2']] as const) {
          await made.find(id, 'W1', { stage: 'whole', item })
          await made.readAgain('W1', await made.build(`${item}-FIX`, { job: 'fix', item, findings: [id] }), [id])
          expect(await made.call('land', { agent: `${item}-FIX` })).toMatchObject({ exitCode: 0 })
        }
      },
      () => null,
    ],
    [
      'a repair of what an earlier session built landed after it',
      { plan: { items: [planned('S1', 'The till', { landed: '0'.repeat(40) }), planned('S2', 'The drawer')] } },
      async (made) => {
        await made.build('S1-OLD')
        made.log('landed', { agent: 'S1-OLD', commit: tip(made), item: 'S1', paths: ['src/S1.ts'], steps: [], session: 'shop-0' })
        await add(made, 'S2', 'R2')
        await readAll(made, 'W1')
        await made.find('L-1', 'W1', { stage: 'whole' })
        await made.readAgain('W1', await made.build('S1-FIX', { job: 'fix', findings: ['L-1'] }), ['L-1'])
        expect(await made.call('land', { agent: 'S1-FIX' })).toMatchObject({ exitCode: 0 })
      },
      () => null,
    ],
    [
      'an important finding is open',
      {},
      async (made) => { await done(made); await made.find('L-1', 'W1', { stage: 'whole' }) },
      () => stays(texts.openAtEnd(['L-1'])),
    ],
    [
      'the person let one stand, and what is open else is not of this work',
      {},
      async (made) => {
        await done(made)
        await made.find('L-1', 'W1', { stage: 'whole', holder: 'person', ruling: 1 })
        await made.find('L-2', 'S1-SAVINGS-READ-PLAN', { stage: undefined, class: 'optional' })
        // A lesson the coordinator keeps for the next work.
        made.append('ledger/0001.jsonl', { id: 'L-3', at: made.now(), event: 'open', kind: 'finding', text: 'Tests take long.', holder: 'coordinator' })
        // A fault of orchestra's own, which an agent met and the coordinator noted as one to report.
        await made.find('L-4', 'S1-BUILD', { stage: undefined, class: undefined })
        const report = "One to report, since it is orchestra's own: the start says nothing (L-4)."
        made.append('ledger/0001.jsonl', { id: 'L-5', at: made.now(), event: 'open', kind: 'finding', text: report, holder: 'coordinator' })
      },
      () => null,
    ],
    [
      'what is small is mended together',
      {},
      async (made) => {
        await done(made)
        await made.find('L-1', 'W1', { stage: 'whole', class: 'minor' })
        await made.find('L-2', 'W1', { stage: 'whole', class: 'optional', item: undefined })
        await made.find('L-3', 'S1-BUILD', { stage: undefined, class: undefined, item: 'S2' })
      },
      () => stays(texts.together([{ item: 'S2', ids: ['L-3'], unweighed: ['L-3'] }, { item: 'S1', ids: ['L-1'] }, { item: null, ids: ['L-2'], optional: ['L-2'] }], true)),
    ],
    // Whoever was asked and did not answer holds nothing.
    ...[false, true].map((isAsked): Case => [
      `one that is a question to the person, who was ${isAsked ? '' : 'not '}asked`,
      {},
      async (made) => {
        await done(made)
        await made.find('L-1', 'W1', { stage: 'whole', class: 'minor', kind: 'question', holder: 'person', ...(isAsked ? { askedAt: made.now() } : {}) })
      },
      () => (isAsked ? null : stays(texts.unasked(['L-1']))),
    ]),
    [
      'an important one goes before it',
      {},
      async (made) => {
        await done(made)
        await made.find('L-1', 'W1', { stage: 'whole', class: 'minor' })
        await made.find('L-2', 'W1', { stage: 'whole' })
      },
      () => stays(texts.openAtEnd(['L-2'])),
    ],
    [
      'a repair has not landed',
      {},
      async (made) => { await done(made); await made.build('S1-FIX', { job: 'fix' }) },
      () => stays(texts.notLanded(['S1-FIX'])),
    ],
    // What nobody recorded was read by whoever read the whole after it, and not by one who read before.
    [
      'work on a file of an item was merged by hand since',
      {},
      async (made) => { await done(made); await made.build('S1-FIX', { job: 'fix' }); made.git('/shop', 'merge', '--no-ff', '--no-edit', `worktree-${made.treeOf('S1-FIX').split('/').at(-1) ?? ''}`) },
      () => stays(texts.outside(['src/S1.ts'])),
    ],
    [
      'the report of a reader cannot be read',
      {},
      async (made) => { await done(made); made.files.set(`${shop}/reports/W1.1.json`, '{') },
      () => expect.stringContaining('W1.1.json') as unknown as string,
    ],
    [
      'the check passed on an earlier commit alone',
      { files: settings('pnpm test') },
      async (made) => { await done(made); ranOn(made, made.began, 0) },
      () => stays(gateTexts.due(['pnpm test'])),
    ],
    [
      'the person said no to the check',
      { answers: ['Do not run it'], files: settings('pnpm test') },
      async (made) => { await done(made); expect(await made.call('gate')).toMatchObject({ exitCode: 1 }) },
      () => null,
    ],
    [
      'the check failed, also at quick',
      { session: { way: 'quick' }, files: settings('pnpm test') },
      (made) => { ranOn(made, tip(made), 1); return Promise.resolve() },
      () => stays(gateTexts.failed('pnpm test', 1)),
    ],
  ])
})

test("a change of the coordinator's own is read up to its last commit, and what landed unread once the level is raised", { timeoutMs: loadLimit }, async () => {
  const onePart = { items: [planned('S1', 'The till')] }
  await expectEnds([
    [
      'its reader has not reported',
      {},
      async (made) => made.read(['R1'], await made.change('src/S1.ts'), { silent: ['R1'] }),
      () => expect.stringContaining(texts.gap({ kind: 'waits', item: 'S1', stage: 'slice', names: ['R1'] }, { by: '' })) as unknown as string,
    ],
    [
      'the change since was read by the same reader',
      { plan: onePart },
      async (made) => {
        await made.read(['R1'], await made.change('src/S1.ts'))
        await made.readAgain('R1', await made.change('src/S1.ts', 'S1', 'more\n'), ['L-9'])
      },
      () => null,
    ],
    [
      'one of its commits was read by nobody, and whoever read the last one was never given it',
      {},
      async (made) => {
        await done(made)
        const unseen = await made.change('docs/S1.md')
        await made.read(['R2'], await made.change('src/S2.ts', 'S2'), { item: 'S2', base: unseen })
        await made.find('L-1', 'R2', { class: 'minor' })
        await made.readAgain('R2', await made.change('src/S1.ts', 'S1', 'more\n'), ['L-1'])
        await made.read(['W2'], tip(made), { ...whole, base: tip(made) })
      },
      (made) => stays(gapOf('changed', made.git('/shop', 'rev-parse', 'shop-1~2')), notUsed),
    ],
    ...[false, true].map((isRead): Case => [
      `it mends what two found, of whom ${isRead ? 'each' : 'one'} has read it`,
      {},
      async (made) => {
        await done(made)
        await made.find('L-1', 'R1', { class: 'minor' })
        await made.find('L-2', 'W1', { stage: 'whole' })
        const fix = await mendOwn(made)
        await made.readAgain('W1', fix, ['L-2'])
        if (isRead) await made.readAgain('R1', fix, ['L-1'])
      },
      (made) => (isRead ? null : stays(texts.gap({ kind: 'changed', item: 'S1', ids: ['L-1'] }, { by: tip(made) }))),
    ]),
    ...[false, true].map((isOwn): Case => [
      `the one part of a work was given a requirement since it was read, ${isOwn ? 'as a change of its own' : 'once it had landed'}`,
      { plan: onePart },
      async (made) => {
        await made.read(['R1'], isOwn ? await made.change('src/S1.ts') : await made.build('S1-BUILD'))
        if (!isOwn) expect(await made.call('land', { agent: 'S1-BUILD' })).toMatchObject({ exitCode: 0 })
        const { items } = JSON.parse(made.files.get(`${shop}/plan.json`) ?? '') as { readonly items: readonly object[] }
        const wish = { id: 'REQ-2', statement: 'A sum below nothing is refused.', source: 'sentence 1', proof: 'node --test ends with 0', kind: 'test' }
        made.write('plan.json', { format: 1, sessions: [], items: items.map((one) => ({ ...one, requirements: ['REQ-2'] })), requirements: [wish] })
      },
      (made) => stays(texts.gap({ kind: 'unread', item: 'S1', stage: 'slice', given: ['REQ-2'] }, { by: tip(made) })),
    ]),
    [
      'an item landed at quick, and once the level was raised a repair of it was read',
      { session: { way: 'quick' } },
      async (made) => {
        await made.build('S1-BUILD')
        expect(await made.call('land', { agent: 'S1-BUILD' })).toMatchObject({ exitCode: 0 })
        made.raise(() => ({ way: 'simple' }))
        await readAll(made, 'W1')
        await made.find('L-1', 'W1', { stage: 'whole' })
        await made.readAgain('W1', await made.build('S1-FIX', { job: 'fix', findings: ['L-1'] }), ['L-1'])
        expect(await made.call('land', { agent: 'S1-FIX' })).toMatchObject({ exitCode: 0 })
      },
      () => stays(gapOf('unread')),
    ],
    [
      'the one part of a thorough work was read by one',
      { plan: onePart, session: { way: 'thorough' } },
      async (made) => made.read(['R1'], await made.change('src/S1.ts')),
      () => stays(gapOf('unread')),
    ],
    [
      'it was read by two, and nobody else has to use it',
      { plan: onePart, session: { way: 'thorough' } },
      async (made) => made.read(['R1', 'R2'], await made.change('src/S1.ts')),
      () => null,
    ],
  ])

  const dataFile = { '/shop/.claude/orchestra/checklists/data.md': '---\napplies: ["src/S1.ts"]\n---\n' }
  await expectEnds([
    [
      'at thorough an item whose data an agent changed, and then the coordinator another file of it',
      { files: dataFile, session: { way: 'thorough' } },
      async (made) => {
        const built = await made.build('S1-BUILD')
        await made.read(['R1', 'R2'], built)
        await made.read(['U1'], built, { stage: 'exercise', job: 'exercise' })
        expect(await made.call('land', { agent: 'S1-BUILD' })).toMatchObject({ exitCode: 0 })
        await made.read(['R3'], await made.change('src/other.ts'))
        await made.read(['W1'], tip(made), { ...whole, job: 'review-intent' })
        await made.read(['U2'], tip(made), { stage: 'exercise', item: 'S9', job: 'exercise' })
      },
      () => null,
    ],
    [
      'the level raised to thorough, behind a high-tier item that landed read',
      { plan: { items: [planned('S1', 'The till', { tier: 'high' }), planned('S2', 'The drawer')] } },
      async (made) => { await done(made); made.raise(() => ({ way: 'thorough' })) },
      // One has used all of it already.
      () => unreadAt('whole'),
    ],
  ])

  // A repair that landed at `quick` on an item somebody had read, and one that was let through.
  for (const isLetThrough of [false, true]) {
    const mended = await reviewed()
    await done(mended)
    await mended.build('S1-FIX', { job: 'fix' })
    if (isLetThrough) mended.state.set('passOnce', 'The person agreed.')
    else mended.raise(() => ({ way: 'quick' }))
    expect(await mended.call('land', { agent: 'S1-FIX' })).toMatchObject({ exitCode: 0 })
    mended.raise(() => ({ way: 'simple' }))
    expect(await ask(mended)).toBe(isLetThrough ? null : stays(gapOf('changed', tip(mended))))
    expect(await describeUnread(mended.$, factsOf(mended))).toBe([`## ${texts.heading}`, '', `- ${texts.notReadLast('The till')}`].join('\n'))
    await mended.readAgain('W1', tip(mended), ['L-9'])
    expect([await ask(mended), await describeUnread(mended.$, factsOf(mended))]).toEqual([null, null])
  }

  const made = await reviewed({ session: { way: 'quick' }, plan: onePart })
  await made.build('S1-BUILD')
  expect(await made.call('land', { agent: 'S1-BUILD' })).toMatchObject({ exitCode: 0 })
  made.raise(() => ({ way: 'simple' }))
  expect(await ask(made)).toBe(stays(gapOf('unread')))
  made.raise(() => ({ way: 'quick' }))
  expect(await ask(made)).toBeNull()
})

/** A review with one part, and an item that repairs what was found in it. */
const repaired = { items: [planned('S1', 'The till', { stage: 'slice' }), planned('S2', 'The sum', { paths: ['src/S1.ts'] })] }
async function reviewAll(made: Reviewed): Promise<void> {
  made.commit('/shop', 'src/S1.ts', 'one\n')
  await made.read(['R1'], tip(made))
  await readAll(made, 'W1')
}

test('where nothing is built neither the check nor a landing is asked for, and in a review an open finding keeps nothing', async () => {
  const files = settings('pnpm test')
  const readRange = async (made: Reviewed): Promise<void> => {
    made.commit('/shop', 'src/S1.ts', 'one\n')
    await made.read(['R1'], tip(made), { base: made.began })
    await made.find('L-1', 'R1')
    await made.find('L-2', 'R1', { class: 'minor' })
  }
  await expectEnds([
    [
      'a research with a result that was accepted between the order of its reader and the start',
      { kind: 'research', files },
      async (made) => {
        const orderedAt = Date.parse(made.now())
        await made.build('S1-LOOK', { type: 'orchestra:reviewer', job: 'research' })
        await made.read(['W1'], tip(made), whole)
        made.changedAt.set(`${shop}/briefs/W1.md`, orderedAt)
      },
      () => unreadAt('whole'),
    ],
    ...([['S1', 'S2'], ['S1']] as const).map((changed): Case => [
      `a research with ${String(changed.length)} of two results changed since, and one repair read that names no item`,
      { kind: 'research', files },
      async (made) => {
        for (const item of ['S1', 'S2']) {
          await made.build(`${item}-LOOK`, { type: 'orchestra:reviewer', job: 'research', item })
          made.commit('/shop', `src/${item}.ts`)
          made.changedAt.set(`/shop/src/${item}.ts`, Date.parse(made.now()))
        }
        await readAll(made, 'W1')
        await made.find('L-1', 'W1', { stage: 'whole', item: undefined, class: 'minor' })
        await made.pass()
        for (const item of changed) made.changedAt.set(`/shop/src/${item}.ts`, Date.parse(made.now()))
        await made.readAgain('W1', tip(made), ['L-1'])
      },
      () => (changed.length === 1 ? null : stays(...changed.map((item) => texts.gap({ kind: 'changed', item, isInNoCommit: true }, { by: `${item}-LOOK` })))),
    ]),
    ['a review with a repair that is planned and not begun', { kind: 'review', plan: repaired }, reviewAll, () => null],
    [
      'a review with a repair that has not landed',
      { kind: 'review', plan: repaired },
      async (made) => { await reviewAll(made); await made.build('S2-BUILD', { item: 'S2' }) },
      () => stays(texts.notLanded(['S2-BUILD'])),
    ],
    ['a review with no part read', { kind: 'review', files, plan: { items: [] } }, () => Promise.resolve(), () => stays(texts.noPart)],
    [
      'a review of two parts that nobody read together',
      { kind: 'review', files, plan: { items: [planned('S1', 'The till', { stage: 'slice' }), planned('S2', 'The drawer', { stage: 'slice' })] } },
      // The whole was read before the second part was cut.
      async (made) => {
        for (const path of ['src/S1.ts', 'src/S2.ts']) made.commit('/shop', path)
        await made.read(['R1'], tip(made))
        await made.read(['W1'], tip(made), whole)
        await made.read(['R2'], tip(made), { item: 'S2' })
      },
      (made) => stays(texts.gap({ kind: 'unread', item: null, stage: 'whole', span: { range: `${made.began.slice(0, 12)}..${tip(made).slice(0, 12)}` } }, { by: '' })),
    ],
    // The parts are S1 and S2, or the second is in the change no more.
    ...[['src/S1.ts', 'src/S2.ts'], ['src/S1.ts']].map((paths): Case => [
      `a review of a change that was rewritten since, with ${String(paths.length)} of its files, and one part read anew`,
      { kind: 'review', files, plan: { items: [planned('S1', 'The till', { stage: 'slice' }), planned('S2', 'The drawer', { stage: 'slice' })] } },
      async (made) => {
        const at = '/shop/.claude/worktrees/feature'
        made.git('/shop', 'worktree', 'add', '-b', 'feature', at)
        const write = (all: readonly string[], text: string): string => all.map((path) => made.commit(at, path, path === 'src/S1.ts' ? text : 'b\n')).at(-1) ?? ''
        const old = write(['src/S1.ts', 'src/S2.ts'], 'a\n')
        await made.read(['R1'], old)
        await made.read(['R2'], old, { item: 'S2' })
        made.git(at, 'reset', '--merge', made.began)
        await made.read(['R3'], write(paths, 'c\n'))
      },
      (made) => {
        const range = `${made.began.slice(0, 12)}..${made.git('/shop', 'rev-parse', 'feature').slice(0, 12)}`
        return paths.length === 1 ? null : stays(texts.gap({ kind: 'unread', item: null, stage: 'whole', span: { range } }, { by: '' }))
      },
    ]),
    [
      'a review whose reader has read the repair of what it found',
      { kind: 'review', plan: repaired },
      async (made) => { await reviewAll(made); await made.readAgain('R1', await made.change('src/S1.ts', 'S2'), ['L-9']) },
      () => null,
    ],
    [
      'a review whose part was read, with two important findings',
      { kind: 'review', files, plan: { items: [planned('S1', 'The till', { stage: 'slice' })] } },
      readRange,
      () => null,
    ],
  ])
})

test("a turn's end names the one repair once all has landed and was read, and the person's own word ends the work before it", async () => {
  // Drafts go into no commit, so none of them is a part that is still to land.
  const drafts = planned('S3', 'The look', { paths: [`${shop}/design/look`] })
  const made = await reviewed({ plan: { items: [planned('S1', 'The till'), planned('S2', 'The drawer'), drafts] } })
  const lineOf = async (): Promise<string | null> => {
    const live = await findLiveSession(made.$, made.scope)
    if (live === null) throw new Error('no session is open')
    made.state.set('toldDue', [])
    return (await dueLine(made.$, made.scope, live)).line
  }
  const isNamed = async (): Promise<boolean> => (await lineOf())?.includes(texts.together([{ item: 'S1', ids: ['L-1'] }], true)) === true
  await done(made)
  await made.find('L-1', 'W1', { stage: 'whole', class: 'minor' })
  expect(['a part is still to be built', await isNamed()]).toEqual(['a part is still to be built', false])
  await add(made, 'S2', 'R2')
  expect(['nobody read the whole since', await isNamed()]).toEqual(['nobody read the whole since', false])
  await readAll(made, 'W2')
  expect(['all was read', await isNamed()]).toEqual(['all was read', true])
  // Given to the person it waits for their word, and `end` still asks for it.
  made.give('L-1', { holder: 'person' })
  expect(['the person holds it', (await lineOf())?.includes('What is small') === true]).toEqual(['the person holds it', false])
  expect(await ask(made)).toContain(texts.together([{ item: 'S1', ids: ['L-1'] }], true))
  await made.find('L-3', 'W2', { stage: 'whole', class: 'minor' })
  expect(['another one is left', await lineOf()]).toEqual(['another one is left', expect.stringContaining(texts.together([{ item: 'S1', ids: ['L-3'] }], true))])
  made.append('ledger/0001.jsonl', { id: 'L-3', at: made.now(), event: 'close', how: 'moot', evidence: 'It is none.' })
  made.give('L-1', { holder: 'coordinator' })
  expect(['it is given back', await isNamed()]).toEqual(['it is given back', true])
  await made.find('L-2', 'W2', { stage: 'whole' })
  expect(['something of weight is open', await isNamed()]).toEqual(['something of weight is open', false])

  const own = { operations: [end(made.$, reviewParts(made.$))] }
  expect((await answerCall(made.$, own, callOf('end', 'coordinator'), run)).exitCode).toBe(1)
  expect((await answerCall(made.$, own, callOf('end', 'coordinator', { endsWork: 'Stop here.' }), run)).exitCode).toBe(0)
})

test('what is small is mended together, and what its reading brings a last time by the tests alone', { timeoutMs: loadLimit }, async () => {
  const landFix = async (made: Reviewed, name: string): Promise<void> => {
    expect(await made.call('land', { agent: name })).toMatchObject({ exitCode: 0 })
  }
  /** What a new conversation says, which knows the files alone. */
  const askAnew = async (made: Reviewed): Promise<string | null> => {
    made.state.clear()
    return ask(made)
  }
  const named = (ids: readonly string[], isLast = false, more: Partial<Group> = {}): string => stays(texts.together([{ item: 'S1', ids, ...(isLast ? { isLast } : {}), ...more }], true))
  /** The coordinator puts these together as one finding of its own, which no agent found. */
  const join = async (made: Reviewed, ids: readonly string[], id: string): Promise<void> => {
    await made.pass()
    made.append('ledger/0001.jsonl', { id, at: made.now(), event: 'open', kind: 'finding', text: 'All of it.', holder: 'coordinator', class: 'minor', item: 'S1' })
    for (const one of ids) made.append('ledger/0001.jsonl', { id: one, at: made.now(), event: 'close', how: 'moot', evidence: `It is part of ${id}.` })
  }
  for (const isJoined of [false, true]) {
    const made = await reviewed()
    await done(made)
    await made.find('L-1', 'W1', { stage: 'whole', class: 'minor' })
    expect(await askAnew(made)).toBe(named(['L-1']))
    await made.readAgain('W1', await made.build('S1-FIX', { job: 'fix', findings: ['L-1'] }), ['L-1'])
    await landFix(made, 'S1-FIX')
    // The first brings two small ones, one of them of its writer's, and one that matters, which is mended and read as ever.
    await made.find('L-2', 'W1', { stage: 'whole', class: 'minor', from: 'W1 2 F1' })
    await made.find('L-3', 'S1-FIX', { stage: undefined, class: 'optional' })
    await made.find('L-4', 'W1', { stage: 'whole', from: 'W1 2 F2' })
    expect(await askAnew(made)).toBe(stays(texts.openAtEnd(['L-4'])))
    const matters = await made.build('S1-FIX-2', { job: 'fix', findings: ['L-4'] })
    expect((await made.call('land', { agent: 'S1-FIX-2' })).exitCode).toBe(1)
    await made.readAgain('W1', matters, ['L-4'])
    await landFix(made, 'S1-FIX-2')

    expect(await askAnew(made)).toBe(named(['L-2', 'L-3'], true, { optional: ['L-3'] }))
    if (isJoined) {
      await join(made, ['L-2', 'L-3'], 'L-7')
      expect(await askAnew(made)).toBe(named(['L-7'], true))
      await mendOwn(made)
    } else {
      await made.build('S1-FIX-3', { job: 'fix', findings: ['L-2', 'L-3'] })
      await landFix(made, 'S1-FIX-3')
    }
    expect(await describeUnread(made.$, factsOf(made))).toBe([`## ${texts.heading}`, '', `- ${texts.lastByNobody}`].join('\n'))
    // Only its writer can bring more by then. That stays, but for what nobody has weighed.
    if (!isJoined) {
      await made.find('L-9', 'S1-FIX-3', { stage: undefined, class: undefined, item: undefined })
      expect(await askAnew(made)).toBe(stays(texts.weigh(['L-9'])))
      made.append('ledger/0001.jsonl', { id: 'L-9', at: made.now(), event: 'close', how: 'moot', evidence: 'It is none.' })
    }
    expect([await made.entries(), await askAnew(made)]).toEqual([[], null])
  }

  // One that its reader calls open goes into the next as well.
  const own = await reviewed()
  await done(own)
  await own.find('L-1', 'W1', { stage: 'whole', class: 'minor' })
  expect(await ask(own)).toBe(named(['L-1']))
  await own.readAgain('W1', await own.build('S1-FIX', { job: 'fix', findings: ['L-1'] }), ['L-1'], 'open')
  own.give('L-1', { item: 'S1' })
  await landFix(own, 'S1-FIX')
  expect((await own.entries()).map(({ repair }) => repair)).toEqual([1])
  await own.find('L-3', 'W1', { stage: 'whole', class: undefined, from: 'W1 2 F1' })
  expect(await ask(own)).toBe(stays(texts.together([{ item: 'S1', ids: ['L-1', 'L-3'], unweighed: ['L-3'], isLast: true }], true)))
  expect((await own.entries()).map(({ repair }) => repair)).toEqual([2, 2])
  expect(await ask(own)).toContain('nobody reads it but for L-3, whose repair a reader reads')
  expect(await ask(own)).toContain('Look at L-1 once more')
  // What nobody has weighed may matter, so the last repair closes it no more than another does.
  await own.build('S1-FIX-2', { job: 'fix', findings: ['L-1', 'L-3'] })
  expect((await own.call('land', { agent: 'S1-FIX-2' })).exitCode).toBe(1)
  own.append('ledger/0001.jsonl', { id: 'L-3', at: own.now(), event: 'close', how: 'moot', evidence: 'It is none.' })
  await landFix(own, 'S1-FIX-2')
  expect(await ask(own)).toBeNull()

  // What the coordinator mended by a commit of its own is closed by then, so its reader calls it open under another number. It
  // goes on into the next repair all the same.
  const reopened = await reviewed()
  await done(reopened)
  await reopened.find('L-1', 'W1', { stage: 'whole', class: 'minor' })
  expect(await ask(reopened)).toBe(named(['L-1']))
  const fix = await mendOwn(reopened)
  await reopened.readAgain('W1', fix, [])
  const path = `${shop}/reports/W1.2.json`
  reopened.write('reports/W1.2.json', { ...(JSON.parse(reopened.files.get(path) ?? '') as object), reread: [{ entry: 'L-1', state: 'open', evidence: 'It is still off.' }] })
  expect(await reopened.call('judge', { agent: 'W1', verdict: 'accepted' })).toMatchObject({ exitCode: 0 })
  reopened.give('L-2', { item: 'S1' })
  expect(await ask(reopened)).toBe(named(['L-2'], true))
  expect((await reopened.entries()).map(({ id, repair }) => [id, repair])).toEqual([['L-2', 2]])

  // Of the largest real run, met beside a task: a tester's and a writer's, neither of which gave it a class or an item.
  const real = await reviewed()
  await done(real)
  const beside = { class: undefined, item: undefined }
  await real.find('L-43', 'W1', { ...beside, stage: 'exercise', text: "The build puts the members' names into the folder that is handed on." })
  await real.find('L-97', 'S1-BUILD', { ...beside, stage: undefined, text: "A member's name is in Git." })
  const said = (await ask(real)) ?? ''
  expect([said, said.includes('small')]).toEqual([stays(texts.together([{ item: null, ids: ['L-43', 'L-97'], unweighed: ['L-43', 'L-97'] }], true)), false])

  // What lies outside the request goes to nobody, and neither the end nor the end of a turn names it again.
  expect(said).toContain('But ask nothing about any of L-43 and L-97 that lies outside the request and harms nothing the request touches')
  expect(said).toContain('What touches the wish or could do anybody real harm is never left so.')
  const aside = await reviewed()
  await done(aside)
  await add(aside, 'S2', 'R2')
  await readAll(aside, 'W2')
  await aside.find('L-1', 'W2', { ...beside, stage: 'whole', text: 'The list of rides spells one name in two ways.', from: 'W2 1 B1' })
  const line = async (): Promise<string> => {
    const live = await findLiveSession(aside.$, aside.scope)
    if (live === null) throw new Error('no session is open')
    aside.state.set('toldDue', [])
    return (await dueLine(aside.$, aside.scope, live)).line ?? ''
  }
  expect([(await ask(aside))?.includes('L-1'), (await line()).includes('L-1')]).toEqual([true, true])
  expect(await aside.call('settle', { leave: [{ id: 'L-1', holder: 'nobody' }] })).toMatchObject({ exitCode: 0 })
  expect([(await line()).includes('L-1'), await ask(aside)]).toEqual([false, null])
})

test('two small repairs that the coordinator made before it asked for the end count as the two, and nobody reads the second', async () => {
  // Something old that no repair can close is none of them, so with it the end still waits, and not for a reader.
  for (const [isGiven, hasOld] of [[true, false], [false, false], [false, true]] as const) {
    const made = await reviewed()
    await done(made)
    if (hasOld) await made.find('L-9', 'W1', { stage: 'whole', class: 'minor', item: undefined })
    /** Mends it with one commit. Given to the item before that, its landing closes it, and else the coordinator does. */
    const mend = async (id: string): Promise<string> => {
      if (isGiven) expect(await made.call('settle', { fix: [{ id, item: 'S1' }] })).toMatchObject({ exitCode: 0 })
      const commit = await mendOwn(made)
      if (!isGiven) expect(await made.call('settle', { close: [{ id, how: 'fixed', evidence: commit }] })).toMatchObject({ exitCode: 0 })
      return commit
    }
    const given = isGiven ? {} : { item: undefined }
    await made.find('L-1', 'W1', { stage: 'whole', class: 'minor', ...given })
    const first = await mend('L-1')
    expect([isGiven, await ask(made)]).not.toEqual([isGiven, null])
    await made.readAgain('W1', first, ['L-1'])
    await made.find('L-2', 'W1', { stage: 'whole', class: 'minor', from: 'W1 2 F1', ...given })
    await mend('L-2')
    if (hasOld) made.give('L-9', { holder: 'person', ruling: 1 })
    expect([isGiven, hasOld, await ask(made)]).toEqual([isGiven, hasOld, null])
  }
})

/** W1 found it, and it is mended in this one of the repairs before the end. */
async function small(made: Reviewed, id: string, repair: number, more: Parameters<Reviewed['find']>[2] = {}): Promise<void> {
  await made.find(id, 'W1', { stage: 'whole', class: 'minor', ...more })
  made.give(id, { repair })
}
const closeBy = (made: Reviewed, id: string, evidence: string, how = 'fixed'): void => {
  made.append('ledger/0001.jsonl', { id, at: made.now(), event: 'close', how, evidence })
}

test('what was read by nobody before is mended in no last repair, and nor is what waits for an earlier one', async () => {
  // S1 is mended and read, which brings L-6, and S2 still waits for its first repair.
  const made = await reviewed()
  await done(made)
  await add(made, 'S2', 'R2')
  await readAll(made, 'W2')
  await small(made, 'L-4', 1, { item: 'S2' })
  await small(made, 'L-5', 1)
  await made.readAgain('W1', await made.build('S1-FIX', { job: 'fix', findings: ['L-5'] }), ['L-5'])
  expect(await made.call('land', { agent: 'S1-FIX' })).toMatchObject({ exitCode: 0 })
  await made.find('L-6', 'W1', { stage: 'whole', class: 'minor', from: 'W1 2 F1' })
  expect(await ask(made)).toBe(stays(texts.together([{ item: 'S2', ids: ['L-4'] }, { item: 'S1', ids: ['L-6'] }], true)))
  expect((await made.entries()).map(({ id, repair }) => [id, repair])).toEqual([['L-4', 1], ['L-6', 1]])

  // The person asks for a change behind a repair, also while the last is due.
  for (const isDue of [false, true]) {
    const wish = await reviewed()
    await done(wish)
    await small(wish, 'L-1', 1)
    closeBy(wish, 'L-1', 'It is none.', 'moot')
    if (isDue) await small(wish, 'L-2', lastRepair)
    await wish.find('L-3', '', { from: undefined, stage: undefined, class: 'minor' })
    expect(await ask(wish)).toBe(stays(texts.together([{ item: 'S1', ids: isDue ? ['L-2', 'L-3'] : ['L-3'] }], true)))
  }

  // What the coordinator puts together before anybody asked is as late as what it is made of.
  const joined = await reviewed()
  await done(joined)
  await small(joined, 'L-1', 1)
  await joined.readAgain('W1', tip(joined), ['L-1'])
  await joined.find('L-2', 'W1', { stage: 'whole', class: 'minor', from: 'W1 2 F1' })
  await joined.find('L-3', '', { from: undefined, stage: undefined, class: 'minor' })
  closeBy(joined, 'L-2', 'It is part of L-3.', 'moot')
  expect(await ask(joined)).toBe(stays(texts.together([{ item: 'S1', ids: ['L-3'], isLast: true }], true)))

  // A wish that came by the call that closed another thing has nothing to do with that, and what stands for something
  // important too is read, whatever class it was given.
  for (const isWish of [true, false]) {
    const made = await reviewed()
    await done(made)
    await small(made, 'L-5', lastRepair)
    if (!isWish) await made.find('L-4', 'W1', { stage: 'whole' })
    const how = isWish ? 'The command shows that its place is gone.' : 'It is part of L-7.'
    await made.find('L-7', '', { from: undefined, stage: undefined, class: 'minor', text: 'The bill shows the date.' })
    for (const id of isWish ? ['L-5'] : ['L-4', 'L-5']) closeBy(made, id, how, 'moot')
    expect([isWish, await ask(made)]).toEqual([isWish, stays(texts.together([{ item: 'S1', ids: ['L-7'] }], true))])
  }
})

/** The person wants one thing more of S1, from this source. */
function wish(made: Reviewed, source = 'sentence 1'): void {
  const { requirements = [], items = [], ...plan } = JSON.parse(made.files.get(`${shop}/plan.json`) ?? '') as Plan
  const asked = items.map((one) => (one.id === 'S1' ? { ...one, requirements: [...one.requirements, 'REQ-9'] } : one))
  made.write('plan.json', { ...plan, items: asked, requirements: [...requirements, { id: 'REQ-9', statement: 'It prints a bill.', source, proof: 'node --test', kind: 'test' }] })
}

test("nobody reads what the coordinator repaired in a few lines of small faults, at `simple` in a work of one part", async () => {
  const onePart = { files: settings('pnpm test'), plan: { items: [planned('S1', 'The till')] } }
  const cases: readonly (readonly [string, object, { lines?: number; weight?: 'minor' | 'important'; isAsked?: boolean; hasEarlier?: boolean; built?: string; mended?: string }, boolean])[] = [
    // One line goes and the others come.
    ['short', onePart, { lines: 48 }, true],
    ['long', onePart, { lines: 49 }, false],
    ['short, behind another short one', onePart, { lines: 25, hasEarlier: true }, false],
    ['it mends what matters', onePart, { weight: 'important' }, false],
    ['the person asked for more since', onePart, { isAsked: true }, false],
    ['at `thorough`', { ...onePart, session: { way: 'thorough' } }, {}, false],
    ['a work of two parts', { files: onePart.files }, {}, false],
    // One line of the work lies in the other file.
    ['a work of 200 lines', onePart, { built: 'more\n'.repeat(199) }, true],
    ['a work of 201 lines', onePart, { built: 'more\n'.repeat(200) }, false],
    // Git counts no lines of a workbook, so nobody knows how much of it changed.
    ['a workbook is mended', onePart, { mended: 'sheet\0' }, false],
    ['a workbook was built', onePart, { built: 'sheet\0' }, false],
  ]
  for (const [name, given, { lines = 1, weight = 'minor', isAsked = false, hasEarlier = false, built, mended }, isUnread] of cases) {
    const made = await reviewed(given)
    if (built !== undefined) await made.change('src/sums.xlsx', 'S1', built)
    await made.read(['R1', 'R2'], await made.change('src/S1.ts', 'S1', 'one\n'), { job: 'review-proof' })
    if (hasEarlier) {
      await made.find('L-2', 'R1', { class: 'minor' })
      await mendOwn(made, 24)
    }
    await made.find('L-1', 'R1', { class: weight })
    if (isAsked) wish(made)
    const fix = mended === undefined ? await mendOwn(made, lines) : await mendWith(made, 'src/sums.xlsx', mended)
    ranOn(made, fix, 0)
    const said = (await ask(made)) ?? ''
    expect([name, said.includes(texts.gap({ kind: 'changed', item: 'S1' }, { by: fix }))]).toEqual([name, !isUnread])
    if (isUnread) expect([said, await describeUnread(made.$, factsOf(made))]).toEqual(['', [`## ${texts.heading}`, '', `- ${texts.lastByTests}`].join('\n')])
  }

  // The end says so before anything is mended, but where nobody has weighed one.
  for (const weight of ['minor', undefined] as const) {
    const made = await reviewed(onePart)
    await made.read(['R1'], await made.change('src/S1.ts', 'S1', 'one\n'), { job: 'review-proof' })
    await made.find('L-1', 'R1', { class: weight })
    const group = { item: 'S1', ids: ['L-1'], ...(weight === undefined ? { unweighed: ['L-1'] } : { isOwnUnread: true as const }) }
    expect([weight, await ask(made)]).toEqual([weight, stays(texts.together([group], true))])
  }
})

test("a commit of the coordinator's own is no last repair where the person asked for more since", async () => {
  for (const isAsked of [false, true]) {
    const made = await reviewed()
    await done(made)
    await small(made, 'L-1', lastRepair)
    if (isAsked) wish(made)
    await mendOwn(made)
    expect([isAsked, await ask(made)]).toEqual([isAsked, isAsked ? stays(gapOf('changed', tip(made))) : null])
  }
})

/** The words of `wish` stand in the order of this reader. */
function hold(made: Reviewed, reader: string): void {
  const path = `${shop}/briefs/${reader}.md`
  made.files.set(path, `${made.files.get(path) ?? ''}## ${briefTexts.heldLines}\n\n- ${briefTexts.requirement('REQ-9', 'It prints a bill.', 'sentence 1', 'test: node --test')}\n\n`)
}
/** The messages that an answer of `review` gives, each with the page it names. */
const messagesIn = (made: Reviewed, text: string) =>
  text.split(/(?=^Send )/m).filter((part) => part.startsWith('Send ')).map((part) => ({ to: part.split(' ')[1], fix: fixReadingOf(part), page: made.files.get(/`([^`]+\.md)`/.exec(part)?.[1] ?? '') }))
/** The last report of a reader has a verdict on what `wish` asks. */
function answers(made: Reviewed, reader: string): void {
  const path = `reports/${reader}.2.json`
  const report = JSON.parse(made.files.get(`${shop}/${path}`) ?? '') as object
  made.write(path, { ...report, requirements: [{ id: 'REQ-9', verdict: 'met', evidence: 'Line 4.' }] })
}

test('what the person asks for once the whole was read goes to whoever reads the repair, and is asked for where nobody got it', { timeoutMs: loadLimit }, async () => {
  const given = (by: string): string => stays(texts.gap({ kind: 'unread', item: 'S1', stage: 'slice', given: ['REQ-9'] }, { by }))
  /** Both parts were read and landed, and W1 and W2 read the whole, of whom W2 answers for the requirements. */
  const begin = async (): Promise<Reviewed> => {
    const made = await reviewed()
    await done(made)
    await add(made, 'S2', 'R2')
    await made.read(['W2', 'W3'], tip(made), whole)
    await made.read(['U1'], tip(made), { stage: 'exercise', item: 'S9', job: 'exercise' })
    const path = `${shop}/briefs/W3.md`
    made.files.set(path, `${made.files.get(path) ?? ''}## ${briefTexts.requirements}\n\n- ${briefTexts.requirement('REQ-7', 'It is a till.', 'sentence 1', 'test: x')}\n\n`)
    return made
  }
  const asks = async (made: Reviewed, fix: string, stage: string) => messagesIn(made, (await made.call('review', { stage, fix })).text)
  const find = (made: Reviewed, id: string, from: string, stage: 'whole' | 'exercise' = 'whole') => made.find(id, from, { stage, class: 'important' })

  for (const [name, isWished, isAnswered] of [['without a wish', false, false], ['nobody answers', true, false], ['its finder answers', true, true]] as const) {
    const made = await begin()
    await find(made, 'L-1', 'W2')
    await find(made, 'L-2', 'W3')
    if (isWished) wish(made)
    const fix = await mendOwn(made)
    const messages = await asks(made, fix, 'whole')
    // One of the two is enough.
    expect([name, messages.map(({ to, fix: read }) => [to, read?.requirements])]).toEqual([name, [['W2', undefined], ['W3', isWished ? ['REQ-9'] : undefined]]])
    expect([name, messages.map(({ page }) => page?.includes(briefTexts.requirement('REQ-9', 'It prints a bill.', 'sentence 1', 'test: node --test')))]).toEqual([name, [false, isWished]])
    await made.readAgain('W2', fix, ['L-1'])
    await made.readAgain('W3', fix, ['L-2'])
    if (isAnswered) answers(made, 'W3')
    expect([name, await ask(made)]).toEqual([name, isWished && !isAnswered ? given(fix) : null])
    if (!isWished || isAnswered) continue
    expect((await describeUnread(made.$, factsOf(made))) ?? '').toContain(texts.notReadSince('The till', ['It prints a bill.']))
    // The call that it names has an order written, with that and the change in it.
    made.raise(({ stages = [] }) => ({ stages: stages.map((one) => ({ ...one, endedAt: made.now() })) }))
    made.state.set('passOnce', 'It was used.')
    expect(await made.call('review', { stage: 'slice', item: 'S1' })).toMatchObject({ exitCode: 0, text: expect.stringContaining('one order') as unknown })
    const [order = ''] = [...made.files].flatMap(([path, text]) => (/\/briefs\/S1-REVIEW-.*\.md$/.test(path) ? [text] : []))
    for (const part of ['- `src/S1.ts`', briefTexts.requirement('REQ-9', 'It prints a bill.', 'sentence 1', 'test: node --test')]) expect(order).toContain(part)
  }

  // Whoever is still to read the whole gets it, and whoever read it with the requirement had it.
  const before = await begin()
  wish(before)
  hold(before, 'W2')
  expect(await ask(before)).toBeNull()
  const early = await reviewed()
  await done(early)
  wish(early)
  expect((await ask(early)) ?? '').not.toContain('REQ-9')
  const { requirements, ...plan } = JSON.parse(early.files.get(`${shop}/plan.json`) ?? '') as Plan
  expect(requirements?.length).toBe(1)
  early.write('plan.json', { ...plan, items: plan.items?.map((one) => ({ ...one, requirements: [] })) })
  const more = { statement: 'It prints a bill.', source: 'derived: a shop owes one', proof: 'node --test ends with 0', kind: 'test' }
  const tell = async (made: Reviewed): Promise<string> => (await made.call('plan', { items: [{ id: 'S1', requirements: [more] }] })).text
  expect(await tell(early)).not.toContain('still has to be read')
  const late = await begin()
  const { items: [{ landed = '' } = {}] = [] } = JSON.parse(late.files.get(`${shop}/plan.json`) ?? '') as { readonly items?: readonly { readonly landed?: string }[] }
  expect(await tell(late)).toContain(planTexts.toBeRead('S1', ['REQ-1'], landed))

  // Drafts, which go into no commit, are no part that is still to land.
  const drawn = await begin()
  const { items: parts = [], ...others } = JSON.parse(drawn.files.get(`${shop}/plan.json`) ?? '') as Plan
  drawn.write('plan.json', { ...others, items: [...parts, planned('S3', 'The look', { paths: [`${shop}/design/look`] })] })
  wish(drawn)
  expect(await ask(drawn)).toContain('REQ-9')

  // One part that the coordinator made first and an agent mended is no other case.
  const own = await reviewed({ plan: { items: [planned('S1', 'The till')] } })
  await own.read(['R1'], await own.change('src/S1.ts'))
  await own.find('L-1', 'R1')
  wish(own)
  await own.readAgain('R1', await own.build('S1-FIX', { job: 'fix', findings: ['L-1'] }), ['L-1'])
  expect(await own.call('land', { agent: 'S1-FIX' })).toMatchObject({ exitCode: 0 })
  expect(await ask(own)).toBe(given(tip(own)))
  answers(own, 'R1')
  expect(await ask(own)).toBeNull()
})

test('whoever used the work uses what a repair touches once more, and nobody else is asked to', async () => {
  const made = await reviewed({ session: { way: 'thorough' } })
  await done(made)
  await made.read(['U1'], tip(made), { stage: 'exercise', item: 'S8', job: 'exercise' })
  await made.find('L-1', 'W1', { stage: 'whole' })
  await made.find('L-2', 'U1', { stage: 'exercise' })
  wish(made)
  const fix = await mendOwn(made)
  const pages: unknown[] = []
  for (const stage of ['whole', 'exercise']) {
    for (const { to, fix: read, page } of messagesIn(made, (await made.call('review', { stage, fix })).text)) pages.push([to, read?.requirements, page?.includes(fixMessageTexts.useAgain)])
  }
  expect(pages).toEqual([['W1', ['REQ-9'], false], ['U1', undefined, true]])

  // So does whoever read a work of one part and used it, as its order asked.
  for (const [reader, asks] of [['R1', readerTexts.useFirst], ['R2', ''], ['R3', checkOrderTexts.all], ['R4', checkOrderTexts.oneHarm('a wrong sum', true)]] as const) {
    const one = await reviewed({ plan: { items: [planned('S1', 'The till')] } })
    await one.read([reader], await one.change('src/S1.ts', 'S1', `${reader}\n`), { job: 'review-proof' })
    one.files.set(`${shop}/briefs/${reader}.md`, `${one.files.get(`${shop}/briefs/${reader}.md`) ?? ''}${asks}\n`)
    await one.find(`L-${reader.slice(1)}`, reader)
    const [message] = messagesIn(one, (await one.call('review', { stage: 'slice', fix: await mendOwn(one) })).text)
    expect([reader, message?.to, message?.page?.includes(fixMessageTexts.useAgain)]).toEqual([reader, reader, asks !== ''])
  }
})

test('a commit is read where it mends something that matters beside the last repair, also where that was closed by hand', async () => {
  await expectEnds(
    ([['minor', 'minor'], ['minor', 'important']] as const).map(([, weight]): Case => [
      `one that is ${weight}`,
      {},
      async (made) => {
        await done(made)
        await small(made, 'L-1', lastRepair)
        await made.find('L-2', 'W1', { stage: 'whole', class: weight, item: undefined })
        if (weight === 'minor') made.give('L-2', { repair: lastRepair })
        closeBy(made, 'L-2', (await mendOwn(made)).slice(0, 7))
      },
      (made) => (weight === 'minor' ? null : stays(gapOf('changed', tip(made)))),
    ]),
  )
})

test('the closing message says that nobody has read the last small repairs only where that is so', async () => {
  const isSaid = async (made: Reviewed): Promise<boolean> => (await describeUnread(made.$, factsOf(made)))?.includes(texts.lastByTests) === true
  const begin = async (): Promise<Reviewed> => {
    const made = await reviewed({ files: settings('pnpm test') })
    await done(made)
    await small(made, 'L-1', lastRepair)
    return made
  }
  for (const stage of ['whole', 'final'] as const) {
    const made = await begin()
    ranOn(made, tip(made), 0)
    const fix = await mendOwn(made)
    // That the tests checked them is said only once they ran on them and passed.
    ranOn(made, fix, 0, ['pnpm lint'])
    for (const exitCode of [null, 1, 0]) {
      if (exitCode !== null) ranOn(made, fix, exitCode)
      expect([exitCode, await describeUnread(made.$, factsOf(made))]).toEqual([exitCode, [`## ${texts.heading}`, '', `- ${exitCode === 0 ? texts.lastByTests : texts.lastByNobody}`].join('\n')])
    }
    await made.read(['W2'], tip(made), { ...whole, stage })
    // Whoever reads the whole is told to pass over what was read by itself.
    expect([stage, await isSaid(made)]).toEqual([stage, stage === 'whole'])
    if (stage === 'final') continue
    // But for a file that a commit outside every item changed too, which its order gives them.
    const order = made.files.get(`${shop}/briefs/W2.md`) ?? ''
    for (const [path, isUnread] of [['src/S2.ts', true], ['src/S1.ts', false]] as const) {
      made.files.set(`${shop}/briefs/W2.md`, `${order}- ${readerTexts.files([path])}\n`)
      expect([path, await isSaid(made)]).toEqual([path, isUnread])
    }
  }

  // In a large work whoever reads a piece goes through all of it once more, and who follows something through all pieces does not.
  for (const [files, isUnread] of [[['src/S1.ts'], false], [['src/S1.ts', 'src/S3.ts'], false], [['src/S1.ts', 'src/S4.ts'], true]] as const) {
    const made = await begin()
    await small(made, 'L-2', lastRepair)
    await made.pass()
    made.made.clock.now = Date.parse(made.now())
    for (const path of files.slice(1)) made.files.set(`/shop/${path}`, 'mended\n')
    if (files.length > 1) made.git('/shop', 'add', '--', ...files.slice(1))
    ranOn(made, await made.change('src/S1.ts', 'S1', 'mended\n'), 0)
    const given = { P1: ['src/S1.ts', 'src/S2.ts'], P2: ['src/S3.ts'], P3: ['src/S1.ts', 'src/S2.ts', 'src/S3.ts', 'src/S4.ts'] }
    await made.read(Object.keys(given), tip(made), { ...whole, job: 'review-proof' })
    for (const [index, [name, paths]] of Object.entries(given).entries()) {
      const path = `${shop}/briefs/${name}.md`
      const asks = name === 'P3' ? pieceTexts.record : pieceTexts.piece({ number: index + 1, count: 2 })
      made.files.set(path, `${made.files.get(path) ?? ''}## ${briefTexts.readPaths}\n\n${paths.map((one) => `- \`${one}\``).join('\n')}\n\n## ${readerTexts.questions}\n\n${asks}\n\n`)
    }
    expect([files, await isSaid(made)]).toEqual([files, isUnread])
  }

  const later = await begin()
  ranOn(later, await mendOwn(later), 0)
  const { sessions, ...work } = JSON.parse(later.files.get(`${shop}/work.json`) ?? '') as { readonly sessions: readonly object[] }
  later.write('work.json', { ...work, sessions: [{ ...sessions[0], end: later.now() }, { ...sessions[0], number: 2, name: 'shop-2', beganAt: tip(later), stages: [] }] })
  expect(await isSaid(later)).toBe(false)

  // Its writer could not check one of the two, so a reader was asked.
  const asked = await begin()
  await small(asked, 'L-2', lastRepair)
  await asked.readAgain('W1', await asked.build('S1-FIX', { job: 'fix', findings: ['L-1', 'L-2'] }), ['L-1', 'L-2'])
  expect(await asked.call('land', { agent: 'S1-FIX' })).toMatchObject({ exitCode: 0 })
  ranOn(asked, tip(asked), 0)
  expect(await isSaid(asked)).toBe(false)
})

test('the last repair of a result in no commit ends with its close, unless something was closed with it that is to be read', async () => {
  const named = stays(texts.together([{ item: 'S1', ids: ['L-1'], isLast: true }], true, false))
  expect([named.includes('close with `settle` as `fixed`'), named.includes('let it land')]).toEqual([true, false])
  // Without a class for the second finding nothing else is closed, and with `wish` the person asked for more since.
  for (const weight of [null, undefined, 'important', 'wish'] as const) {
    const made = await reviewed({ kind: 'research' })
    await made.build('S1-LOOK', { type: 'orchestra:reviewer', job: 'research' })
    made.commit('/shop', 'src/S1.ts')
    made.changedAt.set('/shop/src/S1.ts', Date.parse(made.now()))
    await readAll(made, 'W1')
    await small(made, 'L-1', lastRepair)
    expect(await ask(made)).toBe(named)
    await made.pass()
    made.changedAt.set('/shop/src/S1.ts', Date.parse(made.now()))
    expect(await ask(made)).toBe(named)
    if (weight === 'wish') wish(made)
    else if (weight !== null) {
      // What an agent met beside its task has no item either, so it can have been mended in any.
      await made.find('L-2', 'W1', { stage: 'whole', class: weight, ...(weight === undefined ? { item: undefined } : {}) })
      closeBy(made, 'L-2', 'It is right now.')
    }
    closeBy(made, 'L-1', 'It is right now.')
    expect(await ask(made)).toBe(weight === null ? null : stays(texts.gap({ kind: 'changed', item: 'S1', isInNoCommit: true }, { by: 'S1-LOOK' })))
    if (weight !== null) continue
    expect(await describeUnread(made.$, factsOf(made))).toBe([`## ${texts.heading}`, '', `- ${texts.lastByNobody}`].join('\n'))
    await readAll(made, 'W2')
    expect(await describeUnread(made.$, factsOf(made))).toBeNull()
  }
})

test('a review that went on to repairs names each change that nobody read, and none from before', async () => {
  const cut = { items: [planned('S1', 'The till', { stage: 'slice' })] }
  /** The change was read, and one commit came behind the reading of the whole before the session went on to repair it. */
  const turn = async (made: Reviewed, isUnread = true): Promise<void> => {
    if (isUnread) await reviewAll(made)
    made.commit('/shop', 'readme.md')
    made.raise(({ stages = [] }) => ({ beganAt: tip(made), stages: stages.map((one) => ({ ...one, endedAt: made.now() })) }))
  }
  await expectEnds([
    ['nothing changed since', { plan: cut }, turn, () => null],
    ['a commit nobody recorded', { plan: cut }, async (made) => { await turn(made); made.commit('/shop', 'src/S1.ts', 'two\n') }, () => stays(texts.outside(['src/S1.ts']))],
    // The person chose from what the review found, and what they did not choose stays.
    ...[false, true].map((isChosen): Case => [
      `something small that the person did ${isChosen ? '' : 'not '}choose`,
      { plan: repaired },
      async (made) => { await reviewAll(made); await made.find('L-1', 'R1', { class: 'minor', item: isChosen ? 'S2' : undefined }); await turn(made, false) },
      () => (isChosen ? stays(texts.together([{ item: 'S2', ids: ['L-1'], isOwnUnread: true }], true)) : null),
    ]),
    ['one recorded on the part', { plan: cut }, async (made) => { await turn(made); await made.change('src/S1.ts', 'S1', 'two\n') }, (made) => stays(gapOf('changed', tip(made)))],
  ])
  // The step it names goes through.
  const made = await reviewed({ plan: cut })
  await turn(made)
  await made.change('src/S1.ts', 'S1', 'two\n')
  expect(await made.call('review', { stage: 'slice', item: 'S1' })).toMatchObject({ exitCode: 0, text: expect.stringContaining('has one order') as unknown })
  const other = await reviewed({ plan: cut })
  await turn(other)
  expect(await other.call('review', { stage: 'slice', item: 'S1' })).toMatchObject({ exitCode: 1, text: expect.stringContaining(reviewAnswers.isStage('S1')) as unknown })
})

test('what a reader left holds no stage once nothing of it is left, and a report that was sent back leaves nothing and takes nothing over', async () => {
  const closing = { stage: 'slice', item: 'S2', end: true } as const
  const left = { report: { unread: [{ what: 'S2', left: 'Its errors' }] }, item: 'S2' } as const
  // The change is taken back, and the work of another item stands on it still.
  const gone = await reviewed({ session: { way: 'thorough' } })
  const own = await gone.change('src/S2.ts', 'S2')
  await gone.build('S1-BUILD')
  await gone.read(['R2'], own, left)
  const isNamed = async (): Promise<boolean> => (await describeUnread(gone.$, factsOf(gone)))?.includes('Its errors') === true
  expect([(await gone.call('review', closing)).exitCode, await isNamed()]).toEqual([1, true])
  expect(await gone.call('undo', { landing: own })).toMatchObject({ exitCode: 0 })
  expect([(await gone.call('review', closing)).exitCode, await isNamed()]).toEqual([0, false])

  // Whoever was to read the rest was sent back, so it is asked for still, and the call the answer names goes through.
  const again = await reviewed({ session: { way: 'thorough' } })
  await again.read(['R2'], await again.change('src/S2.ts', 'S2'), left)
  await again.read(['R3'], await again.change('src/S1.ts'), left)
  again.log('judged', { agent: 'R3', round: 1, verdict: 'sent-back', reason: 'Look once more.' })
  for (const name of ['R2', 'R3']) {
    const record = JSON.parse(again.files.get(`${shop}/agents/${name}.json`) ?? '') as object
    again.write(`agents/${name}.json`, { ...record, report: `${shop}/reports/${name}.1.json` })
  }
  const { exitCode, text } = await again.call('review', closing)
  expect([exitCode, text]).toEqual([1, expect.stringContaining('(R2)')])
  expect(text).not.toContain('(R3)')
  // Whoever answers for a fix since has read that alone, also once the stage is closed.
  await again.find('L-1', 'R3', { class: 'minor' })
  await again.readAgain('R3', await again.change('src/S1.ts', 'S1', 'two\n'), ['L-1'])
  again.log('judged', { agent: 'R3', round: 2, verdict: 'accepted' })
  for (const isClosed of [false, true]) {
    if (isClosed) again.raise(({ stages = [] }) => ({ stages: stages.map((one) => (one.readers.includes('R3') ? { ...one, endedAt: again.now() } : one)) }))
    expect([isClosed, (await describeUnread(again.$, factsOf(again)))?.includes('Its errors')]).toEqual([isClosed, true])
  }
  expect(await again.call('review', { stage: 'slice', item: 'S2' })).toMatchObject({ exitCode: 0, text: expect.stringContaining('one order') as unknown })
})

test('the handback names what nobody read, in words without an id', async () => {
  const made = await reviewed()
  await made.build('S1-BUILD')
  made.state.set('passOnce', 'The person agreed.')
  expect(await made.call('land', { agent: 'S1-BUILD' })).toMatchObject({ exitCode: 0 })
  expect(await describeUnread(made.$, factsOf(made))).toBe(
    [`## ${texts.heading}`, '', `- ${texts.notRead('The till')}`, `- ${texts.wholeNotRead}`, `- ${texts.wholeNotTried}`].join('\n'),
  )

  // What the person let land though it belongs to no item is asked of nobody, and named here.
  const stranger = await reviewed()
  await done(stranger)
  await stranger.build('X-BUILD', { item: null })
  stranger.state.set('passOnce', 'The person agreed.')
  expect(await stranger.call('land', { agent: 'X-BUILD' })).toMatchObject({ exitCode: 0 })
  const paths = stranger.git('/shop', 'diff', '--name-only', 'shop-1^', 'shop-1').split('\n').filter((path) => path !== '')
  expect(await ask(stranger)).toBeNull()
  expect(await describeUnread(stranger.$, factsOf(stranger))).toBe([`## ${texts.heading}`, '', `- ${texts.outsideNotRead(paths)}`].join('\n'))

  // Whoever found a fault and has not seen its repair is no "last change" that only its author looked at.
  const unseen = await reviewed()
  await done(unseen)
  await unseen.find('L-1', 'R1', { class: 'minor' })
  await unseen.find('L-2', 'W1', { stage: 'whole', class: 'minor' })
  await unseen.readAgain('W1', await mendOwn(unseen), ['L-2'])
  expect(await describeUnread(unseen.$, factsOf(unseen))).toBe([`## ${texts.heading}`, '', `- ${texts.notReadByFinder('The till')}`].join('\n'))

  // What was read and given more to meet since is told by the words of that, and not as something nobody has looked at.
  const more = await reviewed({ plan: { items: [planned('S1', 'The till')] } })
  await more.read(['R1'], await more.build('S1-BUILD'))
  expect(await more.call('land', { agent: 'S1-BUILD' })).toMatchObject({ exitCode: 0 })
  const wish = { id: 'REQ-2', statement: 'A sum below nothing is refused', source: 'sentence 1', proof: 'node --test ends with 0', kind: 'test' }
  more.write('plan.json', { format: 1, sessions: [], items: [planned('S1', 'The till', { requirements: ['REQ-2'] })], requirements: [wish] })
  expect(await describeUnread(more.$, factsOf(more))).toBe(
    [`## ${texts.heading}`, '', '- The till. This was added or changed later, and nobody but whoever made it has looked at it yet: A sum below nothing is refused.'].join('\n'),
  )

  // The person ended a work of two sessions before its last reading, which its level asks for.
  for (const way of ['simple', 'thorough'] as const) {
    const early = await reviewed({ session: { way } })
    await early.read(['R1'], await early.build('S1-BUILD'))
    const work = JSON.parse(early.files.get(`${shop}/work.json`) ?? '') as { readonly sessions: readonly object[] }
    early.write('work.json', { ...work, sessions: [{ ...work.sessions[0], name: 'shop-0', end: early.now(), stages: [] }, { ...work.sessions[0], number: 2 }] })
    expect([way, (await describeUnread(early.$, factsOf(early)))?.includes(texts.notReadAtLast) === true]).toEqual([way, way === 'thorough'])
  }

  const left = await reviewed()
  await done(left)
  expect(await describeUnread(left.$, factsOf(left))).toBeNull()
  // One more reader got what the first one left, and left as much. It is named once, also behind a stage that was closed before
  // anybody went out for it.
  const unread = [{ what: 'The help page', left: 'Its second half' }, { what: 'S1', left: 'Its errors' }]
  await left.read(['W2', 'W3'], tip(left), { ...whole, further: [{ name: 'W3', of: 'W2' }], report: { unread } })
  const says = [`## ${texts.heading}`, '', `- ${texts.notToItsEnd('The help page', 'Its second half')}`, `- ${texts.notToItsEnd('The till', 'Its errors')}`].join('\n')
  expect(await describeUnread(left.$, factsOf(left))).toBe(says)
  left.raise(({ stages = [] }) => ({ stages: [...stages, ...stages.slice(-1).map((one) => ({ ...one, number: 9, readers: ['W4'], further: [], endedAt: left.now() }))] }))
  expect(await describeUnread(left.$, factsOf(left))).toBe(says)
})
