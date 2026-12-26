// What a shell command would make public, read from the command and from git's settings.
import { gitCallOf, startedBy } from './shell-program.ts'
import { readShell, type ShellCommand } from './shell.ts'
import type { ShellCall } from './tool-calls.ts'

type Part = ShellCommand['parts'][number]

// How a program's options are read

export interface OptionForm {
  /** The letters behind which a value stands, in the same word or in the next. */
  readonly valued: string
  /** The letters whose value stands in the same word alone, where they have one. */
  readonly attached: string
  /** The long options whose value may stand in the next word. */
  readonly long: readonly string[]
}

export interface ReadOptions {
  readonly options: readonly { readonly name: string; readonly value: string }[]
  readonly operands: readonly string[]
}

export function readOptions(args: readonly string[], { valued, attached, long }: OptionForm): ReadOptions {
  const options: { readonly name: string; readonly value: string }[] = []
  const operands: string[] = []
  const rest = [...args]
  for (let word = rest.shift(); word !== undefined; word = rest.shift()) {
    if (word === '--') return { options, operands: [...operands, ...rest] }
    if (word.startsWith('--')) {
      const [, name = '', value] = /^([^=]*)(?:=([\s\S]*))?$/.exec(word) ?? []
      options.push({ name, value: value ?? (long.includes(name) ? (rest.shift() ?? '') : '') })
    } else if (word.startsWith('-') && word !== '-') {
      let at = 1
      for (; at < word.length && !`${valued}${attached}`.includes(word.charAt(at)); at += 1)
        options.push({ name: `-${word.charAt(at)}`, value: '' })
      if (at === word.length) continue
      const value = word.slice(at + 1)
      const isNext = value === '' && valued.includes(word.charAt(at))
      options.push({ name: `-${word.charAt(at)}`, value: isNext ? (rest.shift() ?? '') : value })
    } else operands.push(word)
  }
  return { options, operands }
}

/** The options in front of what `gh` is to do. */
export const ghForm: OptionForm = { valued: 'R', attached: '', long: ['--repo'] }
const pushForm: OptionForm = {
  valued: 'o',
  attached: '',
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
  return { verb, ...readOptions(args, { valued, attached: '', long }) }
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

export interface Publishing {
  /** Why the command may not run as it stands, whatever it would make public, or `null`. */
  readonly refusal: 'notAlone' | 'skipsHooks' | 'pushesToo' | null
  /** `null` where the command could not be read so far. */
  readonly what: Push | Post | null
}

/** What stands in a word where the shell or git would put something else in. */
const open = /[$`*?[{]/
/** What a command that cannot be read to its end holds where it may publish behind that place. */
export const mayPublish =
  /\bgit\b[^\n;|&]*\spush\b|\bgh\s[^\n;|&]*\b(?:create|new|edit|comment|review|close|reopen|merge|revert)\b/i

/** What the command publishes, or `null`. `cwd` is the folder it starts in. */
export function publishingIn({ command, tool }: Pick<ShellCall, 'command' | 'tool'>, cwd: string): Publishing | null {
  const read = readShell(command, tool, cwd)
  const at = read.parts.findLastIndex((part) => publishedBy(part, tool) !== null)
  const part = read.parts[at]
  const published = part === undefined ? null : publishedBy(part, tool)
  if (part === undefined || published === null) {
    const isUnclear = !read.isWhole || read.parts.some(isPartedEarly)
    return isUnclear && mayPublish.test(command) ? { refusal: 'notAlone', what: null } : null
  }
  // Another one behind a place that cannot be read would go out unread, and so would a commit made before it.
  if (read.unread.some((one) => publishedBy(one, tool) !== null)) return { refusal: 'notAlone', what: null }
  const before = read.parts.slice(0, at)
  const [first, second] = before.filter((one) => !isHeredocAlone(one))
  if (second !== undefined || (first !== undefined && !isMove(first))) return { refusal: 'notAlone', what: null }
  if (published === 'repo') return { refusal: 'pushesToo', what: null }
  if (published === 'post') return { refusal: null, what: postOf(part, before.filter(isHeredocAlone), read.variables, tool) }
  const { args } = startedBy(part.words)
  const { options } = readPush(gitCallOf(args).args)
  const skipsHooks = options.some(({ name }) => name === '--no-verify')
  return { refusal: skipsHooks ? 'skipsHooks' : null, what: pushOf(part, read.variables, tool) }
}

/** What the part publishes, or `null`. `gh` knows `new` as another name for `create`. */
function publishedBy({ filled, isParted }: Part, tool: ShellCall['tool']): 'push' | 'repo' | 'post' | null {
  const { program, args } = startedBy(filled)
  if (program === 'git') return gitCallOf(args).command === 'push' ? 'push' : null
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
  return sendsText || hidesOptions(post, tool) ? 'post' : null
}

/** Whether a variable of the shell's can hold options for `gh`, and a text with them. */
function hidesOptions({ verb, operands }: NonNullable<ReturnType<typeof postIn>>, tool: ShellCall['tool']): boolean {
  // Behind the tag of a new release a list of files is ordinary, and a gist takes nothing but files.
  if (/^(?:release|gist) /.test(verb) && !verb.endsWith(' edit')) return false
  const isNew = / (?:create|new)$/.test(verb)
  // The others take one operand, mostly a number, which a variable may hold.
  return withoutRedirects(operands.slice(2), tool).some(
    (word, at) => isList(word, tool) || (word.includes('\0') && (isNew || at > 0)),
  )
}

/** Whether the word stands for several, as `"${ARGS[@]}"` and PowerShell's `@list` do. */
const isList = (word: string, tool: ShellCall['tool']): boolean =>
  tool === 'PowerShell' ? word.startsWith('@') : /\$\{\w+\[[@*]\]/.test(word)

/** Whether a bracket of PowerShell stands before the word that says what the program is to do. */
function isPartedEarly({ words, isParted }: Part): boolean {
  const { program, args } = startedBy(words)
  if (!isParted) return false
  return program === 'git' ? gitCallOf(args).command === '' : program === 'gh' && readOptions(args, ghForm).operands.length < 2
}

/** `"$(cat <<'EOF' ...)"` hands on a text that stands in the command. */
const isHeredocAlone = ({ words, redirects }: Part): boolean =>
  words.join(' ') === 'cat' && redirects.length === 1 && redirects[0]?.operator === '<<'

const isMove = ({ words: [name = ''] }: Part): boolean =>
  /^(?:cd|chdir|pushd|sl|set-location|push-location)$/i.test(name)

/** A path as the program gets it, seen from a folder, or `null` where the command does not tell. */
function pathFrom(folder: string | null, path: string, tool: ShellCall['tool']): string | null {
  if (open.test(path)) return null
  const [drive] = /^[A-Za-z]:/.exec(folder ?? '') ?? []
  // Git Bash hands a program `/c/shop` as `C:/shop`, and in PowerShell a `/` in front is the root of the drive.
  const onDrive = (): string =>
    tool === 'Bash' ? path.replace(/^\/([A-Za-z])(?=\/|$)/, '$1:') : path.replace(/^[\\/](?![\\/])/, `${drive ?? ''}/`)
  const plain = drive === undefined ? path : onDrive()
  if (/^(?:[\\/~]|[A-Za-z]:)/.test(plain)) return plain
  return folder === null ? null : `${folder}/${plain}`
}

/** The operands without the redirects, which stand among the words of PowerShell, a target of its own with each. */
const withoutRedirects = (operands: readonly string[], tool: ShellCall['tool']): readonly string[] =>
  tool === 'Bash'
    ? operands
    : operands.filter((word, at) => !/^[\d*]?>/.test(word) && !/^[\d*]?>>?$/.test(operands[at - 1] ?? ''))

function pushOf(part: Part, variables: ShellCommand['variables'], tool: ShellCall['tool']): Push {
  const started = startedBy(part.words)
  const { args, folders, settings, namesCheckout } = gitCallOf(started.args)
  const isElsewhere =
    started.isElsewhere ||
    namesCheckout ||
    ['GIT_DIR', 'GIT_WORK_TREE'].some((name) => Object.hasOwn(variables, name)) ||
    // It says what goes and where, and the command does not tell it.
    settings.some((setting) => /^(?:push|remote|url|branch|submodule)\..*[$`]/i.test(setting))
  const seenFrom = (from: string | null, path: string): string | null => pathFrom(from, path, tool)
  const folder = isElsewhere ? null : folders.reduce(seenFrom, part.folder)
  const { options, operands: all } = readPush(args)
  const operands = withoutRedirects(all, tool)
  const has = (...names: readonly string[]): boolean => options.some(({ name }) => names.includes(name))
  const [named = options.find(({ name }) => name === '--repo')?.value ?? '', ...specs] = operands
  // It can hold the branches too, whatever stands behind it.
  const holdsRefs = isList(named, tool) || (operands.length === 1 && /[$`]/.test(named))
  const isUnnamed = holdsRefs || open.test(named) || (part.isParted && operands.length === 0)
  const sendsNothing = has('--dry-run', '-n')
  const refs = (): Push['refs'] => {
    if (sendsNothing) return []
    if (has('--mirror')) return 'every'
    if (part.isParted || has('--all', '--branches')) return 'all'
    if (has('--delete', '-d')) return []
    if (holdsRefs) return 'all'
    if (specs.length > 0) return refsOf(specs)
    // Alone `--tags` sends no branch.
    return has('--tags') ? [] : 'usual'
  }
  return {
    kind: 'push',
    folder,
    remote: isUnnamed ? null : named,
    refs: refs(),
    hasTags: !sendsNothing && has('--tags', '--follow-tags'),
    submodules: has('--no-recurse-submodules')
      ? 'no'
      : (options.findLast(({ name }) => name === '--recurse-submodules')?.value ?? null),
    settings: settings.filter((setting) => !/[$`]/.test(setting)),
  }
}

function refsOf(specs: readonly string[]): readonly Ref[] | 'all' {
  const plain = specs.map((spec, index) =>
    (specs[index - 1] === 'tag' ? `refs/tags/${spec}` : spec).replace(/^\+/, ''),
  )
  if (plain.some((spec) => spec === ':' || open.test(spec))) return 'all'
  return plain.flatMap((spec, index) => {
    if (spec === 'tag' && index < plain.length - 1) return []
    const [source = '', target = source] = spec.split(':')
    // Without a source it deletes.
    return source === '' ? [] : [{ source, target }]
  })
}

/** One variable that the shell puts in, as `ShellPart.filled` marks it. */
const filledIn = /\0\$(?:(\w+)|\{(\w+)\})?/

/** The word with each value its variables are set to in the command, or `null` where one is not written there. */
function valuesOf(word: string, variables: ShellCommand['variables']): readonly string[] | null {
  let texts = [word]
  for (let found = filledIn.exec(word); found !== null; found = filledIn.exec(texts[0] ?? '')) {
    const values = variables[found[1] ?? found[2] ?? ''] ?? []
    // A value with a variable of its own is not worked out.
    if (values.length === 0 || values.some((value) => /\$[A-Za-z_{(]/.test(value))) return null
    texts = texts.flatMap((text) => values.map((value) => text.replace(filledIn, () => value)))
  }
  return texts
}

/** `heredocs` are those whose text the shell puts into this part. */
function postOf(
  part: Part,
  heredocs: readonly Part[],
  variables: ShellCommand['variables'],
  tool: ShellCall['tool'],
): Post {
  const started = startedBy(part.filled)
  const { verb, options, operands } = postIn(started.args) ?? { verb: '', options: [], operands: [] }
  const thing = verb.split(' ')[0] as Post['thing']
  const texts: { what: 'title' | 'text' | 'tag'; text: string }[] = []
  const files: string[] = []
  const [, , ...named] = withoutRedirects(operands, tool)
  // What stands behind a bracket of PowerShell is out of reach, and so are options that a variable holds.
  let isUnread = part.isParted || hidesOptions({ verb, options, operands }, tool)
  const add = <T>(list: T[], found: readonly T[] | null): void => {
    if (found === null) isUnread = true
    else list.push(...found)
  }
  const typed = heredocs.map(({ redirects: [redirect] }) => valuesOf(redirect?.filled ?? '', variables))
  if (typed.includes(null)) isUnread = true
  const addTexts = (what: 'title' | 'text' | 'tag', word: string): void => {
    const isHeredoc = /^\$\(\s*cat\s*<</.test(word)
    const found = isHeredoc ? typed.flatMap((one) => one ?? []) : valuesOf(word, variables)
    add(texts, found?.map((text) => ({ what, text })) ?? null)
  }
  const addFile = (word: string): void => {
    const input = part.redirects.findLast(({ operator }) => operator.startsWith('<'))
    if (word !== '-') add(files, valuesOf(word, variables))
    else if (input === undefined) isUnread = true
    else if (input.operator === '<') add(files, valuesOf(input.filled, variables))
    else addTexts('text', input.filled)
  }
  for (const { name, value: given } of options) {
    // `-b=text` is `-b text` to `gh`.
    const value = /^-\w$/.test(name) ? given.replace(/^=/, '') : given
    const field = fields.get(name)
    if (field === 'file') addFile(value)
    else if (field !== undefined) addTexts(field, value)
  }
  if (thing === 'release' && named[0] !== undefined) addTexts('tag', named[0])
  if (thing === 'gist') for (const file of named.length === 0 ? ['-'] : named) addFile(file)
  const folder = started.isElsewhere ? null : part.folder
  const paths = files.map((file) => pathFrom(folder, file, tool))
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
