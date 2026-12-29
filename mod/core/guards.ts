// What a shell command does that nobody sees in time: it throws work away in Git, prints the whole environment, runs a text
// between backticks, has a browser compute on the graphics card, or on Windows waits for a keyboard for ever.
import { gitCallOf, onlyReads, type Shell, startedBy } from './shell.ts'

const losses = ['reset', 'restore', 'clean', 'push', 'stash'] as const
export type Loss = (typeof losses)[number]
export type Harm = Loss | 'environment' | 'python' | 'cat' | 'backtick' | 'card'

export const isLoss = (harm: Harm): harm is Loss => (losses as readonly Harm[]).includes(harm)

export interface Found {
  readonly harm: Harm
  /** The folder the command acts from, or `null` where the text does not tell it. */
  readonly folder: string | null
}

export function harmsIn(shell: Shell, isPowerShell: boolean, isWindows: boolean): readonly Found[] {
  const { commands, variables } = shell
  const harms = commands.flatMap((command): readonly Found[] => {
    const { program, args } = startedBy(command.words)
    const found: Found[] = []
    const add = (harm: Harm, folder = command.folder): void => void found.push({ harm, folder })
    if (isPowerShell ? listsAll(program, args) : printsAll(program, args)) add('environment')
    const call = gitCallOf(command, variables, isPowerShell)
    const loss = call === null ? null : lossBy(call.command, call.args)
    if (call !== null && loss !== null) add(loss, call.folder)
    if (command.hasQuotedBacktick) add('backtick')
    if (isPowerShell || !isWindows) return found
    // The last input counts, as in the shell. An empty heredoc ends `cat`, and Python then waits all the same.
    const input = command.redirects.findLast(({ operator }) => operator.startsWith('<'))
    const isEmpty = input?.operator === '<<' && input.target === ''
    if (input === undefined && !command.isFed && program === 'cat' && args.every((arg) => /^-(?!-.)/.test(arg))) add('cat')
    if ((input === undefined ? !command.isFed : isEmpty) && /^(?:python3?|py)$/.test(program) && readsProgram(args)) add('python')
    return found
  })
  return usesCard(shell) ? [...harms, { harm: 'card', folder: null }] : harms
}

/** By Chromium's own names. `swiftshader` is its driver that draws by the processor (its `docs/gpu/swiftshader.md`). */
const cardFlag =
  /(?<![\w-])--(?:enable-gpu(?![\w-])|use-(?:angle|gl)=(?!["']?swiftshader)[^\s"'`,;)\]]*|enable-features=["']?[^\s"'`;)\]]*vulkan)/gi

/**
 * Whether a flag has a browser compute on the graphics card. ANGLE takes its driver from `--use-angle`, so `--use-gl=angle`
 * beside `--use-angle=swiftshader` is none.
 */
function usesCard({ commands, variables }: Shell): boolean {
  // What only looks for a flag, or tells of one, starts no browser.
  const starting = commands.filter((command) => !onlyReads(command) && !/^(?:git|gh)$/.test(startedBy(command.words).program))
  if (starting.length === 0) return false
  const text = [...starting.map(({ words }) => words), ...variables.values()].flat().join('\n')
  const isByProcessor = /--use-angle=["']?swiftshader/i.test(text)
  const flags = Array.from(text.matchAll(cardFlag), ([flag]) => flag.toLowerCase())
  return flags.some((flag) => !(isByProcessor && flag === '--use-gl=angle'))
}

/** Whether Python with these words reads its program from its input (https://docs.python.org/3/using/cmdline.html). */
function readsProgram(args: readonly string[]): boolean {
  // The word behind `-X` and `-W` is the option's own.
  const at = args.findIndex((arg, index) => !/^-./.test(arg) && !/^-[A-Za-z]*[XW]$/.test(args[index - 1] ?? ''))
  const options = at < 0 ? args : args.slice(0, at)
  return (at < 0 || args[at] === '-') && !options.some((option) => /^-(?:-|0|[^-XW\d]*[cmhV?])/.test(option))
}

/** Whether a program of Bash prints the whole environment. */
function printsAll(program: string, args: readonly string[]): boolean {
  if (program === 'set') return args.length === 0
  if (program === 'printenv') return args.every((arg) => arg.startsWith('-'))
  if (/^(?:export|declare|typeset)$/.test(program)) return args.every((arg) => /^-[px]+$/.test(arg))
  // With `-i` it prints none but what stands behind it.
  return program === 'env' && args.every((arg) => !/^-$|^-[0v]*i|^--ignore-e/.test(arg))
}

/** Whether a program of PowerShell lists the drive `env:` whole. */
const listsAll = (program: string, args: readonly string[]): boolean =>
  /^(?:get-childitem|gci|ls|dir)$/.test(program) && args.some((arg) => /^env:[\\/]?\*?$/i.test(arg))

/** What a call of git throws away, by its manual, or `null`. Behind some letters in a word of options stands a value of theirs. */
function lossBy(command: string, args: readonly string[]): Loss | null {
  const has = (option: RegExp): boolean => args.some((arg) => option.test(arg))
  // One file by its name is daily work.
  const namesAll = has(/^(?:\.\/?|:\/|\*)$/)
  switch (command) {
    case 'reset':
      return args.includes('--hard') ? 'reset' : null
    case 'checkout':
      return namesAll || has(/^(?:-[^-bB]*f|--force$)/) ? 'restore' : null
    case 'switch':
      return has(/^(?:-[^-cC]*f|--force$|--discard-changes$)/) ? 'restore' : null
    case 'restore':
      return namesAll && (!has(/^(?:-[^-s]*S|--staged$)/) || has(/^(?:-[^-s]*W|--worktree$)/)) ? 'restore' : null
    case 'clean':
      // Behind an `-e` stands a pattern, which may read like an option.
      return args.some((arg, at) => /^(?:-[^-e]*n|--dry-run$)/.test(arg) && !/^(?:-[^-e]*e|--exclude)$/.test(args[at - 1] ?? ''))
        ? null
        : 'clean'
    case 'push':
      return has(/^(?:\+|-[^-o]*f|--mirror$|--force(?:-with-lease(?:=.*)?)?$)/) ? 'push' : null
    case 'stash':
      // With no word, and with an option as its first, it is `push`.
      return /^(?:$|-|(?:push|save|pop|apply|branch|drop|clear)$)/.test(args[0] ?? '') ? 'stash' : null
    default:
      return null
  }
}
