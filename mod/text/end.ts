// What `end` answers.
import { quote } from './work.ts'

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

  /** Where `nextStage` was given for a work that goes by a plan. */
  stageOfPlan: `This work goes by a plan, which holds its further sessions: \`plan\` takes the next one, and \`nextStage\` is not for it. ${unchanged} Call \`end\` again without that field.`,
  /** `told` is the sentence on why `work.json` was not written, once the session had ended. */
  stageNotKept: (told: string): string => `${told} So the next stage is not written down. Make the same call again.`,

  // A next stage that is no longer wanted
  /** `stage` is in the person's words or Claude's, so it stands quoted. */
  stageDropped: (work: string, stage: string): string =>
    `The next stage of the work ${work} is taken away, and no later start names it. What was built before stays. It was to build:\n${quote(stage)}`,
  /** `told` is the sentence on why `work.json` was not written. */
  stageNotDropped: (work: string, told: string): string =>
    `${told} So the next stage of the work ${work} still stands. Make the same call again.`,
  /** Where several works of the folder have one. */
  whichStage: (works: readonly string[]): string =>
    `These works of this folder each have a next stage: ${works.join(', ')}. This call cannot say which one is meant. ${unchanged} ` +
    'Begin the one the person no longer wants by `open`, with the fields that `begin` gives, and then make this call again: it ends that work.',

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
    `A copy of the project that ${agent === null ? 'an agent' : `the agent ${agent}`} worked in is still on this computer, ` +
    `whole or in part. If you need nothing from it, tell Claude to remove it. ${why}`,
  /**
   * Of an agent that was stopped, ended with an error or was not seen to end. `tree` is the path of its copy of the project,
   * in which Git names nothing: https://code.claude.com/docs/en/worktrees, "Clean up subagent and background session
   * worktrees".
   */
  stopped: (agent: string, tree: string): string =>
    `The agent ${agent} was stopped, or broke off, before it was done. Its copy of the project stays at ${tree}. ` +
    'Claude Code may delete it after some weeks. Tell Claude to keep it if you want it for longer, or to remove it if ' +
    'you do not need it.',
  /** Of an agent whose work the person said to keep. `tree` is `null` where its copy is gone and the branch alone is left. */
  kept: (agent: string, branch: string, tree: string | null): string =>
    `What the agent ${agent} left stays, as you said, ` +
    `${tree === null ? `on its Git branch ${branch}` : `in its copy of the project at ${tree}`}. ` +
    'Once you no longer need it, tell Claude to remove it.',
  /** In front of what became of the files of a runner whose order names no path. */
  changedNothing: (agent: string): string =>
    `${agent} was to change nothing in the project, so the files it left are no part of the work.`,
  /** `told` is the sentence on why `plan.json` was not written. */
  notInPlan: (told: string): string =>
    `${told} The session has ended all the same; only the plan does not say so yet. To put that right, type ` +
    '`/orchestra:do end`.',
  /** Behind the sentences on what did not reach the project's list. */
  listNotWhole: (session: string): string =>
    `So the session ${session} has not ended yet, since no later start would show what is missing in the list. End the ` +
    'session again: it goes on from there.',
  /** The same where the work had ended before. */
  listStillNotWhole: 'Type `/orchestra:do end` once more: it adds what is missing in the list.',
}

/** The names of the steps, as the stored report of a fault gives them. The log gives `endsWork` beside the person's words. */
export const endSteps = {
  maskWords: "take secrets out of the person's words",
  note: "write the person's words into the work's log",
  endsWork: "end the work on the person's word",
  giveUp: "keep what an agent left and remove the agent's tree",
  sweep: "delete the old working files and the session's merged Git branch",
  tell: 'tell the person who is away',
  unsetWindow: 'unset the window',
}

/** Why a runner's work is given up, as the log then holds it. */
export const endReason = (session: string): string => `The session ${session} ended.`
