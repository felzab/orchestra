// What the person and the coordinator read of the person's stop: the reply of `/orchestra:stop`, the sentence of a dispatch
// it holds, and what going on names. The words of the reply where agents run are the owner's, as approved.
import type { LedgerEntry } from '../core/records.ts'
import { inConversation } from './holder.ts'

/** `A`, `A and B`, `A, B and C`. */
const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`

const agents = (count: number): string => (count === 1 ? '1 agent' : `${String(count)} agents`)

/** That the stop stands, and that a fault kept the action from waiting where the coordinator would find it. */
const faultWhileStopped = "The person has stopped orchestra's agents, and orchestra had a fault of its own"

export const stopTexts = {
  /** The words of the registry's entry of `stop`, which the reply and the page of commands take from there. */
  atOnce: 'To stop at once while Claude is working, press the stop button, or Esc in a terminal, first.',
  waysOfClaudeCode:
    'Claude Code stops agents itself too: in a terminal, Ctrl+X Ctrl+K, pressed twice, stops all of them; in the desktop app, each entry of the pane Background tasks can be stopped; from the phone, one at a time through Remote Control.',
  /** The two steps of a change of account, which every reply and every text of `/orchestra:switch` takes from there. */
  steps: [
    '1. Change the account: in the desktop app, sign out and in from the app menu; in a terminal, type /login.',
    '2. Type /orchestra:start; in the app, in a new session in this folder.',
  ].join('\n'),

  // The reply
  stopped: (names: readonly string[]): string => `Stopped ${agents(names.length)}: ${listed(names)}.`,
  noneRan: "No agent of orchestra's was running, so none was stopped.",
  /** The owner's words for several agents, and their form for one. */
  kept: (count: number): string =>
    count === 1
      ? 'Its work is kept: its copy of the project stays with everything in it, and nothing new starts until you go on.'
      : "Their work is kept: each one's copy of the project stays with everything in it, and nothing new starts until you go on.",
  noneStarts: 'Nothing new starts until you go on.',
  /** With `finish`, where a file could not be read, so that nobody knows whether an agent runs. */
  startsNone: 'Nothing new starts now.',
  /** After the files that could not be read. */
  mayWork:
    "An agent of orchestra's whose file could not be read may still be at work: look for it in Claude Code's list of background tasks.",
  howToGoOn: 'To go on, type /orchestra:start, or tell Claude to go on.',
  /** Where Claude Code did not stop an agent. `reason` is its own words. */
  unstopped: (name: string, reason: string): string =>
    `${name} is still working: Claude Code did not stop it${reason.trim() === '' ? '' : ` (${reason.trim()})`}. Stop it from Claude Code's list of background tasks.`,
  /** Before the two steps in the reply of a stop after `/orchestra:switch`, and of a switch where no session is open. */
  toChange: 'To go on with another account:',
  /** In place of `toChange` and the steps where an agent may still work after a stop that came after a switch. */
  switchAfter: 'To change the account after that, type /orchestra:switch.',

  // The reply of `/orchestra:switch`, the owner's words, with their form for one agent beside that for several
  /** The agents that run, which end by themselves. */
  finishing: (names: readonly string[]): string =>
    names.length === 1
      ? `Nothing new starts now. 1 agent still works and will finish and file its report: ${names.join('')}.`
      : `Nothing new starts now. ${agents(names.length)} still work and each will finish and file its report: ${names.join(', ')}.`,
  /** What follows `finishing`. That the person is told stands only where every file was read (`isTold`). */
  untilLast: (count: number, isTold: boolean): string =>
    [
      !isTold
        ? null
        : count === 1
          ? 'You are told when it has ended; keep this conversation open until then.'
          : 'You are told when the last one has ended; keep this conversation open until then.',
      'You need not wait if your usage limit comes first: nothing saved is lost.',
      count === 1 ? 'To end it at once, type /orchestra:stop.' : 'To end them at once, type /orchestra:stop.',
      'To go on with this account after all, type /orchestra:start.',
    ]
      .filter((sentence) => sentence !== null)
      .join(' '),
  /** In place of `finishing` and `untilLast` where no agent runs. */
  canChange:
    "Nothing new starts now, and no agent of orchestra's is running, so you can change the account now. To go on with this account after all, type /orchestra:start.",
  /** In place of `untilLast` where a file could not be read, so that nobody knows whether an agent runs. */
  goOnAfterAll: 'To go on with this account after all, type /orchestra:start.',
  /** Before the two steps. */
  then: 'Then:',

  // Going on
  lifted: 'The stop is lifted: new agents can start again.',
  /** Shown to the person where the coordinator lifted a stop that stood, as a pass of `override` is. */
  liftedByClaude: "Claude lifted your stop, so orchestra's agents can start again.",
  noStop: 'No stop stood, so nothing changed.',
  /** The entries that waited for the person to go on, which the coordinator makes again now. */
  waited: (entries: readonly LedgerEntry[]): string =>
    [
      'These waited for the stop to be lifted, or for a free place; make each again now:',
      ...entries.map(({ id, text }) => `- ${id}: ${text}`),
    ].join('\n'),

  // Where nothing is stopped
  noSession: "No session of orchestra's is open in this folder, so nothing was stopped or changed.",
  elsewhere: (work: string, title: string | null): string =>
    `'${work}' is worked on in ${inConversation(title)}, so nothing was stopped or changed here: type the command there.`,

  // The call
  summary: "Stops orchestra's agents and keeps their work, and starts none until the person goes on",
  finish: 'True to let the agents that run finish by themselves, as before a change of account, and stop none.',
  goOn: 'True where the person said to go on: lifts the stop.',
  notByScript: "A script may not lift the person's stop: the person types /orchestra:start, or tells Claude to go on.",
  finishWithGoOn: '"finish" begins a stop and "goOn" ends one, so they do not go together',
  /** What ends the answer to words typed after the command that could not be read. */
  typeStopAlone: 'Type /orchestra:stop alone to stop the agents.',
  typeSwitchAlone: 'Type /orchestra:switch alone to let the agents finish before you change the account.',

  /** A dispatch, or a message that would start an ended agent again, that waits while the stop stands. */
  held: (agent: string): string =>
    `The person has stopped orchestra's agents, so ${agent} waits in the ledger until they go on; orchestra names it then.`,
  /** The refusal of an `Agent` call where the dispatch broke while the stop stands. */
  unheldDispatch: `${faultWhileStopped}, so this agent did not start and no ledger entry keeps the call: make it again once the person goes on.`,
  /** The refusal of a message that would start an ended agent, where its start broke while the stop stands. */
  unheldMessage: `${faultWhileStopped}, so this message started no agent and no ledger entry keeps it: once the person goes on, send it again from the agent's file in messages/.`,
}

/** The steps of `stop`, as a fault names the one that broke. */
export const stopSteps = {
  work: 'read the work this conversation holds',
  take: 'take the folder',
  write: 'write the stop into work.json',
  agents: "find orchestra's agents that run",
  ledger: 'read the ledger',
}
