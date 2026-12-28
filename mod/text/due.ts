// The line the program submits at the end of a turn where something is due. The coordinator reads it as a prompt, and the
// person sees it in the conversation, so `opening` says first who wrote it.
import type { BuiltOn } from '../core/due.ts'
import { coveredTexts } from './covered.ts'
import { listed } from './stop.ts'

/** What follows on the same line begins a sentence of its own. */
const closed = (text: string): string => (/[.!?]$/.test(text) ? text : `${text}.`)

/** In front of each prompt the program submits, once. */
export const opening = 'Orchestra wrote this for Claude, not the person, who need do nothing.'

export const dueTexts = {
  opening: 'Due now:',
  unjudged: (name: string, round: number): string => `Judge the report of ${name}, round ${String(round)}.`,
  /** An entry of the ledger whose trigger has come. `why` is one of the nine below, and `text` stands on one line. */
  entry: (id: string, why: string, text: string): string => `${id} waits no longer, since ${why}: ${closed(text)}`,
  landed: (item: string): string => `the work of ${item} is merged with Git`,
  /** `reason` stands on one line. */
  dropped: (item: string, reason: string): string => `${item} was given up and not merged (${reason})`,
  /** Of an item of which nothing lands. */
  studied: (item: string): string => `the study of ${item} is done and its report accepted`,
  /** Of drafts that were approved, and of an item that was shown to hold, given up or passed on without a landing. */
  done: (item: string): string => `${item} is done and settled, and nothing of it is to be merged`,
  reported: (name: string): string => `${name} has filed its report`,
  unreported: (name: string): string => `${name} has ended without a report`,
  weekFree: "the week's usage lets new agents start again",
  wentOn: 'the person went on after their stop',
  roundsAnswered: 'nothing holds back another round of fixes any more',
  slotFree: 'no agent runs and there is room for one',
  ready: (items: readonly string[]): string =>
    `${listed(items)} can begin: send out an agent for each, and write the person nothing about it. Where a page waits for the person's answers, give its link or its file again in your reply.`,
  /** `name` is of an order that no agent was started on, though its item has landed, was given up or has another agent. */
  unsent: (name: string, items: readonly string[]): string =>
    `${listed(items)} can begin once the order of ${name} is out of the way, which holds the same files and on which no agent was ever started. Take it back with discard, or send it out where it is still wanted.`,
  accepted: (item: string, name: string): string =>
    `${item} waits to be merged with Git: the report of ${name} is accepted, so land it by calling land with the agent ${name}.`,
  /** For a writer that ended without a report, whose last text was filed in its place. */
  acceptedText: (item: string, name: string, round: number): string =>
    `${item} is not merged with Git yet: ${name} filed no report, so only its last text says what it built. Read reports/${name}.${String(round)}.md in the work's folder and check each requirement of ${item} against the work, then land it by calling land with the agent ${name}, or send ${name} a message.`,
  /** `reason` is a sentence of a check of the landing. */
  heldBack: (item: string, reason: string): string => `${item} is not to be merged with Git yet. ${closed(reason)}`,
  /** `ids` are the entries of the findings that hold it, an unmet requirement among them. */
  kept: (item: string, name: string, ids: readonly string[], builtOn: BuiltOn | null = null): string => {
    const isLater = builtOn !== null && builtOn.ids.length === ids.length
    const [each, part] = [ids.length === 1 ? 'it' : 'each', isLater && builtOn.parts.length === 1 ? listed(builtOn.parts) : 'the one of these parts that changes its file']
    return (
      `${item} is not to be merged with Git yet: ${listed(ids)} ${ids.length === 1 ? 'is' : 'are'} open. ${builtOn === null ? '' : `${coveredTexts.restsOn(builtOn)} ${coveredTexts.offerFirst(builtOn.optional)}`}` +
      `${isLater ? `Give ${each} to ${part} with "fix" of settle, whose order then names it, and call land. Where it cannot stand until then, say` : 'Say'} with settle ` +
      `what becomes of each, or give each to ${item} with "fix" of settle and send ${name} a message.`
    )
  },
  /** The same of findings that keep no landing back. `optional` are those that may be an idea nobody asked for. */
  lesser: (item: string, name: string, ids: readonly string[], optional: readonly string[] = []): string =>
    `${item} can be merged with Git, but ${listed(ids)} ${ids.length === 1 ? 'is' : 'are'} still open. ${coveredTexts.offerFirst(optional)}Give ${ids.length === 1 ? 'it' : 'them'} to ${item} with "fix" of settle and send ${name} a message to mend ${ids.length === 1 ? 'it' : 'them'} first, or say with settle what becomes of ${ids.length === 1 ? 'it' : 'each'}, and then call land with the agent ${name}.`,
  /** The same behind the first repair, on an item whose change a person sees. */
  seen: (item: string, name: string, ids: readonly string[]): string =>
    `${item} waits to be merged with Git, and ${listed(ids)} ${ids.length === 1 ? 'is' : 'are'} small and still open. Where the person would see ${ids.length === 1 ? 'it' : 'one of them'} in what you are about to show them, give that the class important with "weigh" of settle, give it to ${item} with "fix" there and send ${name} a message to mend it first. Otherwise land it by calling land with the agent ${name}, since what is small is mended together before the end.`,
  sentBack: (item: string, name: string): string =>
    `${item} lies still: the report of ${name} was sent back and no agent has taken it up since, so send ${name} a message or call brief for a successor.`,
  /** Of drafts that the person had approved, whose word on them was taken back or replaced. */
  reopened: (item: string): string =>
    `${item} is open work again, since the person's approval of its drafts no longer stands: have the drafts changed where they want it so, and show them once more.`,
  question: (id: string, name: string, hasEnded = false): string =>
    `Answer the question of ${name} (${id}) with a message${hasEnded ? ', which starts it again, or close it with settle where its report has settled it. Where only the person can answer it, put it to them with the ask tool instead, and then close it as ruled with settle.' : ` to it. Any message to it closes the question, unless it says "${id} stays open".`}`,
  /** Every question that counts, those named before among them. */
  unasked: (count: number): string =>
    count === 1
      ? '1 question to the person is open and was not put to them yet.'
      : `${String(count)} questions to the person are open and were not put to them yet.`,
  /** Once the reply to the person who leaves has ended the turn, and nobody runs. */
  alone:
    'The person is away, and this work has not ended: go on with it now to its end, without a word of theirs. An agent that their ' +
    'stop ended goes out again under a new name. Run a command that takes minutes in the foreground, with a `timeout` of up to ' +
    '600000, since they are told that nothing runs once your turn ends. Where all that is left waits for them, end the turn.',
  /** The evidence with which an entry that no start of its agent closes is closed, once it has been named. */
  named: 'Named to the coordinator at the end of a turn.',
}

/** The step in which git is asked which agents still have their item, as a fault names it. */
export const unlandedStep = "find the agents' work that has not landed"

/** The step in which it is asked what would keep accepted work from landing. */
export const landingStep = 'see what keeps accepted work from being merged'
/** The step in which it is asked what is left to be mended together before the end. */
export const togetherStep = 'see what is left to be mended together'
