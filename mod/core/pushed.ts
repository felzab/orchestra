// What a shell command would make public, read from the command and from git's settings.
import {
  type Command,
  type GitCall,
  gitCallOf,
  onlyReads,
  pathFrom,
  readShell,
  type Shell,
  startedBy,
  valuesOf,
  type Variables,
  writesFile,
} from './shell.ts'

// How a program's options are read

interface OptionForm {
  /** The letters behind which a value stands, in the same word or in the next. */
  readonly valued: string
  /** The long options whose value may stand in the next word. */
  readonly long: readonly string[]
}

interface ReadOptions {
  readonly options: readonly { readonly name: string; readonly value: string }[]
  readonly operands: readonly string[]
}

function readOptions(args: readonly string[], { valued, long }: OptionForm): ReadOptions {
  const options: { readonly name: string; readonly value: string }[] = []
  const operands: string[] = []
  const rest = [...args]
  for (let word = rest.shift(); word !== undefined; word = rest.shift()) {
    if (word === '--') return { options, operands: [...operands, ...rest] }
    if (word.startsWith('--')) {
      const [, name = '', value] = /^([^=]*)(?:=([^]*))?$/.exec(word) ?? []
      options.push({ name, value: value ?? (long.includes(name) ? (rest.shift() ?? '') : '') })
    } else if (word.startsWith('-') && word !== '-') {
      let at = 1
      for (; at < word.length && !valued.includes(word.charAt(at)); at += 1) options.push({ name: `-${word.charAt(at)}`, value: '' })
      if (at === word.length) continue
      const value = word.slice(at + 1)
      options.push({ name: `-${word.charAt(at)}`, value: value === '' ? (rest.shift() ?? '') : value })
    } else operands.push(word)
  }
  return { options, operands }
}

/** The options in front of what `gh` is to do. */
const ghForm: OptionForm = { valued: 'R', long: ['--repo'] }
const pushForm: OptionForm = {
  valued: 'o',
  long: ['--repo', '--push-option', '--receive-pack', '--exec', '--recurse-submodules'],
}
/** The other long options of `git push` that count here. */
const pushFlags = [
  ...['--tags', '--follow-tags', '--all', '--branches', '--mirror', '--delete', '--dry-run'],
  ...['--no-verify', '--no-recurse-submodules'],
]
/** Git takes a long option by any beginning that no other one has, and refuses one that is not clear itself. */
const readPush = (args: readonly string[]): ReadOptions =>
  readOptions(
    args.map((arg) =>
      arg.replace(/^--[a-z-]+/, (name) => [...pushFlags, ...pushForm.long].find((one) => one.startsWith(name)) ?? name),
    ),
    pushForm,
  )
const madeWith = 'tbFRBHlarmTp'
/** The letters behind which a value stands, for each thing and verb by which `gh` sends a text. */
const postForms: ReadonlyMap<string, string> = new Map([
  ...['pr create', 'pr new', 'pr edit', 'issue create', 'issue new', 'issue edit'].map((made) => [made, madeWith] as const),
  ...['pr comment', 'pr review', 'issue comment'].map((said) => [said, 'bFR'] as const),
  ...['release create', 'release new', 'release edit'].map((released) => [released, 'tnFR'] as const),
  ...['pr close', 'pr reopen', 'issue reopen'].map((moved) => [moved, 'cR'] as const),
  ['issue close', 'crR'],
  ['pr merge', 'tbFAR'],
  ['pr revert', 'tbFR'],
  ['gist create', 'df'],
  ['gist new', 'df'],
])
/** The long options whose value may stand in the next word. The others count here only where a variable holds the value. */
const longPost = [
  ...['--title', '--subject', '--body', '--notes', '--desc', '--body-file', '--notes-file', '--filename', '--target'],
  ...['--base', '--head', '--milestone', '--template', '--recover', '--parent', '--type', '--tag'],
  ...['--attach', '--discussion-category'],
  ...['--match-head-commit', '--author-email', '--reason', '--duplicate-of'],
  ...['label', 'assignee', 'reviewer', 'project', 'blocked-by', 'blocking', 'sub-issue'].flatMap((one) => [
    `--${one}`,
    `--add-${one}`,
    `--remove-${one}`,
  ]),
]
/** What of a post stands behind an option. */
const fields: ReadonlyMap<string, 'title' | 'text' | 'file'> = new Map([
  ...['-t', '--title', '--subject'].map((name) => [name, 'title'] as const),
  ...['-b', '--body', '-n', '--notes', '-c', '--comment', '-d', '--desc'].map((name) => [name, 'text'] as const),
  ...['-F', '--body-file', '--notes-file'].map((name) => [name, 'file'] as const),
])

/** What stands behind `gh`, its thing and verb as one word of `postForms`, or `null` for any other call. */
function postIn(args: readonly string[]): (ReadOptions & { readonly verb: string }) | null {
  const verb = readOptions(args, ghForm).operands.slice(0, 2).join(' ')
  const valued = postForms.get(verb)
  if (valued === undefined) return null
  // Of a review `--comment` says its kind, and stands alone.
  const long = [...ghForm.long, ...longPost, ...(/ (?:close|reopen)$/.test(verb) ? ['--comment'] : [])]
  return { verb, ...readOptions(args, { valued, long }) }
}

// What a command would make public

export interface Push {
  readonly kind: 'push'
  /** The folder whose repository is pushed, which may open with `~`, or `null` where the command does not tell. */
  readonly folder: string | null
  /** A name or an address, empty where the command gives none, and `null` where it does not write it out. */
  readonly remote: string | null
  /**
   * `all` is each local branch and tag, `every` each ref there is, as `--mirror` sends them, and `usual` what git's
   * settings say, where the command names none.
   */
  readonly refs: readonly Ref[] | 'all' | 'every' | 'usual'
  /** Whether every tag goes along. */
  readonly hasTags: boolean
  /** What the command says of submodules, as `on-demand`, or `null`. */
  readonly submodules: string | null
  /** The settings it gives git by `-c`, for each question to git about it. */
  readonly settings: readonly string[]
}

interface Ref {
  readonly source: string
  readonly target: string
}

export interface Post {
  readonly kind: 'post'
  readonly thing: 'pr' | 'issue' | 'release' | 'gist'
  readonly texts: readonly { readonly what: 'title' | 'text' | 'tag'; readonly text: string }[]
  /** The files whose text is sent, each in full, or opening with `~`. */
  readonly files: readonly string[]
  /** Whether a text stands neither in the command nor in a file it names. */
  readonly isUnread: boolean
}

/** Why a command may not run as it stands, whatever it would make public. */
export type Unfit = 'notAlone' | 'skipsHooks' | 'pushesToo'

/** What stands in a word where the shell or git would put something else in. */
const open = /[\0*?[{]/
/** What a text holds that may publish, though it cannot be read to its end. */
export const mayPublish =
  /\bgit\b[^\n;|&]*\spush\b|\bgh\s[^\n;|&]*\b(?:create|new|edit|comment|review|close|reopen|merge|revert)\b/i

/** What the text publishes, in its order, or why it may not run, or `null`. `cwd` is the folder it starts in. */
export function publishingIn(text: string, isPowerShell: boolean, cwd: string): readonly (Push | Post)[] | Unfit | null {
  const { commands, variables, isWhole }: Shell = readShell(text, isPowerShell, cwd)
  const calls = commands.map((command) => gitCallOf(command, variables, isPowerShell))
  const kinds = commands.map((command, at) => publishedBy(command, calls[at] ?? null, isPowerShell))
  const isLost = !isWhole || commands.some((command, at) => isPartedEarly(command, calls[at] ?? null))
  if (kinds.every((kind) => kind === null)) return isLost && mayPublish.test(text) ? 'notAlone' : null
  // What a command before it commits or writes would go out unread, but for a push that sends nothing.
  const last = commands.findLastIndex((command, at) => {
    const call = calls[at]
    return kinds[at] === 'push' && call != null ? !sendsNothing(pushOf(command, call)) : kinds[at] !== null
  })
  const isAlone = commands.slice(0, Math.max(last, 0)).every((command, at) => kinds[at] !== null || (onlyReads(command) && !writesFile(command)))
  if (!isWhole || !isAlone) return 'notAlone'
  if (kinds.includes('repo')) return 'pushesToo'
  const found: (Push | Post)[] = []
  for (const [at, command] of commands.entries()) {
    const call = calls[at]
    if (kinds[at] === 'post') found.push(postOf(command, variables, isPowerShell))
    if (kinds[at] !== 'push' || call === null || call === undefined) continue
    if (readPush(call.args).options.some(({ name }) => name === '--no-verify')) return 'skipsHooks'
    found.push(pushOf(command, call))
  }
  return found
}

/** What the command publishes, or `null`. `gh` knows `new` as another name for `create`. */
function publishedBy({ words, isParted }: Command, call: GitCall | null, isPowerShell: boolean): 'push' | 'repo' | 'post' | null {
  if (call !== null) return call.command === 'push' ? 'push' : null
  const { program, args } = startedBy(words)
  if (program !== 'gh') return null
  const { options, operands } = readOptions(args, ghForm)
  if (/^repo (?:create|new)$/.test(operands.slice(0, 2).join(' '))) {
    return options.some(({ name }) => name === '--push') ? 'repo' : null
  }
  const post = postIn(args)
  if (post === null) return null
  // These mostly send no text.
  if (isParted || !/ (?:review|close|reopen|merge|revert)$/.test(post.verb)) return 'post'
  const sendsText = post.options.some(({ name, value }) => value !== '' && fields.has(name))
  return sendsText || hidesOptions(post, isPowerShell) ? 'post' : null
}

/** Whether a variable of the shell's can hold options for `gh`, and a text with them. */
function hidesOptions({ verb, operands }: NonNullable<ReturnType<typeof postIn>>, isPowerShell: boolean): boolean {
  // Behind the tag of a new release a list of files is ordinary, and a gist takes nothing but files.
  if (/^(?:release|gist) /.test(verb) && !verb.endsWith(' edit')) return false
  const isNew = / (?:create|new)$/.test(verb)
  // The others take one operand, mostly a number, which a variable may hold.
  return operands.slice(2).some((word, at) => isList(word, isPowerShell) || (word.includes('\0') && (isNew || at > 0)))
}

/** Whether the word stands for several, as `"${ARGS[@]}"` and PowerShell's `@list` do. */
const isList = (word: string, isPowerShell: boolean): boolean =>
  isPowerShell ? word.startsWith('@') : /\0\$\{\w+\[[@*]\]/.test(word)

/** Whether a bracket of PowerShell stands before the word that says what the program is to do. */
function isPartedEarly({ words, isParted }: Command, call: GitCall | null): boolean {
  if (!isParted) return false
  const { program, args } = startedBy(words)
  return call === null ? program === 'gh' && readOptions(args, ghForm).operands.length < 2 : call.command === ''
}

function pushOf({ isParted }: Command, { args, folder, settings }: GitCall): Push {
  const { options, operands } = readPush(args)
  const has = (...names: readonly string[]): boolean => options.some(({ name }) => names.includes(name))
  const [named = options.find(({ name }) => name === '--repo')?.value ?? '', ...specs] = operands
  // It can hold the branches too, whatever stands behind it.
  const holdsRefs = named.startsWith('@') || /\[[@*]\]/.test(named) || (operands.length === 1 && named.includes('\0'))
  const isUnnamed = holdsRefs || open.test(named) || (isParted && operands.length === 0)
  const sendsNothing = has('--dry-run', '-n')
  const refs = (): Push['refs'] => {
    if (sendsNothing) return []
    if (has('--mirror')) return 'every'
    if (isParted || has('--all', '--branches')) return 'all'
    if (has('--delete', '-d')) return []
    if (holdsRefs) return 'all'
    if (specs.length > 0) return refsOf(specs)
    // Alone `--tags` sends no branch.
    return has('--tags') ? [] : 'usual'
  }
  return {
    kind: 'push',
    // It says what goes and where, and the command does not tell it.
    folder: settings.some((setting) => /^(?:push|remote|url|branch|submodule)\..*\0/i.test(setting)) ? null : folder,
    remote: isUnnamed ? null : named,
    refs: refs(),
    hasTags: !sendsNothing && has('--tags', '--follow-tags'),
    submodules: has('--no-recurse-submodules')
      ? 'no'
      : (options.findLast(({ name }) => name === '--recurse-submodules')?.value ?? null),
    settings: settings.filter((setting) => !setting.includes('\0')),
  }
}

/** Whether it only takes branches away, or is a trial. */
const sendsNothing = ({ refs, hasTags }: Push): boolean => refs.length === 0 && !hasTags

function refsOf(specs: readonly string[]): readonly Ref[] | 'all' {
  const plain = specs.map((spec) => spec.replace(/^\+/, ''))
  if (plain.some((spec) => spec === ':' || open.test(spec))) return 'all'
  return plain.flatMap((spec, index) => {
    // `tag v1` is `v1`, which git takes for the tag wherever there is one.
    if (spec === 'tag' && index < plain.length - 1) return []
    const [source = '', target = source] = spec.split(':')
    // Without a source it deletes.
    return source === '' ? [] : [{ source, target }]
  })
}

function postOf({ words, folder, redirects, isParted }: Command, variables: Variables, isPowerShell: boolean): Post {
  const { args, isElsewhere } = startedBy(words)
  const { verb, options, operands } = postIn(args) ?? { verb: '', options: [], operands: [] }
  const thing = verb.split(' ')[0] as Post['thing']
  const texts: { what: 'title' | 'text' | 'tag'; text: string }[] = []
  const files: string[] = []
  const [, , ...named] = operands
  // What stands behind a bracket of PowerShell is out of reach, and so are options that a variable holds.
  let isUnread = isParted || hidesOptions({ verb, options, operands }, isPowerShell)
  const add = <T>(list: T[], found: readonly T[] | null): void => {
    if (found === null) isUnread = true
    else list.push(...found)
  }
  const addText = (what: 'title' | 'text' | 'tag', word: string): void => {
    add(texts, valuesOf(word, variables)?.map((text) => ({ what, text })) ?? null)
  }
  const addFile = (word: string): void => {
    const input = redirects.findLast(({ operator }) => operator.startsWith('<'))
    if (word !== '-') add(files, valuesOf(word, variables))
    else if (input === undefined) isUnread = true
    else if (input.operator === '<') add(files, valuesOf(input.target, variables))
    else addText('text', input.target)
  }
  for (const { name, value: given } of options) {
    // `-b=text` is `-b text` to `gh`.
    const value = /^-\w$/.test(name) ? given.replace(/^=/, '') : given
    const field = fields.get(name)
    if (field === 'file') addFile(value)
    else if (field !== undefined) addText(field, value)
  }
  if (thing === 'release' && named[0] !== undefined) addText('tag', named[0])
  if (thing === 'gist') for (const file of named.length === 0 ? ['-'] : named) addFile(file)
  const paths = files.map((file) => pathFrom(isElsewhere ? null : folder, file, isPowerShell))
  return {
    kind: 'post',
    thing,
    texts,
    files: paths.filter((path) => path !== null),
    isUnread: isUnread || paths.includes(null),
  }
}

// What git's settings add

/** The settings of git's that say what else a push sends, for `git config --get-regexp`. */
export const pushSettings = String.raw`^(push\.|remote\..*\.(push|mirror)$|submodule\.)`

/** What a push sends, once the settings count that `git config` printed, a line each, and behind them those it gives itself. */
export function withSettings(push: Push, remote: string | null, printed: readonly string[]) {
  // Git tells no case apart in the first part of a name and in the last.
  const small = (name: string): string => name.replace(/^[^.]*|[^.]*$/g, (part) => part.toLowerCase())
  const lines = [...printed, ...push.settings.map((one) => one.replace(/^[^=]*/, small).replace('=', ' '))]
  const entries = lines.map((line) => {
    const [, key = '', value = 'true'] = /^(\S+)(?: (.*))?$/.exec(line) ?? []
    return { key, value }
  })
  const last = (...keys: readonly string[]): string => entries.findLast(({ key }) => keys.includes(key))?.value ?? ''
  const isOn = (value: string): boolean => /^(?:true|yes|on|1)$/i.test(value)
  const sendsMore = last('push.default') === 'matching' || last(`remote.${remote ?? ''}.push`) !== ''
  const usual = isOn(last(`remote.${remote ?? ''}.mirror`)) ? 'every' : sendsMore ? 'all' : refsOf(['HEAD'])
  const submodules = push.submodules ?? last('push.recursesubmodules', 'submodule.recurse')
  return {
    refs: push.refs === 'usual' ? usual : push.refs,
    hasTags: push.hasTags || isOn(last('push.followtags')),
    // Git writes the address of each one down once the project has it checked out.
    hasSubmodules:
      (/^(?:on-demand|only)$/.test(submodules) || isOn(submodules)) &&
      lines.some((line) => /^submodule\..+\.url /.test(line)),
  }
}
