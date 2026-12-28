/** What `judge` answers, and the words of the ledger's entries it opens. */
import { asOneLine } from '../core/one-line.ts'
import type { GivenReport } from '../core/records.ts'
import { verdictWords } from './report.ts'
import { answerAgent } from './settle.ts'
import { listed } from './stop.ts'

type Verdict = GivenReport['requirements'][number]['verdict']

const unchanged = 'Nothing was judged.'

const idsOf = (ids: readonly string[]): string => ids.join(', ')

/** How many things a report names that its agent could not check, and where it stands. */
interface Untried {
  readonly count: number
  readonly page: string
}

/** A finding that the fix did not mend, with what shows that. */
interface NotMended {
  readonly id: string
  readonly evidence: string
}

/** The handback goes by the accepted reports alone. */
const untriedAt = (rounds: readonly Untried[], isAccepted: boolean): string =>
  `${String(rounds.reduce((sum, { count }) => sum + count, 0))}. They stand at ${idsOf(rounds.map(({ page }) => page))}` +
  `${isAccepted ? ', which the handback names to the person' : ''}.`

export const judgeTexts = {
  summary:
    'Judges the report of an agent, enters in the ledger what it leaves open, and names each with all it takes to decide, so that its page need not be opened. The proof of a small finding that is not to be mended now stands on the page alone',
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
  /** For one whose turn is over, which Claude Code counts as at work for as long as a command of its own runs. */
  waits: (name: string): string =>
    `${name} has ended its turn, and a command it started still runs. ${unchanged} Where that command ends by itself, make the same call then. ` +
    'One that never ends, such as a server, holds it for good: send it a message to stop the command, or stop the agent with ' +
    "Claude Code's TaskStop, and make the same call again.",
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
  /** A line for each stands behind it, as behind each of the lists below. */
  unmet: 'Requirements not met:',
  /** Those of which nobody saw whether they hold, of which the ledger holds none. */
  unseen:
    'Requirements that nobody could see here. That is no fault: it holds back no landing and needs no repair. Look yourself or have somebody ' +
    'look who can, and enter what shows it with `prove` once its item has landed. What only the person can see you ask them about before the end, which names each ' +
    'that is still unproven:',
  /** The same of those that were not met before, each with its entry, which nothing has closed since. */
  unseenSince:
    'Requirements that nobody could see here, and that were not met before. Each has its entry, which stays open and holds the landing back, ' +
    'since nothing shows that the fault is gone. Look yourself or have somebody look who can, and close the entry with `settle` as ' +
    '`fixed` with the Git commit, or ask the person whether it may stay:',
  unmetItem: ({ id, verdict, evidence }: GivenReport['requirements'][number], entry: string): string =>
    `- ${entry}: ${id}, ${verdictWords[verdict]}: ${asOneLine(evidence)}`,
  item: (id: string, text: string): string => `- ${id}: ${asOneLine(text)}`,
  /** For a report filed as text. */
  unanswered: (ids: readonly string[], page: string): string =>
    `The agent filed no report, so only its last text was kept. ${ids.length === 0 ? '' : `It does not say whether these requirements are met: ${idsOf(ids)}. `}The text stands at ${page}.`,
  wrong: 'Wrong in the order, to put right in the item before anything more is ordered on it:',
  fix: 'Findings to fix in this session:',
  /** Behind the first repair of a part, also while something that matters is open on it. */
  later: 'Small findings, which wait for the one repair of all that is small, before the end. What is optional you may also turn down, or ask the person about where it would add something:',
  /** In a work that only reviews something, for all three classes. */
  result: 'Findings, which are the result of this review. Nothing is fixed before the person says so:',
  fixOrTurnDown: 'Optional findings, to fix in this session, to turn down, or to ask the person about where one would add something:',
  /** `class` is the one a finding that the person lets stay has now, where this report gave it another. */
  settled: (findings: readonly { readonly id: string; readonly class?: string | undefined }[]): string =>
    `Findings that were settled before, or that the person lets stay as they are: ${idsOf(findings.map((one) => (one.class === undefined ? one.id : `${one.id} (now rated ${one.class})`)))}.`,
  besides: 'Met beside its task and entered in the ledger:',
  /** What an earlier round left whose report was not judged before the agent went on. */
  earlier: 'From an earlier round of this agent whose report was not judged, and entered in the ledger:',
  /** The page of each report that a finding to be mended stands in, which whoever is to mend it is sent. */
  named: (pages: readonly string[]): string =>
    `A message or an order that has these findings mended names their report: ${idsOf(pages)}.`,
  /** What the agent that read a fix says of the findings, a list for each that is not empty. Behind one that is not mended stands what shows it. */
  reread: ({
    close,
    left,
    again,
    gone,
    settled,
    waiting = [],
  }: {
    readonly close: readonly { readonly id: string }[]
    readonly left: readonly NotMended[]
    readonly again: readonly (NotMended & { readonly of: string })[]
    readonly gone: readonly string[]
    readonly settled: readonly NotMended[]
    /** Those of them that are small and wait for the repair before the end. */
    readonly waiting?: readonly string[]
  }): readonly string[] => {
    const says = 'The agent that read the fix says that these are'
    const named = (words: string, ids: readonly string[]): readonly string[] =>
      ids.length === 0 ? [] : [`${says} ${words}: ${idsOf(ids)}.`]
    const shown = (words: string, findings: readonly NotMended[]): readonly string[] =>
      findings.length === 0 ? [] : [`${says} not mended${words}:`, ...findings.map(({ id, evidence }) => judgeTexts.item(id, evidence))]
    const giveEach = (words: string, findings: readonly { readonly id: string }[]): string =>
      findings.every(({ id }) => waiting.includes(id)) ? '' : words
    return [
      ...named('mended, so they are closed as fixed', close.map(({ id }) => id)),
      ...shown(`, so they stay open${giveEach('. Give each that is still to be mended, and has no item, to one with `settle`', left)}`, left),
      ...shown(
        `. They had been closed as fixed, so each is open again under a new number${giveEach('. Give each to an item with `settle`', again)}`,
        again.map(({ of, id, evidence }) => ({ id: `${id} for ${of}`, evidence })),
      ),
      ...named('mended, and they had been closed before', gone),
      ...shown(
        '. Nothing changes for them: each was given to an item after that, or stays as it is or ended by the person\'s word, or ended in another way, or stands under a later number, whose text begins with "Open again"',
        settled,
      ),
    ]
  },
  /** For the job check-finding. */
  verdicts: 'What it says of the findings it was to check:',
  /** Those verdicts of the report that count for nothing. */
  past: (ids: readonly string[]): string => `A newer verdict or a later class counts for these: ${idsOf(ids)}.`,
  /** Each finding that got another class by this judgement, or that the answer lists under another. */
  rated: (findings: readonly { readonly id: string; readonly class?: string | undefined }[]): string =>
    `The ledger holds these classes now, by the checks that count or as you weighed them: ${idsOf(findings.map((one) => `${one.id} is ${one.class ?? 'without one'}`))}.`,
  unmended: (ids: readonly string[]): string =>
    `The fix these were read in was given up or taken back, so they stay open: ${idsOf(ids)}.`,
  asks:
    `Questions of the agent, entered in the ledger. ${answerAgent}:`,
  untried: (rounds: readonly Untried[], isAccepted: boolean): string =>
    `Things the agent could not check: ${untriedAt(rounds, isAccepted)}`,
  /** Of the rounds before it that nobody judged, what the last one does not name. */
  untriedBefore: (rounds: readonly Untried[], isAccepted: boolean): string =>
    `Things it could not check in an earlier round, and may have checked since: ${untriedAt(rounds, isAccepted)}`,
  compacted: (name: string): string =>
    `${name} ran on Sonnet and its conversation was compacted, so it has mostly not read its rules again. Look at its work more closely.`,
  /** The other reports that nobody judged yet, of agents that came back together. */
  judgeToo: (reports: readonly { readonly name: string; readonly round: number }[]): string =>
    `Not judged yet: ${listed(reports.map(({ name, round }) => `the report of ${name}, round ${String(round)}`))}. Judge ${reports.length === 1 ? 'it' : 'each'} in this turn, before you write the person anything.`,
  /** In place of how many parts are done, once all of the session are and the end is still to come. `hasLater` is whether more sessions are planned. */
  allBuilt: (left: 'repairs' | 'check' | 'check to come', hasLater: boolean): string =>
    `All${hasLater ? ' of this session' : ''} is built and ` +
    `${{ repairs: 'the last repairs still run', check: 'the last check still runs', 'check to come': 'the last check is still to come' }[left]}.`,
  /**
   * `parts` is a sentence, `waits` what waits for the person, a text each, and `end` the end last told, or `null`. `isGuess`
   * is of an end behind which no part stands any more.
   */
  wholeReply: (parts: string, waits: readonly string[], end: string | null, isGuess: boolean): string => {
    const told = end === null ? [] : [`${isGuess ? 'my guess for the end' : 'the end'} is ${end}`]
    const line = [parts.slice(0, -1), ...(waits.length === 0 ? ['nothing waits on you'] : []), ...told]
    return [
      'More is due only where this turn merged a part, judged another report with an important finding or a question, or answers the person, or where another answer in this turn has you tell them something. ' +
        'Otherwise this is your whole reply to them, in their language, with nothing before or after it:',
      `${line.join(', ')}.`,
      ...waits,
    ].join('\n')
  },
}

/** The names of the steps, as the answer gives them where one breaks. */
export const judgeSteps = {
  readReport: "read the agent's report",
  readLedger: 'read the ledger',
  enter: 'enter in the ledger what the report leaves open',
  lookAhead: 'see what is left on the part before it lands',
  sayNext: 'see what is to be done before a word to the person',
  close: 'close in the ledger what is settled',
  record: 'write the judgement into the log',
}
