// The result an agent gives by the tool `report`: the check of a call's fields, and the page people read of the report.
// Pure: the tool writes what this gives.
import { fieldTexts } from '../text/fields.ts'
import { reportTexts as texts } from '../text/report.ts'
import type { Job } from './jobs.ts'
import { allowedBy, findMisfit, typesOf } from './json-schema.ts'
import type { OrderFacts } from './order.ts'
import { asReport, type GivenReport, type Plan, type Report, reportFields } from './records.ts'
import type { FixReading } from './review-message.ts'
import type { InputSchema, JsonObject, JsonValue, Schema } from './types.ts'

/** The most a summary may hold, in bytes of UTF-8. */
const summaryBytes = 1500

const known = Object.keys(reportFields)

/** The jobs whose work is to read what was built. */
const readingJobs: readonly Job[] = ['review-code', 'review-words', 'review-intent', 'review-proof']

const isWriting = ({ isWriter }: Filer): boolean => isWriter

/** Whether a reader is at one of these stages, or `null` where its order is not known. */
const isReadingAt = ({ order }: Filer, ...stages: readonly string[]): boolean | null =>
  order && readingJobs.includes(order.job) && order.stage !== null && stages.includes(order.stage.stage)

/**
 * The fields that are not asked of everybody, each with whether it is asked of an agent in its present round. One who is
 * not asked may not give it. Where that cannot be told, or where one may give it and owes nothing, `null`, it is taken as
 * given. A field that is not here is asked of everybody.
 */
const askedOf: Readonly<Partial<Record<string, (filer: Filer) => boolean | null>>> = {
  notTested: isWriting,
  riskiestLine: isWriting,
  // One whose order names nothing that a test or a command proves, as for a document, has no check to give.
  checks: (filer) => (isWriting(filer) && filer.plan !== null && unchecked(filer.order, filer.plan).length === 0 ? null : isWriting(filer)),
  evidenceHolds: (filer) => {
    // A requirement that came with the fix has nobody else who looks at its evidence.
    if (isReadingAt(filer, 'slice', 'whole', 'final') === true && filer.fix?.requirements !== undefined) return true
    // An order that names no requirement asks for no answer to one.
    const isAsked = isReadingAt(filer, 'slice') && filer.order?.requirements.length !== 0
    // Otherwise the message on a fix asks for none, and the fix may have changed a test.
    return isAsked === true && filer.fix !== null ? null : isAsked
  },
  verdicts: ({ order }) => order && order.job === 'check-finding',
  reread: ({ fix }) => fix !== null,
  // The reading of a fix goes through the fix alone.
  unread: (filer) => (filer.fix === null ? isReadingAt(filer, 'whole', 'final') : false),
}

/** The lists a call may leave out, each of which then holds nothing. */
const emptyLists: JsonObject = {
  done: [],
  findings: [],
  questions: [],
  notVerified: [],
  wrongInBrief: [],
  besides: [],
}

/** Who filed a call, which the program knows and the call does not give. */
export interface Filer {
  readonly name: string
  readonly round: number
  readonly at: string
  readonly isWriter: boolean
  /** What its order says, or `null` where it has none: what only the order asks for is then taken as given. */
  readonly order: Pick<OrderFacts, 'job' | 'item' | 'requirements' | 'holds' | 'stage' | 'commit'> | null
  /** What the message that began its round asks it to read, where that is a fix. */
  readonly fix: (Pick<FixReading, 'entries' | 'requirements'> & { readonly commit: string | null }) | null
  /** The plan, or `null` where it cannot be read. */
  readonly plan: Pick<Plan, 'items' | 'requirements'> | null
}

export type Checked =
  | { readonly kind: 'taken'; readonly report: GivenReport }
  /** Each fault a clause that names its field. */
  | { readonly kind: 'refused'; readonly faults: readonly string[] }

/**
 * The report a `report` call gives, with the stage and the commit it read, or each field at fault. Every field has to be
 * there but the lists of `emptyLists`, and a field nobody named is refused at any depth. A field `askedOf` does not ask of
 * this agent is left out or given as `null` or an empty list, and nothing of it is kept. A finding with no `proof` has to
 * be marked `unproven`. Where the order is known, `requirements` and `evidenceHolds` answer each id of it and no other,
 * but for the ids of an item named under `unread`, and `reread` does so for the entries of the message. What the plan gave a
 * writer's item later it may answer and does not owe. The reading of a fix owes these two no id of the order, since it goes
 * through the fix alone, but each requirement that its message names, also one of the order that has other words by now. No
 * list answers one id twice.
 */
export function checkReport(call: JsonValue, by: Filer): Checked {
  if (!isObject(call)) return { kind: 'refused', faults: [fieldTexts.takes('', fieldTexts.object)] }
  const filer = { ...by, fix: by.fix ?? askedByHand(call, by) }
  const { name: agent, round, at, isWriter, order, fix, plan } = filer
  const named = fix?.requirements ?? []
  const ordered = (order?.requirements ?? []).filter((id) => !named.includes(id))
  const asked = [...ordered, ...named]
  // What the plan gave the writer's item since its order was written, of which a message can have told it.
  const added = isWriter ? requirementsOn(plan, [order?.item ?? '']).filter((id) => !asked.includes(id)) : []
  const isAsked = (name: string): boolean | null => askedOf[name]?.(filer) ?? (name in askedOf ? null : true)
  const unknown = Object.keys(call).filter((name) => !known.includes(name))
  const faults = [
    ...unknown.map((name) => fieldTexts.unknown(name, known)),
    ...Object.entries<Schema>(reportFields).flatMap(([name, schema]) => {
      const value = call[name]
      const isOwed = isAsked(name)
      // An empty list says nothing either.
      const isUnsaid = value === undefined || value === null || (Array.isArray(value) && value.length === 0)
      if (isOwed === false) return isUnsaid ? [] : [texts.notAsked(name)]
      if (isOwed === null && isUnsaid) return []
      if (value === undefined) return name in emptyLists ? [] : [fieldTexts.missing(name, allowedBy(schema))]
      // Checked as a field of an object, so that the clause names it.
      return findMisfit(closed({ type: 'object', properties: { [name]: schema } }), { [name]: value }) ?? []
    }),
    ...(typeof call.summary === 'string' ? tooLong(call.summary) : []),
    ...(isWriter && typeof call.riskiestLine === 'string' && !hasText(call.riskiestLine)
      ? [texts.blank('riskiestLine')]
      : []),
    ...(Array.isArray(call.findings) ? unproven(call.findings) : []),
    ...(order === null
      ? []
      : [
          ...offOrder(
            ...[call, 'requirements', [...asked, ...added]] as const,
            [...added, ...(fix === null ? idsUnread(call, plan) : ordered)],
            order.holds,
          ),
          ...(isAsked('evidenceHolds') === false
            ? []
            : offOrder(call, 'evidenceHolds', asked, fix === null ? [] : ordered, order.holds)),
        ]),
    ...(fix === null ? [] : offOrder(call, 'reread', fix.entries)),
    ...unclear(call),
    ...(isAsked('verdicts') === true && Array.isArray(call.verdicts) && call.verdicts.length === 0
      ? [texts.noVerdicts]
      : []),
    ...(isWriter && Array.isArray(call.checks) && call.checks.length === 0 ? unchecked(order, plan) : []),
  ]
  if (faults.length > 0) return { kind: 'refused', faults }
  // What an agent gave of a field it is not asked for holds nothing, and its page shows no section of it.
  const kept = Object.fromEntries(Object.entries(call).filter(([name]) => isAsked(name) !== false))
  const stage = order?.stage?.stage
  const commit = fix?.commit ?? order?.commit ?? undefined
  const read = asReport({
    ...{ ...emptyLists, ...kept, name: agent, round, at },
    ...(stage === undefined ? {} : { stage }),
    ...(commit === undefined ? {} : { commit }),
  })
  if (read.kind === 'misfit') return { kind: 'refused', faults: [read.reason] }
  // A call that names `unstructured` is refused above, so the form read is that of a given report.
  return { kind: 'taken', report: read.value as GivenReport }
}

/**
 * The repair of a result in no commit, which its reader reads by a message of the coordinator's own, or `null`. No record
 * says what that message named, so a further round that answers in `reread` is that reading, of what it answers.
 */
function askedByHand({ reread }: JsonObject, { round, order }: Filer): Filer['fix'] {
  if (round === 1 || order === null || order.stage === null || order.commit !== null || !Array.isArray(reread) || reread.length === 0) return null
  return { commit: null, entries: reread.flatMap((one: JsonValue) => (isObject(one) && typeof one.entry === 'string' ? [one.entry] : [])) }
}

/**
 * The fields of the tool `report`, closed as the check holds them, each with what the agent reads of it. One schema serves
 * every agent, so those of `askedOf` take `null` and are not required here, as the lists of `emptyLists` are not:
 * `checkReport` asks each of whom it concerns.
 */
export const reportInput: InputSchema = {
  type: 'object',
  properties: Object.fromEntries(
    Object.entries<Schema>(reportFields).map(([name, schema]) => {
      const field = name in askedOf ? { ...schema, type: [...typesOf(schema), 'null' as const] } : schema
      return [name, { ...closed(field), description: texts.fields[name as keyof typeof reportFields] }]
    }),
  ),
  required: known.filter((name) => !(name in askedOf) && !(name in emptyLists)),
  additionalProperties: false,
}

/**
 * The same schema, but refusing a field it does not name at every depth, so that a misspelt field is named and not stored
 * unseen. The stored form stays open, since a later orchestra may write a field this one does not know.
 */
function closed(schema: Schema): Schema {
  const { properties, items, anyOf } = schema
  const inner = properties
    ? Object.fromEntries(Object.entries(properties).map(([name, field]) => [name, closed(field)]))
    : undefined
  return {
    ...schema,
    ...(inner ? { properties: inner, additionalProperties: false } : {}),
    ...(items ? { items: closed(items) } : {}),
    ...(anyOf ? { anyOf: anyOf.map(closed) } : {}),
  }
}

function tooLong(summary: string): readonly string[] {
  const bytes = new TextEncoder().encode(summary).length
  return bytes > summaryBytes ? [texts.tooLong('summary', bytes, summaryBytes)] : []
}

/** Each finding whose proof is missing or blank and that is not marked `unproven`. */
function unproven(findings: readonly JsonValue[]): readonly string[] {
  return findings.flatMap((finding, index) => {
    const isBare = isObject(finding) && !hasText(finding.proof) && finding.unproven !== true
    return isBare ? [texts.noProof(`findings[${String(index)}]`)] : []
  })
}

/** The lists that answer ids: the field of the id in each, and the one that shows why, which may not be blank. */
const answerLists = {
  requirements: { key: 'id', why: null },
  evidenceHolds: { key: 'id', why: 'reason' },
  reread: { key: 'entry', why: 'evidence' },
  verdicts: { key: 'entry', why: 'proof' },
} as const

/** Each answer on an id that stands in its list before, since the two may differ, and each without what shows it. */
function unclear(call: JsonObject): readonly string[] {
  return Object.entries(answerLists).flatMap(([field, { key, why }]) => {
    const answers = call[field]
    if (!Array.isArray(answers)) return []
    const all = answers.map((answer: JsonValue) => (isObject(answer) ? answer : {}))
    return all.flatMap((answer, index) => {
      const at = `${field}[${String(index)}]`
      const id = answer[key]
      const isSecond = typeof id === 'string' && all.findIndex((one) => one[key] === id) < index
      return [
        ...(isSecond ? [texts.twice(`${at}.${key}`, id)] : []),
        ...(why !== null && typeof answer[why] === 'string' && !hasText(answer[why]) ? [texts.blank(`${at}.${why}`)] : []),
      ]
    })
  })
}

/**
 * Each answer of the list `field` whose id is none of `ids`, those the order `holds` as text alone in one clause, and in
 * another every one of `ids` that has no answer and is not `excused`. A field that holds no list is refused as such.
 */
function offOrder(
  call: JsonObject,
  field: 'requirements' | 'evidenceHolds' | 'reread',
  ids: readonly string[],
  excused: readonly string[] = [],
  holds: readonly string[] = [],
): readonly string[] {
  const answers = call[field]
  const { key } = answerLists[field]
  if (!Array.isArray(answers)) return []
  const given = answers.map((answer: JsonValue) => (isObject(answer) ? answer[key] : undefined))
  const held = holds.filter((id) => given.includes(id) && !ids.includes(id))
  const strangers = given.flatMap((id, index) =>
    typeof id !== 'string' || ids.includes(id) || held.includes(id)
      ? []
      : [texts.notNamed(`${field}[${String(index)}].${key}`, id)],
  )
  const missing = ids.filter((id) => !given.includes(id) && !excused.includes(id))
  return [
    ...(held.length === 0 ? [] : [texts.onlyHeld(field, held)]),
    ...strangers,
    ...(missing.length === 0 ? [] : [texts.noAnswer(field, missing)]),
  ]
}

/** The ids of the requirements of each item the call names under `unread`, which its reader cannot answer. */
function idsUnread({ unread }: JsonObject, plan: Filer['plan']): readonly string[] {
  const named = Array.isArray(unread) ? unread.map((one: JsonValue) => (isObject(one) ? one.what : null)) : []
  return requirementsOn(plan, named)
}

const requirementsOn = (plan: Filer['plan'], items: readonly unknown[]): readonly string[] =>
  (plan?.items ?? []).filter(({ id }) => items.includes(id)).flatMap(({ requirements }) => requirements)

/** What a writer that names no check is refused for: the ids of its order whose proof is a test or a command. */
function unchecked(order: Filer['order'], plan: Filer['plan']): readonly string[] {
  const ids = (plan?.requirements ?? [])
    .filter(({ id, kind }) => (kind === 'test' || kind === 'command') && order?.requirements.includes(id) === true)
    .map(({ id }) => id)
  return ids.length === 0 ? [] : [texts.noChecks(ids)]
}

/** Whether a value is a text with something in it besides white space. */
const hasText = (value: JsonValue | undefined): boolean => typeof value === 'string' && value.trim() !== ''

function isObject(value: JsonValue): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// The page

/**
 * The page `reports/<NAME>.<round>.md` of a stored report. It holds every field's content, says "Nothing." under a list
 * given empty, and gives each requirement id a line of its own. What the agent wrote adds no block to it: see `given`,
 * and `prose` for the summary, the harm, the repair and the last text of an agent that filed no report, which are prose.
 */
export function renderReport(report: Report): string {
  const head = [texts.title(report.name, report.round), '']
  const body =
    'unstructured' in report
      ? [
          texts.filed(report.at, null),
          '',
          texts.noReport,
          '',
          texts.unstructured,
          '',
          ...prose('', report.unstructured),
        ]
      : renderGiven(report)
  return `${[...head, ...body].join('\n').trimEnd()}\n`
}

function renderGiven(report: GivenReport): readonly string[] {
  const { done, requirements, findings, notTested, riskiestLine } = report
  const { stage, commit, evidenceHolds, verdicts, reread, checks, unread } = report
  const section = (heading: string, lines: readonly string[]): readonly string[] => [heading, '', ...lines, '']
  const plain = (heading: string, items: readonly string[]) =>
    section(heading, listOr(items.flatMap((item) => given(texts.item, item))))
  /** The section of a field that is not asked of everybody, and none where it was not given. */
  const answers = <T>(heading: string, all: readonly T[] | undefined, lines: (one: T) => readonly string[]) =>
    all === undefined ? [] : section(heading, listOr(all.flatMap(lines)))
  return [
    texts.filed(report.at, report.status),
    ...(stage === undefined && commit === undefined ? [] : [texts.read(stage ?? null, commit ?? null)]),
    '',
    ...section(texts.summary, prose('', report.summary)),
    ...section(
      texts.done,
      listOr(done.flatMap(({ what, evidence }) => [...given(texts.item, what), ...given(texts.evidence, evidence)])),
    ),
    ...section(
      texts.requirements,
      listOr(requirements.flatMap((verdict) => [texts.verdict(verdict), ...given(texts.evidence, verdict.evidence)])),
    ),
    ...answers(texts.evidenceHolds, evidenceHolds, (one) => [texts.holds(one), ...given(texts.why, one.reason)]),
    ...answers(texts.verdicts, verdicts, (one) => [texts.judged(one), ...given(texts.evidence, one.proof)]),
    ...answers(texts.reread, reread, (one) => [texts.reads(one), ...given(texts.evidence, one.evidence)]),
    ...section(
      texts.findings,
      listOr(findings.flatMap((finding, index) => [...(index === 0 ? [] : ['']), ...renderFinding(finding, index)])),
    ),
    ...plain(texts.questions, report.questions),
    ...plain(texts.notVerified, report.notVerified),
    ...plain(texts.wrongInBrief, report.wrongInBrief),
    ...answers(texts.unread, unread, ({ what, left }) => [...given(texts.item, what), ...given(texts.left, left)]),
    ...plain(texts.besides, report.besides),
    ...answers(texts.checks, checks, (one) => [...given(texts.item, one.check), texts.exitCode(one.exitCode)]),
    ...(notTested === undefined ? [] : plain(texts.notTested, notTested)),
    ...(riskiestLine === undefined ? [] : section(texts.riskiestLine, given('', riskiestLine))),
  ]
}

function renderFinding(finding: GivenReport['findings'][number], index: number): readonly string[] {
  const { title, place, harm, likelihood, repair, proof, unproven: isUnproven = false } = finding
  return [
    ...given(texts.findingTitle(index + 1), title),
    '',
    texts.findingClass(finding),
    ...given(texts.place, texts.where(place)),
    ...prose(texts.harm, harm),
    ...given(texts.likelihood, likelihood),
    ...prose(texts.repair, repair),
    ...(proof === null || !hasText(proof)
      ? [texts.unproven]
      : isUnproven
        ? [texts.unproven, ...given(texts.instead, proof)]
        : given(texts.proof, proof)),
  ]
}

/** The lines of a list, or "Nothing." where it was given empty. */
const listOr = (lines: readonly string[]): readonly string[] => (lines.length === 0 ? [texts.none] : lines)

/**
 * Where a text opens the content of a line or a list's item, the first character that leaves it a paragraph. A backtick
 * does, as a code span, but for a run of three or more, which opens a fence (CommonMark 0.31.2, section 4.5).
 */
const opensParagraph = /^(?!\d{1,9}[.)])(?!`{3})[\p{L}\p{N}"'(`]/u

/**
 * The lines that put a text the agent gave after `lead`, so that CommonMark 0.31.2 reads it as that text and adds no
 * heading, list item, table or HTML block, and hides none of it. A text of one line stands on the lead's line where it
 * cannot open a block there, holds no raw HTML, which a browser may read the rest of the page into (section 6.6), and,
 * after a heading's lead, ends in no closing sequence of `#`, which the heading drops (section 4.2). Any other goes in a
 * fenced code block below, indented into the item the lead opens. Its fence is one backtick longer than the longest run
 * of backticks in it, and three at the least, since only such a fence closes it (section 4.5).
 */
function given(lead: string, text: string): readonly string[] {
  const opensLine = /^( *- )?$/.test(lead)
  const losesEnd = lead.startsWith('#') && /(^|[ \t])#+[ \t]*$/.test(text)
  if (!/[\r\n<]/.test(text) && !losesEnd && (!opensLine || opensParagraph.test(text))) return [`${lead}${text}`]
  const indent = ' '.repeat(/^ *- /.exec(lead)?.[0].length ?? 0)
  const fence = fenceOf(text)
  const block = [fence, ...text.split(/\r\n|\r|\n/), fence].map((line) => (line === '' ? '' : `${indent}${line}`))
  return lead === '' ? block : [lead.trimEnd(), ...block]
}

/**
 * The fence around a text: backticks, one more than the longest run of them in the text and at least three. Only a line
 * of as many backticks closes it, so the text stands between the two fences character for character (CommonMark 0.31.2,
 * section 4.5, https://spec.commonmark.org/0.31.2/#fenced-code-blocks).
 */
export function fenceOf(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length))
  return '`'.repeat(Math.max(3, longest + 1))
}

/**
 * Where a line of prose opens, what could start a block (sections 4 and 5), underline the line before as a heading
 * (section 4.3), open a table's row (GFM, section 4.10) or define a link (section 4.7).
 */
const opensBlock = /^(?:[#>+*=|:[_-]|`{3}|~{3})/

/**
 * The lines that put a text of prose the agent gave after `lead`, as `given` does, but as paragraphs, so that a page
 * shown rendered wraps them. Each line is indented into the item the lead opens, without the white space it had, and a
 * line that could open a block starts with a backslash, which CommonMark 0.31.2 shows as nothing (section 2.4). A text
 * of one line, and one holding raw HTML, goes to `given`.
 */
function prose(lead: string, text: string): readonly string[] {
  const lines = text.trim().split(/\r\n|\r|\n/)
  if (lines.length === 1 || text.includes('<')) return given(lead, text)
  const indent = ' '.repeat(/^ *- /.exec(lead)?.[0].length ?? 0)
  const escaped = (line: string): string =>
    opensBlock.test(line) ? `\\${line}` : line.replace(/^(\d{1,9})([.)])/, '$1\\$2')
  const [first = '', ...rest] = lines.map((line) => line.trim())
  // After the words of a lead the first line opens nothing.
  const opening = /^( *- )?$/.test(lead) ? escaped(first) : first
  return [`${lead}${opening}`, ...rest.map((line) => (line === '' ? '' : `${indent}${escaped(line)}`))]
}
