// What the program says where a work has no plan, so that one conversation builds it and fresh agents check it.
import { namedAtMost } from './end-waiting.ts'
import { moment } from './holder.ts'

/** In the order of whoever checks. */
export const checkOrderTexts = {
  task: 'What you check',
  request: (path: string): string => `The person's own words: \`${path}\`. A later sentence holds over an earlier one.`,
  rulings: (path: string): string => `What they answered: \`${path}\`, the newest line last.`,
  change: (base: string, commit: string): string =>
    `All that was made: \`git diff ${base} ${commit}\` in your copy, which stands at ${commit}.`,
  /** Of a result that no commit holds. */
  noCommit: (folder: string): string =>
    `Nothing of it is in a commit. What was made stands in \`${folder}\` or where the notes below say, and you try it out on a copy of your own.`,
  later: 'Where a message names a later commit, bring your copy to it first: `git checkout --detach <commit>`.',
  answer: 'Your last message is your answer and reaches whoever sent you as you write it. Call no `report`.',
}

const agents = (count: number): string => (count === 1 ? 'A fresh agent' : `${String(count)} fresh agents`)
const lines = (count: number): string => (count === 1 ? '1 line' : `${String(count)} lines`)

/** The files by their names, and of many the first alone. */
function files(paths: readonly string[]): string {
  const named = paths.slice(0, namedAtMost).map((path) => `\`${path}\``)
  const rest = paths.length - named.length
  return [...named, ...(rest === 0 ? [] : [`${String(rest)} more`])].join(', ')
}

interface Changes {
  readonly paths: readonly string[]
  readonly changedLines: number
  /** Whether one changed in which Git counts no lines. */
  readonly hasUncounted: boolean
}

export const simpleTexts = {
  // What `open` says
  /** `call` is the `Agent` call as it stands. */
  makeCall: (call: string): string =>
    `Once all is built and committed, make this call, with your own lines behind its prompt:\n${call}`,

  /** Behind the result of the call, where the work has outgrown one conversation. */
  grown: (count: number): string =>
    `This has grown to ${lines(count)}, more than one agent was ever tried on. Tell the person, and go over to a plan.`,

  // How far it is, in `status` and `begin`
  noneYet: 'Nothing is committed yet.',
  built: (commits: number): string => `Built so far: ${commits === 1 ? '1 commit' : `${String(commits)} commits`}.`,
  uncheckedYet: 'Nobody has checked it yet.',
  checking: (count: number): string => (count === 1 ? 'One agent is checking it.' : `${String(count)} agents are checking it.`),
  /** `since` is `null` where the result is in no commit. */
  checkedAt: (at: string, since: Changes | null): string => {
    if (since === null) return `Checked ${moment(at)}.`
    const { paths, changedLines, hasUncounted } = since
    if (paths.length === 0) return `Checked ${moment(at)}. Nothing changed since.`
    const what = hasUncounted ? (paths.length === 1 ? '1 file' : `${String(paths.length)} files`) : lines(changedLines)
    return `Checked ${moment(at)}. ${what} changed since, which nobody has looked at.`
  },

  // Why `end` keeps the session open
  unchecked: (call: string): string =>
    `Nobody who did not build it has checked it yet. Commit what stands, and make this call, with your own lines behind its prompt:\n${call}`,
  oneMore: (name: string): string => `One more is asked for here, \`${name}\`, with the harm it is to make happen.`,
  /** `serious` is `null` where an answer does not give the number, and `changed` where Git counts no lines in a file. */
  lookAgain: (name: string, serious: number | null, changed: number | null, commit: string | null): string =>
    [
      serious === null
        ? 'The check does not say how many points are serious'
        : `The check called ${String(serious)} ${serious === 1 ? 'point' : 'points'} serious`,
      `, and ${changed === null ? 'a file in which Git counts no lines' : lines(changed)} changed since. `,
      `Send \`${name}\` one message with ${commit === null ? '' : `the commit ${commit} and `}the points, and call \`end\` again.`,
    ].join(''),

  // What nobody checked, once it has ended
  ended: (work: string): string => `The work ${work} has ended.`,
  onlyWords: 'Nobody checked it, since only words or a look changed. Say so.',
  notChecked: 'Nobody who did not build it has checked it. Say so.',
  /** `again` is whether somebody looked a second time, at the commit `last`. */
  checked: (count: number, first: string | null, last: string | null, again: boolean): string =>
    `${agents(count)} checked it${first === null ? '' : ` at ${first}`}` +
    `${again ? ` and looked again${last === null ? '' : ` at ${last}`}` : ''}.`,
  nothingSince: 'Nothing changed since then.',
  since: (count: number, paths: readonly string[]): string =>
    `Since then ${lines(count)} changed in ${files(paths)}, which nobody has looked at.`,
  inNoCommit: (paths: readonly string[]): string => `In no commit, and looked at by nobody: ${files(paths)}.`,
  notReached: (reports: readonly string[]): string =>
    `What could not be checked stands at the end of ${reports.map((path) => `\`${path}\``).join(', ')}. Say in plain words what nobody looked at.`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const simpleSteps = {
  writeOrder: 'write the order of whoever checks the work',
  askCheck: 'see that somebody checked the work',
}
