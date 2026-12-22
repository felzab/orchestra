// The result an agent gives by the tool `report`: the check of a call's fields, and the page people read of the report.
// Pure: the tool writes what this gives.
import { fieldTexts } from '../text/fields.ts'
import { reportTexts as texts } from '../text/report.ts'
import { allowedBy, findMisfit, typesOf } from './json-schema.ts'
import { asReport, type GivenReport, type Report, reportFields } from './records.ts'
import type { InputSchema, JsonObject, JsonValue, Schema } from './types.ts'

/** The most a summary may hold, in bytes of UTF-8. */
const summaryBytes = 1500

/** The fields only a writer gives, and a writer has to. */
const writersOwn: readonly string[] = ['notTested', 'riskiestLine']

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
  /** The requirement ids its order names, each of which the call gives a verdict for. */
  readonly ids: readonly string[]
}

export type Checked =
  | { readonly kind: 'taken'; readonly report: GivenReport }
  /** Each fault a clause that names its field. */
  | { readonly kind: 'refused'; readonly faults: readonly string[] }

/**
 * The report a `report` call gives, or each field at fault. Every field has to be there but the lists of `emptyLists`,
 * and a field nobody named is refused at any depth. A writer gives `notTested` and `riskiestLine` too, and an agent
 * that is no writer leaves them out or gives `null` or an empty list, and nothing of them is kept. A finding with no
 * `proof` has to be marked `unproven`. `requirements` gives a verdict for each id of the order and for no other.
 */
export function checkReport(call: JsonValue, { isWriter, ids, ...filed }: Filer): Checked {
  if (!isObject(call)) return { kind: 'refused', faults: [fieldTexts.takes('', fieldTexts.object)] }
  const known = Object.keys(reportFields)
  const unknown = Object.keys(call).filter((name) => !known.includes(name))
  const faults = [
    ...unknown.map((name) => fieldTexts.unknown(name, known)),
    ...Object.entries(reportFields).flatMap(([name, schema]) => {
      const value = call[name]
      if (!isWriter && writersOwn.includes(name)) {
        // An empty list says nothing either.
        const isUnsaid = value === undefined || value === null || (Array.isArray(value) && value.length === 0)
        return isUnsaid ? [] : [texts.writersOwn(name)]
      }
      if (value === undefined) return name in emptyLists ? [] : [fieldTexts.missing(name, allowedBy(schema))]
      // Checked as a field of an object, so that the clause names it.
      return findMisfit(closed({ type: 'object', properties: { [name]: schema } }), { [name]: value }) ?? []
    }),
    ...(typeof call.summary === 'string' ? tooLong(call.summary) : []),
    ...(isWriter && typeof call.riskiestLine === 'string' && !hasText(call.riskiestLine)
      ? [texts.blank('riskiestLine')]
      : []),
    ...(Array.isArray(call.findings) ? unproven(call.findings) : []),
    ...(Array.isArray(call.requirements) ? offOrder(call.requirements, ids) : []),
  ]
  if (faults.length > 0) return { kind: 'refused', faults }
  // What an agent that is no writer gave of a writer's own fields holds nothing, and its page shows no section of them.
  const kept = isWriter ? call : Object.fromEntries(Object.entries(call).filter(([name]) => !writersOwn.includes(name)))
  const read = asReport({ ...emptyLists, ...kept, ...filed })
  if (read.kind === 'misfit') return { kind: 'refused', faults: [read.reason] }
  // A call that names `unstructured` is refused above, so the form read is that of a given report.
  return { kind: 'taken', report: read.value as GivenReport }
}

/**
 * The fields of the tool `report`, closed as the check holds them, each with what the agent reads of it. One schema serves
 * every agent, so a writer's own two take `null` and are not required here, as the lists of `emptyLists` are not:
 * `checkReport` asks them of a writer alone.
 */
export const reportInput: InputSchema = {
  type: 'object',
  properties: Object.fromEntries(
    Object.entries(reportFields).map(([name, schema]: [string, Schema]) => {
      const field = writersOwn.includes(name) ? { ...schema, type: [...typesOf(schema), 'null' as const] } : schema
      return [name, { ...closed(field), description: texts.fields[name as keyof typeof reportFields] }]
    }),
  ),
  required: Object.keys(reportFields).filter((name) => !writersOwn.includes(name) && !(name in emptyLists)),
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

/**
 * Each verdict whose id the order does not name, each one but `met` without a reason, and in one clause every id of the
 * order that has none.
 */
function offOrder(verdicts: readonly JsonValue[], ids: readonly string[]): readonly string[] {
  const given = verdicts.map((verdict) => (isObject(verdict) && typeof verdict.id === 'string' ? verdict.id : null))
  const strangers = given.flatMap((id, index) =>
    id === null || ids.includes(id) ? [] : [texts.notOnOrder(`requirements[${String(index)}].id`, id)],
  )
  const unreasoned = verdicts.flatMap((verdict, index) => {
    const isBare = isObject(verdict) && verdict.verdict !== 'met' && !hasText(verdict.reason)
    return isBare ? [texts.noReason(`requirements[${String(index)}]`)] : []
  })
  const missing = ids.filter((id) => !given.includes(id))
  return [...strangers, ...unreasoned, ...(missing.length === 0 ? [] : [texts.noVerdict(missing)])]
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
          '',
          texts.requirements,
          '',
          ...listOr(report.notNamed.map(texts.notNamed)),
        ]
      : renderGiven(report)
  return `${[...head, ...body].join('\n').trimEnd()}\n`
}

function renderGiven(report: GivenReport): readonly string[] {
  const { done, requirements, findings, notTested, riskiestLine } = report
  const section = (heading: string, lines: readonly string[]): readonly string[] => [heading, '', ...lines, '']
  const plain = (heading: string, items: readonly string[]) =>
    section(heading, listOr(items.flatMap((item) => given(texts.item, item))))
  return [
    texts.filed(report.at, report.status),
    '',
    ...section(texts.summary, prose('', report.summary)),
    ...section(
      texts.done,
      listOr(done.flatMap(({ what, evidence }) => [...given(texts.item, what), ...given(texts.evidence, evidence)])),
    ),
    ...section(
      texts.requirements,
      listOr(
        requirements.flatMap((verdict) => [
          texts.verdict(verdict),
          ...given(texts.evidence, verdict.evidence),
          ...(verdict.reason === null ? [] : given(texts.reason, verdict.reason)),
        ]),
      ),
    ),
    ...section(
      texts.findings,
      listOr(findings.flatMap((finding, index) => [...(index === 0 ? [] : ['']), ...renderFinding(finding, index)])),
    ),
    ...plain(texts.questions, report.questions),
    ...plain(texts.notVerified, report.notVerified),
    ...plain(texts.wrongInBrief, report.wrongInBrief),
    ...plain(texts.besides, report.besides),
    ...(notTested === undefined ? [] : plain(texts.notTested, notTested)),
    ...(riskiestLine === undefined ? [] : section(texts.riskiestLine, given('', riskiestLine))),
  ]
}

function renderFinding(finding: GivenReport['findings'][number], index: number): readonly string[] {
  const { title, place, harm, likelihood, checklist, repair, proof } = finding
  return [
    ...given(texts.findingTitle(index + 1), title),
    '',
    texts.findingKind(finding),
    ...given(texts.place, texts.where(place)),
    ...prose(texts.harm, harm),
    ...given(texts.likelihood, likelihood),
    ...(checklist === null ? [] : given(texts.checklist, checklist)),
    ...prose(texts.repair, repair),
    ...(proof === null || !hasText(proof) ? [texts.unproven] : given(texts.proof, proof)),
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
