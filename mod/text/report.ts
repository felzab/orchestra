/**
 * What a person reads on the page of a report, `reports/<NAME>.<round>.md`, and what an agent reads of the tool `report`:
 * its fields, its answer and where a call is refused.
 */
import type { GivenReport, reportFields } from '../core/records.ts'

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

/** What the agent reads of each field of the tool. */
const fields: Readonly<Record<keyof typeof reportFields, string>> = {
  status:
    'How the round ended: done; done-with-concerns, where something stands that the coordinator should weigh; or needs-answer, where you wait on a question.',
  summary: 'What you did and found, in words a reader who saw none of your work follows, in at most 1,500 bytes.',
  done: 'Each thing you did, with the evidence that it holds, such as a command and its exit code.',
  requirements:
    'For each requirement id your order names, and for no other: its verdict, the evidence, and for every verdict but met the reason, which is null where it was met.',
  findings:
    'Each finding: its title; class, one of important, minor and optional; silent, true where nothing fails or shows where it bites; origin, this-change where this change brought it in and earlier where it stood before; place, its path and symbol; harm; likelihood; checklist, the checklist item that found it, or null; repair, the smallest repair; and proof, a command or a quoted passage, or null with unproven true.',
  questions: 'What you need the coordinator or the person to answer.',
  notVerified: 'What you could not check, each with the command that would check it.',
  wrongInBrief: 'Each claim of your order that the files contradict.',
  besides: 'What you met beside your task and left as it was.',
  notTested: "A writer's alone, and a writer gives it: what its tests do not reach. Any other agent leaves it out.",
  riskiestLine:
    "A writer's alone, and a writer gives it: the line of its change it trusts least, as path and symbol. Any other agent leaves it out.",
}

export const reportTexts = {
  // The tool
  fields,
  /** `page` is the path of the page beside the stored report. */
  stored: (round: number, page: string) =>
    `Your report of round ${String(round)} is filed, and its page stands at ${page}. A further call in this round replaces both.`,
  /** Each fault a clause of `checkReport`. */
  notFiled: (faults: readonly string[]) =>
    `Nothing was filed: ${faults.join('; ')}. Call report again with each of these mended.`,
  notOurs: 'Orchestra keeps the reports of its own agents alone, and this agent is none of them.',
  noRecord: (name: string, work: string) =>
    `Orchestra holds no record of ${name} in the work ${work}, so it cannot tell the round of this report.`,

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
  /** A report is found by its file's name, so the file is moved, and its agent and round inside stay as they are. */
  misnamed: (file: string) =>
    `it holds the report that belongs in ${file}: rename the file so, and change nothing in it`,

  // The page of an agent that ended without the call
  unstructured: '## Its last text',
  noReport: 'It ended twice without calling report, so its last text stands here as it gave it.',
  notNamed: (id: string) => `- ${id}: not named`,
}

/** The names of the steps of the tool, as the answer gives them where one breaks. */
export const reportSteps = {
  findAgent: 'read which work the agent belongs to',
  readRecord: "read the agent's record",
  readPlan: 'read the plan',
  maskTexts: 'take secrets out of the report',
  writeReport: 'write the report',
  writePage: "write the report's page",
}
