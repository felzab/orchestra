// What the person and the coordinator read of the person's stop: the reply of `/orchestra:stop`, the sentence of a dispatch
// it holds, and what going on names.
import type { LedgerEntry } from '../core/records.ts'
import { inConversation } from './holder.ts'

/** `A`, `A and B`, `A, B and C`. */
export const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`

const agents = (count: number): string => (count === 1 ? '1 agent' : `${String(count)} agents`)

/** That the stop stands, and that a fault kept the action from waiting where the coordinator would find it. */
const faultWhileStopped = 'Nothing new starts until the person goes on, and orchestra had a fault of its own'

export const stopTexts = {
  // The words of the registry's entry of `stop`, which the reply and the page of commands take from there
  atOnce: 'To stop at once while Claude is working, press the stop button, or Esc in a terminal, first.',
  /** The words for several agents, and their form for one. */
  kept: (count: number): string =>
    count === 1
      ? 'Its work is kept: nothing the agent wrote is deleted, and nothing new starts until you go on.'
      : 'Their work is kept: nothing an agent wrote is deleted, and nothing new starts until you go on.',
  noneStarts: 'Nothing new starts until you go on.',
  howToGoOn: 'To go on, type /orchestra:start, or tell Claude to go on.',
  /** On the page alone, as is the next one. */
  button:
    'The stop button, or Esc in a terminal, ends the turn that is running, and in some places its agents too. ' +
    "/orchestra:stop stops every agent of orchestra's.",
  afterTurn: 'Typed while Claude is working, the command counts once that turn has ended, in the app as in a terminal.',
  /** The two steps of a change of account, which every reply and every text of `/orchestra:stop finish` takes from there. */
  steps: [
    '1. Change the account: in the desktop app, choose "Log out" in the app menu and log in with the other account; in a terminal, type /login.',
    '2. Type /orchestra:start; in the app, in a new conversation in this folder.',
  ].join('\n'),

  // The reply
  stopped: (names: readonly string[]): string => `Stopped ${agents(names.length)}: ${listed(names)}.`,
  noneRan: "No agent of orchestra's was running, so none was stopped.",
  /** With `finish`, where a file could not be read, so that nobody knows whether an agent runs. */
  startsNone: 'Nothing new starts now.',
  /** After the files that could not be read. */
  mayWork:
    "An agent of orchestra's whose file could not be read may still be at work: look for it in Claude Code's list of background tasks.",
  /** Where Claude Code did not stop an agent. `reason` is its own words. */
  unstopped: (name: string, reason: string): string =>
    `${name} is still working: Claude Code did not stop it${reason.trim() === '' ? '' : ` (${reason.trim()})`}. Stop it from Claude Code's list of background tasks.`,

  // The reply of `/orchestra:stop finish`, with the form for one agent beside that for several
  /** The agents that run, which end by themselves. */
  finishing: (names: readonly string[]): string =>
    names.length === 1
      ? `Nothing new starts now. 1 agent still works and will finish and file its report: ${names.join('')}.`
      : `Nothing new starts now. ${agents(names.length)} still work and each will finish and file its report: ${names.join(', ')}.`,
  /** What follows `finishing`. */
  untilLast: (count: number): string =>
    [
      count === 1
        ? 'You are told when it has ended; keep this conversation open until then.'
        : 'You are told when the last one has ended; keep this conversation open until then.',
      'To see who still works, type /orchestra:status.',
      'You need not wait if your usage limit comes first: nothing saved is lost.',
      count === 1 ? 'To end it at once, type /orchestra:stop.' : 'To end them at once, type /orchestra:stop.',
    ].join(' '),
  /** In place of `finishing` and `untilLast` where no agent runs. */
  canChange: "Nothing new starts now, and no agent of orchestra's is running, so you can change the account now.",
  /** Before the two steps. */
  then: 'Then:',
  /** After the two steps, in each reply of `/orchestra:stop finish`. */
  goOnAfterAll: 'To go on with this account after all, type /orchestra:start.',

  // Going on
  lifted: 'The stop is lifted: new agents can start again.',
  /** In place of `lifted` while the week holds new agents. The person who typed the command reads it, or Claude. */
  liftedWhileHeld:
    'The stop is lifted, but the week still holds new agents back. They start once the week has begun anew and a message ' +
    'comes from the person, or before that by the words "run to the limit", as long as less than 100 % of the week is ' +
    'used. Orchestra then names each agent that waits.',
  /** Shown to the person where the coordinator lifted a stop that stood, as a pass of `override` is. */
  liftedByClaude: 'Claude lifted your stop.',
  noStop: 'No stop stood, so nothing changed.',
  /** The entries that waited for the person to go on, which the coordinator makes again now. */
  waited: (entries: readonly LedgerEntry[]): string =>
    [
      'These waited for the stop to be lifted, for a free place or for the week to begin anew; make each again now:',
      ...entries.map(({ id, text }) => `- ${id}: ${text}`),
    ].join('\n'),

  // Where nothing is stopped
  noSession: "No session of orchestra's is open in this folder, so nothing was stopped or changed.",
  elsewhere: (work: string, title: string | null): string =>
    `'${work}' is worked on in ${inConversation(title)}, so nothing was stopped or changed here: type the command there.`,

  // The call
  summary:
    "Stops orchestra's agents and keeps their work, or lets them finish before a change of account, and starts none until the person goes on",
  finish: 'True to let the agents that run finish by themselves, as before a change of account, and stop none.',
  goOn: 'True where the person said to go on: lifts the stop.',
  notByScript: "A script may not lift the person's stop: the person types /orchestra:start, or tells Claude to go on.",
  /** What ends the answer to words typed after the command that could not be read. */
  howToType:
    'Type /orchestra:stop alone to stop the agents, or /orchestra:stop finish to let them finish before you change the account.',

  /**
   * A dispatch, or a message that would start an ended agent again, that waits while the stop stands, a plain one or
   * one with `finish`.
   */
  held: (agent: string): string =>
    `Nothing new starts until the person goes on, so ${agent} waits in the ledger; orchestra names it then. ` +
    'Where they have told you to go on, call `stop` with "goOn" at true, which lifts the stop, and then make the same call again.',
  /** The evidence with which going on closes an entry that no start of its agent closes, once it has named it. */
  namedAtGoOn: 'Named to the coordinator as the person went on.',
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
  week: 'read whether the week holds new agents',
  left: 'look for what the stopped agents left',
}
