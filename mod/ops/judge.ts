// Records the coordinator's judgement of one report. What the report leaves open is entered in the ledger first and in one
// write, so that a call cut off in between is made again and opens nothing twice.
import type { EngineInterface } from 'claude-code'
import { isLetStand } from '../core/covered.ts'
import { findOpenSession } from '../core/holder.ts'
import { endIn, partsIn } from '../core/likely.ts'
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
  type Session,
} from '../core/records.ts'
import { requirementsItem } from '../core/plan-reading.ts'
import { isSameQuestion } from '../core/questions.ts'
import { isElsewhere } from '../core/ready.ts'
import { isSavingsOrder } from '../core/savings.ts'
import type { Call, Operation, Outcome } from '../core/types.ts'
import { isName, recordFile, runs } from '../io/agents.ts'
import { type Live, look } from '../io/holder.ts'
import { enter, givenItems, chainOf, isOpenedAgain, type NewEntry, readOpen } from '../io/ledger.ts'
import { readOwn } from '../io/likely.ts'
import { logLine } from '../io/log.ts'
import { FileShut } from '../io/readings.ts'
import { readJson, readLines, readText } from '../io/store.ts'
import { endUnreadable, endUnwritten, nameFile, ran, step } from '../io/work.ts'
import { maskWords } from '../io/words.ts'
import { coveredTexts } from '../text/covered.ts'
import { estimateTexts } from '../text/estimate.ts'
import { judgeSteps, judgeTexts as texts } from '../text/judge.ts'
import { landTexts } from '../text/land.ts'
import { planReadingTexts } from '../text/plan-reading.ts'
import { reportTexts } from '../text/report.ts'
import { savingsTexts } from '../text/savings.ts'
import { secretStrings } from '../text/secrets.ts'
import { settleTexts } from '../text/settle.ts'
import { statusTexts } from '../text/status.ts'
import { noteByHand } from '../text/work.ts'
import { waitsFor } from './agents-section.ts'
import { findUnread } from './end-waiting.ts'
import { findUndeclared } from './land.ts'
import { smallAfter } from './landing-reading.ts'
import { tellFault } from './sections.ts'
import { foundAs, readFiled, weighing } from './settle.ts'
import { findForPerson } from './status.ts'
import { findGone } from './undo-findings.ts'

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
      'Name there each finding whose class an accepted report corrects in its verdicts, with that class.',
      "Land a writer's work only where its report is accepted and calls each requirement met or not seen.",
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
  readonly session: Session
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
  if (await runs($, read.value)) {
    const isHeldByCommand = waitsFor(await $.agent.list(), read.value.agentId ?? null) === 'command'
    return failed(isHeldByCommand ? texts.waits(name) : texts.runs(name))
  }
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
    ...{ kind: 'found', work, folder, isReview, session, begun, branch: branch ?? 'HEAD', lines: log.items },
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
  const { work, folder, isReview, session, begun, branch, lines, helper, round, report, earlier } = found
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
  const before = lateEntries(earlier, helper, own)
  const placed = findPlaces([...own, ...before], ledger.items, helper, verdict === 'accepted')
  const named = placed.flatMap(({ entry }) => (entry === null ? [] : [entry]))
  // A claim that is sent back closes nothing.
  const said = verdict === 'sent-back' ? null : rereadOf([report, ...earlier], ledger.items, page)
  const read = (said?.close ?? []).map(({ evidence }) => evidence).filter((one) => one !== page)
  const gone = await step(judgeSteps.readLedger, () => findGone($, call.place.workspace, branch, lines, read))
  const reread = said === null ? null : { ...said, close: said.close.filter(({ evidence }) => !gone.includes(evidence)) }
  const item = plan.kind === 'found' ? plan.value.items?.find(({ id }) => id === helper.item) : undefined
  const isBuilt = verdict === 'accepted' && helper.type === 'orchestra:writer'
  const undeclared = item === undefined || !isBuilt ? [] : await step(judgeSteps.readReport, () => findUndeclared($, call.place.workspace, branch, helper, item))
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
  const settled = told.flatMap(({ id, isSettled }, index) => (isSettled ? [{ id, class: placed[index]?.changed?.fields.class }] : []))
  const untried = untriedIn([report, ...earlier]).map((one) => ({ ...one, page: reportPage(folder, name, one.round) }))
  const [last, older] = [untried.filter((one) => one.round === round), untried.filter((one) => one.round !== round)]
  const beyond = item === undefined || undeclared.length === 0 ? [] : [landTexts.undeclared(item.id, undeclared)]
  const head = [texts.judged(name, round, verdict === 'accepted'), ...beyond].join('\n')
  const verdicts = verdictsIn([report, ...earlier])
  const shown = new Map(told.map(({ id }, index) => [id, [...own, ...before][index]?.class]))
  const { rated, counts, isImportant, isUnweighed, unreadable, unentered: unrated } = await rate($, call, { folder, work }, report, shown)
  if (unrated !== null) return unrated
  call.notes.push(...unreadable.map(nameFile))
  const isOnPlan = helper.item === requirementsItem(helper.session)
  const small = await stepBeside($, call, judgeSteps.lookAhead, () => smallAfter($, call, folder, name, round))
  const waiting = small.flatMap((one) => one.ids)
  // The order the agent was given and not the plan, which may have moved a requirement since.
  const isAsked = given === null || helper.job === 'read-plan'
  const order = isAsked ? await step(judgeSteps.readReport, () => readText($, briefFile(folder, name))) : null
  if (order?.kind === 'unreadable') call.notes.push(nameFile(order.file))
  const { requirements = [], checklists = [] } = (order?.kind === 'found' ? readFacts(order.value, name) : null) ?? {}
  const isSavings = isSavingsOrder(checklists)
  // Whoever repairs one confirms its proof first, and what they are sent names the report's page.
  const isToMend: IsToMend = (id, weight) =>
    !isReview && !isOnPlan && !waiting.includes(id) && !(isSavings && weight === 'optional')
  const late = before.flatMap((entry, index) => {
    const { id = '', isSettled = false } = told[own.length + index] ?? {}
    return isSettled ? [] : sayEntry(id, entry, earlier, isToMend)
  })
  const mendedOf = told.flatMap(({ id, isSettled }, index) => {
    const { class: weight, from = '' } = [...own, ...before][index] ?? {}
    const [, of] = / (\d+) F\d+$/.exec(from) ?? []
    return of !== undefined && !isSettled && isToMend(id, weight) ? [Number(of)] : []
  })
  const pages = [...new Set(mendedOf)].map((of) => reportPage(folder, name, of))
  // What was not met once stays open, though nobody can see now whether it is.
  const standing = openEntries(ledger.items).filter((one) => one.kind === 'finding' && !isLetStand(one))
  const owed = new Map(standing.flatMap(({ id, requirement }) => (requirement === undefined ? [] : [[requirement, id] as const])))
  const asks = asked.map(({ text }, index) => {
    const id = ids[again.length + index] ?? ''
    return { id, line: texts.item(id, text) }
  })
  const past = verdict === 'accepted' ? verdicts.map(({ entry }) => entry).filter((entry) => !counts(entry)) : []
  // What it met beside its task has no class yet, and may matter.
  const unweighed = told.filter(({ id, isSettled }) => !isSettled && isUnweighed(id)).map(({ id }) => id)
  // What it found and what it checked, by the class that counts now. A fix that did not hold is news whatever its class.
  const isFound = [...told.map(({ id }) => id), ...verdicts.map(({ entry }) => entry)].some(isImportant)
  const isMatter = isFound || unweighed.length > 0 || unreadable.length > 0
  const isMended = reread !== null && [reread.left, reread.again, reread.settled, unmended].every(({ length }) => length === 0)
  const isQuiet = isMended && !isMatter && given?.questions.length === 0 && given.requirements.every((one) => one.verdict === 'met')
  const tail = [
    ...(settled.length === 0 ? [] : [texts.settled(settled)]),
    ...(verdicts.length === 0 ? [] : [texts.verdicts, ...verdicts.flatMap(sayVerdict)]),
    ...(past.length === 0 ? [] : [texts.past(past)]),
    ...(rated.length === 0 ? [] : [texts.rated(rated)]),
    ...(reread === null
      ? []
      : texts.reread({ ...reread, waiting, again: again.map(({ of, evidence }, index) => ({ of, id: ids[index] ?? '', evidence })) })),
    ...(unmended.length === 0 ? [] : [texts.unmended(unmended)]),
    ...(late.length === 0 ? [] : [texts.earlier, ...late]),
    ...(pages.length === 0 ? [] : [texts.named(pages)]),
    ...(unweighed.length === 0 ? [] : [coveredTexts.weighMet(unweighed)]),
    ...(asks.length === 0 || isOnPlan ? [] : [texts.asks, ...asks.map(({ line }) => line)]),
    ...(last.length === 0 ? [] : [texts.untried(last, verdict === 'accepted')]),
    ...(older.length === 0 ? [] : [texts.untriedBefore(older, verdict === 'accepted')]),
    ...(helper.isCompacted === true && /sonnet/i.test(helper.model ?? '') ? [texts.compacted(name)] : []),
    ...small.map((one) => coveredTexts.smallWait(one)),
    ...(await stepBeside($, call, judgeSteps.sayNext, () => sayNext($, call, { work, folder, session }, isQuiet ? name : null))),
  ]
  if (given === null) {
    const unread = isOnPlan && verdict === 'accepted' ? [planReadingTexts.asText] : []
    return ran([[head, texts.unanswered(requirements, page), ...unread, ...tail].join('\n')])
  }
  return ran([tell(given, told, { head, tail, isReview, isSavings, isToMend, waiting, owed, onPlan: isOnPlan ? asks : null })])
}

const stopped = { kind: 'stopped' } as const

/** What a step says beside the judgement, which stands by now, so that a fault here is only told. */
async function stepBeside<T>($: EngineInterface, call: Call, name: string, look: () => Promise<readonly T[]>): Promise<readonly T[]> {
  try {
    return await step(name, look)
  } catch (error) {
    if (call.signal.aborted) throw error
    // `status` names a file that cannot be read.
    if (!(error instanceof FileShut)) call.notes.push(await tellFault($, call, error, call, 'judge'))
    return []
  }
}

/**
 * What the coordinator does before it writes to the person, or else its whole reply, where the report of `quiet` brought
 * nothing they have to hear. The answer to a script goes to nobody who writes to them.
 */
async function sayNext(
  $: EngineInterface,
  call: Call,
  at: Pick<Live, 'work' | 'folder' | 'session'>,
  quiet: string | null,
): Promise<readonly string[]> {
  if (call.caller !== 'coordinator') return []
  const { items, unreadable } = await findUnread($, at)
  if (items.length > 0) return [texts.judgeToo(items)]
  const own = quiet === null || unreadable.length > 0 ? null : await readOwn($, call)
  if (own === null) return []
  const { records, outlook } = own
  const { parts, said, move, likely, end, isHeld, now, pause } = outlook
  const wasTold = said?.isLeast === false && !isHeld
  // Whoever ended since the last judgement before this report belongs to this turn too, and what their text said of the end is new.
  const reported = records.lines.findLastIndex(({ kind, agent }) => (kind === 'reported' || kind === 'ended') && agent === quiet)
  const judged = records.lines.slice(0, reported).findLastIndex(({ kind }) => kind === 'judged')
  const since = records.lines.slice(judged < 0 ? reported : judged)
  const isEndNews = (wasTold && (move !== 'same' || pause.move !== null)) || since.some(({ kind }) => kind === 'toldEnd' || kind === 'weekFull')
  // A part of which nothing lands is done with the last report on it, so it was open while this agent was at work.
  const helpers = records.helpers.map((one) => (one.name === quiet ? { ...one, state: 'running' as const } : one))
  const before = partsIn({ kind: records.work.kind, plan: records.plan, session: at.session, helpers })
  if (parts.all === 0 || isEndNews || (before?.open ?? 0) > parts.open) return []
  const { page, isWhole, ...counts } = await findForPerson($, call, records.work, true)
  if (!isWhole) return []
  const isAny = page !== null || Object.values(counts).some((count) => count > 0)
  const others = isAny ? statusTexts.waitsForYou({ ...counts, isWhole, isBesidePage: page !== null, work: null }) : null
  const told = wasTold && likely !== null && end !== null ? estimateTexts.lastTold(endIn(likely), end, now, pause) : null
  return [texts.wholeReply(statusTexts.partsIn(parts.all - parts.open, parts.all), [page, others].filter((one) => one !== null), told)]
}

// What the ledger gets

/** An entry a report leaves, with the place in the report it came from. */
type Reported = NewEntry & { readonly from: string }

/** What nobody could see is none of them: it opens no entry, which would hold its item back, and stays unproven until the end. */
const unmetIn = ({ requirements }: GivenReport): GivenReport['requirements'] =>
  requirements.filter(({ verdict }) => verdict !== 'met' && verdict !== 'not-seen')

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
  /** Whether it was closed and stays so, or the person lets it stand. */
  readonly isSettled: boolean
  /** What a later round changes of an entry that stands open. */
  readonly changed: { readonly id: string; readonly fields: { readonly class?: Reported['class']; readonly classBy?: string; readonly item?: null } } | null
}

const isOf = (from: string | undefined, name: string): boolean => from?.startsWith(`${name} `) ?? false

/**
 * Finds each entry of the report among all that were ever opened for this agent, closed ones too: by its place where this
 * report was judged before, and otherwise by its requirement, whose words may have been amended since, or by its text, which
 * an earlier round gave alike. What a later round names again though it was closed opens anew where `opensAnew` says so,
 * with a text that names the old one. One that stands open loses the agent's item: what was done there did not mend it, and
 * the item's next landing would close it as fixed. A report that is sent back gives no entry another class.
 */
function findPlaces(
  reported: readonly Reported[],
  lines: readonly LedgerLine[],
  { name, item: ownItem }: Helper,
  isAccepted: boolean,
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
    const now = standing.find(({ id }) => id === last.id)
    const kept = mine === undefined ? now : undefined
    // The class the entry holds may be a check's, which the finder's old one said again does not take off.
    const isRegraded =
      isAccepted && kept !== undefined && entry.class !== undefined && foundAs(lines, chainOf(lines, last.id)).class !== entry.class
    const isGiven = kept?.item !== undefined && kept.item === ownItem
    const fields = { ...(isRegraded ? { class: entry.class, classBy: entry.from } : {}), ...(isGiven ? { item: null } : {}) }
    const changed = isRegraded || isGiven ? { id: last.id, fields } : null
    return { id: last.id, entry: null, isSettled: how !== undefined || (now !== undefined && isLetStand(now)), changed }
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
 * nothing changes, since they ended otherwise or the person lets them stand.
 */
function rereadOf(reports: readonly Report[], lines: readonly LedgerLine[], page: string) {
  const entries = openEntries(lines)
  const open = entries.map(({ id }) => id)
  const letStand = entries.filter(isLetStand).map(({ id }) => id)
  const given = givenItems(lines)
  const closed = new Map(lines.flatMap((line) => (line.event === 'close' ? [[line.id, line.how]] : [])))
  // Each entry as it was when it ended.
  const all = openEntries(lines.filter(({ event }) => event !== 'close'))
  const said = new Map<string, { readonly isClosed: boolean; readonly commit: string; readonly evidence: string; readonly at: string }>()
  for (const report of reports) {
    for (const { entry, state, evidence } of 'unstructured' in report ? [] : (report.reread ?? [])) {
      if (!said.has(entry)) said.set(entry, { isClosed: state === 'closed', commit: report.commit ?? page, evidence, at: report.at })
    }
  }
  const standing = [...said].filter(([id]) => open.includes(id))
  const left = standing.filter(([id, { isClosed }]) => !isClosed && !letStand.includes(id))
  const ended = [...said].filter(([id]) => !open.includes(id))
  const calledOpen = ended.filter(([, { isClosed }]) => !isClosed)
  const isGivenSince = (id: string, at: string): boolean => Date.parse(given.get(id)?.at ?? '') > Date.parse(at)
  const again = calledOpen.flatMap(([of, { at, evidence }]) => {
    const entry = all.find(({ id }) => id === of)
    if (entry === undefined || closed.get(of) !== 'fixed') return []
    if (isGivenSince(of, at) || isOpenedAgain(lines, of)) return []
    const text = `${texts.openAgain(of)}${entry.text}`
    // Neither the item and the repair that did not mend it nor an earlier word of the person's holds on.
    const kept = Object.entries(entry).filter(([field]) => !['item', 'repair', 'ruling'].includes(field))
    return [{ of, evidence, entry: { ...(Object.fromEntries(kept) as unknown as NewEntry), text, holder: 'coordinator' } }]
  })
  return {
    close: standing.flatMap(([id, { isClosed, commit }]) => (isClosed ? [{ id, how: 'fixed', evidence: commit }] : [])),
    left: left.map(([id, { evidence }]) => ({ id, evidence })),
    freed: left.flatMap(([id, { at }]) => (given.has(id) && !isGivenSince(id, at) ? [id] : [])),
    again,
    gone: ended.filter(([, { isClosed }]) => isClosed).map(([id]) => id),
    settled: [...standing.filter((one) => !one[1].isClosed && !left.includes(one)), ...calledOpen]
      .map(([id, { evidence }]) => ({ id, evidence }))
      .filter(({ id }) => !again.some(({ of }) => of === id)),
  }
}

/**
 * Gives each open finding the class it has by all that is filed, now that the log has this judgement, and names those that
 * got another or that the answer lists under another in `shown`. Cut off before that, the next judgement does it. Where no
 * check gives a class any more, it goes by the report judged, and stays while a file cannot be read, which may be that check's.
 * `counts` is whether a verdict of this agent on an entry is the newest there or rates it.
 */
async function rate(
  $: EngineInterface,
  call: Call,
  { folder, work }: { readonly folder: string; readonly work: string },
  { name, round }: Report,
  shown: ReadonlyMap<string, LedgerOpen['class']>,
) {
  const [filed, { items: lines }] = await step(judgeSteps.readReport, () =>
    Promise.all([readFiled($, folder), readLines($, ledgerFolder(folder), asLedgerLine)]),
  )
  const weigh = weighing({ ...filed, lines })
  const now = openEntries(lines)
    .filter((one) => one.kind === 'finding' || one.class !== undefined)
    .map((one) => ({ id: one.id, held: one.class, ...weigh(one.id) }))
    .filter(({ rated }) => rated !== undefined || filed.unreadable.length === 0)
  const change = now
    .filter((one) => one.class !== one.held)
    .map((one) => ({ id: one.id, fields: { class: one.class ?? null, classBy: one.rated?.by ?? `${name} ${String(round)}` } }))
  const entered = change.length === 0 ? null : ((await step(judgeSteps.enter, () => enter($, call, { change }, work))) ?? stopped)
  return {
    unreadable: filed.unreadable,
    unentered: entered === null || entered.kind === 'entered' ? null : endUnwritten(entered),
    rated: now.filter((one) => one.class !== one.held || (shown.has(one.id) && shown.get(one.id) !== one.class)),
    isImportant: (entry: string): boolean => weigh(entry).class === 'important',
    isUnweighed: (entry: string): boolean => weigh(entry).class === undefined,
    counts: (entry: string): boolean => {
      const { newest, rated } = weigh(entry)
      return [newest, rated].some((one) => isOf(one?.by, name))
    },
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

/** Whether a finding of this id and class that nothing has settled is one to mend, or to turn down, as things stand now. */
type IsToMend = (id: string, weight: Reported['class']) => boolean

/** The lines on a finding, with what is needed to decide on it: whether it is unproven, and of an important one or one to mend its proof. */
function sayFinding(id: string, finding: GivenReport['findings'][number], isToMend: IsToMend): readonly string[] {
  const { title, class: weight, place, harm, likelihood, repair, proof, unproven = false } = finding
  const said = proof === null || proof.trim() === '' ? null : proof
  return [
    texts.item(`${id}, ${weight}`, texts.finding(title, reportTexts.where(place))),
    ...[
      reportTexts.harm + asOneLine(harm),
      reportTexts.likelihood + asOneLine(likelihood),
      reportTexts.repair + asOneLine(repair),
      ...(unproven || said === null ? [reportTexts.unproven] : []),
      ...((weight !== 'important' && !isToMend(id, weight)) || said === null ? [] : [(unproven ? reportTexts.instead : reportTexts.proof) + asOneLine(said)]),
    ].map((line) => `  ${line}`),
  ]
}

/** The lines on an entry that one of these reports left, which its place in the report leads back to. */
function sayEntry(id: string, { from, text }: Reported, reports: readonly Report[], isToMend: IsToMend): readonly string[] {
  const [, round, number] = / (\d+) F(\d+)$/.exec(from) ?? []
  const report = reports.find((one) => one.round === Number(round))
  const finding = report === undefined || 'unstructured' in report ? undefined : report.findings[Number(number) - 1]
  return finding === undefined ? [texts.item(id, text)] : sayFinding(id, finding, isToMend)
}

/** What these reports, the newest first, say of the findings they were to check; of one named twice the newest counts. */
function verdictsIn(reports: readonly Report[]): readonly Verdict[] {
  const said = reports.flatMap((one) => ('unstructured' in one ? [] : (one.verdicts ?? [])))
  return said.filter((one, index) => said.findIndex(({ entry }) => entry === one.entry) === index)
}
type Verdict = NonNullable<GivenReport['verdicts']>[number]

const sayVerdict = (one: Verdict): readonly string[] => [reportTexts.judged(one), reportTexts.evidence + asOneLine(one.proof)]

interface Around {
  readonly head: string
  /** The sentences behind the lists. */
  readonly tail: readonly string[]
  readonly isReview: boolean
  /** Whether the agent read the plan for savings, so that its optional findings are proposals. */
  readonly isSavings: boolean
  readonly isToMend: IsToMend
  /** The ids of the findings that wait for the repair before the end. */
  readonly waiting: readonly string[]
  /** The open entry on each requirement that was not met before, by its id. */
  readonly owed: ReadonlyMap<string, string>
  /** What the agent asks where it read the requirements before anybody builds, so that the plan is what each point changes. */
  readonly onPlan: readonly { readonly id: string; readonly line: string }[] | null
}

/**
 * The answer on a report with fields. `named` begins with the ids of its entries in the order of `entriesOf`. Nothing of it is
 * cut short: whoever misses one thing opens the report's page, and pays for both.
 */
function tell(
  report: GivenReport,
  named: readonly { readonly id: string; readonly isSettled: boolean }[],
  { head, tail, isReview, isSavings, isToMend, waiting, owed, onPlan }: Around,
): string {
  const unmet = unmetIn(report).map((one, index) => texts.unmetItem(one, named[index]?.id ?? ''))
  const notSeen = report.requirements.filter(({ verdict }) => verdict === 'not-seen')
  const unseen = notSeen.filter(({ id }) => !owed.has(id)).map(({ id, evidence }) => texts.item(id, evidence))
  const stillOwed = notSeen.filter(({ id }) => owed.has(id)).map((one) => texts.unmetItem(one, owed.get(one.id) ?? ''))
  const behind = named.slice(unmet.length)
  const findings = report.findings.map((finding, index) => {
    const { id = '', isSettled = false } = behind[index] ?? {}
    return { id, isSettled, weight: finding.class, lines: sayFinding(id, finding, isToMend) }
  })
  const besides = report.besides.map((text, index) => texts.item(behind[findings.length + index]?.id ?? '', text))
  const later = findings.filter((one) => !one.isSettled && waiting.includes(one.id))
  const ofClass = (weight: string) => findings.filter((one) => !one.isSettled && !later.includes(one) && one.weight === weight)
  const [optional, proposals] = isSavings ? [[], ofClass('optional')] : [ofClass('optional'), []]
  const mended = [...ofClass('important'), ...ofClass('minor')]
  const list = (heading: string, items: readonly string[]): readonly string[] => (items.length === 0 ? [] : [heading, ...items])
  const linesOf = (some: typeof findings): readonly string[] => some.flatMap(({ lines }) => lines)
  const points = [...mended, ...optional]
  return [
    head,
    ...list(texts.unmet, unmet),
    ...list(texts.unseen, unseen),
    ...list(texts.unseenSince, stillOwed),
    ...list(texts.wrong, report.wrongInBrief.map((claim) => `- ${asOneLine(claim)}`)),
    ...(isReview
      ? list(texts.result, linesOf(points))
      : onPlan !== null
        ? list(planReadingTexts.points([...points, ...onPlan].map(({ id }) => id)), [...linesOf(points), ...onPlan.map(({ line }) => line)])
        : [...list(texts.fix, linesOf(mended)), ...list(texts.fixOrTurnDown, linesOf(optional)), ...list(texts.later, linesOf(later))]),
    ...list(savingsTexts.unanswered(proposals.map(({ id }) => id)), linesOf(proposals)),
    ...list(texts.besides, besides),
    ...tail,
  ].join('\n')
}
