// What the program says of the check of a work: one conversation builds it, and fresh agents look at it.
import type { Due } from '../core/check.ts'

export const checkTexts = {
  description: 'Check the finished work',
  /** The order of whoever checks. How it is done stands in agents/check.md. `from` is `null` without Git. */
  prompt: (answers: string, from: string | null): string =>
    [
      `What the person asked for and answered, in their own words, a line each: ${answers}`,
      from === null ? 'The result is in no commit of Git.' : `The state before: commit ${from}. The state to check is the commit your copy stands on.`,
    ].join('\n'),
  /** `call` is the `Agent` call as it stands. */
  makeCall: (call: string): string => `Once all is built and committed, make this call as it stands:\n${call}`,
  needsCopy: 'Whoever checks a work gets a copy of the project: make the same call with isolation set to "worktree".',
  due: {
    all:
      'Nobody has checked this work. Commit what you built, make the call that open gave, correct what it finds, then call end again. Where the person says that the work ends here without a check, give their words in endsWork.',
  } satisfies Record<Due, string>,
}
