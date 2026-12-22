// A shell command taken apart, for whoever has to judge what it would do.

/** One simple command of the whole, such as each side of a pipe. */
interface ShellPart {
  /** The program and its arguments, their quotes taken off. A variable in one stands as it is written, such as `$f`. */
  readonly words: readonly string[]
  readonly redirects: readonly { readonly operator: string; readonly target: string }[]
  /** The folder it runs in, or `null` where the command does not tell. */
  readonly folder: string | null
  /** The variables set for it alone, as in `LC_ALL=C sort`. */
  readonly variables: Readonly<Record<string, string>>
  readonly isAfterPipe: boolean
}

interface Heredoc {
  readonly text: string
  /** Whether its delimiter is quoted, so that the shell takes the text as it stands and runs nothing in it. */
  readonly isQuoted: boolean
  /** The place in `parts` of the command that reads it, or `null` where a loop or a group of commands does. */
  readonly part: number | null
}

export interface ShellCommand {
  readonly parts: readonly ShellPart[]
  readonly heredocs: readonly Heredoc[]
  /**
   * Each variable set anywhere in the command, a loop's and one set for a part alone included, with the values that are
   * written out: a loop gives several, and one the shell computes gives none.
   */
  readonly variables: Readonly<Record<string, readonly string[]>>
  /**
   * Whether a backtick stands inside a double-quoted string, in a word, a target or a value alike, where the shell runs
   * what follows it. The quotes are off everywhere else here, so nothing else tells it from one in single quotes.
   */
  readonly hasQuotedBacktick: boolean
  /** What could not be taken apart. Whoever judges a command with one judges it as unknown. */
  readonly faults: readonly string[]
}

/** The command as its shell would take it apart, `folder` being where it starts. */
export function readShell(command: string, tool: 'Bash' | 'PowerShell', folder: string): ShellCommand
export function readShell(command: string): ShellCommand {
  return { parts: [], heredocs: [], variables: {}, hasQuotedBacktick: false, faults: [command] }
}
