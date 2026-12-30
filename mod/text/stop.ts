// What is said of the person's stop.
import { counted } from './words.ts'
import { inConversation } from './work.ts'

const howToGoOn = 'To go on, type /orchestra:start, or tell Claude to go on.'

/** The two steps of a change of account. */
const steps = [
  '1. Change the account: in the desktop app, choose "Log out" in the app menu and log in with the other account; in a terminal, type /login.',
  '2. Type /orchestra:start; in the app, in a new conversation in this folder.',
  'To go on with this account after all, type /orchestra:start.',
].join('\n')

const canChangeNow = 'The last agent has ended, so you can change the account now.'

export const stopTexts = {
  noWork: "No work of orchestra's is open in this folder, so nothing was stopped or changed.",
  elsewhere: (work: string, title: string | null): string =>
    `"${work}" is worked on in ${inConversation(title)}, so nothing was stopped or changed here: type the command there.`,

  /** `refusals` are the words of Claude Code on each agent that it did not stop, which may be empty. */
  stopped: (count: number, refusals: readonly string[]): string =>
    [
      count > 0
        ? `Stopped ${counted(count, 'agent')}. Nothing it wrote is deleted, and its check is made again once you go on.`
        : refusals.length === 0
          ? "No agent of orchestra's was running, so none was stopped."
          : null,
      ...refusals.map(
        (words) =>
          `An agent is still working: Claude Code did not stop it${words.trim() === '' ? '' : ` (${words.trim()})`}. Stop it from Claude Code's list of background tasks.`,
      ),
      `Nothing new starts until you go on. ${howToGoOn}`,
    ]
      .filter((one) => one !== null)
      .join('\n'),

  /** With `finish`. */
  finishing: (count: number): string =>
    `Nothing new starts now. ${counted(count, 'agent')} still ${count === 1 ? 'works and finishes by itself' : 'work, and each finishes by itself'}: ` +
    'keep this conversation open. You are told once you can change the account. You need not wait if your usage limit comes first: nothing saved is lost. ' +
    `To end ${count === 1 ? 'it' : 'them'} at once, type /orchestra:stop. Then:\n${steps}`,
  canChange: `Nothing new starts now, and no agent of orchestra's is running, so you can change the account now.\n${steps}`,

  /** At the end of the last agent. */
  canChangeNow,

  /** Read by Claude. */
  canChangeForModel:
    "That was the last agent at work, and the person's stop still stands, since they want to change the Claude account. Start nothing and correct nothing now: what it found is kept for when they go on. " +
    `End this turn with these words to them:\n${canChangeNow}\n${steps}`,
  refused: (work: string): string =>
    `The person stopped the work "${work}", so no agent starts until they go on. Where they have told you to go on, call open with "${work}" in work, and make the same call again.`,
}
