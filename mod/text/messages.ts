// The words of the messages between the coordinator and its agents.

/** Who wrote a message of `messages/<NAME>.md`, as its heading names it. */
const sender = (name: string, isFromAgent: boolean): string =>
  isFromAgent ? `${name} to the coordinator` : `the coordinator to ${name}`

export const messageTexts = {
  /** What an agent of orchestra's reads where it sends a message to anybody but the main conversation. */
  oneChannel:
    "An agent of orchestra's speaks to the coordinator alone, so this message was not sent: message the " +
    'coordinator, by `SendMessage` to `main`.',
  /** The line above each message in `messages/<NAME>.md`. The message follows below it, as it was sent. */
  heading: (at: string, round: number, name: string, isFromAgent: boolean): string =>
    `## ${at} · round ${String(round)} · ${sender(name, isFromAgent)}`,
  /**
   * The line in `messages/<NAME>.md` on a message that Claude Code did not deliver, with its reason on one line. It names
   * the message's time, since another message may stand between the two.
   */
  notDelivered: (at: string, reason: string): string =>
    `The message of ${at} was not delivered${reason === '' ? '.' : `: ${reason}`}`,
  /** The evidence with which the coordinator's message closes the agent's open question. */
  answered: (at: string): string => `The coordinator sent the agent a message at ${at}.`,
  /** What the coordinator reads below an agent's question that no entry of the ledger holds, with the reason. */
  unrecorded: (reason: string): string => `[Orchestra: this question was not entered in the ledger. ${reason}]`,
  /**
   * What the coordinator reads beside the result of a message it addressed with a ref, which may name another session's
   * agent, so that orchestra recorded it nowhere.
   */
  byRef:
    "[Orchestra: this message was not recorded, since a ref behind a name may stand for another session's agent. " +
    "Where it answers an agent's question, send that agent the same answer by its name alone, which closes the question.]",
}

/** The names of the steps, as the record of a fault gives them where one does not go through. */
export const messageSteps = {
  find: "read the agent's record",
  record: 'record the message',
  question: 'enter the question',
  close: 'close the question',
  undelivered: 'note the failed delivery',
}
