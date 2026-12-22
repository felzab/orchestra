// Which program a simple command of a shell runs, for whoever judges it by its program.

/** What starts the program named behind it: those Claude Code looks through too (permissions, "Wrappers"). */
const wrappers: readonly string[] = ['timeout', 'nice', 'nohup', 'stdbuf', 'command', 'builtin']
/** Each of their options whose value is the next word. No two of them share one. */
const wrapperValue = /^-(?:[ksnioe]|-(?:kill-after|signal|adjustment|input|output|error))$/

interface Started {
  /** The last part of its path, without `.exe`. Empty where the words start none. */
  readonly program: string
  readonly args: readonly string[]
}

/** The program that the words of a command start, behind any that only starts another, as `timeout 20` does. */
export function startedBy([first = '', ...args]: readonly string[]): Started {
  const program = first.replace(/^.*[\\/]/, '').replace(/\.exe$/i, '')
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
