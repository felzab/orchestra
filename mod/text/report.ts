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

export const verdictWords: Readonly<Record<Verdict['verdict'], string>> = {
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

/** What the agent reads of each field of the tool. */
const fields: Readonly<Record<keyof typeof reportFields, string>> = {
  status:
    'How the round ended: done; done-with-concerns, where something stands that the coordinator should weigh; or needs-answer, where you wait on a question.',
  summary: 'What you did and found, in words a reader who saw none of your work follows, in at most 1,500 bytes.',
  done: 'Each thing you did that no entry of requirements shows, with the evidence that it holds, such as a command and its exit code.',
  requirements: 'For each requirement id your order names, and for no other: its verdict and the evidence.',
  findings:
    'Each finding: its title; class, one of important, minor and optional; place, its path and symbol; harm; likelihood; repair, the smallest repair; and proof, a command or a quoted passage, or null with unproven true.',
  questions: 'What you need the coordinator or the person to answer.',
  notVerified: 'What you could not check, each with the command that would check it.',
  wrongInBrief: 'Each claim of your order that the files contradict.',
  besides: 'What you met beside your task and left as it was.',
  notTested: "A writer's alone, and a writer gives it: what its tests do not reach. Any other agent leaves it out.",
  riskiestLine:
    "A writer's alone, and a writer gives it: the line of its change it trusts least, as path and symbol. Any other agent leaves it out.",
  evidenceHolds:
    'For each requirement id of your order: whether its named evidence would fail if the change were taken away, with the reason.',
  verdicts:
    'For each finding your order names: confirmed, corrected, refuted or not-judged, with the command or the quoted passage that shows it.',
  reread: 'For each finding the message names: whether it is closed or still open, with the evidence.',
  checks: 'Each check of your item with its exit code, from its last run on your last commit.',
  unread: 'Each part your order asks you to read and you did not, with what is left of it.',
}

export const reportTexts = {
  // The tool
  fields,
  /** `page` is the path of the page beside the stored report. */
  stored: (round: number, page: string) =>
    `Your report of round ${String(round)} is filed, and its page stands at ${page}.`,
  /** Each fault a clause of `checkReport`. */
  notFiled: (faults: readonly string[]) =>
    `Nothing was filed: ${faults.join('; ')}. Call report again with each of these mended.`,
  notOurs: 'Orchestra keeps the reports of its own agents alone, and this agent is none of them.',
  noRecord: (name: string, work: string) =>
    `Orchestra holds no record of ${name} in the work ${work}, so it cannot tell the round of this report.`,

  // The page
  title: (name: string, round: number) => `# ${name} · round ${String(round)}`,
  /** `status` is `null` where the agent ended with no report filed. */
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
  findingTitle: (number: number) => `### ${String(number)}. `,
  place: '- Place: ',
  harm: '- Harm: ',
  likelihood: '- Likelihood: ',
  repair: '- Smallest repair: ',
  proof: '- Proof: ',
  where: ({ path, symbol }: Finding['place']) => `${path} :: ${symbol}`,
  /** One line for each requirement id, so that each can be found by its id. */
  verdict: ({ id, verdict }: Verdict) => `- ${id}: ${verdictWords[verdict]}`,
  findingClass: ({ class: weight }: Finding) => `- ${classWords[weight]}`,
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
  noVerdict: (ids: readonly string[]) =>
    `"requirements" gives no verdict for ${ids.length === 1 ? '' : 'each of '}${ids.join(', ')}, which your order names`,

  // The page of an agent that ended with no report filed
  unstructured: '## Its last text',
  noReport: 'It ended with no report filed, so its last text stands here as it gave it.',
}

/** The counts of a report's findings by class, as the coordinator reads them. */
export interface FindingCounts {
  readonly important: number
  readonly minor: number
  readonly optional: number
}

/**
 * What the coordinator receives at the end of an agent of orchestra's, in place of the agent's own closing text, and what
 * the program sends the agent itself. Each is written by the program: what the agent gave stands in it only as the
 * summary of a stored report.
 */
export const endTexts = {
  /** A report the agent filed by the tool. `page` is the path of its page. */
  reported: (
    name: string,
    {
      status,
      summary,
      counts,
      hasQuestions,
      page,
    }: {
      readonly status: GivenReport['status']
      readonly summary: string
      readonly counts: FindingCounts
      readonly hasQuestions: boolean
      readonly page: string
    },
  ) =>
    [
      `${name} has filed its report. Status: ${statusWords[status]}.`,
      `Summary: ${summary}`,
      `Findings: ${String(counts.important)} important, ${String(counts.minor)} minor, ${String(counts.optional)} optional.`,
      hasQuestions ? 'It asks questions, which the page lists.' : 'It asks no questions.',
      `The report's page stands at ${page}.`,
    ].join('\n'),
  /**
   * The text of an agent that ended with no report filed, filed as it stands: twice without the call, or once after a
   * call of it broke. One wording is true of both.
   */
  unstructured: (name: string, page: string) =>
    [
      `${name} has ended with no report filed, so its last text is filed as it stands, as an unstructured report. Status: unstructured.`,
      `The report's page stands at ${page}.`,
    ].join('\n'),
  /** An agent that ended with an error, of which the program keeps no word. */
  failed: (name: string) =>
    `${name} ended with an error and filed no report. Its tree and its record stay as they are.`,
  /** An agent that was stopped before it filed a report. */
  stopped: (name: string) => `${name} was stopped before it filed a report. Its tree and its record stay as they are.`,
  /** After `failed` and `stopped`, on the same line, where nothing holds a message to the agent. */
  continues: 'A message to it continues it.',
  /** An agent that ended without a report and was not sent back, since another conversation took the folder. */
  notSentBack: (name: string) =>
    `${name} has ended without filing its report, and it was not sent back, so it no longer runs.`,

  // What an end adds after `/orchestra:switch`
  /** Where nobody can tell whether it is the last end, after the file that could not be read. */
  notCounted:
    "The person waits to change the account: tell them that orchestra cannot tell whether one of its agents still works, and that Claude Code's list of background tasks shows it.",
  /**
   * The last end after `/orchestra:switch`, whoever stopped the agent: what the coordinator does, and what it tells the
   * person, whom the program notifies itself. `steps` are the registry's.
   */
  lastEnded: (steps: string) =>
    [
      "That was the last of orchestra's agents at work, and the person waits to change the Claude account.",
      'Take in what needs no new agent, start nothing else, and ask the person nothing.',
      'Then tell the person these words, as they stand, in your reply:',
      endTexts.canChangeNow,
      steps,
    ].join('\n'),
  /** What the person is told at the last end after `/orchestra:switch`, by the reply and by a notification. */
  canChangeNow: 'The last agent has ended, so you can change the account now.',
  /** The reason of `{ consumed }`, which a call that waited for the agent answers. */
  sentBack: (name: string) =>
    `${name} is still at work: it was sent back to file its report, which follows as a notice.`,
  /** The refusal of the send-back to an agent that waits for its own background work, which has not ended. */
  waitsForItsWork: (name: string) =>
    `${name} waits for work of its own and has not ended, so it is not sent back: its end comes once that work is done.`,
  /** What the agent itself is sent where it ended without the call. */
  callReport:
    'Your turn ended without a call of the tool report. Call report now, once, with the result of this round.',
  /**
   * The line that names every dispatch that waits for a free place, the one that has waited longest first, each with the
   * id of its ledger entry.
   */
  slotFree: (waiting: readonly { readonly agent: string; readonly id: string }[]) => {
    const [first] = waiting
    const named = waiting.map(({ agent, id }) => `${agent} (${id})`).join(', ')
    const these = waiting.length === 1 ? 'Waits' : 'Wait, the longest first,'
    return `${these} for a free place: ${named}. An agent has ended, so the dispatch of ${first?.agent ?? ''} may go out now: make the Agent call that brief gave for it again.`
  },
}

/** The steps of the end of an agent, as a fault names the one that broke. */
export const endSteps = {
  findAgent: 'read which work the agent belongs to',
  readRecord: "read the agent's record",
  readReport: "read the agent's report",
  writeRecord: "write the agent's record",
  writeReport: 'write the unstructured report',
  writePage: "write the unstructured report's page",
  writeLog: 'write the line of the log',
  nameWaiting: 'name the dispatch that waits',
  countRunning: 'count the agents that still work',
  endClaims: "end the agent's claims on paths",
  nameChanges: 'name what changed while the agents worked',
}

/** The names of the steps of the tool, as the answer gives them where one breaks. */
export const reportSteps = {
  findAgent: 'read which work the agent belongs to',
  readRecord: "read the agent's record",
  readOrder: 'read the order of the agent',
  maskTexts: 'take secrets out of the report',
  writeReport: 'write the report',
  writePage: "write the report's page",
}
