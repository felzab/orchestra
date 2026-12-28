import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { briefFile, messagesFile, reportFile, reportPage } from '../mod/core/paths.ts'
import type { GivenReport } from '../mod/core/records.ts'
import { renderReport } from '../mod/core/report.ts'
import { fixMessage } from '../mod/core/review-message.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { findOperation, makeRegistry } from '../mod/ops/registry.ts'
import { briefTexts } from '../mod/text/brief.ts'
import { commandStrings } from '../mod/text/commands.ts'
import { messageTexts } from '../mod/text/messages.ts'
import { planTexts } from '../mod/text/plan.ts'
import { reportSteps, reportTexts } from '../mod/text/report.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { headTexts } from '../mod/text/simple.ts'
import { takeoverStrings } from '../mod/text/takeover.ts'
import { callOf, data, faultsIn, makeCaller, me, run, worked } from './caller.ts'
import type { Engine } from './engine.ts'

const shop = `${data}/shop`
const agentId = 'a0000000000000001'
const record = `${shop}/agents/S1-BUILD.json`

const orderPath = briefFile(shop, 'S1-BUILD')
/** The agent's order, which names these requirements. */
const orderOn = (...ids: readonly string[]): string => orderFor([headTexts.job('build')], ids)
const orderFor = (header: readonly string[], ids: readonly string[]): string =>
  [
    [headTexts.agent('S1-BUILD'), ...header].join('\n'),
    `## ${briefTexts.requirements}`,
    ids.map((id) => `- ${briefTexts.requirement(id, 'It holds.', 'ruling 1', 'a test')}`).join('\n'),
  ].join('\n\n')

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
      [orderPath]: orderOn('REQ-3', 'REQ-4'),
      [`${data}/started/${agentId}.json`]: JSON.stringify(index),
      [record]: JSON.stringify(helper),
    },
  })
  const agent = { list: () => Promise.resolve([{ id: agentId, status: 'running' }]) }
  return { ...engine, $: { ...engine.$, agent } as unknown as EngineInterface }
}

/** A writer's call with something in every field. */
const given: JsonObject = {
  status: 'done',
  summary: 'The cart keeps its items across a reload.',
  done: [{ what: 'Stored the cart in the session', evidence: 'pnpm test cart exited 0' }],
  requirements: [
    { id: 'REQ-3', verdict: 'met', evidence: 'tests/cart.test.ts passes' },
    { id: 'REQ-4', verdict: 'not-met', evidence: 'a guest loses it' },
  ],
  findings: [],
  questions: [],
  notVerified: ['The cart on a phone'],
  wrongInBrief: [],
  besides: [],
  notTested: ['A reload during a payment'],
  riskiestLine: 'src/cart.ts :: restore',
  // It failed before the fix, and its last run counts.
  checks: [{ check: 'pnpm test cart', exitCode: 0 }],
}

const { requirements: verdicts = [] } = given as { requirements?: readonly JsonObject[] }

/** The call without these fields. */
const without = (...names: readonly string[]): JsonObject =>
  Object.fromEntries(Object.entries(given).filter(([field]) => !names.includes(field)))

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

test("a valid call stores its report and the report's page under the agent's name and round", async () => {
  const folder = folderOf()
  expect(await callReport(folder, given)).toEqual({ text: reportTexts.stored(2, page2), exitCode: 0 })
  expect(reportsIn(folder)).toEqual([data2, page2])
  expect(JSON.parse(folder.files.get(data2) ?? '')).toEqual(storedOf(given))
  expect(folder.files.get(page2)).toBe(renderReport(storedOf(given)))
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

test('a requirement the plan moved since is answered as the order names it, and without an order the verdicts are taken as given', async () => {
  const folder = folderOf()
  const item = { title: 'The cart', paths: [], premises: [] }
  const requirement = { statement: 'It holds.', source: 'ruling 1', proof: 'a test', kind: 'test' }
  const plan = {
    format: 1,
    sessions: [],
    requirements: ['REQ-3', 'REQ-4'].map((id) => ({ ...requirement, id })),
    items: [
      { ...item, id: 'S1', requirements: ['REQ-3'] },
      { ...item, id: 'S2', requirements: ['REQ-4'] },
    ],
  }
  folder.files.set(`${shop}/plan.json`, JSON.stringify(plan))
  expect((await callReport(folder, given)).exitCode).toBe(0)
  folder.files.delete(orderPath)
  expect((await callReport(folder, given)).exitCode).toBe(0)
})

const reader = without('notTested', 'riskiestLine', 'checks')

test("a reviewer's report without a writer's own fields is stored, where its order names no requirement", async () => {
  const plain = { ...reader, requirements: [] }
  const reviewer = folderOf('orchestra:reviewer')
  reviewer.files.set(orderPath, orderOn())
  expect((await callReport(reviewer, plain)).exitCode).toBe(0)
  expect(JSON.parse(reviewer.files.get(data2) ?? '')).toEqual(storedOf(plain))
})

test("a writer's call wrong in its own fields and its order's ids names each, stores nothing and counts as no fault", async () => {
  const folder = folderOf()
  const [met = {}] = verdicts
  const requirement = { id: 'REQ-3', statement: 'It holds.', source: 'ruling 1', kind: 'test', proof: 'a test' }
  folder.files.set(`${shop}/plan.json`, JSON.stringify({ format: 1, sessions: [], requirements: [requirement] }))
  const answer = await callReport(folder, {
    ...without('riskiestLine'),
    requirements: [met, { ...met, id: 'REQ-5' }],
    checks: [],
  })
  expect(answer.exitCode).toBe(1)
  expect(answer.text).toContain('"riskiestLine" is missing')
  expect(answer.text).toContain(reportTexts.noAnswer('requirements', ['REQ-4']))
  expect(answer.text).toContain(reportTexts.notNamed('requirements[1].id', 'REQ-5'))
  expect(answer.text).toContain(reportTexts.noChecks(['REQ-3']))
  expect(reportsIn(folder)).toEqual([])
  // So that the agent's end still sends it back.
  expect(folder.state.get(`reportFaulted#${agentId}`)).toBeUndefined()
})

test('a report is stored with the stage and the commit of its order, or of the message that asked to read a fix since its last report', async () => {
  const folder = folderOf('orchestra:reviewer')
  const { files } = folder
  files.set(orderPath, orderFor([headTexts.job('review-code'), briefTexts.stage('whole-1'), headTexts.reads('4d5e6f7')], []))
  const at = (hour: number): string => `2026-01-02T0${String(hour)}:00:00+00:00`
  const sent = (hour: number, text: string): string =>
    `${messageTexts.heading(at(hour), 2, 'S1-BUILD', false)}\n\n\`\`\`\n${text}\n\`\`\`\n`
  const fix = fixMessage({ commit: '8e9f0a1', tree: '/tree', diff: '/fix-1.diff', entries: ['L-3'] })
  // The report of round 1, and the message that began round 2.
  const first = { ...storedOf({ ...reader, requirements: [] }), round: 1, at: at(1) }
  files.set(reportFile(shop, 'S1-BUILD', 1), JSON.stringify(first))
  const plain = { ...reader, requirements: [], summary: 'I read the commit 1111111.' }
  const [whole, onFix] = [
    { ...plain, unread: [] },
    { ...plain, reread: [{ entry: 'L-3', state: 'closed', evidence: 'It sums in cents.' }] },
  ]
  const unstructured = { name: 'S1-BUILD', round: 1, at: at(1), unstructured: 'I stop.' }
  const judged = { at: at(2), session: 'shop-1', conversation: me, kind: 'judged', agent: 'S1-BUILD', round: 1, reason: 'No.' }
  const cases: readonly (readonly [string, string, object, JsonObject, string, string?])[] = [
    ['no message', '', first, whole, '4d5e6f7'],
    ['a fix', sent(2, fix), first, onFix, '8e9f0a1'],
    // The report the case before stored is of this round, and is replaced.
    ['a fix, and the call made again', sent(2, fix), first, onFix, '8e9f0a1'],
    ['a fix, and then to go on', [sent(2, fix), sent(3, 'Go on.')].join('\n'), first, onFix, '8e9f0a1'],
    ['a fix the last report answers', sent(1, fix), first, whole, '4d5e6f7'],
    ['a fix the last round ended on without a report', sent(1, fix), unstructured, onFix, '8e9f0a1'],
    ['a fix whose report was accepted', sent(1, fix), first, whole, '4d5e6f7', 'accepted'],
    ['a fix whose report was sent back', [sent(1, fix), sent(2, 'Again.')].join('\n'), first, onFix, '8e9f0a1', 'sent-back'],
    // No older report has to be read where no message asks for the reading of a fix.
    ['a damaged report before', sent(2, 'Go on.'), { cut: 1 }, whole, '4d5e6f7'],
  ]
  for (const [when, said, last, input, commit, verdict] of cases) {
    files.set(messagesFile(shop, 'S1-BUILD'), said)
    files.set(`${shop}/log/0001.jsonl`, verdict === undefined ? '' : `${JSON.stringify({ ...judged, verdict })}\n`)
    files.set(reportFile(shop, 'S1-BUILD', 1), JSON.stringify(last))
    const { text } = await callReport(folder, input)
    expect([when, text]).toEqual([when, reportTexts.stored(2, page2)])
    expect([when, JSON.parse(files.get(data2) ?? '')]).toEqual([when, { ...storedOf(input), stage: 'whole', commit }])
  }

  // A report with another commit than was read would be believed.
  files.set(messagesFile(shop, 'S1-BUILD'), sent(2, fix))
  files.set(reportFile(shop, 'S1-BUILD', 1), JSON.stringify(first))
  files.set(`${shop}/log/0001.jsonl`, `${JSON.stringify({ ...judged, verdict: 'sent-back' })}\n`)
  files.delete(data2)
  for (const held of [messagesFile(shop, 'S1-BUILD'), orderPath, `${shop}/log/0001.jsonl`]) {
    const read = (path: string): Promise<unknown> =>
      path === held ? Promise.reject(new Error('EBUSY: resource busy, open failed: EBUSY')) : folder.$.fs.read(path)
    const $ = { ...folder.$, fs: { ...folder.$.fs, read } } as unknown as EngineInterface
    const shut = await callReport({ $ }, onFix)
    expect([held, shut.exitCode, shut.text.includes(held), files.has(data2)]).toEqual([held, 1, true, false])
  }
})

test('whoever reads a fix answers for each requirement its message names, though the order names none of them', async () => {
  const folder = folderOf('orchestra:reviewer')
  // The second reader of an item has its requirements as text alone, and one of the order can have other words by now.
  for (const [own, stage] of [[['REQ-3'], 'slice-1'], [[], 'slice-1'], [['REQ-3', 'REQ-5'], 'slice-1'], [['REQ-3'], 'whole-1']] as const) {
    folder.files.set(orderPath, orderFor([headTexts.job('review-code'), briefTexts.stage(stage), headTexts.reads('4d5e6f7')], own))
    const fix = fixMessage({ commit: '8e9f0a1', tree: '/tree', diff: '/fix-1.diff', entries: ['L-3'], requirements: ['REQ-5'] })
    folder.files.set(messagesFile(shop, 'S1-BUILD'), `${messageTexts.heading('2026-01-02T02:00:00+00:00', 2, 'S1-BUILD', false)}\n\n\`\`\`\n${fix}\n\`\`\`\n`)
    const onFix = { ...reader, requirements: [], reread: [{ entry: 'L-3', state: 'closed', evidence: 'It sums in cents.' }] }
    const bare = await callReport(folder, { ...onFix, evidenceHolds: [] })
    const owed = (['requirements', 'evidenceHolds'] as const).map((field) => reportTexts.noAnswer(field, ['REQ-5']))
    expect(bare).toEqual({ exitCode: 1, text: reportTexts.notFiled(owed) })
    const answered = { requirements: [{ id: 'REQ-5', verdict: 'met', evidence: 'Line 4.' }], evidenceHolds: [{ id: 'REQ-5', holds: true, reason: 'It counts.' }] }
    expect((await callReport(folder, { ...onFix, ...answered })).exitCode).toBe(0)
  }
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

/** Made up and put together as the test runs, so that no scanner takes this file for a leak. */
const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
const keyed = {
  ...given,
  requirements: verdicts.map((verdict, index) =>
    index === 0 ? { ...verdict, evidence: `curl -H "token ${key}" exited 0` } : verdict,
  ),
}
const toldOfKey = `${secretStrings.notKept} ${planTexts.maskedIn(['requirements[0].evidence'])}`

test('a key in an evidence is taken out of the stored report and of its page, and the agent is told where', async () => {
  const folder = folderOf()
  const answer = await callReport(folder, keyed)
  expect(answer.exitCode).toBe(0)
  expect(answer.text).toContain(toldOfKey)
  const kept = `curl -H "token ${secretStrings.removed}" exited 0`
  for (const path of [data2, page2]) expect(folder.files.get(path), path).not.toContain(key)
  const stored = JSON.parse(folder.files.get(data2) ?? '') as GivenReport
  expect(stored.requirements[0]?.evidence).toBe(kept)
  expect(folder.files.get(page2)).toContain(kept)
})

test('where the report or its page cannot be written, the agent is still told that a key was not kept', async () => {
  for (const held of [data2, page2]) {
    const folder = folderOf()
    folder.holdFile(held, 'EPERM', 1000)
    const answer = await callReport(folder, keyed)
    expect(answer.exitCode, held).toBe(1)
    expect(answer.text, held).toContain(held)
    expect(answer.text, held).toEndWith(toldOfKey)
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
  const { text, exitCode } = await callReport(taken, given)
  expect([text, exitCode]).toEqual([expect.stringContaining(takeoverStrings.noEdit), 1])
  expect(reportsIn(taken)).toEqual([])
})
