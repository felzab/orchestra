// Which program a simple command of a shell runs, for whoever judges it by its program.

/**
 * What starts the program named behind it, each with its options whose value is the next word: those Claude Code looks
 * through too (permissions, "Wrappers"), and `exec`, `env` and `sudo`.
 */
const wrappers: ReadonlyMap<string, RegExp> = new Map([
  ['timeout', /^-(?:[ks]|-(?:kill-after|signal))$/],
  ['nice', /^-(?:n|-adjustment)$/],
  ['nohup', /^$/],
  ['stdbuf', /^-(?:[ioe]|-(?:input|output|error))$/],
  ['command', /^$/],
  ['builtin', /^$/],
  ['exec', /^-[cl]*a$/],
  ['env', /^-(?:[0iv]*[uCSP]|-(?:unset|chdir|split-string))$/],
  ['sudo', /^-(?:[A-Za-z]*[CDghpRTUu]|-(?:user|group|host|prompt|chdir|chroot|close-from|command-timeout))$/],
])

/** The options by which one starts the program in another folder. */
const movers: ReadonlyMap<string, RegExp> = new Map([
  ['env', /^-(?:[0iv]*C|-chdir)/],
  ['sudo', /^-(?:[ABbEeHiKklNnPSsVv]*D|-chdir)/],
])

interface Started {
  /**
   * Its name as `programName` gives it, in small letters, since Windows and macOS tell no case apart. Empty where the
   * words start none.
   */
  readonly program: string
  readonly args: readonly string[]
  /** Whether what starts it names another folder or another checkout of git's. */
  readonly isElsewhere: boolean
}

/** The last part of the path a word names a program by, without `.exe`. */
export const programName = (word: string): string => word.replace(/^.*[\\/]/, '').replace(/\.exe$/i, '')

/** The program that the words of a command start, behind any that only starts another, as `timeout 20` does. */
export function startedBy([first = '', ...args]: readonly string[]): Started {
  const program = programName(first).toLowerCase()
  const valued = wrappers.get(program)
  if (valued === undefined) return { program, args, isElsewhere: false }
  let at = 0
  let isElsewhere = false
  // `env` and `sudo` take variables between their options and the program.
  while (/^(?:-|\w+=)/.test(args[at] ?? '')) {
    const word = args[at] ?? ''
    // `command -v git` says where the program lies and starts none.
    if (program === 'command' && /^-p*[vV]/.test(word)) return { program: '', args: [], isElsewhere }
    if (movers.get(program)?.test(word) === true || /^GIT_(?:DIR|WORK_TREE)=/.test(word)) isElsewhere = true
    at += valued.test(word) ? 2 : 1
  }
  // `timeout` names its duration before the program.
  const rest = args.slice(program === 'timeout' ? at + 1 : at)
  // Alone it prints the environment.
  if (program === 'env' && rest.length === 0) return { program, args, isElsewhere }
  const started = startedBy(rest)
  return { ...started, isElsewhere: isElsewhere || started.isElsewhere }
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
  /** The settings behind `-c`, each as `name=value`. */
  readonly settings: readonly string[]
  /** Whether an option names the checkout, wherever the command runs. */
  readonly namesCheckout: boolean
}

/** What the words behind `git` ask of it, its own options in front of the command read. */
export function gitCallOf(words: readonly string[]): GitCall {
  const folders: string[] = []
  const settings: string[] = []
  let namesCheckout = false
  let at = 0
  for (; words[at]?.startsWith('-') === true; at += 1) {
    const option = words[at] ?? ''
    if (/^--(?:git-dir|work-tree)/.test(option)) namesCheckout = true
    if (option === '-C') folders.push(words[at + 1] ?? '')
    if (option === '-c') settings.push(words[at + 1] ?? '')
    if (gitValue.test(option)) at += 1
  }
  return { command: words[at] ?? '', args: words.slice(at + 1), folders, settings, namesCheckout }
}
