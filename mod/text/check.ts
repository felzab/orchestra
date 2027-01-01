// What the program says of the check of a work: one conversation builds it, and fresh agents look at it.
import { errandLines, linesOfLargeCheck, linesOfOwnSize, placeLine } from '../core/check.ts'

/** The line behind the prompt by which one harm alone is given. */
const harmLine = `${errandLines.harm} `

/** Behind what has a small wish looked at. */
const ofOwnSize = `Where the wish changes more than about ${String(linesOfOwnSize)} lines, call end first, which gives the call of a whole check.`

export const checkTexts = {
  // The call and its order
  description: 'Check the finished work',
  /**
   * The order of whoever checks. How it is done stands in agents/check.md. `from` is `null` without Git, and left out for a
   * review, before which nothing was changed.
   */
  order: (answers: string, from?: string | null): string =>
    [
      `What the person asked for and answered, in their own words, a line each: ${answers}`,
      ...(from === undefined
        ? []
        : from === null
          ? ['The result is in no commit of Git.']
          : [`The state before: commit ${from}. The state to check is the commit your copy stands on.`]),
    ].join('\n'),
  /** Behind it for what was built after a check, whose commit is the state before. What a later part breaks is mostly what stood before it. */
  furtherPart: 'Read first what came since, and then try whether each thing they asked for before still works.',
  /** Behind it for whoever goes out in place of one whose conversation would cost more to wake. `notOpened` are the files that one left. */
  inPlace: (agentId: string, reports: readonly string[], message: string | null, notOpened: string | null): string =>
    `${placeLine(agentId)} What that one found stands in ${reports.join(', ')}. ` +
    (message === null ? '' : `The message to it is yours now: ${message}. `) +
    'Check what changed since the state before, and what the change broke elsewhere. ' +
    (notOpened === null ? '' : `That one did not open these files, so read them whole too: ${notOpened}. `) +
    'Of the rest read only what this needs.',
  missingHarm: `${harmLine}I am told that everything is finished, although something I asked for is missing and nobody says so.`,

  /** `call` is the `Agent` call as it stands. */
  makeCall: (call: string): string => `Once all is built and committed, make this call as it stands:\n${call}`,
  callForReview: (call: string): string =>
    `For a review, make this call at once, for each share its own, with where that stands behind its prompt:\n${call}`,
  /** Of a review, for `shares` that nobody has read. */
  unreadShares: (shares: readonly string[]): string =>
    [
      'This of the review has no answer that counts: whoever was sent for it gave none, was cut off, or is still at work in another conversation:',
      ...shares.map((share) => (share === '' ? '- all of it, by the call as it stands' : `- "${share}"`)),
    ].join('\n'),
  giveAgain: (call: string): string =>
    `Make this call at once, for each of these its own, with the words between the quotation marks behind its prompt:\n${call}`,
  isChecking:
    'An agent checks the work now and sees nothing of what comes after it went out. Once it has answered, end says what is still to be checked.',
  /** Somebody who knows the work looks at a wish. */
  sendWish: (agentId: string, answers: string): string =>
    `Once the wish is built and committed, send ${agentId}, who knows the work, this one message in place of a check: ` +
    `"They have a further wish, in the last lines of ${answers}. Your copy stands on the new commit. Check what changed, and what it broke elsewhere." ${ofOwnSize}`,
  callForWish: (call: string): string =>
    `Once the wish is built and committed, make this call as it stands. ${ofOwnSize}\n${call}`,

  // Why an agent does not start
  needsCopy: (call: string): string =>
    `Whoever checks a work gets a copy of the project. Make this call in its place:\n${call}`,
  nothingToCheck:
    'This check has nothing to look at, since no commit changed anything. Commit the result, or write behind the prompt where it stands, and make the same call again.',
  /** Where nobody was sent to read how a large work is made. `call` is the one that sends somebody. */
  unread: (call: string): string =>
    `More than ${linesOfLargeCheck.toLocaleString('en')} lines are to be checked, and nobody has read how they are made. First make the call below, alone, and wait for its answer. ` +
    'Correct what of it is true, by section 5 of the start page, and commit. ' +
    'Then make your own call again, the one for all of the work with one more line behind its prompt, "Two things kept here: " and two things the work stores. ' +
    'Beside that one go out at once those with "Make this happen: " that section 5 names for so many lines. ' +
    `Where most of these lines are data, were written by a program or came in with a merge, make your own call again at once, and it goes out.\n${call}`,
  rests: (agentId: string, call: string): string =>
    `The message was not sent, since a fresh agent is to look in the place of ${agentId}. Make this call, which holds your message:\n${call}`,
  /** Behind it for one that had one harm alone. */
  sameHarm: `Put the line "${harmLine}" of its first call behind the prompt.`,

  /** Beside an answer, for `files` that nobody has read, or where it does not say it: `files` is empty then. */
  notOpened: (agentId: string, files: string): string =>
    (files === ''
      ? `The answer of ${agentId} does not say which files of its share it left unopened: ask it by one message, and have those read too.`
      : `${agentId} did not open these files of its share: ${files}. Have them read, by one message to it or by a new agent with them behind its prompt.`) +
    ' Do so before the work ends or you give the answer. Only what the person agreed to leave out stays unread, and you name it to them.',

  // Why `end` keeps a work open
  /** `left` holds a `notOpened` for each agent. */
  leftUnread: (left: readonly string[]): string => `${left.join('\n')}\nOnce that is read, call end again. It holds for this once.`,
  notChecked: (call: string): string =>
    'Nobody has checked this work since the last wish. Commit what you built, make this call as it stands, correct what it finds, and call end again. ' +
    `Where the person says that the work ends here without a check, give their words in endsWork.\n${call}`,
  partNotChecked: (call: string): string =>
    `More was built since the check than a correction, and nobody has looked at it. Commit what stands, and make this call as it stands:\n${call}`,
  beside: {
    own: (call: string): string =>
      `One more agent is to look beside the check. Make this call with one line behind its prompt, "${harmLine}" and the one harm that would be worst:\n${call}`,
    /** The call holds `missingHarm`. */
    missing: (call: string): string =>
      `So large a check needs one more agent beside it. Of a stage, say before the last line of the prompt what a later one brings. Make this call:\n${call}`,
    both: (call: string): string =>
      `So large a check needs two more agents beside it. Make this call, unless one with its last line has answered, and the same call with "${harmLine}" and the one harm that would be worst in place of that line, unless that one has. ` +
      `Of a stage, say before the last line what a later one brings:\n${call}`,
  },
  wishNotSeen: (way: string): string => `Nobody has looked at the last wish. Commit what stands. ${way}`,
  /** `lines` is `null` where Git counts none in a file that changed. */
  correctionNotSeen: (agentId: string, lines: number | null): string =>
    `Since the check ${lines === null ? 'a file changed in which Git counts no lines' : `${String(lines)} lines changed`}, and nobody has looked at that. ` +
    `Commit what stands, send ${agentId} one message with all points to try again, have it look for what the correction broke, and call end again.`,
  correctionInPlace: (call: string): string =>
    `Nobody has looked at the correction. Commit what stands, and make this call, with the points to try again behind its prompt:\n${call}`,
}
