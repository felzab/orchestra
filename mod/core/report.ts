// The result an agent gives by the tool `report`: the check of a call's fields, and the page people read of the report.
// Pure: the tool writes what this gives.
import { fieldTexts } from '../text/fields.ts'
import { reportTexts as texts } from '../text/report.ts'
import { allowedBy, findMisfit } from './json-schema.ts'
import { asReport, type GivenReport, type Report, reportFields } from './records.ts'
import type { JsonObject, JsonValue } from './types.ts'

/** The most a summary may hold, in bytes of UTF-8. */
const summaryBytes = 1500

/** The fields only a writer gives, and a writer has to. */
const writersOwn: readonly string[] = ['notTested', 'riskiestLine']

/** Who filed a call, which the program knows and the call does not give. */
export interface Filer {
  readonly name: string
  readonly round: number
  readonly at: string
  readonly isWriter: boolean
}

export type Checked =
  | { readonly kind: 'taken'; readonly report: GivenReport }
  /** Each fault a clause that names its field. */
  | { readonly kind: 'refused'; readonly faults: readonly string[] }

/**
 * The report a `report` call gives, or each field at fault. Every field has to be there, a list with nothing in it given
 * empty, and a writer's `notTested` and `riskiestLine` too. A finding with no `proof` has to be marked `unproven`.
 */
export function checkReport(call: JsonValue, { isWriter, ...filed }: Filer): Checked {
  if (!isObject(call)) return { kind: 'refused', faults: [fieldTexts.takes('', fieldTexts.object)] }
  const known = Object.keys(reportFields)
  const unknown = Object.keys(call).filter((name) => !known.includes(name))
  const faults = [
    ...unknown.map((name) => fieldTexts.unknown(name, known)),
    ...Object.entries(reportFields).flatMap(([name, schema]) => {
      const value = call[name]
      if (value === undefined) {
        return isWriter || !writersOwn.includes(name) ? [fieldTexts.missing(name, allowedBy(schema))] : []
      }
      // Checked as a field of an object, so that the clause names it.
      return findMisfit({ type: 'object', properties: { [name]: schema } }, { [name]: value }) ?? []
    }),
    ...(typeof call.summary === 'string' ? tooLong(call.summary) : []),
    ...(Array.isArray(call.findings) ? unproven(call.findings) : []),
  ]
  if (faults.length > 0) return { kind: 'refused', faults }
  const read = asReport({ ...call, ...filed })
  if (read.kind === 'misfit') return { kind: 'refused', faults: [read.reason] }
  // A call that names `unstructured` is refused above, so the form read is that of a given report.
  return { kind: 'taken', report: read.value as GivenReport }
}

function tooLong(summary: string): readonly string[] {
  const bytes = new TextEncoder().encode(summary).length
  return bytes > summaryBytes ? [texts.tooLong('summary', bytes, summaryBytes)] : []
}

/** Each finding that has no proof and is not marked `unproven`. */
function unproven(findings: readonly JsonValue[]): readonly string[] {
  return findings.flatMap((finding, index) => {
    const isBare = isObject(finding) && (finding.proof ?? null) === null && finding.unproven !== true
    return isBare ? [texts.noProof(`findings[${String(index)}]`)] : []
  })
}

function isObject(value: JsonValue): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * The page `reports/<NAME>.<round>.md` of a stored report. It holds every field's content, says "Nothing." under a list
 * given empty, and gives each requirement id a line of its own.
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
          report.unstructured,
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
  const plain = (heading: string, items: readonly string[]) => section(heading, listOr(items.map(texts.item)))
  return [
    texts.filed(report.at, report.status),
    '',
    ...section(texts.summary, [report.summary]),
    ...section(
      texts.done,
      listOr(done.flatMap(({ what, evidence }) => [texts.item(what), texts.below(texts.evidence, evidence)])),
    ),
    ...section(
      texts.requirements,
      listOr(
        requirements.flatMap((verdict) => [
          texts.verdict(verdict),
          texts.below(texts.evidence, verdict.evidence),
          ...(verdict.reason === null ? [] : [texts.below(texts.reason, verdict.reason)]),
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
    ...(riskiestLine === undefined ? [] : section(texts.riskiestLine, [riskiestLine])),
  ]
}

function renderFinding(finding: GivenReport['findings'][number], index: number): readonly string[] {
  const { title, place, harm, likelihood, checklist, repair, proof } = finding
  return [
    texts.findingTitle(index + 1, title),
    '',
    texts.findingKind(finding),
    texts.place(place),
    texts.harm(harm),
    texts.likelihood(likelihood),
    ...(checklist === null ? [] : [texts.checklist(checklist)]),
    texts.repair(repair),
    proof === null ? texts.unproven : texts.proof(proof),
  ]
}

/** The lines of a list, or "Nothing." where it was given empty. */
const listOr = (lines: readonly string[]): readonly string[] => (lines.length === 0 ? [texts.none] : lines)
