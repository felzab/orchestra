// The handback: the reply that closes a session, read by the person. Claude gives it whole, in the person's language.
import { asOneLine } from '../core/order.ts'
import type { Amendment, Plan } from '../core/records.ts'
import type { RequirementState } from '../core/requirement-table.ts'

/** A text of the plan or the ledger as one sentence of its own. */
const sentence = (text: string): string => {
  const line = asOneLine(text.trim())
  return /[.!?"]$/.test(line) ? line : `${line}.`
}
const withoutStop = (text: string): string => sentence(text).replace(/\.$/, '')

type Kind = NonNullable<NonNullable<Plan['requirements']>[number]['kind']>
const shownBy: Readonly<Record<Kind, string>> = {
  test: 'by a test',
  command: 'by a command',
  driven: 'by trying it out',
  evaluation: 'by an evaluation',
  reading: 'by a reader',
  look: 'by your own look',
}

/** What became of a requirement, behind their number. */
const became: Readonly<Record<RequirementState, string>> = {
  proven: 'shown to hold',
  built: 'built and not shown to hold',
  open: 'still open',
  carried: 'passed on',
  amended: 'left out by a change of the plan',
  dropped: 'given up on your word',
}

const counted = (counts: readonly (readonly [string, number])[]): string =>
  counts.map(([words, count]) => `${String(count)} ${words}`).join(', ')

export const handbackTexts = {
  /** A part of the handback: its heading and what stands under it. */
  part: (heading: string, lines: readonly string[]): string => `## ${heading}\n\n${lines.join('\n')}`,
  line: (text: string): string => `- ${sentence(text)}`,

  headings: {
    outcome: 'What came of it',
    done: 'What was done, and where',
    checked: 'How it was checked',
    yours: 'What is yours to do',
    left: 'What is left, and who has it',
    amended: 'What was changed in the plan',
    unasked: 'What was done without being asked',
    byHand: 'What was done by hand',
    next: 'How it goes on',
  },

  // What came of it
  ended: (session: string, builds: string | null): string =>
    `The session \`${session}\` is done.${builds === null ? '' : ` What it was for: ${sentence(builds)}`}`,
  states: (states: readonly (readonly [RequirementState, number])[]): string =>
    `What it had to meet: ${counted(states.map(([state, count]) => [became[state], count]))}.`,
  workDone: (work: string): string => `With it the work \`${work}\` has ended.`,
  workStopped: (work: string): string => `The work \`${work}\` has ended here, as you said.`,
  unmet: 'Not finished:',

  // What was done, and where
  nothingDone: "Nothing in the project's own files was changed.",
  /** `title` is `null` for a change outside the plan's items. */
  change: (title: string | null, paths: readonly string[]): string => {
    const shown = paths.slice(0, 3).map((path) => `\`${asOneLine(path)}\``)
    const more = paths.length - shown.length
    const where = [...shown, ...(more > 0 ? [`${String(more)} more`] : [])].join(', ')
    const what = title === null ? 'A change of its own' : withoutStop(title)
    return where === '' ? `- ${what}` : `- ${what}: ${where}`
  },
  onBranch: (branch: string): string => `All of it is on the Git branch \`${branch}\`.`,
  /** The session's own branch is gone, since all of it was merged. */
  merged: (base: string): string => `All of it is merged into the Git branch \`${base}\`.`,
  files: (folder: string): string => `The plan, the reports and the log of the work are in \`${folder}\`.`,

  // How it was checked
  shown: (kinds: readonly (readonly [Kind, number])[]): string =>
    `What had to be met was shown to hold: ${counted(kinds.map(([kind, count]) => [shownBy[kind], count]))}.`,
  noneShown: 'Nothing was written down as shown to hold.',
  unshown: 'Not shown to hold:',
  gate: (commit: string, commands: readonly { readonly command: string; readonly exitCode: number | null }[]): string =>
    `The project's own checks last ran at the Git commit ${commit.slice(0, 7)}: ` +
    `${commands.map(({ command, exitCode }) => `\`${asOneLine(command)}\` ${exitCode === 0 ? 'passed' : 'failed'}`).join(', ')}.`,
  noGate: "The project's own checks did not run in this session.",

  // What is the person's, and what is left
  nothingYours: 'Nothing waits for you.',
  nothingLeft: 'Nothing is left.',
  held: (text: string, holder: string): string => {
    const who = holder === 'coordinator' ? 'Claude' : holder === 'person' ? 'you' : asOneLine(holder)
    return `- ${sentence(text)} With: ${who}`
  },
  /** What the next start does with a tree or a branch that stays, or that the person said to keep it. */
  stays: (isKept: boolean): string =>
    isKept
      ? 'It stays, as you said.'
      : 'It stays, and the next `/orchestra:start` in this folder asks what is to become of it.',
  /** Once the work has ended, only Git still takes in what the branch holds. */
  branch: (branch: string, hasCommit: boolean): string =>
    `Its Git branch is \`${branch}\`` +
    (hasCommit ? ': orchestra merges it no more, now that the work has ended, but Git still can.' : '.'),

  // Automatic updates
  updates: {
    terminal:
      "- If you want new versions of orchestra to come by themselves: type `/plugin`, open Marketplaces, choose orchestra's and turn on auto-update.",
    app:
      '- If you want new versions of orchestra to come by themselves: tell Claude so, and it sets `autoUpdate` to `true` ' +
      "at orchestra's marketplace under `extraKnownMarketplaces` in your Claude Code settings.",
    /** Where Claude Code does not say which of the two it is. */
    either:
      '- If you want new versions of orchestra to come by themselves: in a terminal, type `/plugin`, open Marketplaces, ' +
      "choose orchestra's and turn on auto-update; in the desktop app, tell Claude so, and it sets `autoUpdate` to `true` " +
      "at orchestra's marketplace under `extraKnownMarketplaces` in your Claude Code settings.",
  },

  /** `who` is the person where the change was theirs. */
  amended: ({ changes, reason, decidedBy }: Amendment): string => {
    const what = changes.map(({ planned, built, added, dropped }) => {
      if (built === null) return `${dropped === true ? 'Given up' : 'Not built'}: ${sentence(planned?.statement ?? '')}`
      if (planned === null || added === true) return `Added: ${sentence(built.statement)}`
      if (planned.statement !== built.statement) {
        return `Planned: ${sentence(planned.statement)} Now: ${sentence(built.statement)}`
      }
      return `${sentence(built.statement)} It is now shown to hold in another way: ${sentence(built.proof)}`
    })
    const who = decidedBy === 'person' ? 'You' : 'Claude'
    return `- ${what.join(' ')} ${who} decided it: ${sentence(reason)}`
  },

  /** The words are fixed. `builds` is `null` for a session whose plan does not say it. */
  next: (session: string, builds: string | null): string =>
    `Next is \`${session}\`${builds === null ? '' : `: it builds ${withoutStop(builds)}`}. ` +
    'Open a new conversation in this folder and type `/orchestra:start`.',
  /** https://code.claude.com/docs/en/remote-control, "Start a new session from your phone or browser" */
  fromPhone:
    'From your phone: in the Claude app open **Code**, tap this computer under **Devices**, choose this folder and type ' +
    '`/orchestra:start`. For that the desktop app has to be open on this computer, with **Continue and start new sessions** set.',
}

/** The names of the parts, as the stored report of a fault gives them. */
export const handbackSteps = {
  outcome: 'say what came of the session',
  done: 'say what was done and where',
  checked: 'say how it was checked',
  yours: "say what is the person's to do",
  left: 'say what is left and who has it',
  amended: 'say what was changed in the plan',
  unasked: 'say what was done unasked',
  byHand: 'say what was done by hand',
  next: 'say how the next session begins',
}
