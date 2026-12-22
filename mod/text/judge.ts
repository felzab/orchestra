/** What `judge` answers, and the words of the ledger's entries it opens. */
import type { GivenReport } from '../core/records.ts'
import type { FindingCounts } from './report.ts'

type Verdict = GivenReport['requirements'][number]['verdict']

const unchanged = 'Nothing was judged.'

const answerWords: Readonly<Record<Verdict, string>> = {
  met: 'met',
  'met-in-part': 'met in part',
  'not-met': 'not met',
  'built-differently': 'built differently',
}

const idsOf = (ids: readonly string[]): string => ids.join(', ')

export const judgeTexts = {
  summary: 'Judges the report of an agent and enters in the ledger what it leaves open',
  // The fields
  agent: 'The agent whose last report is judged, by its name.',
  verdict: 'accepted, or sent-back where the agent has to work on it again.',
  reason: 'Why, in one sentence. A report that is sent back needs it.',
  /** A clause, as the dispatch takes it. */
  needsReason: '"reason" is missing, and a report that is sent back needs one',

  // Why nothing is judged
  noSession: `No session of a work is open in this conversation. ${unchanged} Call "begin": it goes on with a session that is open, or says how the operation "open" begins one.`,
  noAgent: `No agent of this name has started in this work. ${unchanged} Give the name as the agent's order has it.`,
  otherSession: (name: string, session: string): string =>
    `${name} belongs to the session "${session}", which has ended. ${unchanged}`,
  runs: (name: string): string => `${name} still runs. ${unchanged} Make the same call once it has ended.`,
  noReport: (name: string, round: number): string =>
    `No report of ${name} is filed for its round ${String(round)}. ${unchanged}`,

  // The entries
  /** One text for an id whatever its answer, by which a later round finds the entry again. */
  unmetEntry: (id: string): string => `${id} is not met as its line in the plan says.`,
  unmetProof: (verdict: Verdict, evidence: string): string => `The agent calls it ${answerWords[verdict]}: ${evidence}`,
  finding: (title: string, place: string): string => `${title} (${place})`,
  /** Before the text of what a later round names again. */
  openAgain: (id: string): string => `Open again, since a later report names it although ${id} was closed as fixed: `,

  // The answer
  judged: (name: string, round: number, isAccepted: boolean): string =>
    `The report of ${name}, round ${String(round)}, is ${isAccepted ? 'accepted' : 'sent back'}.`,
  unmet: (unmet: readonly { readonly id: string; readonly verdict: Verdict; readonly entry: string }[]): string =>
    `Requirements not met: ${unmet.map(({ id, verdict, entry }) => `${id} (${answerWords[verdict]}, ${entry})`).join(', ')}.`,
  /** For a report filed as text. */
  unanswered: (ids: readonly string[], page: string): string =>
    `It is a text that answers no requirement${ids.length === 0 ? '' : `, so these count as not answered: ${idsOf(ids)}`}. It stands at ${page}.`,
  wrong: 'Wrong in the order, to put right in the item before anything more is ordered on it:',
  moreWrong: (count: number, page: string): string =>
    `Claims of the order that were wrong and are not named here: ${String(count)}. They stand at ${page}.`,
  fix: 'Findings to fix in this session:',
  fixOrTurnDown: 'Optional findings, to fix in this session or to turn down:',
  leftOut: ({ important, minor, optional }: FindingCounts, ledger: string): string =>
    `Findings not named here: ${String(important)} important, ${String(minor)} minor, ${String(optional)} optional. They stand in ${ledger}.`,
  settled: (ids: readonly string[]): string => `Findings that were settled before: ${idsOf(ids)}.`,
  besides: (ids: readonly string[]): string => `Met beside its task and entered in the ledger: ${idsOf(ids)}.`,
  landing: (name: string, item: string | null): string =>
    `Ready to land: the work of ${name}${item === null ? '' : ` on ${item}`}.`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const judgeSteps = {
  readReport: "read the agent's report",
  readLedger: 'read the ledger',
  enter: 'enter in the ledger what the report leaves open',
  record: 'write the judgement into the log',
}
