/** What `judge` answers, and the words of the ledger's entries it opens. */
import type { GivenReport } from '../core/records.ts'
import { verdictWords } from './report.ts'

type Verdict = GivenReport['requirements'][number]['verdict']

const unchanged = 'Nothing was judged.'

const idsOf = (ids: readonly string[]): string => ids.join(', ')

/** How many things a report names that its agent could not check, and where it stands. */
interface Untried {
  readonly count: number
  readonly page: string
}

/** The handback goes by the accepted reports alone. */
const untriedAt = (rounds: readonly Untried[], isAccepted: boolean): string =>
  `${String(rounds.reduce((sum, { count }) => sum + count, 0))}. They stand at ${idsOf(rounds.map(({ page }) => page))}` +
  `${isAccepted ? ', which the handback names to the person' : ''}.`

export const judgeTexts = {
  summary: 'Judges the report of an agent and enters in the ledger what it leaves open',
  // The fields
  agent: 'The agent whose last report is judged, by its name.',
  verdict: 'Give sent-back where the agent has to work on it again.',
  reason: 'Why, in one sentence. A report that is sent back needs it.',
  /** A clause, as the dispatch takes it. */
  needsReason: '"reason" is missing, and a report that is sent back needs one',

  // Why nothing is judged
  noSession: `No session of a work is open in this conversation. ${unchanged} Call "begin": it goes on with a session that is open, or says how the operation "open" begins one.`,
  noAgent: `No agent of this name has started in this work. ${unchanged} Give the name as the agent's order has it.`,
  otherSession: (name: string, session: string): string =>
    `${name} belongs to the session "${session}", which has ended. ${unchanged} Read its report in the reports folder of the work, and enter what is still open with "settle".`,
  runs: (name: string): string => `${name} still runs. ${unchanged} Make the same call once it has ended.`,
  noReport: (name: string, round: number): string =>
    `No report of ${name} is filed for its round ${String(round)}. ${unchanged}`,

  // The entries
  /** The person reads it, to whom an id alone says nothing. `statement` is `null` where the plan could not be read. */
  unmetEntry: (id: string, statement: string | null): string =>
    statement === null ? `Not yet met as planned: ${id}` : `Not yet met as planned: ${statement} (${id})`,
  unmetProof: (verdict: Verdict, evidence: string): string => `The agent calls it ${verdictWords[verdict]}: ${evidence}`,
  finding: (title: string, place: string): string => `${title} (${place})`,
  /** Before the text of what a later round names again. */
  openAgain: (id: string): string => `Open again, since a later report names it although ${id} was closed: `,

  // The answer
  judged: (name: string, round: number, isAccepted: boolean): string =>
    `The report of ${name}, round ${String(round)}, is ${isAccepted ? 'accepted' : 'sent back'}.`,
  unmet: (unmet: readonly { readonly id: string; readonly verdict: Verdict; readonly entry: string }[]): string =>
    `Requirements not met: ${unmet.map(({ id, verdict, entry }) => `${id} (${verdictWords[verdict]}, ${entry})`).join(', ')}.`,
  /** For a report filed as text. */
  unanswered: (ids: readonly string[], page: string): string =>
    `The agent filed no report, so only its last text was kept. ${ids.length === 0 ? '' : `It does not say whether these requirements are met: ${idsOf(ids)}. `}The text stands at ${page}.`,
  wrong: 'Wrong in the order, to put right in the item before anything more is ordered on it:',
  moreWrong: (count: number, page: string): string =>
    `Claims of the order that were wrong and are not named here: ${String(count)}. They stand at ${page}.`,
  fix: 'Findings to fix in this session:',
  /** In a work that only reviews something, for all three classes. */
  result: 'Findings, which are the result of this review. Nothing is fixed before the person says so:',
  fixOrTurnDown: 'Optional findings, to fix in this session or to turn down:',
  /** `left` holds each class with those of it that are left out, by the number `settle` takes. */
  leftOut: (
    left: readonly (readonly [weight: string, ids: readonly string[]])[],
    places: { readonly page: string; readonly ledger: string },
  ): string => {
    const classes = left.filter(([, ids]) => ids.length > 0).map(([weight, ids]) => `${idsOf(ids)} (${weight})`)
    return (
      `Findings not named here, those of each class in the order of the report: ${classes.join(', ')}. ` +
      `They stand at ${places.page}, and by these numbers in ${places.ledger}.`
    )
  },
  settled: (ids: readonly string[]): string => `Findings that were settled before: ${idsOf(ids)}.`,
  besides: (ids: readonly string[]): string => `Met beside its task and entered in the ledger: ${idsOf(ids)}.`,
  /** What an earlier round left whose report was not judged before the agent went on. */
  earlier: (ids: readonly string[]): string =>
    `From an earlier round of this agent whose report was not judged, and entered in the ledger: ${idsOf(ids)}.`,
  /** What the agent that read a fix says of the findings, a line for each list that is not empty. */
  reread: ({
    close,
    left,
    again,
    gone,
    settled,
  }: {
    readonly close: readonly { readonly id: string }[]
    readonly left: readonly string[]
    readonly again: readonly { readonly of: string; readonly id: string }[]
    readonly gone: readonly string[]
    readonly settled: readonly string[]
  }): readonly string[] => {
    const lines = [
      ['The agent that read the fix says that these are mended, so they are closed as fixed', close.map(({ id }) => id)],
      [
        'The agent that read the fix says that these are not mended, so they stay open. Give each that is still to be mended, and has no item, to one with `settle`',
        left,
      ],
      [
        'The agent that read the fix says that these are not mended. They had been closed as fixed, so each is open again under a new number. Give each to an item with `settle`',
        again.map(({ of, id }) => `${id} for ${of}`),
      ],
      ['The agent that read the fix says that these are mended, and they had been closed before', gone],
      [
        'The agent that read the fix says that these are not mended. Nothing changes for them: each was given to an item after that, or ended in another way, such as by the person\'s word, or stands under a later number, whose text begins with "Open again"',
        settled,
      ],
    ] as const
    return lines.flatMap(([says, ids]) => (ids.length === 0 ? [] : [`${says}: ${idsOf(ids)}.`]))
  },
  unmended: (ids: readonly string[]): string =>
    `The fix these were read in was given up or taken back, so they stay open: ${idsOf(ids)}.`,
  asks: (ids: readonly string[]): string =>
    `Questions of the agent, entered in the ledger: ${idsOf(ids)}. Put one that only the person can answer to them with the ask tool, and then close it as ruled with \`settle\`. Answer any other with a message to the agent, or close it with \`settle\` where it is settled.`,
  untried: (rounds: readonly Untried[], isAccepted: boolean): string =>
    `Things the agent could not check: ${untriedAt(rounds, isAccepted)}`,
  /** Of the rounds before it that nobody judged, what the last one does not name. */
  untriedBefore: (rounds: readonly Untried[], isAccepted: boolean): string =>
    `Things it could not check in an earlier round, and may have checked since: ${untriedAt(rounds, isAccepted)}`,
  compacted: (name: string): string =>
    `${name} ran on Sonnet and its conversation was compacted, so it has mostly not read its rules again. Look at its work more closely.`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const judgeSteps = {
  readReport: "read the agent's report",
  readLedger: 'read the ledger',
  enter: 'enter in the ledger what the report leaves open',
  close: 'close in the ledger what is settled',
  record: 'write the judgement into the log',
}
