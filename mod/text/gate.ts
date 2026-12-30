// What is said of the project's own check: the dialog before it first runs, and what `gate` answers.
import { asOneLine, lineBreaks } from '../core/one-line.ts'

/** The file that names the check, from the project's top. */
export const projectFile = '.claude/orchestra/config.json'

/**
 * A command as it stands, but for the signs a dialog may hide or obey, such as a terminal's code for hidden text or a mark
 * that turns the reading direction, each of which is shown as its escape: the file may be a stranger's.
 */
export const shownAs = (command: string): string =>
  command.replace(/[^\P{C}\n\t]/gu, (sign) => `\\u{${(sign.codePointAt(0) ?? 0).toString(16)}}`)

/** The command within a sentence. */
const named = (command: string): string => `\`${asOneLine(shownAs(command))}\``

const eachBreak = new RegExp(`\\r\\n|[${lineBreaks}]`)
/** What a program printed, each line behind a sign that marks it as quoted, and cut after 300 characters: minified code can stand in one of a million. */
const quoted = (text: string): string =>
  text
    .split(eachBreak)
    .map((line) => `> ${line}`.replace(/^(> .{300}).+$/su, '$1 [cut here]'))
    .join('\n')

/** The files by their names. A long list names its first ones. */
const listed = (paths: readonly string[]): string =>
  `${paths.slice(0, 20).map((path) => `\`${path}\``).join(', ')}${paths.length > 20 ? ` and ${String(paths.length - 20)} more` : ''}`

/** The dialog, which the person reads, and what Claude reads where it brought no answer. */
export const approvalTexts = {
  yes: 'Run it',
  no: 'Do not run it',
  question: (command: string) => ({
    above: `Orchestra asks for your yes before it runs a command on the computer where Claude Code works. It stands in this project's file ${projectFile} and is to check the work:\n\n`,
    entries: [`- ${shownAs(command)}`],
    below:
      '\n\nIf you say yes, orchestra runs it whenever the work in this folder needs it. It asks again only once its text has changed. Run it?',
  }),

  notAsked: 'the person has not been asked about it yet',
  away: 'the person is away, so nobody was asked',
  closed: 'the person closed the question without an answer',
  /** `reason` is Claude Code's own words. */
  notOpened: (reason: string): string => `Claude Code did not open the question to the person and said: ${asOneLine(reason)}`,
  ownWords: (words: string): string =>
    `the person answered in their own words: ${JSON.stringify(words)}. Go by them before the question comes again`,
}

export const gateTexts = {
  noWork: 'This conversation holds no open work, so no check was run.',
  notSet: `This project has no check of its own set, so none was run. If it has tests, run them yourself. \`config\` sets their command as \`gate\`, where the person wants it to run before each work ends.`,
  uncommitted: (paths: readonly string[]): string =>
    `The check has not run, since these files are in no Git commit, and the commit may not pass without them: ${listed(paths)}. ` +
    'Commit what belongs to this work, and call `gate` again. Where all that is left is the person\'s own and stays so, make ' +
    'the same call once more, and the check runs with those files.',

  // Why the command did not run
  refused: (command: string): string =>
    `The person said no to ${named(command)}, so it did not run and nothing here waits for it. The closing message has to say so. The next conversation asks again, and so does this one once the command is changed.`,
  barred: (command: string): string =>
    `A permission rule of the person's keeps Claude from running ${named(command)}, so it did not run and nothing here waits for it. The closing message has to say so.`,
  unasked: (command: string, why: string): string =>
    `${named(command)} did not run: ${why}. The next call of \`gate\` asks them.`,
  /** As a work opens. */
  notAsked: (command: string): string =>
    `The person has not said yet whether the project's own check ${named(command)} may run here, and the work cannot end before. The first call of \`gate\` asks them, so make it while they are there.`,
  /** In place of what it printed. */
  noShell:
    "The project's command did not run. On Windows orchestra needs Git for Windows for it, and did not find it. Install it from https://git-scm.com/downloads/win, close Claude Code and open it again, and then repeat this step.",

  /** `before` is how long it took when it last passed, where it took much longer now. */
  ran: (command: string, exitCode: number, seconds: number, before: number | null): string =>
    `${named(command)} ${exitCode === 0 ? 'passed' : 'failed'} with exit code ${String(exitCode)} after ${String(seconds)} seconds` +
    `${before === null ? '' : `, ${String(before)} when it last passed. Look for what makes it slower`}.`,
  at: (commit: string, isWithMore: boolean): string =>
    `It ran in the project's folder at the Git commit ${commit}${isWithMore ? ', together with the files that are in no commit' : ''}.`,
  output: (path: string): string => `All that it printed stands in ${path}.`,
  lastLines: (tail: string): string => `Its last lines:\n${quoted(tail)}`,
  /** The first line of a file that did not take all of the output. */
  cut: (count: number): string => `[The first ${String(count)} characters are left out.]`,
  takenOver: 'Another conversation went on with this work, so the result was not kept.',

  /** Why a work does not end, and why its branch is not pushed. */
  due: (command: string): string =>
    `The project's own check ${named(command)} has not passed on this Git commit. Call \`gate\`, and mend what it names.`,
}
