// The question `end` puts to the person where agents still run, and what it says of the answer.

/** `A`, `A and B`, `A, B and C`. */
const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`

export const endPartTexts = {
  /** `work` is its name where the person ends the whole of it, and otherwise `null`. */
  question: (session: string, work: string | null, agents: readonly string[]): string =>
    `${work === null ? `The session ${session}` : `The work ${work}`} is to end, and ` +
    `${agents.length === 1 ? 'this agent still runs' : 'these agents still run'}: ${listed(agents)}. ` +
    'What should Claude do? If you stop an agent, what it wrote so far stays in its own copy of the project and is not merged.',
  wait: 'Wait until they are done',
  stop: 'Stop them and end it',
  stay: 'Do not end it now',

  // Why it does not end
  stays: 'Nothing was ended, as the person said, and nothing was changed. The agents go on.',
  /** The person's own words in place of one of the three answers. */
  answered: (words: string): string => `The person answered: "${words}".`,
  /** Behind the sentences on each agent that did not stop and each file that could not be read. */
  notAllStopped: (session: string): string =>
    `So an agent may still run, and the session ${session} was not ended. Every other agent is stopped, and what it wrote ` +
    'stays in its copy of the project. End the session again once none runs.',
}

/** The name of the step, as the log and the stored report of a fault give it. */
export const askAboutAgents = 'ask what becomes of the agents that run'
