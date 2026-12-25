// Records the coordinator's judgement of one report. What the report leaves open is entered in the ledger first and in one
// write, so that a call cut off in between is made again and opens nothing twice.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { asOneLine, readFacts } from '../core/order.ts'
import {
  briefFile,
  ledgerFolder,
  logFolder,
  planFile,
  reportFile,
  reportPage,
  workFile,
  workFolder,
} from '../core/paths.ts'
import {
  asHelper,
  asLedgerLine,
  asLogLine,
  asPlan,
  asReport,
  asWork,
  type GivenReport,
  type Helper,
  isOfKind,
  type LedgerLine,
  type LedgerOpen,
  type LogLine,
  openEntries,
  type PlannedRequirement,
  type Report,
} from '../core/records.ts'
import { isSameQuestion } from '../core/questions.ts'
import { isElsewhere } from '../core/ready.ts'
import { isSavingsOrder } from '../core/savings.ts'
import type { Call, Operation, Outcome } from '../core/types.ts'
import { isName, recordFile, runs } from '../io/agents.ts'
import { look } from '../io/holder.ts'
import { enter, givenItems, isOpenedAgain, type NewEntry, readOpen } from '../io/ledger.ts'
import { logLine } from '../io/log.ts'
import { readJson, readLines, readText } from '../io/store.ts'
import { endUnreadable, endUnwritten, nameFile, ran, step } from '../io/work.ts'
import { maskWords } from '../io/words.ts'
import { judgeSteps, judgeTexts as texts } from '../text/judge.ts'
import { reportTexts } from '../text/report.ts'
import { savingsTexts } from '../text/savings.ts'
import { secretStrings } from '../text/secrets.ts'
import { settleTexts } from '../text/settle.ts'
import { noteByHand } from '../text/work.ts'
import { findGone } from './undo-findings.ts'

/** The most the answer holds, in bytes of UTF-8, but where the ids not met alone take more. */
const mostBytes = 1500

export function judge($: EngineInterface): Operation {
  return {
    name: 'judge',
    summary: texts.summary,
    input: {
      type: 'object',
      properties: {
        agent: { type: 'string', minLength: 1, description: texts.agent },
        verdict: { enum: ['accepted', 'sent-back'], description: texts.verdict },
        reason: { type: 'string', minLength: 1, description: texts.reason },
      },
      required: ['agent', 'verdict'],
      additionalProperties: false,
    },
    findMisfit: ({ verdict, reason }) =>
      verdict === 'sent-back' && reason === undefined ? texts.needsReason : null,
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runJudge($, call),
    byHand: [
      "Read the page of the agent's last report, reports/<its name>.<round>.md in the work's folder, and of each earlier one that was not judged.",
      'Name in the line below the agent, the round, whether the report is accepted or sent back, and why.',
      'Name there too each requirement the report does not call met, each finding, each thing the agent met beside its task, each question of the agent, and each thing it could not check that is to be tried later. They stand in no list of what is open until each is entered.',
      'Name there each entry that the report, where it read a fix, calls closed, as closed as fixed, with the commit it read.',
      "Land a writer's work only where its report is accepted and calls each requirement met.",
      noteByHand,
    ],
  }
}

const failed = (text: string): Outcome => ({ kind: 'failed', text })

/** The last report filed by an agent that has ended. */
interface Judged {
  readonly kind: 'found'
  readonly work: string
  /** The work's folder. */
  readonly folder: string
  readonly isReview: boolean
  /** The names of the work's sessions that have begun. */
  readonly begun: readonly string[]
  /** The Git branch that holds what the session merged. */
  readonly branch: string
  /** The lines of the log that could be read. */
  readonly lines: readonly LogLine[]
  readonly helper: Helper
  readonly round: number
  readonly report: Report
  /** Those of the rounds before it since the last that was judged, the newest first. */
  readonly earlier: readonly Report[]
}

async function findReport($: EngineInterface, call: Call, agent: string): Promise<Judged | Outcome> {
  const standing = await look($, call)
  if (standing.kind === 'unknown') return endUnreadable(standing.file)
  if (standing.kind !== 'holds') return failed(texts.noSession)
  const { work } = standing.held
  const folder = workFolder(call.place.roots, work)
  const record = await readJson($, workFile(folder), asWork)
  if (record.kind === 'unreadable') return endUnreadable(record.file)
  const session = record.kind === 'found' ? findOpenSession(record.value) : null
  if (record.kind === 'missing' || session === null) return failed(texts.noSession)

  if (!isName(agent)) return failed(texts.noAgent)
  const read = await readJson($, recordFile(folder, agent), asHelper)
  if (read.kind === 'unreadable') return endUnreadable(read.file)
  if (read.kind === 'missing') return failed(texts.noAgent)
  // On Windows the file opens under the name in other letters too, so the record's own name counts from here on.
  const { name, rounds = 1 } = read.value
  if (read.value.session !== session.name) return failed(texts.otherSession(name, read.value.session))
  // It may still replace the report of its round.
  if (await runs($, read.value)) return failed(texts.runs(name))
  const log = await readLines($, logFolder(folder), asLogLine)
  const judged = log.items.map((line) => (isOfKind(line, 'judged') && line.agent === name ? line.round : 0))
  // A message can start the agent again before its report is judged, and its last round can end without one.
  const first = Math.min(rounds, Math.max(0, ...judged) + 1)
  const filed: Report[] = []
  for (let round = rounds; round >= first; round -= 1) {
    const one = await readJson($, reportFile(folder, name, round), asReport)
    if (one.kind === 'unreadable') return endUnreadable(one.file)
    if (one.kind === 'found') filed.push(one.value)
  }
  const [report, ...earlier] = filed
  if (report === undefined) return failed(texts.noReport(name, rounds))
  const isReview = record.value.kind === 'review'
  const begun = record.value.sessions.map((one) => one.name)
  const { branch } = session
  return {
    ...{ kind: 'found', work, folder, isReview, begun, branch: branch ?? 'HEAD', lines: log.items },
    ...{ helper: read.value, round: report.round, report, earlier },
  }
}

async function runJudge($: EngineInterface, call: Call): Promise<Outcome> {
  const { agent, verdict, reason } = call.input as {
    readonly agent: string
    readonly verdict: 'accepted' | 'sent-back'
    readonly reason?: string
  }
  const found = await step(judgeSteps.readReport, () => findReport($, call, agent))
  if (found.kind !== 'found') return found
  const { work, folder, isReview, begun, branch, lines, helper, round, report, earlier } = found
  const { name } = helper

  const ledger = await step(judgeSteps.readLedger, () => readLines($, ledgerFolder(folder), asLedgerLine))
  // The line may be the one that says what stands already.
  const [shut] = ledger.unreadable
  if (shut !== undefined) return endUnreadable(shut)
  const page = reportPage(folder, name, round)
  const plan = await step(judgeSteps.readReport, () => readJson($, planFile(folder), asPlan))
  const planned = plan.kind === 'found' ? (plan.value.requirements ?? []) : []
  // The agent answers each id of its order, also one that was left out of the plan since.
  const leftOut = planned.filter((one) => isElsewhere(one, begun)).map(({ id }) => id)
  const isOwed = ({ id, verdict }: GivenReport['requirements'][number]): boolean =>
    verdict === 'met' || !leftOut.includes(id)
  const given = 'unstructured' in report ? null : { ...report, requirements: report.requirements.filter(isOwed) }
  const own = given === null ? [] : entriesOf(given, helper, planned)
  const placed = findPlaces([...own, ...lateEntries(earlier, helper, own)], ledger.items, helper)
  const named = placed.flatMap(({ entry }) => (entry === null ? [] : [entry]))
  // A claim that is sent back closes nothing.
  const said = verdict === 'sent-back' ? null : rereadOf([report, ...earlier], ledger.items, page)
  const read = (said?.close ?? []).map(({ evidence }) => evidence).filter((one) => one !== page)
  const gone = await step(judgeSteps.readLedger, () => findGone($, call.place.workspace, branch, lines, read))
  const reread = said === null ? null : { ...said, close: said.close.filter(({ evidence }) => !gone.includes(evidence)) }
  const unmended = (said?.close ?? []).filter(({ evidence }) => gone.includes(evidence)).map(({ id }) => id)
  // What the report names as a finding too is opened by that.
  const again = (reread?.again ?? []).filter(({ entry }) => !named.some(({ text }) => text === entry.text))
  const asked = given === null ? [] : questionsOf(given, helper, ledger.items)
  const open = [...named, ...again.map(({ entry }) => entry), ...asked]
  const change = [
    ...placed.flatMap(({ changed }) => (changed === null ? [] : [changed])),
    ...(reread?.freed ?? []).map((id) => ({ id, fields: { item: null } })),
  ]
  const met = given === null || verdict === 'sent-back' ? [] : closesOf(given, ledger.items, page)
  const close = [...(reread?.close ?? []), ...met.filter(({ id }) => reread?.close.some((one) => one.id === id) !== true)]
  const entered = (await step(judgeSteps.enter, () => enter($, call, { open, change, close }, work))) ?? stopped
  const unentered = entered.kind === 'entered' ? null : endUnwritten(entered)
  if (unentered !== null) return unentered

  const masked = reason === undefined ? null : await maskWords($, call, reason)
  if (masked?.isMasked === true) call.notes.push(secretStrings.notKept)
  if (typeof masked?.fault === 'string') call.notes.push(masked.fault)
  const line = { agent: name, round, verdict, reason: masked?.text ?? null }
  const logged = (await step(judgeSteps.record, () => logLine($, call, 'judged', line, work))) ?? stopped
  const unlogged = endUnwritten(logged)
  if (unlogged !== null) return unlogged

  const ids = entered.kind === 'entered' ? [...entered.ids] : []
  const told = placed.map(({ id, isSettled }) => ({ id: id ?? ids.shift() ?? '', isSettled }))
  const late = told.slice(own.length).filter(({ isSettled }) => !isSettled)
  const untried = untriedIn([report, ...earlier]).map((one) => ({ ...one, page: reportPage(folder, name, one.round) }))
  const [last, before] = [untried.filter((one) => one.round === round), untried.filter((one) => one.round !== round)]
  const head = texts.judged(name, round, verdict === 'accepted')
  const tail = [
    ...(reread === null
      ? []
      : texts.reread({ ...reread, again: again.map(({ of }, index) => ({ of, id: ids[index] ?? '' })) })),
    ...(unmended.length === 0 ? [] : [texts.unmended(unmended)]),
    ...(late.length === 0 ? [] : [texts.earlier(late.map(({ id }) => id))]),
    ...(asked.length === 0 ? [] : [texts.asks(ids.slice(again.length))]),
    ...(last.length === 0 ? [] : [texts.untried(last, verdict === 'accepted')]),
    ...(before.length === 0 ? [] : [texts.untriedBefore(before, verdict === 'accepted')]),
    ...(helper.isCompacted === true && /sonnet/i.test(helper.model ?? '') ? [texts.compacted(name)] : []),
  ]
  // The order the agent was given and not the plan, which may have moved a requirement since.
  const isAsked = given === null || helper.job === 'read-plan'
  const order = isAsked ? await step(judgeSteps.readReport, () => readText($, briefFile(folder, name))) : null
  if (order?.kind === 'unreadable') call.notes.push(nameFile(order.file))
  const { requirements = [], checklists = [] } = (order?.kind === 'found' ? readFacts(order.value, name) : null) ?? {}
  if (given === null) return ran([[head, texts.unanswered(requirements, page), ...tail].join('\n')])
  const isSavings = isSavingsOrder(checklists)
  return ran([tell(given, told, { head, tail, page, ledger: ledgerFolder(folder), isReview, isSavings })])
}

const stopped = { kind: 'stopped' } as const

// What the ledger gets

/** An entry a report leaves, with the place in the report it came from. */
type Reported = NewEntry & { readonly from: string }

const unmetIn = ({ requirements }: GivenReport): GivenReport['requirements'] =>
  requirements.filter(({ verdict }) => verdict !== 'met')

/**
 * The entries the report leaves, in this order: each requirement not met, each finding, each thing met beside the task.
 * `planned` gives a requirement its words, which are missing where the plan cannot be read.
 */
function entriesOf(
  report: GivenReport,
  { name }: Helper,
  planned: readonly PlannedRequirement[],
): readonly Reported[] {
  const at = `${name} ${String(report.round)}`
  const { stage } = report
  const common = { kind: 'finding', holder: 'coordinator', ...(stage === undefined ? {} : { stage }) }
  return [
    ...unmetIn(report).map(({ id, verdict, evidence }) => ({
      ...common,
      text: texts.unmetEntry(id, planned.find((one) => one.id === id)?.statement ?? null),
      class: 'important' as const,
      proof: texts.unmetProof(verdict, evidence),
      requirement: id,
      from: `${at} ${id}`,
    })),
    ...report.findings.map(({ title, place, class: weight, harm, likelihood, proof, unproven = false }, index) => ({
      ...common,
      text: texts.finding(title, reportTexts.where(place)),
      class: weight,
      harm,
      likelihood,
      // An entry without one is unproven. What the agent wrote beside that mark stands on its page.
      ...(proof === null || unproven || proof.trim() === '' ? {} : { proof }),
      from: `${at} F${String(index + 1)}`,
    })),
    ...report.besides.map((text, index) => ({ ...common, text, from: `${at} B${String(index + 1)}` })),
  ]
}

/**
 * The questions of the report as entries, as `openQuestion` in `mod/io/messages.ts` enters one that comes by message, but
 * each that was ever entered for this agent and reached the coordinator. Those of an earlier round were answered by the
 * message that began this one, or stand open still.
 */
function questionsOf({ questions }: GivenReport, { name }: Helper, lines: readonly LedgerLine[]): readonly NewEntry[] {
  const unsent = lines.flatMap((line) => (line.event === 'close' && line.how === 'not sent' ? [line.id] : []))
  const known = lines.flatMap((line) =>
    line.event === 'open' && line.kind === 'question' && line.agent === name && !unsent.includes(line.id)
      ? [line.text]
      : [],
  )
  return questions
    .filter((text) => !known.some((one) => isSameQuestion(one, text)))
    .map((text) => ({ kind: 'question', text, holder: 'coordinator', agent: name }))
}

/**
 * How many things each of these reports of one agent, the newest first, says it could not check. A thing counts once, for
 * the newest that names it, and a report with none of its own is left out.
 */
export function untriedIn(reports: readonly Report[]): readonly { readonly round: number; readonly count: number }[] {
  const counted = new Set<string>()
  return reports.flatMap((one) => {
    const before = counted.size
    if (!('unstructured' in one)) for (const thing of one.notVerified) counted.add(thing)
    return counted.size === before ? [] : [{ round: one.round, count: counted.size - before }]
  })
}

/**
 * What the earlier rounds left beside their answers on requirements, which the later round gives anew. A text that
 * `known` or a later one of them holds is left out.
 */
function lateEntries(
  earlier: readonly Report[],
  helper: Helper,
  known: readonly Reported[],
): readonly Reported[] {
  const late: Reported[] = []
  for (const report of earlier) {
    if ('unstructured' in report) continue
    for (const entry of entriesOf({ ...report, requirements: [] }, helper, [])) {
      if (![...known, ...late].some(({ text }) => text === entry.text)) late.push(entry)
    }
  }
  return late
}

/** Where an entry of the report stands: under `id`, or as `entry`, which is still to be opened. */
interface Placed {
  readonly id: string | null
  readonly entry: Reported | null
  /** Whether it was closed and stays so. */
  readonly isSettled: boolean
  /** What a later round changes of an entry that stands open. */
  readonly changed: { readonly id: string; readonly fields: { readonly class?: Reported['class']; readonly item?: null } } | null
}

const isOf = (from: string | undefined, name: string): boolean => from?.startsWith(`${name} `) ?? false

/**
 * Finds each entry of the report among all that were ever opened for this agent, closed ones too: by its place where this
 * report was judged before, and otherwise by its requirement, whose words may have been amended since, or by its text, which
 * an earlier round gave alike. What a later round names again though it was closed opens anew where `opensAnew` says so,
 * with a text that names the old one. One that stands open loses the agent's item: what was done there did not mend it, and
 * the item's next landing would close it as fixed.
 */
function findPlaces(
  reported: readonly Reported[],
  lines: readonly LedgerLine[],
  { name, item: ownItem }: Helper,
): readonly Placed[] {
  const own = lines.filter((line): line is LedgerOpen => line.event === 'open' && isOf(line.from, name))
  const closed = new Map(lines.flatMap((line) => (line.event === 'close' ? [[line.id, line.how]] : [])))
  const standing = openEntries(lines)
  return reported.map((entry) => {
    const isAlike = ({ text, requirement }: LedgerOpen): boolean =>
      entry.requirement === undefined
        ? text === entry.text || own.some(({ id }) => text === `${texts.openAgain(id)}${entry.text}`)
        : requirement === entry.requirement
    const mine = own.findLast(({ from }) => from === entry.from)
    // An entry that `undo` opened again has another text and the same place.
    const places = own.filter(isAlike).map(({ from }) => from)
    const last = mine ?? own.findLast(({ from }) => places.includes(from))
    if (last === undefined) return { id: null, entry, isSettled: false, changed: null }
    const how = closed.get(last.id)
    if (mine === undefined && how !== undefined && opensAnew(how, entry)) {
      const text = `${texts.openAgain(last.id)}${entry.text}`
      return { id: null, entry: { ...entry, text }, isSettled: false, changed: null }
    }
    const kept = mine === undefined ? standing.find(({ id }) => id === last.id) : undefined
    const isRegraded = kept !== undefined && entry.class !== undefined && kept.class !== entry.class
    const isGiven = kept?.item !== undefined && kept.item === ownItem
    const fields = { ...(isRegraded ? { class: entry.class } : {}), ...(isGiven ? { item: null } : {}) }
    const changed = isRegraded || isGiven ? { id: last.id, fields } : null
    return { id: last.id, entry: null, isSettled: how !== undefined, changed }
  })
}

/**
 * Whether what ended in this way is open again once a later round names it: what was mended; an id not met whose words were
 * changed or that was left out, and that is wanted now; and an important finding the person decided on, since they may have
 * asked for another round. What was no defect stays closed.
 */
const opensAnew = (how: string, { class: weight, requirement }: Reported): boolean =>
  how === 'fixed' ||
  (how === 'moot' && requirement !== undefined) ||
  ((how === 'answered' || how === 'ruled') && weight === 'important')

/** The close of each entry that an earlier round left for an id this report calls met. `page` is its evidence. */
function closesOf({ name, requirements }: GivenReport, lines: readonly LedgerLine[], page: string) {
  const met = requirements.filter(({ verdict }) => verdict === 'met').map(({ id }) => id)
  return openEntries(lines)
    .filter(({ from, requirement }) => isOf(from, name) && requirement !== undefined && met.includes(requirement))
    .map(({ id }) => ({ id, how: 'fixed', evidence: page }))
}

/**
 * What these reports, the newest first, say of the findings whose fix was read; of an entry named twice the newest counts.
 * One called closed closes with the commit that was read as its evidence. One called open whose item has landed is closed as
 * fixed by then, and opens again under a new id, once for each. One that stands open loses the item it had by then, since
 * the item's next landing would close it as fixed. What got its item after the report was taken up since, and the report
 * says nothing of that. `gone` holds those called closed that stand open no more, and `settled` those called open for which
 * nothing changes.
 */
function rereadOf(reports: readonly Report[], lines: readonly LedgerLine[], page: string) {
  const open = openEntries(lines).map(({ id }) => id)
  const given = givenItems(lines)
  const closed = new Map(lines.flatMap((line) => (line.event === 'close' ? [[line.id, line.how]] : [])))
  // Each entry as it was when it ended.
  const all = openEntries(lines.filter(({ event }) => event !== 'close'))
  const said = new Map<string, { readonly isClosed: boolean; readonly evidence: string; readonly at: string }>()
  for (const report of reports) {
    for (const { entry, state } of 'unstructured' in report ? [] : (report.reread ?? [])) {
      if (!said.has(entry)) said.set(entry, { isClosed: state === 'closed', evidence: report.commit ?? page, at: report.at })
    }
  }
  const standing = [...said].filter(([id]) => open.includes(id))
  const left = standing.filter(([, { isClosed }]) => !isClosed)
  const ended = [...said].filter(([id]) => !open.includes(id))
  const calledOpen = ended.filter(([, { isClosed }]) => !isClosed)
  const isGivenSince = (id: string, at: string): boolean => Date.parse(given.get(id)?.at ?? '') > Date.parse(at)
  const again = calledOpen.flatMap(([of, { at }]) => {
    const entry = all.find(({ id }) => id === of)
    if (entry === undefined || closed.get(of) !== 'fixed') return []
    if (isGivenSince(of, at) || isOpenedAgain(lines, of)) return []
    const text = `${texts.openAgain(of)}${entry.text}`
    // Neither the item that did not mend it nor an earlier word of the person's holds on.
    const kept = Object.entries(entry).filter(([field]) => field !== 'item' && field !== 'ruling')
    return [{ of, entry: { ...(Object.fromEntries(kept) as unknown as NewEntry), text, holder: 'coordinator' } }]
  })
  return {
    close: standing.flatMap(([id, { isClosed, evidence }]) => (isClosed ? [{ id, how: 'fixed', evidence }] : [])),
    left: left.map(([id]) => id),
    freed: left.flatMap(([id, { at }]) => (given.has(id) && !isGivenSince(id, at) ? [id] : [])),
    again,
    gone: ended.filter(([, { isClosed }]) => isClosed).map(([id]) => id),
    settled: calledOpen.map(([id]) => id).filter((id) => !again.some(({ of }) => of === id)),
  }
}

/** Closes the findings of agents that these requirements are not met. The sentence names those that were open. */
export async function closeUnmet(
  $: EngineInterface,
  call: Call,
  settled: readonly { readonly requirement: string; readonly how: 'fixed' | 'moot'; readonly evidence: string }[],
): Promise<{ readonly said: string | null; readonly unwritten: ReturnType<typeof endUnwritten> }> {
  if (settled.length === 0) return { said: null, unwritten: null }
  return step(judgeSteps.close, async () => {
    const { items } = await readOpen($, call)
    const close = items.flatMap(({ id, kind, requirement }) => {
      const by = kind === 'finding' ? settled.find((one) => one.requirement === requirement) : undefined
      return by === undefined ? [] : [{ id, how: by.how, evidence: by.evidence }]
    })
    if (close.length === 0) return { said: null, unwritten: null }
    const entered = (await enter($, call, { close })) ?? stopped
    return entered.kind === 'entered'
      ? { said: settleTexts.closed(close), unwritten: null }
      : { said: null, unwritten: endUnwritten(entered) }
  })
}

// The answer

interface Around {
  readonly head: string
  /** The sentences behind the lists, each of which always stands. */
  readonly tail: readonly string[]
  readonly page: string
  /** The ledger's folder, whose entries bear the numbers. */
  readonly ledger: string
  readonly isReview: boolean
  /** Whether the agent read the plan for savings, so that its optional findings are proposals. */
  readonly isSavings: boolean
}

/**
 * The answer on a report with fields. `named` begins with the ids of its entries in the order of `entriesOf`. Where it would pass
 * `mostBytes`, a finding is given by its number alone and a wrong claim is counted: the important findings are taken first, then the
 * claims, then the others, and none of those where an important one is left out.
 */
function tell(
  report: GivenReport,
  named: readonly { readonly id: string; readonly isSettled: boolean }[],
  { head, tail, page, ledger, isReview, isSavings }: Around,
): string {
  const unmet = unmetIn(report).map(({ id, verdict }, index) => ({ id, verdict, entry: named[index]?.id ?? '' }))
  const behind = named.slice(unmet.length)
  const findings = report.findings.map(({ title, class: weight, place }, index) => {
    const { id = '', isSettled = false } = behind[index] ?? {}
    return { id, isSettled, weight, line: `- ${id}, ${weight}: ${asOneLine(texts.finding(title, reportTexts.where(place)))}` }
  })
  const besides = behind.slice(findings.length, findings.length + report.besides.length).map(({ id }) => id)
  const settled = findings.filter(({ isSettled }) => isSettled).map(({ id }) => id)
  const due = findings.filter(({ isSettled }) => !isSettled)
  const claims = report.wrongInBrief.map((claim) => ({ line: `- ${asOneLine(claim)}` }))
  const ofClass = (weight: string) => due.filter((finding) => finding.weight === weight)
  const [optional, proposals] = isSavings ? [[], ofClass('optional')] : [ofClass('optional'), []]

  const draw = (shown: ReadonlySet<object>): string => {
    const list = (heading: string, all: readonly { readonly line: string }[]): readonly string[] => {
      const lines = all.filter((one) => shown.has(one)).map(({ line }) => line)
      return lines.length === 0 ? [] : [heading, ...lines]
    }
    const count = (all: readonly object[]): number => all.filter((one) => !shown.has(one)).length
    const left = (['important', 'minor', 'optional'] as const).map(
      (weight) => [weight, ofClass(weight).filter((one) => !shown.has(one)).map(({ id }) => id)] as const,
    )
    return [
      head,
      ...(unmet.length === 0 ? [] : [texts.unmet(unmet)]),
      ...list(texts.wrong, claims),
      ...(count(claims) === 0 ? [] : [texts.moreWrong(count(claims), page)]),
      ...(isReview
        ? list(texts.result, [...ofClass('important'), ...ofClass('minor'), ...optional])
        : [
            ...list(texts.fix, [...ofClass('important'), ...ofClass('minor')]),
            ...list(texts.fixOrTurnDown, optional),
          ]),
      ...(proposals.length === 0 ? [] : [savingsTexts.unanswered(proposals.map(({ id }) => id))]),
      ...proposals.filter((one) => shown.has(one)).map(({ line }) => line),
      ...(count(due) === 0 ? [] : [texts.leftOut(left, { page, ledger })]),
      ...(settled.length === 0 ? [] : [texts.settled(settled)]),
      ...(besides.length === 0 ? [] : [texts.besides(besides)]),
      ...tail,
    ].join('\n')
  }
  return fit(draw, ofClass('important'), claims, [...ofClass('minor'), ...ofClass('optional')])
}

/**
 * The text with everything in it, or with as much as `mostBytes` leaves room for, the first before the others. Where one of
 * `important` finds none, none of `lesser` is shown, so that nobody mends the lesser first.
 */
function fit(
  draw: (shown: ReadonlySet<object>) => string,
  important: readonly object[],
  claims: readonly object[],
  lesser: readonly object[],
): string {
  const fits = (shown: ReadonlySet<object>): boolean => new TextEncoder().encode(draw(shown)).length <= mostBytes
  const whole = new Set([...important, ...claims, ...lesser])
  if (fits(whole)) return draw(whole)
  const shown = new Set<object>()
  const take = (some: readonly object[]): void => {
    for (const one of some) {
      shown.add(one)
      if (!fits(shown)) shown.delete(one)
    }
  }
  take(important)
  const isEachShown = important.every((one) => shown.has(one))
  take(claims)
  if (isEachShown) take(lesser)
  return draw(shown)
}
