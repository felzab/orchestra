// What is said of a command an agent left running.

export const watchTexts = {
  stopMoved: 'stop the commands that Claude Code moved to the background',
  /** For the agent as it files its report, and for the coordinator at its end. */
  stopped: (count: number): string =>
    count === 1
      ? 'A command of this agent that Claude Code had moved to the background still ran, so orchestra stopped it, and it gave no result.'
      : `${String(count)} commands of this agent that Claude Code had moved to the background still ran, so orchestra stopped them, and they gave no result.`,
}
