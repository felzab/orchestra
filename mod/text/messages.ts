// The words of the messages between the coordinator and its agents.

/** Who wrote a message of `messages/<NAME>.md`, as its heading names it. */
export const senderOf = (name: string, isFromAgent: boolean): string =>
  isFromAgent ? `${name} to the coordinator` : `the coordinator to ${name}`

export const messageTexts = {
  /** The line above each message in `messages/<NAME>.md`. The message follows below it, as it was sent. */
  heading: (at: string, round: number, name: string, isFromAgent: boolean): string =>
    `## ${at} · round ${String(round)} · ${senderOf(name, isFromAgent)}`,
  /**
   * The line in `messages/<NAME>.md` on a message that Claude Code did not deliver, with its reason on one line. It names
   * the message's time, since another message may stand between the two.
   */
  notDelivered: (at: string, reason: string): string =>
    `The message of ${at} was not delivered${reason === '' ? '.' : `: ${reason}`}`,
  /** The evidence with which the coordinator's message closes the agent's open question. */
  answered: (at: string): string => `The coordinator sent the agent a message at ${at}.`,
  /** What the coordinator reads below an agent's question. A message with `staysOpen` leaves the question as it is. */
  entered: (id: string, agent: string): string =>
    `[Orchestra: this question is ${id}. Your next message to ${agent} closes it as answered. Where you have no answer yet, write "${messageTexts.staysOpen(id)}" in that message.]`,
  staysOpen: (id: string): string => `${id} stays open`,
  /** What the coordinator reads below an agent's question that no entry of the ledger holds, with the reason. */
  unrecorded: (reason: string): string => `[Orchestra: this question was not entered in the ledger. ${reason}]`,
}

/** The names of the steps, as the record of a fault gives them where one does not go through. */
export const messageSteps = {
  find: "read the agent's record",
  record: 'record the message',
  question: 'enter the question',
  close: 'close the question',
  copy: "make the agent's copy anew",
  undelivered: 'note the failed delivery',
}
