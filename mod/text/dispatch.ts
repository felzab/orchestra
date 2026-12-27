import { isCheckName } from '../core/simple.ts'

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
    `No order for the agent "${name}" can be read at ${path}: call brief, or review for a reader of a stage, and make the Agent call it gives as it stands.`,
  otherType: (name: string, ordered: string, given: string): string =>
    `The order of "${name}" is for the type ${ordered}, and the call names ${given}: make the same Agent call again with the type ${ordered}.`,
  started: (name: string): string =>
    `The agent "${name}" has started already: send it more work with SendMessage, or, where it was stopped or does not answer, ` +
    (isCheckName(name)
      ? 'make the same Agent call with the next free number in its name and its path, such as CHECK-2.'
      : `call brief with after="${name}" for a successor that takes its work up.`),
  /** For the modes `auto` and `plan`: each field that differs, with the value `brief` gives, `undefined` for none. */
  changed: (name: string, fields: readonly (readonly [field: string, value: unknown])[]): string => {
    const right = fields.map(([field, value]) =>
      value === undefined ? `no "${field}"` : `"${field}" as ${JSON.stringify(value)}`,
    )
    return `In this permission mode the call goes on just as it is made, so it has to be the one brief gives for "${name}" now: make it again with ${right.join(' and ')}.`
  },
}

/** What a hold waits for: the person, the week, or, for any other trigger, a landing. `rounds` is the limit on fixes. */
const eventOf = (trigger: string): string => {
  if (trigger === 'go-on') return 'the person goes on'
  if (trigger === 'rounds') return 'the person has answered whether another round of fixes begins'
  return trigger === 'reset' ? 'the week lets new agents start again' : 'the merge with Git that runs at this moment ends'
}

/** What the coordinator reads where a dispatch, or a message that would start an agent again, waits. */
export const holdTexts = {
  /** The ledger entry of a dispatch that waits, often past a compaction that takes the call out of the conversation. */
  dispatch: (name: string): string =>
    isCheckName(name)
      ? `Dispatch ${name}: make the same Agent call again. Where you no longer have it, call Agent with that name, the type \`general-purpose\` and the prompt "Go on." all the same: orchestra puts in the rest, a harm it was to make happen among it, or says what each field has to be.`
      : `Dispatch ${name}: make the Agent call that brief gave for it again. Where you no longer have it, call Agent with that name and the type \`orchestra:writer\` all the same, and orchestra says what each field has to be; write no second order for it.`,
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
  /** The `Agent` call's answer where Claude Code's limit on agents at once kept it back. `id` is the ledger entry's. */
  slot: (name: string, id: string): string =>
    `As many agents run as Claude Code lets run at once, so the dispatch of ${name} waits in the ledger as ${id}. Orchestra names it once an agent ends; make the call again then.`,
  /** The evidence with which an entry that held an agent back, its dispatch or a message to it, closes once it starts. */
  started: (name: string, at: string): string => `The agent ${name} started at ${at}.`,
  /**
   * The answer to a call that a hold holds and that no ledger keeps: an `Agent` call in a conversation that holds no live
   * session of orchestra's, and a message of which no messages file holds a copy. `who` is the agent's name, or, where
   * the call gives none, its type for an `Agent` call and its id for a message. `trigger` is the hold's.
   */
  heldUnkept: (who: string, trigger: string): string =>
    `${who} did not start: it has to wait until ${eventOf(trigger)}. Nothing waits for it in the ledger, so make the same call again then.`,
  /**
   * What the person is shown where Claude Code did not start an agent for a message, since they may have typed it to the
   * agent themselves: Claude Code shows it as sent there, and the failure nowhere.
   */
  undelivered: (name: string): string =>
    `A message to ${name} was not delivered, because Claude Code could not start ${name} again. That happens once its copy ` +
    'of the project is gone, as after its work was merged with Git. If you typed the message, write it to Claude here in ' +
    'the main conversation instead. If you typed nothing, you need do nothing.',
  /** Where what waits could not be written down, so that nothing started. */
  unrecorded: (name: string, reason: string): string =>
    `${name} did not start, and orchestra could not write down that it waits: ${reason}`,
}

/**
 * Whether a start of its agent closes this entry of the ledger (`closeWaiting` in mod/events/dispatch.ts): the entry of
 * an ordered dispatch, and of a message. A dispatch a pass let out without an order waits for nothing once it is named,
 * so whoever names it closes it. An action stays open until the coordinator settles it.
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
  return kind === 'message'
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
}

/**
 * What Claude Code answers an `Agent` call with where its limit on agents at once keeps it back, as recorded with 2.1.352
 * (docs/platform.md, D27). The program knows the answer by it and shows it to nobody.
 */
export const limitError = 'Concurrent subagent limit reached'
