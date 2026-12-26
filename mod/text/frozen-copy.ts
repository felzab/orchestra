/** What Claude reads of what the readers of the review read: its making, its end, and the reading of a fix. */
import { workTexts } from './work.ts'

const said = (words: string): string => `Git said:\n${workTexts.quote(words.trim())}`
const listed = (names: readonly string[]): string => names.join(', ')
const again = 'Then make the same call again.'

/** Behind whom a call waits for: those of them who read in place of another one and whom nobody has sent out. */
const ofUnsent = (names: readonly string[]): string =>
  names.length === 0 ? '' : ` Nobody has gone out as ${listed(names)} yet: take that order back with \`discard\`, and make the same call at once.`

export const frozenTexts = {
  // Why there is nothing to read
  inTheWay: (tree: string): string =>
    `The folder ${tree} holds something, and Git does not know it as the copy of the project for this reading. Orchestra ` +
    `left it as it is. Look at what lies there, and move it elsewhere. ${again}`,
  notMade: (tree: string, words: string): string =>
    `Git could not make the copy of the project for the readers at ${tree}. ${said(words)}`,
  notMoved: (tree: string, words: string): string =>
    `Git could not bring the copy of the project at ${tree} to the commit with the fix. Close the stage, and then ` +
    `make the same call again, which makes the copy anew. ${said(words)}`,
  notWritten: (file: string, words: string): string => `Git could not write what was changed into ${file}. ${said(words)}`,
  noResult: 'The work is in no Git commit, and no judged report names a file that holds its result, so there is nothing to read.',
  lostResults: (paths: readonly string[]): string =>
    `These are no files that can be read, though they were named as the result: ${listed(paths)}. Nothing was copied for ` +
    `the readers. ${again}`,

  // The end of a stage
  noSession: 'No session of a work is open in this conversation, so there is no stage of a review to end or to go on with.',
  noneOpen: (stage: string, item: string | null): string =>
    `No stage "${stage}"${item === null ? '' : ` for ${item}`} is open in this session, so there was nothing to close.`,
  closedName: (name: string): string => `The stage ${name} is closed.`,
  /** `tree` is the copy of the project that went, or `null` where the stage had none of its own. */
  closed: (name: string, tree: string | null): string =>
    `${frozenTexts.closedName(name)} ` +
    (tree === null ? 'There was no copy of the project to remove.' : `The copy of the project at ${tree} is removed.`),
  /** Beside `closed`. */
  nobodyWent: (name: string): string => `Nobody had gone out for the stage ${name}, so its orders were taken back, and nobody has read it. Where it is to be ` +
    'read after all, call this stage again without "end".',
  /** The evidence with which a start that was held back closes in the ledger. */
  orderGone: 'Its order was taken back before it could start.',
  staysOpen: (name: string, whys: readonly string[]): string =>
    `The stage ${name} stays open, and nothing of it was removed. ${whys.join(' ')}`,
  notReported: (names: readonly string[]): string =>
    `Not reported yet: ${listed(names)}. Wait for each that runs, and send out each that has not begun, or take its order back with \`discard\` where it took up the work of another reader and nobody needs it.`,
  notJudged: (names: readonly string[]): string => `Not judged yet: ${listed(names)}. Call "judge" on each.`,
  /** What readers left, each with the name of the one that did. `names` is what the call names beside its stage. */
  notRead: (stage: string, left: readonly { readonly of: string; readonly what: string }[], names: string): string =>
    `Left unread and given to nobody: ${left.map(({ of, what }) => `${what} (${of})`).join('; ')}. Call \`review\` once more with ` +
    `the stage \`${stage}\`${names}, which ${stage === 'slice' ? 'has it read anew' : 'orders one more reader for just that'}.`,
  /** The words of the bar at the end of a session, which stand before the person too. */
  sessionStaysOpen: (session: string, names: readonly string[]): string =>
    `The session ${session} was not ended, since a part of its review is still open: ${listed(names)}. Tell Claude to ` +
    'close what is open of the review, which also removes the copy of the project that was read for it, and then to end ' +
    'the session.',

  // The reading of a fix
  noStage: (stage: string): string => `This session has given nothing to readers at the stage "${stage}", so nobody can read a fix there.`,
  noFix: (named: string): string =>
    `"${named}" is neither an agent that has started in this work nor a Git commit here. Name the agent that made the fix, or its commit.`,
  noCommit: 'The fix, or what was read before it, is in no Git commit, so there is no change to show. Ask the reader yourself, by a message that names the files.',
  runs: (name: string): string => `${name} still works, so its fix is not whole yet. Make the same call once it has reported.`,
  treeGone: (name: string): string =>
    `The copy of the project in which ${name} worked is gone, so its fix cannot be read there. Where the fix is merged, name its Git commit in place of the agent.`,
  nothingNew: (name: string): string =>
    `The Git branch of ${name} holds nothing that is new to the reader and not merged yet. Where the fix is merged, name its Git commit in place of the agent.`,
  /** Of a commit of the coordinator's. */
  readBefore: (commit: string): string =>
    `It has read the Git commit ${commit} already, with all that belongs to this fix. There is nothing new to read.`,
  noFindings: (stage: string): string =>
    `No finding of a reader at the stage "${stage}" waits for this fix, so there is nobody to ask. Where the reader has read ` +
    'this fix already, nothing is left to do. Where it is a commit of your own that is not recorded yet, record it with ' +
    '"land" first, for the item the finding was given to.',
  /** Before the copy of the project moves on under readers. */
  stillRead: (name: string, readers: readonly string[], unsent: readonly string[]): string =>
    `The copy of the project of the stage ${name} cannot move on to the fix, since these have not reported yet: ${listed(readers)}. ` +
    `Nothing was changed. Make the same call once each has.${ofUnsent(unsent)}`,
  finderReads: (readers: readonly string[], unsent: readonly string[]): string =>
    `Not reported yet: ${listed(readers)}. A reader takes one fix at a time, so nothing was prepared. Make the same call once ` +
    `the report is there.${ofUnsent(unsent)}`,
  /** What `override` passes. `commit` is where the copy stands, for a fix that was prepared before. */
  otherFix: (name: string, commit: string, readers: readonly string[]): string =>
    `The copy of the project of the stage ${name} stands at the Git commit ${commit}, for an earlier fix that these have not ` +
    `reported on yet: ${listed(readers)}. A second fix would move that copy on under them, so nothing was changed. Send the ` +
    `message for the earlier fix if you have not: \`review\` with "fix" as "${commit}" gives it again. Then make this call ` +
    'once each has reported. Only where that message was never sent and is not needed any more, "override" passes this.',
  send: (reader: string, message: string): string =>
    `Send ${reader} this message as it stands, and prepare no other fix for it before it has reported:\n\n${message}`,
  /** Before the call that starts a new agent. */
  sendFresh: (reader: string): string =>
    `Do not wake ${reader} for this: its conversation is long and more than five minutes old, so a new agent reads the fix in ` +
    'its place for less. Prepare no other fix for it before that one has reported.',
  /** In the order of such an agent that has a tree of its own, since the message names another one. */
  tryThere: 'Try things out there alone: the tree that the coordinator names below is for others too, so read in it and change nothing.',
  /** In that order where whoever found the faults had used the work. `page` is that of the job of whoever uses a result. */
  useFor: (page: string): string =>
    `Whoever found the faults had used the work, so use it here too, as \`${page}\` says: go through each flow that the fix touches, from its first step to its last. ` +
    'Under `done` name each of these runs with its commands, also where every step ended well. What you cannot run here goes in `notVerified`.',
  /** Before the same call once more. */
  sendYet: (reader: string): string => `Nobody has gone out yet to read this fix in place of an earlier reader. Start ${reader} now:`,
  openAgain: (name: string): string =>
    `The stage ${name} is open again, since its copy of the project was needed once more. Close it when the reading is judged.`,
}

/** Each step, as the log and the stored report of a fault name it. */
export const stageSteps = {
  look: 'see who still reads',
  clear: 'take back orders nobody went out with',
  remove: 'remove the copy the readers read',
  record: 'note in the record what became of the stage',
  findFix: 'find the fix and what it mends',
  move: 'bring the copy to the commit with the fix',
  write: 'write what the fix changed',
}
