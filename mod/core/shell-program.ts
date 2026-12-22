// Which program a simple command of a shell runs, for whoever judges it by its program.

/** What starts the program named behind it: those Claude Code looks through too (permissions, "Wrappers"). */
const wrappers: readonly string[] = ['timeout', 'nice', 'nohup', 'stdbuf', 'command', 'builtin']
/** Each of their options whose value is the next word. No two of them share one. */
const wrapperValue = /^-(?:[ksnioe]|-(?:kill-after|signal|adjustment|input|output|error))$/

interface Started {
  /** Its name as `programName` gives it. Empty where the words start none. */
  readonly program: string
  readonly args: readonly string[]
}

/** The last part of the path a word names a program by, without `.exe`. */
export const programName = (word: string): string => word.replace(/^.*[\\/]/, '').replace(/\.exe$/i, '')

/** The program that the words of a command start, behind any that only starts another, as `timeout 20` does. */
export function startedBy([first = '', ...args]: readonly string[]): Started {
  const program = programName(first)
  if (!wrappers.includes(program)) return { program, args }
  let at = 0
  while (args[at]?.startsWith('-') === true) {
    // `command -v git` says where the program lies and starts none.
    if (program === 'command' && /^-p*[vV]/.test(args[at] ?? '')) return { program: '', args: [] }
    at += wrapperValue.test(args[at] ?? '') ? 2 : 1
  }
  // `timeout` names its duration before the program.
  return startedBy(args.slice(program === 'timeout' ? at + 1 : at))
}

/** Each of git's own options whose value may be the next word (https://git-scm.com/docs/git, "OPTIONS"). */
const gitValue = /^(?:-[Cc]|--(?:git-dir|work-tree|namespace|config-env|attr-source))$/

export interface GitCall {
  /** What git is to do, such as `push`. Empty where the words name nothing. */
  readonly command: string
  /** The words behind the command. */
  readonly args: readonly string[]
  /** The folders behind `-C`, each seen from the one before it. */
  readonly folders: readonly string[]
  /** Whether an option names the checkout, wherever the command runs. */
  readonly namesCheckout: boolean
}

/** What the words behind `git` ask of it, its own options in front of the command read. */
export function gitCallOf(words: readonly string[]): GitCall {
  const folders: string[] = []
  let namesCheckout = false
  let at = 0
  for (; words[at]?.startsWith('-') === true; at += 1) {
    const option = words[at] ?? ''
    if (/^--(?:git-dir|work-tree)/.test(option)) namesCheckout = true
    if (option === '-C') folders.push(words[at + 1] ?? '')
    if (gitValue.test(option)) at += 1
  }
  return { command: words[at] ?? '', args: words.slice(at + 1), folders, namesCheckout }
}
