// What `end` answers.
import { quote } from './work.ts'

const unchanged = 'Nothing was changed.'

/** The command that makes a folder as it was before a work: back to where it stood, or over the commits since. */
export const wayBack = {
  to: (stoodOn: string): string => `git switch --no-overwrite-ignore ${/^[0-9a-f]{40,}$/.test(stoodOn) ? '--detach ' : ''}${stoodOn}`,
  over: (beganAt: string): string => `git revert --no-edit ${beganAt}..HEAD`,
}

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
  /** For Claude, of a work that began on a branch of the person's with commits that the base, `main`, lacks. */
  goesInto: (branch: string, { branch: base, main }: { readonly branch: string; readonly main: string }): string =>
    `This work began on the Git branch "${base}", which holds commits that "${main}" lacks. So bring "${branch}" into "${base}", also ` +
    `by a pull request, and into "${main}" only where the person said so.`,
  /** For Claude, behind the person's words that the work ends. `branch` is that of the work, `null` where it is the folder's own. */
  giveUp: (command: string, branch: string | null): string =>
    'Where these words give the work up, and do not call it good enough, merge nothing. Commit what is still open of yours, then ' +
    `put their folder back by \`${command}\`. ` +
    // In the folder's one branch the person's own commits can stand between those of the work.
    (branch === null ? 'Where the person made commits of their own since, revert yours alone. ' : '') +
    'Their files are then as this session found them, and ' +
    `${branch === null ? 'the earlier Git commits keep' : `the Git branch "${branch}" keeps`} what was built.`,
  /** Behind one of the two, for a person who is away. */
  readReply: "Claude's last message says what came of it and what is yours to do.",
  /**
   * `why` says what stays, a tree or a part of it, and why. It may end with Git's own words, so the way on stands before
   * it. `agent` is `null` where only the log knows of the tree, and `why` is then `ofNobody`.
   */
  stays: (agent: string | null, why: string): string =>
    `A copy of the project that ${agent === null ? 'an agent' : `the agent ${agent}`} worked in is still on this computer, ` +
    `whole or in part. If you need nothing from it, tell Claude to remove it. ${why}`,
  ofNobody: (path: string, branch: string): string => `It lies at ${path}, on the Git branch ${branch}.`,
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
  sweep: "delete the old working files and the session's merged Git branch, or say where it goes",
  tell: 'tell the person who is away',
  sayWayBack: 'say how the folder comes to be as before',
}
