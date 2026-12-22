// What `end` answers.

const unchanged = 'Nothing was changed.'

export const endTexts = {
  // Why the session goes on
  noSession: `No session of a work is open in this conversation, so there is none to end. ${unchanged}`,
  endedAlready: (session: string): string => `The session ${session} has ended already. ${unchanged}`,
  running: (session: string, agents: readonly string[]): string =>
    `The session ${session} goes on, since these agents still run: ${agents.join(', ')}. ${unchanged} Make the same call once each of them has ended.`,
  /** `told` is the sentence on a file that says whether an agent runs. */
  notKnown: (session: string, told: string): string =>
    `${told} So its agent counts as running, and the session ${session} goes on. ${unchanged}`,
  /** `told` is the sentence on why `work.json` was not written. */
  notEnded: (session: string, told: string): string =>
    `${told} So the session ${session} has not ended. What was already removed stays removed, and the same call goes on from there.`,

  // What became of it
  ended: (session: string): string => `The session ${session} has ended.`,
  /** `why` says what stays, a tree or a part of it, and why. */
  stays: (agent: string, why: string): string => `Not everything of ${agent} could go. ${why}`,
  /** `told` is the sentence on why `plan.json` was not written. */
  notInPlan: (told: string): string => `${told} So the plan does not say yet that the session has ended.`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const endSteps = {
  giveUp: "keep what an agent left and remove the agent's tree",
  sweep: "delete the old working files and the session's merged Git branch",
}

/** Why a runner's work is given up, as the log then holds it. */
export const endReason = (session: string): string => `The session ${session} ended.`
