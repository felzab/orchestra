// The line the program submits at the end of a turn where something is due. The coordinator reads it as a prompt, and the
// person sees it in the conversation, so it says first who wrote it.

/** `A`, `A and B`, `A, B and C`. */
const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`

/** What follows on the same line begins a sentence of its own. */
const closed = (text: string): string => (/[.!?]$/.test(text) ? text : `${text}.`)

export const dueTexts = {
  opening: 'Orchestra wrote this, not the person. Due now:',
  unjudged: (name: string, round: number): string => `Judge the report of ${name}, round ${String(round)}.`,
  /** An entry of the ledger whose trigger has come. `why` is one of the six below, and `text` stands on one line. */
  entry: (id: string, why: string, text: string): string => `${id} waits no longer, since ${why}: ${closed(text)}`,
  landed: (item: string): string => `${item} has landed`,
  /** `reason` stands on one line. */
  dropped: (item: string, reason: string): string => `${item} was given up and did not land (${reason})`,
  reported: (name: string): string => `${name} has filed its report`,
  unreported: (name: string): string => `${name} has ended without a report`,
  weekFree: 'the week lets new agents start',
  slotFree: 'no agent runs and there is room for one',
  ready: (items: readonly string[]): string =>
    `${listed(items)} can begin: send out an agent for each, or say in one line why not.`,
  accepted: (item: string, name: string): string =>
    `${item} waits to land: the report of ${name} is accepted, so call land for it.`,
  sentBack: (item: string, name: string): string =>
    `${item} lies still: the report of ${name} was sent back and no agent has taken it up since, so send ${name} a message or call brief for a successor.`,
  question: (id: string, name: string): string => `Answer the question of ${name} (${id}) with a message to it.`,
  /** Every question that counts, those named before among them. */
  unasked: (count: number): string =>
    count === 1
      ? '1 question to the person is open and was not put to them yet.'
      : `${String(count)} questions to the person are open and were not put to them yet.`,
  /** The evidence with which an entry that no start of its agent closes is closed, once it has been named. */
  named: 'Named to the coordinator at the end of a turn.',
}

/** The step in which git is asked which agents still have their item, as a fault names it. */
export const unlandedStep = "find the agents' work that has not landed"
