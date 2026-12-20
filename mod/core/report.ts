// The result an agent gives by the tool `report`: the page people read of it. Pure: the tool writes what this gives.
import { reportTexts as texts } from '../text/report.ts'
import type { GivenReport, Report } from './records.ts'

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
