// What is said of an agent that gives no sign, and of a command an agent left running.

export const watchTexts = {
  step: 'look for agents that give no sign',
  /** In front of the notice, which the person sees too. */
  opening: 'Orchestra wrote this for Claude, who tells the person where something waits for them.',
  /** For the coordinator. `isWaiting` is whether the agent has ended its turn and waits for a command of its own. */
  silent: (name: string, minutes: number, isWaiting: boolean): string =>
    isWaiting
      ? `${name} has waited ${String(minutes)} minutes for a command of its own, longer than agents usually wait. Send ${name} a message: to look at what the command wrote, to wait on where it goes on, and else to stop it and file its report.`
      : `${name} has been in one step for ${String(minutes)} minutes, longer than a sound one takes. See what that step is. Where it waits for the person, tell them. Else stop ${name} and send it a message, which continues it.`,
  /** The same where the last sign of it was a prompt for the person. The program is not told whether they have answered. */
  asked: (name: string, minutes: number, tool: string, about: string): string =>
    `${name} asked the person whether it may use ${tool} for ${about}, and nothing has come from it since, for ${String(minutes)} minutes. Tell the person what it asks, which may still wait for their yes or no, and do not stop ${name} for it: once they answer, it goes on by itself. Only where they answered long before this and status has not heard from ${name} since, or where away is set, stop ${name} and send it a message, which continues it.`,

  stopMoved: 'stop the commands that Claude Code moved to the background',
  /** For the agent as it files its report, and for the coordinator at its end. */
  stopped: (count: number): string =>
    count === 1
      ? 'A command of this agent that Claude Code had moved to the background still ran, so orchestra stopped it, and it gave no result.'
      : `${String(count)} commands of this agent that Claude Code had moved to the background still ran, so orchestra stopped them, and they gave no result.`,
}
