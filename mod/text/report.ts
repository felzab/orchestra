/** What a person reads on the page of a report, `reports/<NAME>.<round>.md`, and where a `report` call is refused. */
import type { GivenReport } from '../core/records.ts'

type Finding = GivenReport['findings'][number]
type Verdict = GivenReport['requirements'][number]

const statusWords: Readonly<Record<GivenReport['status'], string>> = {
  done: 'done',
  'done-with-concerns': 'done with concerns',
  'needs-answer': 'waiting for an answer',
}

const verdictWords: Readonly<Record<Verdict['verdict'], string>> = {
  met: 'met',
  'met-in-part': 'met in part',
  'not-met': 'not met',
  'built-differently': 'built differently',
}

const classWords: Readonly<Record<Finding['class'], string>> = {
  important: 'Important',
  minor: 'Minor',
  optional: 'Optional',
}

const originWords: Readonly<Record<Finding['origin'], string>> = {
  'this-change': 'brought in by this change',
  earlier: 'there before this change',
}

export const reportTexts = {
  // The page
  title: (name: string, round: number) => `# ${name} · round ${String(round)}`,
  /** `status` is `null` where the agent ended without the call. */
  filed: (at: string, status: GivenReport['status'] | null) =>
    `Filed at ${at}.${status === null ? '' : ` Status: ${statusWords[status]}.`}`,
  summary: '## Summary',
  done: '## Done',
  requirements: '## Requirements',
  findings: '## Findings',
  questions: '## Questions',
  notVerified: '## Not verified',
  wrongInBrief: '## Wrong in the brief',
  besides: '## Met beside the task',
  notTested: '## Not tested',
  riskiestLine: '## The line it trusts least',
  /** Under a heading whose list was given empty. */
  none: 'Nothing.',
  // What stands before a text the agent gave, on the same line
  item: '- ',
  /** An item of a list within an item, which belongs to it. */
  evidence: '  - Evidence: ',
  reason: '  - Reason: ',
  findingTitle: (number: number) => `### ${String(number)}. `,
  place: '- Place: ',
  harm: '- Harm: ',
  likelihood: '- Likelihood: ',
  checklist: '- Found by the checklist item: ',
  repair: '- Smallest repair: ',
  proof: '- Proof: ',
  where: ({ path, symbol }: Finding['place']) => `${path} :: ${symbol}`,
  /** One line for each requirement id, so that each can be found by its id. */
  verdict: ({ id, verdict }: Verdict) => `- ${id}: ${verdictWords[verdict]}`,
  findingKind: ({ class: weight, silent, origin }: Finding) =>
    `- ${classWords[weight]}, ${silent ? 'silent where it bites' : 'shows where it bites'}, ${originWords[origin]}`,
  unproven: '- Proof: none, since it is marked unproven',

  // Where a call is refused, each a clause without a full stop, as those of mod/text/fields.ts are
  tooLong: (field: string, bytes: number, most: number) =>
    `"${field}" holds ${String(bytes)} bytes, and takes at most ${String(most)}`,
  /** `finding` names its place, as `findings[2]`. */
  noProof: (finding: string) =>
    `"${finding}.proof" is missing or blank; a finding without one is marked "unproven": true`,
  blank: (field: string) => `"${field}" is blank, and takes a text with something in it`,
  writersOwn: (field: string) => `"${field}" is a writer's alone; leave it out or give null`,
  /** `field` names the place of the id, as `requirements[2].id`. */
  notOnOrder: (field: string, id: string) => `"${field}" is ${id}, which your order does not name`,
  /** `verdict` names its place, as `requirements[2]`. */
  noReason: (verdict: string) => `"${verdict}.reason" is missing or blank; a verdict other than met gives its reason`,
  noVerdict: (ids: readonly string[]) =>
    `"requirements" gives no verdict for ${ids.length === 1 ? '' : 'each of '}${ids.join(', ')}, which your order names`,

  // Where Health names a stored report
  misnamed: (file: string) => `it holds the report that belongs in ${file}`,

  // The page of an agent that ended without the call
  unstructured: '## Its last text',
  noReport: 'It ended twice without calling report, so its last text stands here as it gave it.',
  notNamed: (id: string) => `- ${id}: not named`,
}
