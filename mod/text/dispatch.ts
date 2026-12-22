// What the dispatch writes into an agent's prompt. Each part stands in a document of its own, in the form of Anthropic's
// "Prompting best practices", section "Long context prompting":
// https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices
export const dispatchTexts = {
  documentsHead: '<documents>\n',
  documentsFoot: '</documents>\n',
  documentHead: (index: number, source: string): string =>
    `<document index="${String(index)}">\n<source>${source}</source>\n<document_content>\n`,
  documentFoot: '</document_content>\n</document>\n',
  /** The source of the goal additions, which names them as the project's own and not orchestra's. */
  goalAdditionsSource: (path: string): string => `${path}, this project's own goals`,
  /**
   * The prompt's last line. It names the order as the definitions' own body does, "your order", so that the summary of a
   * compaction keeps the path by which the agent reads its order again.
   */
  orderLine: (path: string): string => `Your order is the file \`${path}\`.`,
}

/**
 * Why the dispatch of an agent of orchestra's is refused, each one sentence for the coordinator, behind "Orchestra refused
 * "Agent"." The first three may be passed; the last two name no way past them.
 */
export const dispatchRefusals = {
  /** For a call with no name, or one that could be no order's, such as one holding a `/`. */
  noName:
    "The call gives no name that an order of orchestra's can bear, and each agent starts by the name of its order: call brief, and make the Agent call it gives as it stands.",
  noOrder: (name: string, path: string): string =>
    `No order for the agent "${name}" can be read at ${path}: call brief, and make the Agent call it gives as it stands.`,
  otherType: (name: string, ordered: string, given: string): string =>
    `The order of "${name}" is for the type ${ordered}, and the call names ${given}: make the Agent call that brief gave, as it stands.`,
  started: (name: string): string =>
    `The agent "${name}" has started already: send it more work with SendMessage, or call brief with after="${name}" for a successor that takes its work up.`,
  /** `value` as JSON, in quotes where it is a text. */
  strongest: (value: string, job: string): string =>
    `The person's entry strongestModelFor stands at ${value}, which does not let an agent on the job "${job}" run on the strongest model: make the call without "model".`,
}

/** What the coordinator reads where a dispatch, or a message that would start an agent again, waits. */
export const holdTexts = {
  /** The ledger entry of a dispatch that waits. */
  dispatch: (name: string): string => `Dispatch ${name}: make the Agent call that brief gave for it again.`,
  /**
   * The ledger entry of a dispatch that waits though a pass let it go on without an order of its own. `what` is the call's
   * name, or its type where it gives no name.
   */
  unordered: (what: string): string =>
    `Dispatch ${what}: make the same Agent call again, and its refusal needs passing once more.`,
  /**
   * The ledger entry of a message that waits. Its text stands in the agent's messages file below the heading of `at`,
   * marked as not delivered.
   */
  message: (name: string, path: string, at: string): string =>
    `Send ${name} again the message of ${at} that ${path} marks as not delivered.`,
  /**
   * The ledger entry of a message that waits to start an agent of orchestra's and that no messages file holds: one to an
   * agent with no record, or one sent by a ref. `who` is the agent's name, or its id where it has none.
   */
  unkeptMessage: (who: string): string =>
    `Send ${who} again the message that was held back: orchestra kept no copy of it.`,
  /** The `Agent` call's answer where Claude Code's limit on agents at once kept it back. `id` is the ledger entry's. */
  slot: (name: string, id: string): string =>
    `As many agents run as Claude Code lets run at once, so the dispatch of ${name} waits in the ledger as ${id}. Orchestra names it once an agent ends; make the call again then.`,
  /** The evidence with which an entry that held an agent back, its dispatch or a message to it, closes once it starts. */
  started: (name: string, at: string): string => `The agent ${name} started at ${at}.`,
  /**
   * What the `Agent` call's result says besides, where the person's stop stood once the agent had started, so that it was
   * stopped at once. No entry asks for the same call again, since the name is used up.
   */
  stoppedAtStart: (name: string): string =>
    `${name} started while the person's stop was being set, so orchestra stopped it at once, and it does no work now: its work goes on in a new order, by brief with after, once the person goes on.`,
  /**
   * What the `Agent` call's result says besides where the person's stop stood once the agent had started and `TaskStop`
   * did not stop it. `reason` is Claude Code's own words, and may be empty.
   */
  unstoppedAtStart: (name: string, reason: string): string =>
    `${name} started while the person's stop was being set, and orchestra could not stop it, so it works on: stop it with TaskStop.` +
    (reason === '' ? '' : ` Claude Code answered: ${reason}`),
  /**
   * The answer to a call that a hold holds in a conversation that holds no live session of orchestra's, where no ledger
   * keeps it. `who` is the call's name, or its type where it gives none.
   */
  heldUnkept: (who: string): string =>
    `Nothing new starts until the person goes on, so ${who} did not start. This conversation holds no session of orchestra's, so nothing waits for it in a ledger: make the same call again once the person goes on.`,
  /** Where what waits could not be written down, so that nothing started. */
  unrecorded: (name: string, reason: string): string =>
    `${name} did not start, and orchestra could not write down that it waits: ${reason}`,
}

/**
 * Whether a start of its agent closes this entry of the ledger (`closeWaiting` in mod/events/dispatch.ts): the entry of
 * an ordered dispatch, and of a message that the agent's messages file keeps. Any other one that waits, as of a dispatch
 * a pass let out without an order or of a message nobody kept, waits for nothing once the person goes on, which names it
 * and closes it.
 */
export function isClosedByStart({
  kind,
  agent,
  text,
}: {
  readonly kind: string
  readonly agent?: string
  readonly text: string
}): boolean {
  if (agent === undefined) return false
  if (kind === 'dispatch') return text === holdTexts.dispatch(agent)
  return kind === 'message' && text !== holdTexts.unkeptMessage(agent)
}

/**
 * What the coordinator reads where the agent's record could not be made before the call went on, so that nothing started
 * and nothing waits. `reason` says why.
 */
export const unclaimed = (name: string, reason: string): string =>
  `${name} did not start, since orchestra could not write its record. ${reason} The Agent call may be made again.`

/** The steps of a dispatch, as a fault names the one that broke. */
export const dispatchSteps = {
  work: 'read the work this conversation holds',
  started: 'read which work the agent belongs to',
  record: "write the agent's record",
  release: 'remove the record of an agent that did not start',
  closeWaiting: "close the entries that waited for the agent's start",
  stopAtStart: "stop an agent that started as the person's stop fell",
}

/**
 * What Claude Code answers an `Agent` call with where its limit on agents at once keeps it back, as recorded with 2.1.352
 * (docs/platform.md, D27). The program knows the answer by it and shows it to nobody.
 */
export const limitError = 'Concurrent subagent limit reached'
