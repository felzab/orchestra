// What is said of the folder a work is built in, and of the copies agents have of it.

export const copyTexts = {
  gone: 'The copy of the project that this agent worked in is gone, so it cannot go on. Send a new agent.',
  /** Past a fault of orchestra's own. */
  broke: 'Orchestra could not make a copy of the project for this agent. Make the same call once more.',
  runs: 'its agent is still at work',
  unlisted: 'a folder in it could not be looked through for links, which Git would follow',
  /** `why` is a clause of these, or Git's own words. */
  stays: (path: string, why: string): string => `The copy of the project at ${path} was not removed: ${why}.`,
  others: (paths: readonly string[]): string =>
    `These copies of the project belong to agents that did not check this work, so they stand as they are: ${paths.join(', ')}.`,
}
