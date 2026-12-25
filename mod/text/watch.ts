// What is said of an agent that gives no sign, and of a command an agent left running.

export const watchTexts = {
  step: 'look for agents that give no sign',
  /** For the coordinator. `isWaiting` is whether the agent has ended its turn and waits for a command of its own. */
  silent: (name: string, minutes: number, isWaiting: boolean): string =>
    isWaiting
      ? `${name} has waited ${String(minutes)} minutes for a command of its own, longer than a sound one takes. Send ${name} a message: to look at what the command wrote, to wait on where it goes on, and else to stop it and file its report.`
      : `${name} has been in one step for ${String(minutes)} minutes, longer than a sound one takes. See what that step is. Where Claude Code may be asking the person to allow it, tell them. Else stop ${name} and send it a message, which continues it.`,

  stopMoved: 'stop the commands that Claude Code moved to the background',
  /** For the agent as it files its report, and for the coordinator at its end. */
  stopped: (count: number): string =>
    count === 1
      ? 'A command of this agent that Claude Code had moved to the background still ran, so orchestra stopped it, and it gave no result.'
      : `${String(count)} commands of this agent that Claude Code had moved to the background still ran, so orchestra stopped them, and they gave no result.`,
}
