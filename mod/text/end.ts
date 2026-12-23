// What `end` answers.

const unchanged = 'Nothing was changed.'

export const endTexts = {
  // Why nothing ends
  noSession: `No session of a work is open in this conversation, so there is none to end. ${unchanged}`,
  running: (session: string, agents: readonly string[]): string =>
    `The session ${session} goes on, since these agents still run: ${agents.join(', ')}. ${unchanged} End the session again once each of them is done.`,
  /** `told` is the sentence on a file that says whether an agent runs. */
  notKnown: (session: string, told: string): string =>
    `${told} So its agent counts as running, and the session ${session} goes on. ${unchanged}`,
  /** `told` is the sentence on why `work.json` was not written. */
  notEnded: (session: string, told: string): string =>
    `${told} So the session ${session} has not ended. What was already removed stays removed. End the session again: it goes on from there.`,

  // What became of it
  ended: (session: string): string => `The session ${session} has ended.`,
  workEnded: (work: string): string => `The work ${work} has ended.`,
  /** Behind one of the two, for a person who is away. */
  readReply: "Claude's last message says what came of it and what is yours to do.",
  /**
   * `why` says what stays, a tree or a part of it, and why. It may end with Git's own words, so the way on stands before
   * it. `agent` is `null` where only the log knows of the tree.
   */
  stays: (agent: string | null, why: string): string =>
    `Something of ${agent ?? 'an agent'} stays on this computer. If you need nothing in it, close the programs that use it ` +
    `and tell Claude to remove it. ${why}`,
  /** Of an agent that was stopped for this end. `tree` is the path of its copy of the project. */
  stopped: (agent: string, tree: string): string =>
    `${agent} was stopped before it was done. Its copy of the project stays at ${tree}. If you do not need it, ` +
    'tell Claude to remove it.',
  /** In front of what became of the files of a runner whose order names no path. */
  changedNothing: (agent: string): string =>
    `${agent} was to change nothing in the project, so the files it left are no part of the work.`,
  /** `told` is the sentence on why `plan.json` was not written. */
  notInPlan: (told: string): string =>
    `${told} So the plan does not say yet what has ended. End the session again: it then writes that into the plan.`,
}

/** The names of the steps, as the log and the stored report of a fault give them. */
export const endSteps = {
  maskWords: "take secrets out of the person's words",
  note: "write a step of the end into the work's log",
  endsWork: "end the work on the person's word",
  clear: "remove the agents' trees that hold nothing",
  giveUp: "keep what an agent left and remove the agent's tree",
  record: 'record the end',
  sweep: "delete the old working files and the session's merged Git branch",
  tell: 'tell the person who is away',
  handback: 'put the handback together',
}

/** Why a runner's work is given up, as the log then holds it. */
export const endReason = (session: string): string => `The session ${session} ended.`
