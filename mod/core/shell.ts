// Splits what a shell is given into the programs it starts, for the guards, the limit on searches and the look before a push.
//
// It reads quotes, joints, heredocs, substitutions, plain variables and `cd`, of Bash and of PowerShell. It does not work out
// which branch of a choice runs: every command of the text counts, and a `cd` is taken to succeed.

/** One program with its words, as the shell would start it. */
export interface Command {
  /**
   * The words without their quotes, and with the variables in front that are set for this program alone. A NUL stands before
   * each `$` and each backtick for which the shell puts something else in. It is empty for the redirect of a loop, of a group,
   * and of a value of PowerShell's.
   */
  readonly words: readonly string[]
  /** The folder it runs in, or `null` where the text does not tell it. */
  readonly folder: string | null
  readonly redirects: readonly Redirect[]
  /** Whether its input comes from a pipe, or from what the loop, the group or the function around it is given. */
  readonly isFed: boolean
  /** Whether a backtick stands in a text between double quotes or in an open heredoc, where Bash runs what follows it. */
  readonly hasQuotedBacktick: boolean
  /** In PowerShell, whether a bracket ended it in its middle, so that more of it stands behind that bracket. */
  readonly isParted: boolean
}

interface Redirect {
  /** Without the number of a stream in front: `>` for `2>`. A heredoc is `<<`. */
  readonly operator: string
  /** The file, the stream or the text, that of a heredoc whole. */
  readonly target: string
}

/** Each variable that the text sets, with every value it writes. One that the shell works out holds a NUL. */
export type Variables = ReadonlyMap<string, readonly string[]>

export interface Shell {
  /** A command within another one stands before it. */
  readonly commands: readonly Command[]
  readonly variables: Variables
  /** Whether each quote and each bracket has its end. */
  readonly isWhole: boolean
}

// What the words of a command say

const isAssignment = /^([A-Za-z_]\w*)(\+?=)([^]*)$/
/** What only starts another program, by its options whose value is the next word. */
const wrappers: ReadonlyMap<string, RegExp> = new Map([
  ['timeout', /^-(?:[ks]|-(?:kill-after|signal))$/],
  ['nice', /^-(?:n|-adjustment)$/],
  ['nohup', /^$/],
  ['stdbuf', /^-(?:[ioe]|-(?:input|output|error))$/],
  ['command', /^$/],
  ['builtin', /^$/],
  ['winpty', /^$/],
  ['exec', /^-[cl]*a$/],
  ['env', /^-(?:[0iv]*[uCSP]|-(?:unset|chdir|split-string))$/],
  ['sudo', /^-(?:[A-Za-z]*[CDghpRTUu]|-(?:user|group|host|prompt|chdir|chroot|close-from|command-timeout))$/],
  ['xargs', /^-[IndPLsEa]$/],
])
/** What in front of a program has it run in another folder, or git act on another checkout. */
const movesElsewhere = /^(?:GIT_(?:DIR|WORK_TREE)=|-[^-]*[CD]$|--chdir)/

export interface Started {
  /** Its bare name in small letters, since Windows and macOS tell no case apart. Empty where the words start none. */
  readonly program: string
  readonly args: readonly string[]
  /** Whether it runs in another folder than the command. */
  readonly isElsewhere: boolean
}

/** The program that a command starts in the end, behind any that only starts another, as `timeout 20` does. */
export function startedBy(words: readonly string[]): Started {
  let at = 0
  for (;;) {
    while (isAssignment.test(words[at] ?? '')) at += 1
    const program = (words[at] ?? '').replace(/^.*[\\/]/, '').replace(/\.(?:exe|cmd)$/i, '').toLowerCase()
    const args = words.slice(at + 1)
    const valued = wrappers.get(program)
    let next = 0
    while (valued !== undefined && /^(?:-|\w+=)/.test(args[next] ?? '')) next += valued.test(args[next] ?? '') ? 2 : 1
    if (program === 'timeout') next += 1
    // `command -v` asks where a program lies, and `env` alone prints the environment.
    const isLast = valued === undefined || next >= args.length || (program === 'command' && /^-p*[vV]/.test(args[0] ?? ''))
    if (isLast) return { program, args, isElsewhere: words.slice(0, at).some((word) => movesElsewhere.test(word)) }
    at += 1 + next
  }
}

export interface GitCall {
  /** What git is to do, such as `push`. */
  readonly command: string
  readonly args: readonly string[]
  /** The settings behind `-c`, each as `name=value`. */
  readonly settings: readonly string[]
  /** The folder it acts from, or `null` where the text does not tell it or names a checkout of its own. */
  readonly folder: string | null
}

/** What a command asks of git, or `null` where it starts another program. */
export function gitCallOf({ words, folder }: Command, variables: Variables, isPowerShell: boolean): GitCall | null {
  const { program, args, isElsewhere } = startedBy(words)
  if (program !== 'git') return null
  const settings: string[] = []
  let isTold = !isElsewhere && ![...variables.keys()].some((name) => /^(?:env:)?git_(?:dir|work_tree)$/i.test(name))
  let from = folder
  let at = 0
  for (; args[at]?.startsWith('-') === true; at += 1) {
    const [option = '', value = ''] = args.slice(at)
    if (option === '-C') from = moveTo(from, value, variables, isPowerShell)
    if (option === '-c') settings.push(value)
    if (/^--(?:git-dir|work-tree)/.test(option)) isTold = false
    // Those whose value may be the next word (https://git-scm.com/docs/git, "OPTIONS").
    if (/^(?:-[Cc]|--(?:git-dir|work-tree|namespace|config-env|attr-source))$/.test(option)) at += 1
  }
  return { command: args[at] ?? '', args: args.slice(at + 1), settings, folder: isTold ? from : null }
}

/** Every way a word can read with the values of its variables put in, or `null` where the text does not write one of them. */
export function valuesOf(word: string, variables: Variables): readonly string[] | null {
  const [marked, plain, braced] = /\0(?:\$(?:(\w+)|\{(\w+)\})?)?/.exec(word) ?? []
  if (marked === undefined) return [word]
  const values = variables.get(plain ?? braced ?? '') ?? []
  // One made of another variable can be made of itself, as in `P="$P:x"`.
  if (values.length === 0 || values.some((value) => value.includes('\0'))) return null
  const read = values.map((value) => valuesOf(word.replace(marked, () => value), variables))
  return read.includes(null) ? null : read.flatMap((texts) => texts ?? [])
}

/**
 * A path as the program gets it, seen from a folder, or `null` where the text does not tell it. On Windows, where a folder
 * opens with its drive, Git Bash hands a program `/c/shop` as `C:/shop`, and in PowerShell a `/` in front is the drive's root.
 */
export function pathFrom(folder: string | null, path: string, isPowerShell: boolean): string | null {
  if (/[\0*?[]/.test(path)) return null
  const [drive] = /^[A-Za-z]:/.exec(folder ?? '') ?? []
  const onDrive = (): string =>
    isPowerShell ? path.replace(/^[\\/](?![\\/])/, `${drive ?? ''}/`) : path.replace(/^\/([A-Za-z])(?=\/|$)/, '$1:')
  const plain = drive === undefined ? path : onDrive()
  if (/^(?:[\\/~]|[A-Za-z]:)/.test(plain)) return plain
  return folder === null ? null : `${folder}/${plain}`
}

function moveTo(folder: string | null, word: string, variables: Variables, isPowerShell: boolean): string | null {
  const [path, another] = valuesOf(word, variables) ?? []
  return path === undefined || another !== undefined ? null : pathFrom(folder, path, isPowerShell)
}

/** Whether a redirect of its own changes a file. One as `2>&1` leads into another stream. */
export const writesFile = ({ redirects }: Command): boolean =>
  redirects.some(({ operator, target }) => operator.includes('>') && !/^(?:\d*-?|\/dev\/null|\0\$null)$/i.test(target))

/** What only reads, and behind a pipe may write what a search found into a file. */
const readers = ['sort', 'uniq', 'head', 'tail', 'wc', 'grep', 'cut', 'tr', 'cat', 'sed']
/** What walks through folders and changes nothing. An empty one is a variable that is set, or the redirect of a loop or a group. */
const searches = ['', 'rg', 'du', 'tree']
/** What changes nothing where it writes into no file. */
const harmless = [
  ...[...readers, 'cd', 'echo', 'printf', 'true', 'ls', 'date', 'pwd', 'test', '[', '[[', 'stat'],
  ...['for', 'case', 'read', 'export', 'exit', 'break', 'continue', 'pushd', 'popd'],
  // Of PowerShell, whose names Bash does not know
  ...['set-location', 'push-location', 'pop-location', 'get-location', 'get-content', 'get-childitem', 'get-date', 'test-path'],
  ...['write-output', 'write-host', 'select-object', 'select-string', 'measure-object', 'out-string', 'out-null', 'if'],
]
/** Git's commands that only read, whatever stands behind them. */
const ofGit = /^(?:log|show|diff|status|grep|blame|rev-parse|rev-list|merge-base|ls-files|ls-tree|ls-remote|cat-file|describe)$/

/** Whether a command changes nothing, so that a limit cuts no work of its own and a push behind it sends nothing new. */
export function onlyReads(command: Command): boolean {
  const { program, args } = startedBy(command.words)
  // One with a limit of its own, or another starter, is left as it is.
  const first = command.words.find((word) => !isAssignment.test(word)) ?? ''
  if (!first.toLowerCase().replace(/\.exe$/, '').endsWith(program)) return false
  // What a search finds may go into a file: a limit cuts the list, and the model is told so.
  if (searches.includes(program)) return true
  if (program === 'find') return !args.some((arg) => /^-(?:exec|execdir|ok|okdir|delete)$/.test(arg))
  if (writesFile(command) && !(command.isFed && readers.includes(program))) return false
  switch (program) {
    case 'sed':
      return !args.some((arg) => /^-(?:[^-]*i|-in-place)/.test(arg))
    case 'tail':
      // One that follows a file waits for what is still to be written, and may do so for hours.
      return !args.some((arg) => /^-(?:[^-]*[fF]|-follow)/.test(arg))
    case 'sort':
      return command.isFed || !args.some((arg) => /^-(?:[^-]*o|-output)/.test(arg))
    case 'git': {
      const call = gitCallOf(command, new Map(), false)
      // With a name behind it, or any other option, `branch` makes one, moves one or deletes one.
      if (call?.command === 'branch') return call.args.every((arg) => /^(?:-[alrv]+|--(?:all|list|remotes|show-current))$/.test(arg))
      return ofGit.test(call?.command ?? '')
    }
    default:
      return harmless.includes(program)
  }
}

// The reading

/** Where the double quote that opened before `from` closes, past every quote within a `$(...)` or backticks inside it. */
function quoteEnd(text: string, from: number, escape: string): number {
  let at = from
  while (at < text.length && text[at] !== '"') {
    if (text[at] === escape) at += 2
    else if (text.startsWith('$(', at)) at = closing(text, at + 2, escape) + 1
    else if (text[at] === '`' && tickEnd(text, at + 1) < text.length) at = tickEnd(text, at + 1) + 1
    else at += 1
  }
  return Math.min(at, text.length)
}

/** Where the backtick that opened before `from` closes. */
function tickEnd(text: string, from: number): number {
  let at = from
  while (at < text.length && text[at] !== '`') at += text[at] === '\\' ? 2 : 1
  return Math.min(at, text.length)
}

/** Where the bracket that opened before `from` closes, past quotes, comments, brackets and heredocs inside. */
function closing(text: string, from: number, escape: string): number {
  let depth = 1
  for (let at = from; at < text.length; at += 1) {
    const sign = text[at]
    if (sign === escape) at += 1
    else if (sign === "'") at = endOr(text.indexOf("'", at + 1), text)
    else if (sign === '"') at = quoteEnd(text, at + 1, escape)
    else if (sign === '#' && /\s/.test(text[at - 1] ?? '')) at = endOr(text.indexOf('\n', at), text)
    else if (text.startsWith('<<', at)) at = heredocEnd(text, at)
    else if (sign === '(') depth += 1
    else if (sign === ')' && (depth -= 1) === 0) return at
  }
  return text.length
}

const endOr = (at: number, text: string): number => (at < 0 ? text.length : at)

/** The last sign of the heredoc that opens at `from`, or of its operator where none is read. */
function heredocEnd(text: string, from: number): number {
  const [opening = '<<<', end] = /^<<-?[ \t]*[\\'"]?(\w+)/.exec(text.slice(from, from + 80)) ?? []
  const last = end === undefined ? null : new RegExp(`\\n\\t*${end}(?=\\r?\\n|\\)|$)`).exec(text.slice(from))
  if (last !== null) return from + last.index + last[0].length - 1
  return from + (text.startsWith('<<<', from) ? opening.length : 2) - 1
}

/**
 * What PowerShell makes of the letter behind a backtick, by its page `about_Special_Characters`; any other stands for itself.
 * The null of `` `0 `` is a space here, since a NUL marks what the shell puts in.
 */
const powerShellSigns: Readonly<Record<string, string>> = {
  ...{ '0': ' ', a: '\x07', b: '\b', e: '\x1b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' },
}

/** What opens a loop, a choice or a group of Bash's where a command can begin, what closes one, and what stands between. */
const opens = /^(?:\{|if|while|until|for|case|select)$/
const closes = /^(?:\}|fi|done|esac)$/
const joins = /^(?:then|elif|else|do|!|time|coproc|function)$/

interface Group {
  readonly opener: string
  /** The folder and `isAround` as they were before it. */
  readonly folder: string | null
  readonly isAround: boolean
  /** The place of its first command among all. */
  readonly first: number
}

interface Reading {
  readonly commands: Command[]
  readonly variables: Map<string, string[]>
  isWhole: boolean
}

/** The text as its shell would take it apart, `start` being the folder it begins in. */
export function readShell(text: string, isPowerShell: boolean, start: string): Shell {
  const read: Reading = { commands: [], variables: new Map(), isWhole: true }
  readInto(read, text, isPowerShell, start, false)
  return read
}

/** `isGiven` says whether what the text stands in is handed an input. */
function readInto(read: Reading, text: string, isPowerShell: boolean, start: string | null, isGiven: boolean): void {
  const escape = isPowerShell ? '`' : '\\'
  const { commands, variables } = read
  const groups: Group[] = []
  let folder = start
  let isAround = isGiven
  let words: string[] = []
  let redirects: Redirect[] = []
  let isAfterPipe = false
  let hasQuotedBacktick = false
  /** The word that is read, `null` between two. */
  let word: string | null = null
  let isQuoted = false
  /** The operator whose target comes next. */
  let operator: string | null = null
  /** Those whose text is still to come, behind the line, in which another command may have begun by then. */
  let heredocs: { readonly end: string; readonly isOpen: boolean; readonly redirect: { readonly operator: string; target: string } }[] = []
  /** In PowerShell, the variable that the command sets. */
  let setting: string | null = null
  /**
   * In PowerShell, what the command begins with. A value starts no program, and `text` is one in quotes:
   * https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_parsing, "Expression mode"
   */
  let lead: 'program' | 'value' | 'text' = 'program'
  /** Whether PowerShell's `&` stands before it, behind which a value names a program. */
  let isCalled = false
  /** The first command of the group that just closed, since a redirect behind it feeds all of them. */
  let closed: number | null = null

  const add = (more: string): void => void (word = `${word ?? ''}${more}`)
  const soFar = (): string => word ?? ''
  const wordsSoFar = (): readonly string[] => (word === null ? words : [...words, word])
  const endOf = (at: number): number => {
    if (at < 0 || at >= text.length) read.isWhole = false
    return endOr(at, text)
  }
  const inside = (body: string, isFed = false): void => {
    readInto(read, body, isPowerShell, folder, isFed || isAround || isAfterPipe)
  }
  const set = (name: string, value: string): void => void variables.set(name, [...(variables.get(name) ?? []), value])
  const open = (opener: string): void => {
    groups.push({ opener, folder, isAround, first: commands.length })
    isAround ||= isAfterPipe
  }
  const close = (): void => {
    const group = groups.pop()
    if (group === undefined) return
    ;({ isAround } = group)
    closed = group.first
    if (group.opener === '(') ({ folder } = group)
  }

  /** What the shell puts in for the sign at a place, marked, with its last sign, or `null` where the sign stands for itself. */
  const putIn = (within: string, at: number): { readonly text: string; readonly end: number } | null => {
    if (within[at] === '`' && !isPowerShell) {
      const end = tickEnd(within, at + 1)
      if (end === within.length) read.isWhole = false
      inside(within.slice(at + 1, end).replace(/\\([\\`$])/g, '$1'))
      return { text: `\0${within.slice(at, end + 1)}`, end }
    }
    if (within.startsWith('$(', at)) {
      const end = closing(within, at + 2, escape)
      if (end === within.length) read.isWhole = false
      const first = commands.length
      const isSum = !isPowerShell && within[at + 2] === '('
      if (!isSum) inside(within.slice(at + 2, end))
      const [only, more] = commands.slice(first)
      const typed = more === undefined && only?.words.join(' ') === 'cat' && only.redirects.length === 1 ? only.redirects[0] : undefined
      // `$(cat <<'EOF' ...)` prints a text that stands here.
      return { text: typed?.operator === '<<' ? typed.target.replace(/\n+$/, '') : `\0${within.slice(at, end + 1)}`, end }
    }
    if (isPowerShell) {
      // It tells no case apart in a name.
      const [name] = /^\$(?:\{[^}]*\}|[A-Za-z_][\w:]*)/.exec(within.slice(at, at + 200)) ?? []
      return name === undefined ? null : { text: `\0${name.toLowerCase()}`, end: at + name.length - 1 }
    }
    return within[at] === '$' && /[A-Za-z_{]/.test(within[at + 1] ?? '') ? { text: '\0$', end: at } : null
  }

  /** A text between double quotes, or of an open heredoc, with what the shell puts in marked. */
  const filled = (body: string): string => {
    let made = ''
    for (let at = 0; at < body.length; at += 1) {
      const sign = body[at] ?? ''
      if (sign === escape) {
        at += 1
        const next = body[at] ?? ''
        made += isPowerShell ? (powerShellSigns[next] ?? next) : /["\\$`]/.test(next) ? next : next === '\n' ? '' : `\\${next}`
        continue
      }
      if (sign === '`') hasQuotedBacktick = true
      const put = sign === '$' || sign === '`' ? putIn(body, at) : null
      made += put?.text ?? sign
      at = put?.end ?? at
    }
    return made
  }

  const endWord = (): void => {
    if (word === null) return
    const [ended, wasQuoted] = [word, isQuoted]
    ;[word, isQuoted] = [null, false]
    if (operator !== null) {
      if (/^<<-?$/.test(operator)) {
        const redirect = { operator: '<<', target: '' }
        heredocs.push({ end: ended, isOpen: !wasQuoted, redirect })
        redirects.push(redirect)
      } else redirects.push({ operator, target: ended })
      if (operator === '<' && words.length === 0 && closed !== null) {
        for (let at = closed; at < commands.length; at += 1) commands[at] = { ...(commands[at] as Command), isFed: true }
      }
      operator = null
    } else if (words.length > 0 || wasQuoted || isPowerShell) words.push(ended)
    else if (opens.test(ended)) {
      open(ended)
      if (/^(?:for|case|select)$/.test(ended)) words.push('for')
    } else if (closes.test(ended)) close()
    else if (!joins.test(ended)) words.push(ended)
  }

  const endCommand = (isPipe = false, isParted = false): void => {
    endWord()
    if (setting !== null) {
      const isAlone = lead === 'text' && words.length === 1 && !isPipe && !isParted
      set(setting, isAlone ? (words[0] ?? '') : '\0')
      setting = null
    }
    if (isPowerShell && (lead !== 'program' || (!isCalled && /^\d[\d.,]*$/.test(words[0] ?? '')))) words = []
    const isEmpty = words.length + redirects.length === 0
    if (!isEmpty) {
      const command: Command = { words, folder, redirects, isFed: isAround || isAfterPipe, hasQuotedBacktick, isParted }
      commands.push(command)
      const { program, args } = startedBy(words)
      const isDeclared = /^(?:export|declare|typeset|local|readonly)$/.test(program)
      for (const given of isPowerShell ? [] : words) {
        const [, name = '', sign = '', value = ''] = isAssignment.exec(given) ?? []
        if (name !== '') set(name, sign === '=' ? value : '\0')
        else if (!isDeclared) break
      }
      if (/^(?:cd|chdir|sl|pushd|set-location|push-location)$/.test(program)) {
        const to = args.find((arg) => !/^-./.test(arg)) ?? (program === 'cd' ? '~' : '\0')
        folder = to === '-' ? null : moveTo(folder, to, variables, isPowerShell)
      } else if (/^(?:popd|pop-location)$/.test(program)) folder = null
      if (/^(?:ba|z|da)?sh$/.test(program)) {
        const at = args.findIndex((arg) => /^-[a-z]*c$/.test(arg))
        const codes = args.length === 0 ? redirects.flatMap((one) => (one.operator === '<<' ? [one.target] : [])) : at < 0 ? [] : [args[at + 1] ?? '']
        for (const code of codes) readInto(read, code.replaceAll('\0', ''), false, folder, command.isFed || redirects.some((one) => one.operator === '<'))
      }
      if (program === 'eval') inside(args.join(' ').replaceAll('\0', ''))
      closed = null
    }
    // A line may break behind a pipe, and the name of a function stands before its body.
    isAfterPipe = isPipe || (isEmpty && isAfterPipe)
    ;[words, redirects, hasQuotedBacktick] = [[], [], false]
    ;[lead, isCalled] = ['program', false]
  }

  /** The texts of the heredocs named in the line that ends at `at`, and the last sign of them. */
  const takeHeredocs = (at: number): number => {
    let from = at
    for (const [index, { end, isOpen, redirect }] of heredocs.entries()) {
      // The first begins behind this line, and each other one behind the last line of the one before.
      if (index > 0) from += 1
      const rest = text.slice(from + 1)
      const last = new RegExp(`^\\t*${end.replace(/\W/g, '\\$&')}\\r?$`, 'm').exec(rest)
      const body = rest.slice(0, last?.index)
      redirect.target = isOpen ? filled(body) : body
      from += last === null ? rest.length : last.index + last[0].length
    }
    heredocs = []
    return from
  }

  for (let at = 0; at < text.length; at += 1) {
    const sign = text[at] ?? ''
    const next = text[at + 1] ?? ''
    const isFirst = isPowerShell && !isCalled && wordsSoFar().length === 0
    if (sign === escape) {
      // Behind it the end of a line is none.
      if (next === '\r') at += 1
      else if (next !== '\n') {
        add(isPowerShell ? (powerShellSigns[next] ?? next) : next)
        isQuoted = true
      }
      at += 1
    } else if (isPowerShell && sign === '@' && /^@['"][^\S\n]*\n/.test(text.slice(at, at + 40))) {
      const from = text.indexOf('\n', at)
      const end = endOf(text.indexOf(`\n${next}@`, from))
      const body = text.slice(from + 1, Math.max(end, from + 1))
      add(next === '"' ? filled(body) : body)
      isQuoted = true
      at = end + 2
    } else if (sign === "'") {
      // In Bash a backslash counts in a `$'...'` alone.
      const [ansi] = !isPowerShell && soFar().endsWith('$') ? (/^'(?:[^'\\]|\\[^])*'/.exec(text.slice(at)) ?? []) : []
      const end = ansi === undefined ? endOf(text.indexOf("'", at + 1)) : at + ansi.length - 1
      add(text.slice(at + 1, end))
      isQuoted = true
      at = end
    } else if (sign === '"') {
      const end = endOf(quoteEnd(text, at + 1, escape))
      add(filled(text.slice(at + 1, end)))
      isQuoted = true
      at = end
    } else if (sign === '$' || sign === '`') {
      const put = putIn(text, at)
      add(put?.text ?? sign)
      at = put?.end ?? at
    } else if (sign === '#' && wordsSoFar().length === words.length) {
      at = endOr(text.indexOf('\n', at), text) - 1
    } else if (sign === '<' && next === '#' && isPowerShell) {
      at = endOf(text.indexOf('#>', at)) + 1
    } else if ((sign === '<' || sign === '>') && next === '(') {
      const end = endOf(closing(text, at + 2, escape))
      inside(text.slice(at + 2, end), sign === '>')
      add(`\0${text.slice(at, end + 1)}`)
      at = end
    } else if (sign === '<' || sign === '>') {
      if (!isQuoted && /^[\d*]$/.test(soFar())) word = null
      endWord()
      operator = /^(?:<<<|<<-?|<&|<>|<|>>|>&|>\||>)/.exec(text.slice(at, at + 3))?.[0] ?? sign
      at += operator.length - 1
    } else if (sign === '&' && next === '>') {
      endWord()
    } else if (sign === '=' && lead === 'value') {
      const left = wordsSoFar().join(' ')
      const [, plain = null] = /^(?:\[[^\]]*\])?\0\$([\w:]+|\{[^}]*\})$/.exec(left) ?? []
      // Behind `+=`, and where several are set at once, the shell works out what each holds.
      const others = plain === null ? Array.from(left.matchAll(/\0\$([\w:]+)/g), ([, name = '']) => name) : []
      for (const name of setting === null ? others : [setting, ...others]) set(name, '\0')
      ;[setting, words, word, lead] = [plain, [], null, 'program']
    } else if (sign === '\n') {
      endWord()
      at = takeHeredocs(at)
      endCommand()
    } else if (sign === ';' || sign === '|' || sign === '&') {
      endCommand(sign === '|' && next !== '|')
      isCalled = sign === '&' && next !== sign
      if (next === sign || (sign === '|' && next === '&')) at += 1
    } else if (sign === '(' && !isPowerShell && isAssignment.exec(soFar())?.[3] === '') {
      const end = endOf(closing(text, at + 1, escape))
      add(`\0${text.slice(at, end + 1)}`)
      at = end
    } else if (sign === '(' && !isPowerShell && /^\([ \t]*\)/.test(text.slice(at, at + 9))) {
      // The name of a function. What its body reads is handed to it where it is called.
      ;[words, word, isAfterPipe] = [[], null, true]
      at = text.indexOf(')', at)
    } else if (sign === '(' || (isPowerShell && sign === '{')) {
      // A method of a value can do anything, as write a file, so it counts as a program.
      if (/[.:]\w+$/.test(soFar())) lead = 'program'
      endCommand(false, isPowerShell && wordsSoFar().length > 0)
      open(sign)
    } else if (sign === ')' || (isPowerShell && sign === '}')) {
      endCommand()
      // Behind the pattern of a choice it closes no group.
      if (isPowerShell || groups.at(-1)?.opener === '(') close()
    } else if (/\s/.test(sign)) endWord()
    else add(sign)
    if (isFirst && wordsSoFar().length > 0) lead = /^@?['"]/.test(sign + next) ? 'text' : /[$@[!+,-]/.test(sign) ? 'value' : 'program'
  }
  endWord()
  endCommand()
  if (groups.some(({ opener }) => opener === '(')) read.isWhole = false
}
