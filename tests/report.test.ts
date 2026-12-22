import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { reportFile, reportPage } from '../mod/core/paths.ts'
import type { GivenReport } from '../mod/core/records.ts'
import { renderReport } from '../mod/core/report.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { findOperation, makeRegistry } from '../mod/ops/registry.ts'
import { commandStrings } from '../mod/text/commands.ts'
import { planTexts } from '../mod/text/plan.ts'
import { reportSteps, reportTexts } from '../mod/text/report.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { workTexts } from '../mod/text/work.ts'
import { callOf, data, faultsIn, makeCaller, me, run, worked } from './caller.ts'
import type { Engine } from './engine.ts'

const shop = `${data}/shop`
const agentId = 'a0000000000000001'
const record = `${shop}/agents/S1-BUILD.json`

/** The plan's S1 names REQ-3 and REQ-4, and REQ-5 belongs to another item. */
const plan = {
  format: 1,
  sessions: [],
  requirements: ['REQ-3', 'REQ-4', 'REQ-5'].map((id) => ({
    id,
    statement: 'It holds.',
    source: 'ruling 1',
    proof: 'a test',
  })),
  items: [
    { id: 'S1', title: 'The cart', paths: ['src/cart.ts'], requirements: ['REQ-3', 'REQ-4'], premises: [] },
    { id: 'S2', title: 'The till', paths: ['src/till.ts'], requirements: ['REQ-5'], premises: [] },
  ],
}

/**
 * A work in which this conversation holds the session that sent out S1-BUILD, of the type given, now in its round 2.
 * Claude Code's look for secrets finds none, so the shapes of orchestra's own decide.
 */
function folderOf(type = 'orchestra:writer'): Engine {
  const index = {
    agentId,
    workspace: '/shop',
    work: 'shop',
    name: 'S1-BUILD',
    type,
    session: 'shop-1',
    conversation: me,
    dispatchedAt: '2026-01-02T03:04:05+00:00',
  }
  const helper = { name: 'S1-BUILD', session: 'shop-1', state: 'running', report: null, agentId, item: 'S1', rounds: 2 }
  const engine = makeCaller({
    files: {
      ...worked(me).files,
      [`${shop}/plan.json`]: JSON.stringify(plan),
      [`${data}/started/${agentId}.json`]: JSON.stringify(index),
      [record]: JSON.stringify(helper),
    },
  })
  const session = { ...engine.$.session, redact: (text: string) => Promise.resolve(text) }
  const agent = { list: () => Promise.resolve([{ id: agentId, status: 'running' }]) }
  return { ...engine, $: { ...engine.$, session, agent } as unknown as EngineInterface }
}

/** A writer's call with something in every field. */
const given: JsonObject = {
  status: 'done',
  summary: 'The cart keeps its items across a reload.',
  done: [{ what: 'Stored the cart in the session', evidence: 'pnpm test cart exited 0' }],
  requirements: [
    { id: 'REQ-3', verdict: 'met', evidence: 'tests/cart.test.ts passes', reason: null },
    { id: 'REQ-4', verdict: 'not-met', evidence: 'a guest loses it', reason: 'It waits on REQ-5' },
  ],
  findings: [],
  questions: [],
  notVerified: ['The cart on a phone'],
  wrongInBrief: [],
  besides: [],
  notTested: ['A reload during a payment'],
  riskiestLine: 'src/cart.ts :: restore',
}

const { requirements: verdicts = [] } = given as { requirements?: readonly JsonObject[] }

/** Calls `report` through the registry, as the agent of `agentId` does unless another caller is given. */
function callReport({ $ }: Pick<Engine, '$'>, input: JsonObject, caller = callOf('report', 'agent', input)) {
  return answerCall($, makeRegistry($), { ...caller, input }, run)
}

const data2 = reportFile(shop, 'S1-BUILD', 2)
const page2 = reportPage(shop, 'S1-BUILD', 2)
const reportsIn = ({ files }: Pick<Engine, 'files'>): string[] =>
  [...files.keys()].filter((path) => path.startsWith(`${shop}/reports/`)).sort()

/** The report the program stores of a call at the made-up engine's moment. */
const storedOf = (input: JsonObject): GivenReport =>
  ({ name: 'S1-BUILD', round: 2, at: timeAt(Date.UTC(2026, 0, 2, 3, 4, 5)), ...input }) as unknown as GivenReport

test("a valid call from an agent stores its report and the report's page under its own name and round", async () => {
  const folder = folderOf()
  const answer = await callReport(folder, given)
  expect(answer).toEqual({ text: reportTexts.stored(2, page2), exitCode: 0 })
  expect(reportsIn(folder)).toEqual([data2, page2])
  const stored = JSON.parse(folder.files.get(data2) ?? '') as GivenReport
  expect(stored).toEqual(storedOf(given))
  expect(folder.files.get(page2)).toBe(renderReport(stored))
})

test('a further valid call in the same round replaces both files', async () => {
  const folder = folderOf()
  await callReport(folder, given)
  const again = { ...given, status: 'done-with-concerns', summary: 'The cart keeps its items, but not on a phone.' }
  expect((await callReport(folder, again)).exitCode).toBe(0)
  expect(reportsIn(folder)).toEqual([data2, page2])
  expect(JSON.parse(folder.files.get(data2) ?? '')).toEqual(storedOf(again))
  expect(folder.files.get(page2)).toBe(renderReport(storedOf(again)))
})

test('an agent with no item names no requirement, and its report is stored', async () => {
  const engine = folderOf()
  const helper = JSON.parse(engine.files.get(record) ?? '{}') as Record<string, unknown>
  engine.files.set(record, JSON.stringify({ ...helper, item: null }))
  const answer = await callReport(engine, { ...given, requirements: [] })
  expect(answer.exitCode).toBe(0)
  expect(engine.files.has(data2)).toBe(true)
})

test('a call from the coordinator, or from an agent the index does not hold, is refused and stores nothing', async () => {
  const folder = folderOf()
  const fromCoordinator = await callReport(folder, given, callOf('report', 'coordinator'))
  const isForAgents = { reason: commandStrings.isForAgents, instead: null, isPassable: false }
  expect(fromCoordinator).toEqual({ text: commandStrings.refused('report', isForAgents, 'coordinator'), exitCode: 1 })
  const stranger = { ...callOf('report', 'agent'), agentId: 'a0000000000000002' }
  const fromStranger = await callReport(folder, given, stranger)
  expect(fromStranger.exitCode).toBe(1)
  expect(fromStranger.text).toContain(reportTexts.notOurs)
  expect(reportsIn(folder)).toEqual([])
})

test("an agent's report is held to its own type: a writer gives its own two fields, and a reviewer need not", async () => {
  const lacking = Object.fromEntries(Object.entries(given).filter(([field]) => field !== 'riskiestLine'))
  const writer = folderOf()
  const refused = await callReport(writer, lacking)
  expect(refused.exitCode).toBe(1)
  expect(refused.text).toContain('"riskiestLine" is missing')
  expect(reportsIn(writer)).toEqual([])
  const plain = Object.fromEntries(Object.entries(lacking).filter(([field]) => field !== 'notTested'))
  const reviewer = folderOf('orchestra:reviewer')
  expect((await callReport(reviewer, plain)).exitCode).toBe(0)
  expect(JSON.parse(reviewer.files.get(data2) ?? '')).toEqual(storedOf(plain))
})

test("a call that leaves out an id of the agent's order comes back naming it, and the corrected call is stored", async () => {
  const folder = folderOf()
  const [met = {}] = verdicts
  const answer = await callReport(folder, { ...given, requirements: [met] })
  expect(answer).toEqual({ text: reportTexts.notFiled([reportTexts.noVerdict(['REQ-4'])]), exitCode: 1 })
  expect(reportsIn(folder)).toEqual([])
  const other = await callReport(folder, { ...given, requirements: [...verdicts, { ...met, id: 'REQ-5' }] })
  expect(other.text).toBe(reportTexts.notFiled([reportTexts.notOnOrder('requirements[2].id', 'REQ-5')]))
  expect((await callReport(folder, given)).exitCode).toBe(0)
  expect(reportsIn(folder)).toEqual([data2, page2])
})

test('a status of ok is refused naming the field and the three values, and the next call is stored', async () => {
  const folder = folderOf()
  const answer = await callReport(folder, { ...given, status: 'ok' })
  expect(answer.exitCode).toBe(1)
  expect(answer.text).toContain('"status" takes done, done-with-concerns or needs-answer')
  expect(reportsIn(folder)).toEqual([])
  expect((await callReport(folder, given)).exitCode).toBe(0)
  expect(reportsIn(folder)).toEqual([data2, page2])
  // The call changes no round: the record holds the one it had.
  expect(JSON.parse(folder.files.get(record) ?? '')).toMatchObject({ rounds: 2 })
})

test('a call wrong in its schema and in what the schema cannot say gets one answer that names every fault', async () => {
  const folder = folderOf()
  const summary = 'x'.repeat(1600)
  const answer = await callReport(folder, { ...given, status: 'ok', summary, unknownField: 1 })
  expect(answer.exitCode).toBe(1)
  expect(answer.text).toContain('"status" takes done, done-with-concerns or needs-answer')
  expect(answer.text).toContain('"summary" holds 1600 bytes, and takes at most 1500')
  expect(answer.text).toContain('unknownField')
  expect(reportsIn(folder)).toEqual([])
})

test('a key in an evidence is taken out of the stored report and of its page, and the agent is told where', async () => {
  // Made up and put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const [met = {}, notMet = {}] = verdicts
  const keyed = { ...given, requirements: [{ ...met, evidence: `curl -H "token ${key}" exited 0` }, notMet] }
  const folder = folderOf()
  const answer = await callReport(folder, keyed)
  expect(answer.exitCode).toBe(0)
  const kept = `curl -H "token ${secretStrings.removed}" exited 0`
  for (const path of [data2, page2]) expect(folder.files.get(path), path).not.toContain(key)
  const stored = JSON.parse(folder.files.get(data2) ?? '') as GivenReport
  expect(stored.requirements[0]?.evidence).toBe(kept)
  expect(folder.files.get(page2)).toContain(kept)
  expect(answer.text).toContain(`${secretStrings.notKept} ${planTexts.maskedIn(['requirements[0].evidence'])}`)
})

test('where the report or its page cannot be written, the agent is still told that a key was not kept', async () => {
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const [met = {}, notMet = {}] = verdicts
  const keyed = { ...given, requirements: [{ ...met, evidence: `curl -H "token ${key}" exited 0` }, notMet] }
  const told = `${secretStrings.notKept} ${planTexts.maskedIn(['requirements[0].evidence'])}`
  for (const held of [data2, page2]) {
    const folder = folderOf()
    folder.holdFile(held, 'EPERM', 1000)
    const answer = await callReport(folder, keyed)
    expect(answer.exitCode, held).toBe(1)
    expect(answer.text, held).toContain(held)
    expect(answer.text, held).toEndWith(told)
  }
})

test('a report that breaks names its step and prints its recipe by hand', async () => {
  const engine = folderOf()
  const write = (path: string, text: string): Promise<unknown> =>
    path.includes('/reports/') ? Promise.reject(new Error('the disk broke')) : engine.$.fs.write(path, text)
  const $ = { ...engine.$, fs: { ...engine.$.fs, write } } as unknown as EngineInterface
  const { text, exitCode }: Answer = await callReport({ $ }, given)
  const { byHand = [] } = findOperation(makeRegistry($), 'report') ?? {}
  expect(byHand.length).toBeGreaterThan(0)
  expect(exitCode).toBe(1)
  expect(text).toContain(`It broke at this step: ${reportSteps.writeReport}.`)
  expect(text).toEndWith(byHand.map((line, index) => `${String(index + 1)}. ${line}`).join('\n'))
  expect(faultsIn(engine)).toHaveLength(1)
  // The agent's end then files its last text and does not send it back.
  expect(engine.state.get(`reportFaulted#${agentId}`)).toBe(true)
})

test('after a clear, a report stands in its work, and where a third conversation has taken the folder since, it does not', async () => {
  // The index names the conversation as it was before the clear, and the state holds no work.
  const cleared = (holder: string): Engine => {
    const folder = folderOf()
    const index = JSON.parse(folder.files.get(`${data}/started/${agentId}.json`) ?? '') as JsonObject
    folder.files.set(`${data}/started/${agentId}.json`, JSON.stringify({ ...index, conversation: 'before-the-clear' }))
    for (const [path, text] of Object.entries(worked(holder).files ?? {})) folder.files.set(path, text)
    return folder
  }
  const kept = cleared('before-the-clear')
  expect(await callReport(kept, given)).toEqual({ text: reportTexts.stored(2, page2), exitCode: 0 })
  expect(reportsIn(kept)).toEqual([data2, page2])
  const taken = cleared('third')
  expect(await callReport(taken, given)).toEqual({ text: workTexts.stopped, exitCode: 1 })
  expect(reportsIn(taken)).toEqual([])
})

test('a call that files nothing because a field is wrong leaves no mark that a call of report broke', async () => {
  const folder = folderOf()
  expect((await callReport(folder, { ...given, requirements: [] })).exitCode).toBe(1)
  expect(folder.state.get(`reportFaulted#${agentId}`)).toBeUndefined()
})
