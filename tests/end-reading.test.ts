// What `end` asks, prints and does beside its own work, and the order of the reader it sends out.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { readFacts } from '../mod/core/order.ts'
import type { PlannedSession, Work } from '../mod/core/records.ts'
import type { EndFacts, EndPart } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { readingParts } from '../mod/ops/end-reading.ts'
import { end } from '../mod/ops/end.ts'
import { discardTexts } from '../mod/text/discard.ts'
import { endTexts } from '../mod/text/end.ts'
import { callOf, data, inProject, logged, makeCaller, me, recorded, run, worked } from './caller.ts'

const shop = `${data}/shop`
const window = 'CLAUDE_CODE_AUTO_COMPACT_WINDOW'

/** A project in whose session `shop-1` this conversation works, and in whose plan `shop-2` comes next. */
function folderOf(more: Readonly<Record<string, string>> = {}) {
  const next: PlannedSession = { number: 2, name: 'shop-2', state: 'planned', specification: null, preconditions: [] }
  const mine = worked(me, { conversations: [{ id: me, title: null, since: recorded.createdAt }] })
  const engine = inProject(
    makeCaller({ files: { ...mine.files, [`${shop}/plan.json`]: JSON.stringify({ format: 1, sessions: [next] }), ...more } }),
  )
  const own = { plugin: { root: '/plugin' }, agent: { list: () => Promise.resolve([]) } }
  return { ...engine, $: { ...engine.$, ...own } as unknown as EngineInterface, next }
}

/** An entry of the ledger that a finding of the reading opened. */
const finding = { id: 'L-1', at: recorded.createdAt, kind: 'finding', text: 'The path src/gone.ts is missing.', holder: 'coordinator' }

/**
 * The project with a next session of which REQ-3 to REQ-6 are lines, and an earlier reader whose order named REQ-5.
 * Amendments changed REQ-1, a line of this session, REQ-3 in an earlier one, REQ-4 and REQ-5.
 */
function readable(more: Readonly<Record<string, string>> = {}) {
  const one = (id: string, session: string) => ({ id, session, statement: 'It adds up.', source: 'sentence 1', proof: 'A test' })
  const plan = {
    format: 1,
    sessions: [{ number: 2, name: 'shop-2', state: 'planned', specification: 'specs/shop-2.md', preconditions: [] }],
    requirements: [one('REQ-1', 'shop-1'), ...['REQ-3', 'REQ-4', 'REQ-5', 'REQ-6'].map((id) => one(id, 'shop-2'))],
  }
  const order = ['Agent: S1-READ-PLAN', 'Job: read-plan', 'Item: S1 · The plan', '', '## Notes', '', '    REQ-5, REQ-31'].join('\n')
  const engine = folderOf({
    [`${shop}/plan.json`]: JSON.stringify(plan),
    [`${shop}/amendments.jsonl`]: [
      amendment('AM-1', '2025-12-01T00:00:00+00:00', 'REQ-3'),
      amendment('AM-2', '2025-12-02T00:00:00+00:00', 'REQ-5'),
      amendment('AM-3', '2026-01-02T00:00:00+00:00', 'REQ-1', 'REQ-4'),
    ].join(''),
    [`${shop}/briefs/S1-READ-PLAN.md`]: order,
    [`${shop}/agents/S1-READ-PLAN.json`]: reader('S1-READ-PLAN', 1),
    '/plugin/checklists/words.md': '---\napplies: ["**/*.md"]\nperspective: [words]\n---\n',
    ...more,
  })
  const { $, files } = engine
  return {
    ...engine,
    end: () =>
      answerCall($, { operations: [end($, readingParts($))], holds: [] }, callOf('end', 'coordinator'), { ...run }),
    /** The orders of this ending, each with its text. */
    orders: () => [...files].filter(([path]) => path.startsWith(`${shop}/briefs/shop-1-`)).map(([, text]) => text),
    append: (path: string, line: string) => files.set(path, (files.get(path) ?? '') + line),
  }
}

/** An agent on the job `read-plan` that began on the third of December, and in which round it last filed a report. */
const reader = (name: string, reported: number | null, rounds = 1): string =>
  JSON.stringify({
    name,
    session: 'shop-1',
    state: 'ended',
    report: reported === null ? null : `${shop}/reports/${name}.${String(reported)}.md`,
    rounds,
    dispatchedAt: '2025-12-03T00:00:00+00:00',
  })

const amendment = (id: string, at: string, ...ids: readonly string[]): string => {
  const words = { statement: 'It adds up.', proof: 'A test' }
  const changes = ids.map((requirement) => ({ requirement, planned: words, built: words }))
  const more = { reason: 'So.', evidence: 'Seen.', decidedBy: 'coordinator', specificationLines: [], costOfReversal: 'None' }
  return `${JSON.stringify({ id, at, changes, ...more })}\n`
}

test('one reader gets the note and each unread changed line, and the session stays open until its findings are closed', async () => {
  const one = readable({ [`${data}/my-settings.json`]: JSON.stringify({ agentModel: 'sonnet' }) })
  const told = await one.end()
  expect(told.exitCode).toBe(1)
  expect(one.orders()).toHaveLength(1)
  const [order = ''] = one.orders()
  expect(readFacts(order, 'shop-1-READ-PLAN')).toMatchObject({
    ...{ job: 'read-plan', item: 'shop-1', checklists: ['/plugin/checklists/words.md'] },
  })
  for (const path of [`${shop}/notes/shop-1.md`, `${shop}/specs/shop-2.md`]) expect(order).toContain(path)
  expect(order.match(/REQ-\d+/g)).toEqual(['REQ-3', 'REQ-4'])
  expect(told.text).toContain('"name": "shop-1-READ-PLAN"')
  expect(told.text).toContain('"model": "sonnet"')
  // Its agent never began, as where a stop held it back: the call is given again whole.
  expect(await one.end()).toEqual(told)

  // It ended without a report, so it read nothing for the next one either.
  one.files.set(`${shop}/agents/shop-1-READ-PLAN.json`, reader('shop-1-READ-PLAN', null))
  expect((await one.end()).text).toContain('"name": "shop-1-READ-PLAN-2"')
  expect(one.orders().map((text) => text.match(/REQ-\d+/g)?.length)).toEqual([2, 2])

  const judge = (agent: string, round: number, verdict: string): void => {
    const line = { at: recorded.createdAt, kind: 'judged', session: 'shop-1', conversation: me, agent, round, verdict }
    one.append(`${shop}/log/0001.jsonl`, `${JSON.stringify(line)}\n`)
  }
  // Sent back, it owes a round more, and where that one ends without a report a new reader goes out.
  const second = 'shop-1-READ-PLAN-2'
  one.files.set(`${shop}/agents/${second}.json`, reader(second, 1))
  judge(second, 1, 'sent-back')
  expect(await one.end()).toEqual({ exitCode: 1, text: expect.stringContaining('`SendMessage`') })
  one.files.set(`${shop}/agents/${second}.json`, reader(second, 1, 2))
  expect((await one.end()).text).toContain('"name": "shop-1-READ-PLAN-3"')
  expect(one.orders().map((text) => text.match(/REQ-\d+/g)?.length)).toEqual([2, 2, 2])

  const name = 'shop-1-READ-PLAN-3'
  one.files.set(`${shop}/agents/${name}.json`, reader(name, 2, 2))
  judge(name, 2, 'accepted')
  const ledger = `${shop}/ledger/0001.jsonl`
  one.append(ledger, `${JSON.stringify({ ...finding, event: 'open', from: `${name} 1 F1` })}\n`)
  one.append(ledger, `${JSON.stringify({ ...finding, id: 'L-2', event: 'open', from: 'S1-BUILD 1 F1' })}\n`)
  // The person leaves this one as it is, so it waits for nobody.
  one.append(ledger, `${JSON.stringify({ ...finding, id: 'L-3', event: 'open', from: `${name} 1 F2`, holder: 'person', ruling: 1 })}\n`)
  // A line of the next specification is changed for that finding.
  one.append(`${shop}/amendments.jsonl`, amendment('AM-4', '2026-01-03T00:00:00+00:00', 'REQ-6'))
  const open = await one.end()
  expect([open.exitCode, ...['L-1: ', 'L-2', 'L-3'].map((id) => open.text.includes(id))]).toEqual([1, true, false, false])
  const close = { id: 'L-1', at: recorded.createdAt, event: 'close', how: 'fixed', evidence: 'The note.' }
  one.append(ledger, `${JSON.stringify(close)}\n`)
  expect((await one.end()).exitCode).toBe(0)
  expect(one.orders()).toHaveLength(3)
})

test("where the reader's order was taken back another one goes out under the next name", async () => {
  const one = readable()
  await one.end()
  const path = `${shop}/briefs/shop-1-READ-PLAN.md`
  one.files.set(path, `${discardTexts.takenBackAt(recorded.createdAt, 'The note changes.')}\n\n${one.files.get(path) ?? ''}`)
  const told = await one.end()
  expect([told.exitCode, one.orders().length]).toEqual([1, 2])
  expect(told.text).toContain('"name": "shop-1-READ-PLAN-2"')
})

test('a line that was read is read again once a later amendment changed it, and with none left the note alone is', async () => {
  const path = `${shop}/amendments.jsonl`
  const read = amendment('AM-2', '2025-12-02T00:00:00+00:00', 'REQ-5')
  // A reader of the plan for savings holds the line too, and was not asked whether one can build from it.
  const saving = 'Agent: S1-READ-PLAN\nJob: read-plan\nItem: S1 · The plan\n\n## Checklists\n\n- `/plugin/checklists/estimate.md`\n\nREQ-5\n'
  for (const [text, ids, more] of [
    [read + amendment('AM-3', '2025-12-04T00:00:00+00:00', 'REQ-5'), ['REQ-5'], {}],
    [read, [], {}],
    [read, ['REQ-5'], { [`${shop}/briefs/S1-READ-PLAN.md`]: saving }],
  ] as const) {
    const one = readable({ [path]: text, ...more })
    await one.end()
    expect([ids, one.orders()[0]?.match(/REQ-\d+/g) ?? []]).toEqual([ids, ids])
  }
})

test('where no session comes next, and at the level quick, nobody reads, and what cannot be read is named', async () => {
  const quick = worked(me, { way: 'quick' }).files?.[`${shop}/work.json`] ?? ''
  for (const [file, text, exitCode] of [
    ['plan.json', JSON.stringify({ format: 1, sessions: [] }), 0],
    ['work.json', quick, 0],
    ['amendments.jsonl', '{\n', 1],
  ] as const) {
    const one = readable({ [`${shop}/${file}`]: text })
    const answer = await one.end()
    expect([file, answer.exitCode, one.orders()]).toEqual([file, exitCode, []])
    if (exitCode === 1) expect(answer.text).toContain(`${shop}/${file}`)
  }
})

/**
 * Calls `end` with a bar and two sections planted, one of these broken, and gives what each saw. The window is orchestra's
 * own, and `usage` is what Claude Code says of the week.
 */
async function endWith(
  usage: () => Promise<object> = () => Promise.resolve({ rateLimits: [{ kind: 'seven_day', percentUsed: 12 }] }),
) {
  const { files, next, ...engine } = folderOf()
  const seen: { name: string; end: unknown; facts: EndFacts }[] = []
  const see = (name: string, facts: EndFacts, text: string | null): Promise<string | null> => {
    const { sessions } = JSON.parse(files.get(`${shop}/work.json`) ?? '') as Work
    seen.push({ name, end: sessions[0]?.end, facts })
    return Promise.resolve(text)
  }
  const set: unknown[] = []
  const $ = {
    ...engine.$,
    env: {
      get: (name: string) => (name === window ? Promise.resolve('500000') : engine.$.env.get(name)),
      set: (...given: unknown[]) => Promise.resolve(set.push(given)),
    },
    session: { ...engine.$.session, usage },
  } as unknown as EngineInterface
  const parts: EndPart[] = [
    { kind: 'section', name: 'shut', text: () => Promise.reject(new Error('planted')) },
    { kind: 'section', name: 'section', text: (facts) => see('section', facts, 'The section.') },
    { kind: 'bar', name: 'bar', ask: (facts) => see('bar', facts, null) },
  ]
  const answer = await answerCall($, { operations: [end($, parts)], holds: [] }, callOf('end', 'coordinator'), {
    ...run,
  })
  return { answer, seen, next, files, set }
}

test("behind the recorded end the sections are printed, the week's share is noted and the window unset, each past one that breaks", async () => {
  for (const [usage, count] of [
    [undefined, 1],
    [() => Promise.reject(new Error('planted')), 0],
  ] as const) {
    const { answer, files, set } = await endWith(usage)
    const shares = logged({ files }).filter((kind) => kind === 'usage')
    expect([count, answer.exitCode, shares.length, set]).toEqual([count, 0, count, [[window, undefined]]])
  }
  const { answer, seen, next } = await endWith()
  expect(answer.exitCode).toBe(0)
  expect(answer.text).toMatch(
    /^The session shop-1 has ended\.[^]*fault[^]*The section\.$/,
  )
  expect(answer.text).toStartWith(endTexts.ended('shop-1'))
  expect(seen.map(({ name, end }) => [name, end === null])).toEqual([
    ['bar', true],
    ['section', false],
  ])
  expect(seen[0]?.facts).toMatchObject({
    folder: shop,
    work: { name: 'shop' },
    session: { name: 'shop-1' },
    plan: { sessions: [next] },
    next,
    lines: [],
    endsWork: null,
    isAgain: false,
  })
})
