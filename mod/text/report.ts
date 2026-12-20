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
  item: (text: string) => `- ${text}`,
  /** An item of a list within an item, which belongs to it. */
  below: (label: string, text: string) => `  - ${label}: ${text}`,
  evidence: 'Evidence',
  reason: 'Reason',
  /** One line for each requirement id, so that each can be found by its id. */
  verdict: ({ id, verdict }: Verdict) => `- ${id}: ${verdictWords[verdict]}`,
  findingTitle: (number: number, title: string) => `### ${String(number)}. ${title}`,
  findingKind: ({ class: weight, silent, origin }: Finding) =>
    `- ${classWords[weight]}, ${silent ? 'silent where it bites' : 'shows where it bites'}, ${originWords[origin]}`,
  place: ({ path, symbol }: Finding['place']) => `- Place: ${path} :: ${symbol}`,
  harm: (harm: string) => `- Harm: ${harm}`,
  likelihood: (likelihood: string) => `- Likelihood: ${likelihood}`,
  checklist: (item: string) => `- Found by the checklist item: ${item}`,
  repair: (repair: string) => `- Smallest repair: ${repair}`,
  proof: (proof: string) => `- Proof: ${proof}`,
  unproven: '- Proof: none, since it is marked unproven',

  // Where a call is refused, each a clause without a full stop, as those of mod/text/fields.ts are
  tooLong: (field: string, bytes: number, most: number) =>
    `"${field}" holds ${String(bytes)} bytes, and takes at most ${String(most)}`,
  /** `finding` names its place, as `findings[2]`. */
  noProof: (finding: string) => `"${finding}.proof" is missing; a finding without one is marked "unproven": true`,

  // The page of an agent that ended without the call
  unstructured: '## Its last text',
  noReport: 'It ended twice without calling report, so its last text stands here as it gave it.',
  notNamed: (id: string) => `- ${id}: not named`,
}
