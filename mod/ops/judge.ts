// Records the coordinator's judgement of one report. What the report leaves open is entered in the ledger first and in one
// write, so that a call cut off in between is made again and opens nothing twice.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { asOneLine, readFacts } from '../core/order.ts'
import { briefFile, ledgerFolder, reportFile, reportPage, workFile, workFolder } from '../core/paths.ts'
import {
  asHelper,
  asLedgerLine,
  asReport,
  asWork,
  type GivenReport,
  type Helper,
  type LedgerLine,
  type LedgerOpen,
  openEntries,
  type Report,
} from '../core/records.ts'
import type { Call, Operation, Outcome } from '../core/types.ts'
import { isName, ownTypeOf, recordFile, runs } from '../io/agents.ts'
import { look } from '../io/holder.ts'
import { enter, type NewEntry } from '../io/ledger.ts'
import { logLine } from '../io/log.ts'
import { readJson, readLines, readText } from '../io/store.ts'
import { unlandedWork } from '../io/unlanded.ts'
import { endUnreadable, endUnwritten, ran, step } from '../io/work.ts'
import { maskWords } from '../io/words.ts'
import { judgeSteps, judgeTexts as texts } from '../text/judge.ts'
import { reportTexts } from '../text/report.ts'
import { secretStrings } from '../text/secrets.ts'
import { noteByHand } from '../text/work.ts'
import { tellFault } from './sections.ts'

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
      "Read the page of the agent's last report, reports/<its name>.<round>.md in the work's folder.",
      'Name in the line below the agent, the round, whether the report is accepted or sent back, and why.',
      'Name there too each requirement the report does not call met, each finding, and each thing the agent met beside its task. They stand in no list of what is open until each is entered.',
      "Land a writer's work only where its report is accepted and calls each requirement met.",
      noteByHand,
    ],
  }
}

const failed = (text: string): Outcome => ({ kind: 'failed', text })

/** The last report of an agent that has ended. */
interface Judged {
  readonly kind: 'found'
  readonly work: string
  /** The work's folder. */
  readonly folder: string
  readonly helper: Helper
  readonly round: number
  readonly report: Report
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
  if (session === null) return failed(texts.noSession)

  if (!isName(agent)) return failed(texts.noAgent)
  const read = await readJson($, recordFile(folder, agent), asHelper)
  if (read.kind === 'unreadable') return endUnreadable(read.file)
  if (read.kind === 'missing') return failed(texts.noAgent)
  // On Windows the file opens under the name in other letters too, so the record's own name counts from here on.
  const { name, rounds: round = 1 } = read.value
  if (read.value.session !== session.name) return failed(texts.otherSession(name, read.value.session))
  // It may still replace the report of its round.
  if (await runs($, read.value)) return failed(texts.runs(name))
  const report = await readJson($, reportFile(folder, name, round), asReport)
  if (report.kind === 'unreadable') return endUnreadable(report.file)
  if (report.kind === 'missing') return failed(texts.noReport(name, round))
  return { kind: 'found', work, folder, helper: read.value, round, report: report.value }
}

async function runJudge($: EngineInterface, call: Call): Promise<Outcome> {
  const { agent, verdict, reason } = call.input as {
    readonly agent: string
    readonly verdict: 'accepted' | 'sent-back'
    readonly reason?: string
  }
  const found = await step(judgeSteps.readReport, () => findReport($, call, agent))
  if (found.kind !== 'found') return found
  const { work, folder, helper, round, report } = found
  const { name } = helper
  const given = 'unstructured' in report ? null : report

  const ledger = await step(judgeSteps.readLedger, () => readLines($, ledgerFolder(folder), asLedgerLine))
  // The line may be the one that says what stands already.
  const [shut] = ledger.unreadable
  if (shut !== undefined) return endUnreadable(shut)
  const page = reportPage(folder, name, round)
  const placed = given === null ? [] : findPlaces(entriesOf(given, helper), ledger.items, name)
  const open = placed.flatMap(({ entry }) => (entry === null ? [] : [entry]))
  const close = given === null ? [] : closesOf(given, ledger.items, page)
  const entered = (await step(judgeSteps.enter, () => enter($, call, { open, close }, work))) ?? stopped
  const unentered = entered.kind === 'entered' ? null : endUnwritten(entered)
  if (unentered !== null) return unentered

  const masked = reason === undefined ? null : await maskWords($, call, reason)
  if (masked?.isMasked === true) call.notes.push(secretStrings.notKept)
  if (typeof masked?.fault === 'string') call.notes.push(masked.fault)
  const line = { agent: name, round, verdict, reason: masked?.text ?? null }
  const logged = (await step(judgeSteps.record, () => logLine($, call, 'judged', line, work))) ?? stopped
  const unlogged = endUnwritten(logged)
  if (unlogged !== null) return unlogged

  const isAccepted = verdict === 'accepted'
  const head = texts.judged(name, round, isAccepted)
  if (given === null) {
    // The order the agent was given and not the plan, which may have moved a requirement since.
    const order = await step(judgeSteps.readReport, () => readText($, briefFile(folder, name)))
    const ids = (order.kind === 'found' ? readFacts(order.value, name)?.requirements : null) ?? []
    return ran([[head, texts.unanswered(ids, page)].join('\n')])
  }
  const isMet = given.requirements.every(({ verdict: one }) => one === 'met')
  const isReady = isAccepted && isMet && (await hasLanding($, call, work, helper))
  const ids = entered.kind === 'entered' ? [...entered.ids] : []
  const named = placed.map(({ id, isSettled }) => ({ id: id ?? ids.shift() ?? '', isSettled }))
  const landing = isReady ? texts.landing(name, helper.item ?? null) : null
  return ran([tell(given, named, { head, landing, page, ledger: ledgerFolder(folder) })])
}

const stopped = { kind: 'stopped' } as const

/** Whether `land` would find commits of this agent's. Git that does not answer costs the answer that one line. */
async function hasLanding($: EngineInterface, call: Call, work: string, { name, type }: Helper): Promise<boolean> {
  if (ownTypeOf(type) !== 'writer') return false
  try {
    const left = (await unlandedWork($, call, work)).find(({ agent }) => agent === name)
    return left !== undefined && left.commit !== null && !left.isUncommitted
  } catch (error) {
    if (call.signal.aborted) throw error
    call.notes.push(await tellFault($, call, error, call, 'judge'))
    return false
  }
}

// What the ledger gets

/** An entry a report leaves, with the place in the report it came from. */
type Reported = NewEntry & { readonly from: string }

const unmetIn = ({ requirements }: GivenReport): GivenReport['requirements'] =>
  requirements.filter(({ verdict }) => verdict !== 'met')

/** The entries the report leaves, in this order: each requirement not met, each finding, each thing met beside the task. */
function entriesOf(report: GivenReport, { name, job }: Helper): readonly Reported[] {
  const at = `${name} ${String(report.round)}`
  const common = { kind: 'finding', holder: 'coordinator', ...(typeof job === 'string' ? { stage: job } : {}) }
  return [
    ...unmetIn(report).map(({ id, verdict, evidence }) => ({
      ...common,
      text: texts.unmetEntry(id),
      class: 'important' as const,
      proof: texts.unmetProof(verdict, evidence),
      requirement: id,
      from: `${at} ${id}`,
    })),
    ...report.findings.map(({ title, place, class: weight, harm, likelihood, proof }, index) => ({
      ...common,
      text: texts.finding(title, reportTexts.where(place)),
      class: weight,
      harm,
      likelihood,
      ...(proof === null ? {} : { proof }),
      from: `${at} F${String(index + 1)}`,
    })),
    ...report.besides.map((text, index) => ({ ...common, text, from: `${at} B${String(index + 1)}` })),
  ]
}

/** Where an entry of the report stands: under `id`, or as `entry`, which is still to be opened. */
interface Placed {
  readonly id: string | null
  readonly entry: Reported | null
  /** Whether it was closed and stays so. */
  readonly isSettled: boolean
}

const isOf = (from: string | undefined, name: string): boolean => from?.startsWith(`${name} `) ?? false

/**
 * Finds each entry of the report among all that were ever opened for this agent, closed ones too: by its place where this
 * report was judged before, and otherwise by its text, which an earlier round gave alike. What was closed as `fixed` and
 * is named by a later round opens anew, with a text that names the old one.
 */
function findPlaces(reported: readonly Reported[], lines: readonly LedgerLine[], name: string): readonly Placed[] {
  const own = lines.filter((line): line is LedgerOpen => line.event === 'open' && isOf(line.from, name))
  const closed = new Map(lines.flatMap((line) => (line.event === 'close' ? [[line.id, line.how]] : [])))
  return reported.map((entry) => {
    const isAlike = ({ text }: LedgerOpen): boolean =>
      text === entry.text || own.some(({ id }) => text === `${texts.openAgain(id)}${entry.text}`)
    const mine = own.findLast(({ from }) => from === entry.from)
    // An entry that `undo` opened again has another text and the same place.
    const places = own.filter(isAlike).map(({ from }) => from)
    const last = mine ?? own.findLast(({ from }) => places.includes(from))
    if (last === undefined) return { id: null, entry, isSettled: false }
    const how = closed.get(last.id)
    if (mine === undefined && how === 'fixed') {
      return { id: null, entry: { ...entry, text: `${texts.openAgain(last.id)}${entry.text}` }, isSettled: false }
    }
    return { id: last.id, entry: null, isSettled: how !== undefined }
  })
}

/** The close of each entry that an earlier round left for an id this report calls met. `page` is its evidence. */
function closesOf({ name, requirements }: GivenReport, lines: readonly LedgerLine[], page: string) {
  const met = requirements.filter(({ verdict }) => verdict === 'met').map(({ id }) => id)
  return openEntries(lines)
    .filter(({ from, requirement }) => isOf(from, name) && requirement !== undefined && met.includes(requirement))
    .map(({ id }) => ({ id, how: 'fixed', evidence: page }))
}

// The answer

interface Around {
  readonly head: string
  readonly landing: string | null
  readonly page: string
  readonly ledger: string
}

/**
 * The answer on a report with fields. `named` are the ids of its entries in the order of `entriesOf`. Where it would pass
 * `mostBytes`, a finding or a wrong claim is counted and not named: the important findings are taken first, then the
 * claims, then the others.
 */
function tell(
  report: GivenReport,
  named: readonly { readonly id: string; readonly isSettled: boolean }[],
  { head, landing, page, ledger }: Around,
): string {
  const unmet = unmetIn(report).map(({ id, verdict }, index) => ({ id, verdict, entry: named[index]?.id ?? '' }))
  const behind = named.slice(unmet.length)
  const findings = report.findings.map(({ title, class: weight, place }, index) => {
    const { id = '', isSettled = false } = behind[index] ?? {}
    return { id, isSettled, weight, line: `- ${id}, ${weight}: ${asOneLine(texts.finding(title, reportTexts.where(place)))}` }
  })
  const besides = behind.slice(findings.length).map(({ id }) => id)
  const settled = findings.filter(({ isSettled }) => isSettled).map(({ id }) => id)
  const due = findings.filter(({ isSettled }) => !isSettled)
  const claims = report.wrongInBrief.map((claim) => ({ line: `- ${asOneLine(claim)}` }))
  const ofClass = (weight: string) => due.filter((finding) => finding.weight === weight)

  const draw = (shown: ReadonlySet<object>): string => {
    const list = (heading: string, all: readonly { readonly line: string }[]): readonly string[] => {
      const lines = all.filter((one) => shown.has(one)).map(({ line }) => line)
      return lines.length === 0 ? [] : [heading, ...lines]
    }
    const count = (all: readonly object[]): number => all.filter((one) => !shown.has(one)).length
    return [
      head,
      ...(unmet.length === 0 ? [] : [texts.unmet(unmet)]),
      ...list(texts.wrong, claims),
      ...(count(claims) === 0 ? [] : [texts.moreWrong(count(claims), page)]),
      ...list(texts.fix, [...ofClass('important'), ...ofClass('minor')]),
      ...list(texts.fixOrTurnDown, ofClass('optional')),
      ...(count(due) === 0
        ? []
        : [
            texts.leftOut(
              {
                important: count(ofClass('important')),
                minor: count(ofClass('minor')),
                optional: count(ofClass('optional')),
              },
              ledger,
            ),
          ]),
      ...(settled.length === 0 ? [] : [texts.settled(settled)]),
      ...(besides.length === 0 ? [] : [texts.besides(besides)]),
      ...(landing === null ? [] : [landing]),
    ].join('\n')
  }
  return fit(draw, [...ofClass('important'), ...claims, ...ofClass('minor'), ...ofClass('optional')])
}

/** The text with everything in it, or with as much of `all`, the first before the others, as `mostBytes` leaves room for. */
function fit(draw: (shown: ReadonlySet<object>) => string, all: readonly object[]): string {
  const fits = (shown: ReadonlySet<object>): boolean => new TextEncoder().encode(draw(shown)).length <= mostBytes
  const whole = new Set(all)
  if (fits(whole)) return draw(whole)
  const shown = new Set<object>()
  for (const one of all) {
    shown.add(one)
    if (!fits(shown)) shown.delete(one)
  }
  return draw(shown)
}
