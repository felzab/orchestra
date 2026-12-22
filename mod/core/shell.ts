// A shell command taken apart, for whoever has to judge what it would do.

/** One simple command of the whole, such as each side of a pipe. */
interface ShellPart {
  /** The program and its arguments, their quotes taken off. */
  readonly words: readonly string[]
  readonly redirects: readonly { readonly operator: string; readonly target: string }[]
  /** The folder it runs in, or `null` where the command does not tell. */
  readonly folder: string | null
  /** The variables set for it alone. */
  readonly variables: Readonly<Record<string, string>>
  readonly isAfterPipe: boolean
}

export interface ShellCommand {
  readonly parts: readonly ShellPart[]
  /** The text of each heredoc. */
  readonly heredocs: readonly string[]
  /** What could not be taken apart. Whoever judges a command with one judges it as unknown. */
  readonly faults: readonly string[]
}

/** The command as its shell would take it apart, `folder` being where it starts. */
export function readShell(command: string, tool: 'Bash' | 'PowerShell', folder: string): ShellCommand
export function readShell(command: string): ShellCommand {
  return { parts: [], heredocs: [], faults: [command] }
}
