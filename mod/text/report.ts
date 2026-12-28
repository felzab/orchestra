/** What a person reads on the page of an agent's answer, `reports/<NAME>.<round>.md`, and what Claude receives at the agent's end. */
export const reportTexts = {
  title: (name: string, round: number) => `# ${name} · round ${String(round)}`,
  filed: (at: string) => `Filed at ${at}.`,
}

/** What Claude receives at the end of whoever checks, each text written by the program around the answer. */
export const endTexts = {
  /** The answer, whole. */
  answered: (name: string, text: string, page: string): string => `${name} answers, and \`${page}\` keeps it:\n\n${text.trim()}`,
  /** Of one that was stopped or broke after its answer, as where a command of its own had woken it. */
  answerStands: (name: string, page: string): string => `${name} has ended. Its answer from before stands at \`${page}\`.`,
  /** An agent that ended with an error, of which the program keeps no word. */
  failed: (name: string) => `${name} ended with an error and gave no answer. Its copy and its record stay as they are.`,
  stopped: (name: string) => `${name} was stopped before it answered. Its copy and its record stay as they are.`,
  /** After `failed` and `stopped`, on the same line, where nothing holds a message to the agent. */
  continues: 'A message to it continues it.',
  /** Where another conversation took the folder, whose files this one may not write. */
  notKept: (name: string) => `${name} has ended. Its answer was not kept, since another conversation has taken the folder.`,

  // What an end adds after `/orchestra:stop finish`
  /** Where nobody can tell whether it is the last end, after the file that could not be read. */
  notCounted:
    "The person waits to change the account: tell them that orchestra cannot tell whether one of its agents still works, and that Claude Code's list of background tasks shows it.",
  /**
   * The last end after `/orchestra:stop finish`, whoever stopped the agent: what the coordinator does, and what it tells the
   * person, whom the program notifies itself. `steps` are the registry's.
   */
  lastEnded: (steps: string) =>
    [
      "That was the last of orchestra's agents at work, and the person waits to change the Claude account.",
      'Take in what needs no new agent, start nothing else, and ask the person nothing.',
      'Then tell the person these words, as they stand, in your reply:',
      endTexts.canChangeNow,
      steps,
    ].join('\n'),
  /** What the person is told at the last end after `/orchestra:stop finish`, by the reply and by a notification. */
  canChangeNow: 'The last agent has ended, so you can change the account now.',
  /**
   * The line that names every dispatch that waits for a free place, the one that has waited longest first, each with the
   * id of its ledger entry.
   */
  slotFree: (waiting: readonly { readonly agent: string; readonly id: string }[]) => {
    const [first] = waiting
    const named = waiting.map(({ agent, id }) => `${agent} (${id})`).join(', ')
    const these = waiting.length === 1 ? 'Waits' : 'Wait, the longest first,'
    return `${these} for a free place: ${named}. An agent has ended, so the dispatch of ${first?.agent ?? ''} may go out now: make the Agent call for it again.`
  },
}

/** The steps of the end of an agent, as a fault names the one that broke. */
export const endSteps = {
  findAgent: 'read which work the agent belongs to',
  readRecord: "read the agent's record",
  readAnswer: "read the agent's answer",
  writeRecord: "write the agent's record",
  writeAnswer: "write the agent's answer",
  writePage: "write the page of the agent's answer",
  writeLog: 'write the line of the log',
  nameWaiting: 'name the dispatch that waits',
  countRunning: 'count the agents that still work',
}
