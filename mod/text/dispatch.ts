// What is said of the start of whoever checks the work: its prompt, why a call is refused, and what waits.
import { workTexts } from './work.ts'

export const dispatchTexts = {
  /** The prompt of the call, in whose place the order itself goes to the agent. */
  orderLine: (path: string): string => `Your order is the file \`${path}\`.`,
  /** The prompt of a call that waited, where Claude no longer has it. */
  again: 'Go on.',
  /** What Claude Code shows of the agent. */
  description: (session: string): string => `check of ${session}`,
}

/** Why a call of `Agent` is refused, each one sentence for Claude, behind "Orchestra refused "Agent".". The first may be passed. */
export const dispatchRefusals = {
  /** For a call that names the order of a check and could bear none. */
  noCheck:
    'The call names the order of a check, and it is not made as one: make it again with the name of that order, such as CHECK, and the type `general-purpose`.',
  started: (name: string): string =>
    `The agent "${name}" has started already: send it more work with SendMessage, or, where it was stopped or does not answer, ` +
    'make the same Agent call with the next free number in its name and its path, such as CHECK-2.',
  /** For the modes `auto` and `plan`: each field that differs, with the value orchestra gives, `undefined` for none. */
  changed: (name: string, fields: readonly (readonly [field: string, value: unknown])[]): string => {
    const right = fields.map(([field, value]) =>
      value === undefined ? `no "${field}"` : `"${field}" as ${JSON.stringify(value)}`,
    )
    return `In this permission mode the call goes on just as it is made, so it has to be the one orchestra gives for "${name}" now: make it again with ${right.join(' and ')}.`
  },
  gitMissing:
    'No agent was sent out. Git is missing on this computer, or it was installed after Claude Code was started. `begin` says ' +
    'how to install it. Then close Claude Code, start it again in this folder and type /orchestra:start.',
  /** The last sentence keeps the refusal from setting a full stop behind a command that git names. */
  gitUnreadable: (words: string): string =>
    `No agent was sent out. ${workTexts.gitRefusal(words)}\n\nOnce Git reads the folder, make the call again.`,
}

/** What a hold waits for: the person or the week. */
const eventOf = (trigger: string): string => (trigger === 'go-on' ? 'the person goes on' : 'the week lets new agents start again')

/** What the coordinator reads where a dispatch, or a message that would start an agent again, waits. */
export const holdTexts = {
  /** The ledger entry of a dispatch that waits, often past a compaction that takes the call out of the conversation. */
  dispatch: (name: string): string =>
    `Dispatch ${name}: make the same Agent call again. Where you no longer have it, call Agent with that name, the type \`general-purpose\` and the prompt "${dispatchTexts.again}" all the same: orchestra puts in the rest, a harm it was to make happen among it, or says what each field has to be.`,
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
   * The answer to a message that a hold holds and that no ledger keeps, since no messages file holds a copy of it. `who` is
   * the agent's name, and `trigger` the hold's.
   */
  heldUnkept: (who: string, trigger: string): string =>
    `${who} did not start: it has to wait until ${eventOf(trigger)}. Nothing waits for it in the ledger, so make the same call again then.`,
  /**
   * What the person is shown where Claude Code did not start an agent for a message, since they may have typed it to the
   * agent themselves: Claude Code shows it as sent there, and the failure nowhere.
   */
  undelivered: (name: string): string =>
    `A message to ${name} was not delivered, because Claude Code could not start ${name} again. That happens once its copy ` +
    'of the project is gone, as after the end of the work. If you typed the message, write it to Claude here in ' +
    'the main conversation instead. If you typed nothing, you need do nothing.',
  /** Where what waits could not be written down, so that nothing started. */
  unrecorded: (name: string, reason: string): string =>
    `${name} did not start, and orchestra could not write down that it waits: ${reason}`,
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
