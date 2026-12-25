// The question `end` puts to the person where agents still run, and what it says of the answer.

import { listed } from './stop.ts'

export const endPartTexts = {
  /**
   * `work` is its name where the person ends the whole of it, and otherwise `null`. `hold` is why the session would stay
   * open without them too, so that `stop` is no answer: it needs what one of them does, or something else is still due.
   */
  question: (session: string, work: string | null, agents: readonly string[], hold: 'needed' | 'anyway' | null = null): string =>
    `${work === null ? `The session ${session}` : `The work ${work}`} is to end, and ` +
    `${agents.length === 1 ? 'this agent still runs' : 'these agents still run'}: ${listed(agents)}. ` +
    'What should Claude do? ' +
    (hold === null
      ? 'If you stop an agent that has not filed its report yet, what it wrote so far stays in its own copy of the project ' +
        'and is not merged.'
      : (hold === 'needed'
          ? 'The session cannot end before that is done. '
          : 'Without them too the session cannot end yet, since something is still to be read, mended or judged. ') +
        `If you want ${agents.length === 1 ? 'it' : 'them'} to stop all the same, type /orchestra:stop: the session then stays open, and you ` +
        'go on whenever you like.'),
  // Each says what follows it, for one agent and for several.
  wait: 'Wait for what still runs; Claude then ends it by itself',
  stop: 'Stop what still runs and end it now',
  stay: 'Go on working, and keep it open until I say so',

  // Why it does not end
  notJudged: (session: string, agents: readonly string[]): string =>
    `The session ${session} stays open, since what these agents reported was not judged yet: ${listed(agents)}. Call ` +
    '`judge` on each, say with `settle` what becomes of what it found, and then call `end` again.',
  stays:
    'Nothing was ended, as the person said, and nothing was changed. The agents go on. Call end again only once the ' +
    'person says so.',
  /** The person's own words in place of one of the three answers. */
  answered: (words: string): string => `The person answered: "${words}".`,
  /** Behind the sentences on each agent that did not stop and each file that could not be read. */
  notAllStopped: (session: string): string =>
    `So an agent may still run, and the session ${session} was not ended. Every other agent is stopped, and what it wrote ` +
    'stays in its copy of the project. End the session again once none runs.',
}

/** The name of the step, as the log and the stored report of a fault give it. */
export const askAboutAgents = 'ask what becomes of the agents that run'
export const askAboutReports = 'see that each report was judged'
export const askAboutStages = 'see that each stage of the review was closed'
