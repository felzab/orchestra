// What `end` asks, prints and does beside its own work, and the order of the reader it sends out.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { PlannedItem, PlannedSession, Work } from '../mod/core/records.ts'
import type { EndFacts, EndPart, EndStep, RefusalFacts } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { writeBrief } from '../mod/ops/brief.ts'
import { answerCall } from '../mod/ops/do.ts'
import { end } from '../mod/ops/end.ts'
import { endTexts } from '../mod/text/end.ts'
import { callOf, data, inProject, logged, makeCaller, me, recorded, run, worked } from './caller.ts'

const shop = `${data}/shop`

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

test('an order is written for an item that stands in no plan', async () => {
  const { $, files } = folderOf()
  const scope = await makeScope($, run)
  const item: PlannedItem = { id: 'shop-2', title: 'The plan of shop-2', paths: [], requirements: [], premises: [] }
  const input = { item: 'shop-2', job: 'read-plan' }
  const [session] = recorded.sessions
  if (session === undefined) throw new Error('the record holds a session')
  const none = { items: [], unreadable: [] }
  const facts: RefusalFacts = {
    item,
    job: 'read-plan',
    session,
    input,
    folder: shop,
    scope,
    isPlanSession: false,
    history: () => Promise.resolve({ git: 'missing' }),
    orders: () => Promise.resolve(none),
  }
  const read = {
    kind: 'read' as const,
    facts,
    told: [],
    held: 'shop',
    job: 'read-plan' as const,
    work: recorded,
    requirements: [],
    earlier: null,
    handedOn: [],
  }
  const call = { ...scope, input, caller: 'coordinator' as const, agentId: null, origin: null, isTyped: false, notes: [] }
  const outcome = await writeBrief($, call, read, { parts: [], refusals: [], rules: [] })
  expect(outcome.kind).toBe('ran')
  const orders = [...files.keys()].filter((path) => path.startsWith(`${shop}/briefs/`))
  expect(orders).toHaveLength(1)
  expect(files.get(orders[0] ?? '')).toContain('The plan of shop-2')
})

/** Calls `end` with two bars, two sections and two steps planted, one of each broken but the bars, and gives what each saw. */
async function endWith(sentence: string | null, more: Readonly<Record<string, string>> = {}) {
  const { $, files, next } = folderOf(more)
  const seen: { name: string; end: unknown; facts: EndFacts }[] = []
  const see = (name: string, facts: EndFacts, text: string | null): Promise<string | null> => {
    const { sessions } = JSON.parse(files.get(`${shop}/work.json`) ?? '') as Work
    seen.push({ name, end: sessions[0]?.end, facts })
    return Promise.resolve(text)
  }
  const steps: EndStep[] = [
    { name: 'broken', run: () => Promise.reject(new Error('planted')) },
    { name: 'step', run: (facts) => see('step', facts, 'The step ran.') },
  ]
  const parts: EndPart[] = [
    { kind: 'section', name: 'shut', text: () => Promise.reject(new Error('planted')) },
    { kind: 'section', name: 'section', text: (facts) => see('section', facts, 'The section.') },
    { kind: 'bar', name: 'bar', ask: (facts) => see('bar', facts, sentence) },
    { kind: 'bar', name: 'later bar', ask: (facts) => see('later bar', facts, null) },
  ]
  const answer = await answerCall($, { operations: [end($, parts, steps)], holds: [] }, callOf('end', 'coordinator'), {
    ...run,
  })
  return { answer, seen, next, files }
}

test('a bar keeps the session open before anything changes, and no bar behind it is asked', async () => {
  const { answer, seen, files } = await endWith('The note is not written.')
  expect(answer).toEqual({ exitCode: 1, text: 'The note is not written.' })
  expect(seen.map(({ name, end }) => [name, end])).toEqual([['bar', null]])
  expect(logged({ files })).toEqual([])
})

test('where the plan or an agent cannot be read, no bar is asked, and the file is named', async () => {
  for (const file of ['plan.json', 'agents/S1-BUILD.json']) {
    const { answer, seen, files } = await endWith(null, { [`${shop}/${file}`]: '{' })
    expect([file, answer.exitCode, answer.text]).toEqual([file, 1, expect.stringContaining(`${shop}/${file} `)])
    expect([file, seen, logged({ files })]).toEqual([file, [], []])
  }
})

test('behind the recorded end the sections are printed and then the steps run, each past one that breaks', async () => {
  const { answer, seen, next } = await endWith(null)
  expect(answer.exitCode).toBe(0)
  expect(answer.text).toMatch(
    /^The session shop-1 has ended\.[^]*fault[^]*The section\.[^]*fault[^]*The step ran\.$/,
  )
  expect(answer.text).toStartWith(endTexts.ended('shop-1'))
  expect(seen.map(({ name, end }) => [name, end === null])).toEqual([
    ['bar', true],
    ['later bar', true],
    ['section', false],
    ['step', false],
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
