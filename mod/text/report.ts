/**
 * What a person reads on the page of a report, `reports/<NAME>.<round>.md`, and what an agent reads of the tool `report`:
 * its fields, its answer and where a call is refused.
 */
import type { GivenReport, reportFields } from '../core/records.ts'

type Answer<K extends 'evidenceHolds' | 'verdicts' | 'reread'> = NonNullable<GivenReport[K]>[number]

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
  'not-seen': 'not seen',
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
  done: 'Each thing you did that no other field shows, with the evidence that it holds, such as a command and its exit code.',
  requirements:
    'For each requirement id that stands in your order under the heading "Requirements", and for no other: its verdict and the evidence. Give met only where the change, a run or a look shows you that it holds. Where nothing you can open or run here shows whether it does, give not-seen, and as the evidence what would show it. Give met-in-part only for what is missing in the work itself: where all of it is built, and only a step was not run, is not allowed here or is left to a later reader, that is not-seen too. A line you only hold as text gets none: what you find wrong in it goes in findings, and on the job check-finding in besides. Where you read a fix, only the ids it changes something for, and each that its message names. Where neither names any, an empty list.',
  findings:
    'Each finding: its title; class, one of important, minor and optional; place, its path and symbol; harm; likelihood; repair, the smallest repair; and proof, a command or a quoted passage, or null with unproven true.',
  questions: 'What you need the coordinator or the person to answer.',
  notVerified: 'What you could not check, each with the command that would check it.',
  wrongInBrief: 'Each claim of your order that the files contradict.',
  besides: 'What you met beside your task and left as it was. What you did yourself, such as ending a program you had started, goes in done.',
  notTested: "A writer's alone, and a writer gives it: what its tests do not reach. Any other agent leaves it out.",
  riskiestLine:
    "A writer's alone, and a writer gives it: the line of its change it trusts least, as path and symbol, or in words that it changed nothing. Any other agent leaves it out.",
  evidenceHolds:
    'Given by a reader whose order names the stage slice and has the heading "Requirements": for each requirement id under it, whether its named evidence would fail if the change were taken away, with the reason. Where it reads a fix, only for an id whose evidence the fix changed. A reader at any stage gives it for each requirement that the message on a fix names. Any other agent leaves it out.',
  verdicts:
    'Given on the job check-finding alone: for each finding your order names, its ledger id, such as L-7 or shop-L-7, and confirmed, corrected, refuted or not-judged, with the command or the quoted passage that shows it; where the verdict corrects its class or the finding names none, also class, the one it should have. Any other agent leaves it out.',
  reread:
    'Given alone where a message asked you to read a fix, by a page `fix-<n>.md` or, where your order names a stage and no commit, in its own words: for each ledger id the message names, closed or open, with the evidence. Give closed only where the change, a run or a look shows you that the fault is gone. Where nothing you can open or run here shows it, give open and begin the evidence with "Not seen:", with what would show it. Any other agent leaves it out, one on the job read-plan too, which says under done what is mended.',
  checks:
    "A writer's alone, and a writer gives it: each check your item names, which are the proofs of its requirements that are a test or a command, with the exit code of its last run on your last commit, also where you changed nothing or stop on a question. Any other agent leaves it out.",
  unread:
    "A reader's alone, whose order names the stage whole or final, and it gives it, but not where it reads a fix: each thing the order asks it to read and it did not, such as a step, a file, a sentence or a ruling, with what is left of it. What you know only from a name, a title or another's report is unread. Read what is left yourself while you have room: this field is for what you could not read. A report of an earlier reader is there to look things up in, and is never unread. Name an item by its id alone, such as S7, and give no verdict on its requirements. An empty list says that you read all of it. Any other agent leaves it out.",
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
  /** Each is `null` where the report has none. */
  read: (stage: string | null, commit: string | null) =>
    `What it read: the work${commit === null ? '' : ` as the Git commit ${commit} holds it`}${stage === null ? '' : `, at the stage "${stage}" of the review`}.`,
  evidenceHolds: '## Whether each proof really shows the change',
  holds: ({ id, holds }: Answer<'evidenceHolds'>) =>
    holds
      ? `- ${id}: yes, its proof would fail if the change were taken away, as it should`
      : `- ${id}: no, its proof would pass though all or a part of the change were taken away`,
  why: '  - Reason: ',
  verdicts: '## Findings it checked',
  judged: ({ entry, verdict, class: weight }: Answer<'verdicts'>) =>
    `- ${entry}: ${verdict === 'not-judged' ? 'not judged' : verdict}${weight === undefined ? '' : `, of class ${weight}`}`,
  reread: '## Findings after the fix',
  reads: ({ entry, state }: Answer<'reread'>) => `- ${entry}: ${state === 'closed' ? 'closed' : 'still open'}`,
  checks: '## Checks',
  exitCode: (code: number) => `  - Exit code: ${String(code)}`,
  unread: '## Not read',
  left: '  - What is left: ',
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
  /** What the agent wrote as the proof of a finding it marked so. */
  instead: '- What it wrote in place of a proof: ',

  // Where a call is refused, each a clause without a full stop, as those of mod/text/fields.ts are
  tooLong: (field: string, bytes: number, most: number) =>
    `"${field}" holds ${String(bytes)} bytes, and takes at most ${String(most)}`,
  /** `finding` names its place, as `findings[2]`. */
  noProof: (finding: string) =>
    `"${finding}.proof" is missing or blank; a finding without one is marked "unproven": true`,
  blank: (field: string) => `"${field}" is blank, and takes a text with something in it`,
  notAsked: (field: string) => `"${field}" is not asked of you in this round; leave it out or give null`,
  /** `field` names the place of the id, as `requirements[2].id`. */
  notNamed: (field: string, id: string) =>
    `"${field}" is ${id}, which your ${field.startsWith('reread') ? 'message' : 'order'} does not name`,
  /** `ids` stand in the order for the agent to know, and another one answers them. */
  onlyHeld: (field: string, ids: readonly string[]) =>
    `"${field}" answers ${ids.join(', ')}, which your order only lets you hold as text; leave ${ids.length === 1 ? 'it' : 'them'} out there. What you found wrong goes where the page of your job says`,
  noAnswer: (field: string, ids: readonly string[]) =>
    `"${field}" gives no answer for ${ids.length === 1 ? '' : 'each of '}${ids.join(', ')}, which your ${field === 'reread' ? 'message' : 'order or message'} names`,
  twice: (field: string, id: string) => `"${field}" is ${id}, which the same list answers already; answer it once`,
  noVerdicts:
    '"verdicts" is empty; give one for each finding your order names, and not-judged where you could not tell',
  noChecks: (ids: readonly string[]) =>
    `"checks" is empty, and the proof of ${ids.join(', ')} is a test or a command; name each such check with the exit code of its last run`,

  // The page of an agent that ended with no report filed. Whoever checks a work without a plan is asked for none, so nothing
  // here calls that a lack.
  unstructured: '## Its answer',
  noReport: 'It answered in its own words and not in the parts of a report. They stand here as it gave them.',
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
  /** A report the agent filed by the tool. `judge` gives what stands on its page, so none is named here. */
  reported: (
    name: string,
    {
      status,
      summary,
      counts,
      hasQuestions,
    }: {
      readonly status: GivenReport['status']
      readonly summary: string
      readonly counts: FindingCounts
      readonly hasQuestions: boolean
    },
  ) =>
    [
      `${name} has filed its report. Status: ${statusWords[status]}.`,
      `Summary: ${summary}`,
      `Findings: ${String(counts.important)} important, ${String(counts.minor)} minor, ${String(counts.optional)} optional.`,
      hasQuestions ? 'It asks questions, which `judge` gives.' : 'It asks no questions.',
    ].join('\n'),
  /**
   * The text of an agent that ended with no report filed, filed as it stands: twice without the call, or once after a
   * call of it broke. One wording is true of both.
   */
  /** The answer of whoever checked a work without a plan, whole. */
  answered: (name: string, text: string, page: string): string => `${name} answers, and \`${page}\` keeps it:\n\n${text.trim()}`,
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

  // What an end adds after `/orchestra:stop finish`
  /** Where nobody can tell whether it is the last end, after the file that could not be read. */
  notCounted:
    "The person waits to change the account: tell them that orchestra cannot tell whether one of its agents still works, and that Claude Code's list of background tasks shows it.",
  /**
   * The last end after `/orchestra:stop finish`, whoever stopped the agent: what the coordinator does, and what it tells the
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
  /** What the person is told at the last end after `/orchestra:stop finish`, by the reply and by a notification. */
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
  readFix: 'read which fix the agent was asked to read',
  maskTexts: 'take secrets out of the report',
  writeReport: 'write the report',
  writePage: "write the report's page",
}
