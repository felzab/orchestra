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
  /** The evidence with which the coordinator's message closes the agent's open question. */
  answered: (at: string): string => `The coordinator sent the agent a message at ${at}.`,
  /** What the coordinator reads below an agent's question that no entry of the ledger holds, with the reason. */
  unrecorded: (reason: string): string => `[Orchestra: this question was not entered in the ledger. ${reason}]`,
}
