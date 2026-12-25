// What a shell command would make public, read from the command, and where a key stands in it, read from what git prints.
import { findKeys, type FoundKey, takeOut } from './secrets.ts'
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
  ['pr close', 'cR'],
  ['issue close', 'crR'],
  ['pr merge', 'tbFAR'],
  ['gist create', 'df'],
  ['gist new', 'df'],
])
const longPost = ['--title', '--subject', '--body', '--notes', '--desc', '--body-file', '--notes-file', '--filename', '--target']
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
  const long = [...ghForm.long, ...longPost, ...(verb.endsWith(' close') ? ['--comment'] : [])]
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
  /\bgit\b[^\n;|&]*\spush\b|\bgh\s[^\n;|&]*\b(?:create|new|edit|comment|review|close|merge)\b/i

/** What the command publishes, or `null`. `cwd` is the folder it starts in. */
export function publishingIn({ command, tool }: Pick<ShellCall, 'command' | 'tool'>, cwd: string): Publishing | null {
  const read = readShell(command, tool, cwd)
  const at = read.parts.findLastIndex((part) => publishedBy(part) !== null)
  const part = read.parts[at]
  const published = part === undefined ? null : publishedBy(part)
  if (part === undefined || published === null) {
    const isUnclear = !read.isWhole || read.parts.some(isPartedEarly)
    return isUnclear && mayPublish.test(command) ? { refusal: 'notAlone', what: null } : null
  }
  // A commit made before it in the same call would go out unread.
  const before = read.parts.slice(0, at)
  const [first, second] = before.filter((one) => !isHeredocAlone(one))
  if (second !== undefined || (first !== undefined && !isMove(first))) return { refusal: 'notAlone', what: null }
  if (published === 'repo') return { refusal: 'pushesToo', what: null }
  if (published === 'post') return { refusal: null, what: postOf(part, before.filter(isHeredocAlone), read.variables) }
  const { args } = startedBy(part.words)
  const { options } = readPush(gitCallOf(args).args)
  const skipsHooks = options.some(({ name }) => name === '--no-verify')
  return { refusal: skipsHooks ? 'skipsHooks' : null, what: pushOf(part, read.variables, tool) }
}

/** What the part publishes, or `null`. `gh` knows `new` as another name for `create`. */
function publishedBy({ words, isParted }: Part): 'push' | 'repo' | 'post' | null {
  const { program, args } = startedBy(words)
  if (program === 'git') return gitCallOf(args).command === 'push' ? 'push' : null
  if (program !== 'gh') return null
  const { options, operands } = readOptions(args, ghForm)
  if (/^repo (?:create|new)$/.test(operands.slice(0, 2).join(' '))) {
    return options.some(({ name }) => name === '--push') ? 'repo' : null
  }
  const post = postIn(args)
  if (post === null) return null
  // These mostly send no text.
  if (isParted || !/ (?:review|close|merge)$/.test(post.verb)) return 'post'
  return post.options.some(({ name, value }) => value !== '' && fields.has(name)) ? 'post' : null
}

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
function pathFrom(folder: string | null, path: string): string | null {
  if (open.test(path)) return null
  // Git Bash hands a program `/c/shop` as `C:/shop`.
  const plain = /^[A-Za-z]:/.test(folder ?? '') ? path.replace(/^\/([A-Za-z])(?=\/|$)/, '$1:') : path
  if (/^(?:[\\/~]|[A-Za-z]:)/.test(plain)) return plain
  return folder === null ? null : `${folder}/${plain}`
}

function pushOf(part: Part, variables: ShellCommand['variables'], tool: ShellCall['tool']): Push {
  const { args, folders, settings, namesCheckout } = gitCallOf(startedBy(part.words).args)
  const isElsewhere =
    namesCheckout ||
    ['GIT_DIR', 'GIT_WORK_TREE'].some((name) => Object.hasOwn(variables, name)) ||
    // It says what goes and where, and the command does not tell it.
    settings.some((setting) => /^(?:push|remote|url|branch|submodule)\..*[$`]/i.test(setting))
  const folder = isElsewhere ? null : folders.reduce(pathFrom, part.folder)
  // The words of PowerShell hold its redirects.
  const end = tool === 'PowerShell' ? args.findIndex((arg) => /^[\d*]?>/.test(arg)) : -1
  const { options, operands } = readPush(end < 0 ? args : args.slice(0, end))
  const has = (...names: readonly string[]): boolean => options.some(({ name }) => names.includes(name))
  const [named = options.find(({ name }) => name === '--repo')?.value ?? '', ...specs] = operands
  const isUnnamed = open.test(named) || (part.isParted && operands.length === 0)
  const sendsNothing = has('--dry-run', '-n')
  const refs = (): Push['refs'] => {
    if (sendsNothing) return []
    if (has('--mirror')) return 'every'
    if (part.isParted || has('--all', '--branches')) return 'all'
    if (has('--delete', '-d')) return []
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
function postOf(part: Part, heredocs: readonly Part[], variables: ShellCommand['variables']): Post {
  const { verb, options, operands } = postIn(startedBy(part.filled).args) ?? { verb: '', options: [], operands: [] }
  const thing = verb.split(' ')[0] as Post['thing']
  const texts: { what: 'title' | 'text' | 'tag'; text: string }[] = []
  const files: string[] = []
  // What stands behind a bracket of PowerShell is out of reach, and so are options that a variable holds.
  let isUnread = part.isParted || (/^(?:pr|issue) (?:create|new)$/.test(verb) && operands.length > 2)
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
  const [, , ...named] = operands
  if (thing === 'release' && named[0] !== undefined) addTexts('tag', named[0])
  if (thing === 'gist') for (const file of named.length === 0 ? ['-'] : named) addFile(file)
  const paths = files.map((file) => pathFrom(part.folder, file))
  return {
    kind: 'post',
    thing,
    texts,
    files: paths.filter((path) => path !== null),
    isUnread: isUnread || paths.includes(null),
  }
}

// Where a key stands

export type Place =
  | { readonly at: 'line'; readonly commit: string; readonly file: string; readonly line: number }
  | { readonly at: 'message'; readonly commit: string; readonly line: number }
  | { readonly at: 'fileName'; readonly commit: string }
  /** In a text of the command, or in a file it names. */
  | { readonly at: 'typed'; readonly what: 'title' | 'text' | 'tag'; readonly line: number }
  | { readonly at: 'file'; readonly file: string; readonly line: number }
  | { readonly at: 'branch' }
  /** In the message of a tag. */
  | { readonly at: 'tag'; readonly tag: string; readonly line: number }

/** A key by its place and by `FoundKey.kind`. It never holds the key. */
export interface Hit {
  readonly kind: string
  readonly place: Place
}

/** A path or a branch's name, without a key that stands in it. */
export const cleanPath = (path: string): string => takeOut(path, findKeys(path), '[key]')

const linesBefore = (text: string, end: number): number => text.slice(0, end).split('\n').length - 1

/** Each key of a text, `placeAt` giving the place of a line, the first one being 1. */
export const hitsIn = (text: string, placeAt: (line: number) => Place): readonly Hit[] =>
  findKeys(text).map(({ kind, start }) => ({ kind, place: placeAt(linesBefore(text, start) + 1) }))

// What git is asked about a push

/** The settings of git's that say what else a push sends, for `git config --get-regexp`. */
export const pushSettings = String.raw`^(push\.|remote\..*\.(push|mirror)$|submodule\.)`

/** What a push sends, once the settings that `git config` printed count too. */
export function withSettings(push: Push, remote: string | null, printed: string) {
  const entries = [...printed.matchAll(/^(\S+)(?: (.*))?$/gm)].map(([, key = '', value = 'true']) => ({ key, value }))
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
      entries.some(({ key }) => /^submodule\..+\.url$/.test(key)),
  }
}

/** The form in which `refsIn` reads branches and tags, for `git for-each-ref`. */
export const refForm = '--format=%(objectname) %(refname)%00%(if:equals=tag)%(objecttype)%(then)%(contents)%(end)%00'

/** Each branch and tag that git printed so. `message` is that of a tag that has one, and else empty. */
export const refsIn = (printed: string) =>
  [...printed.matchAll(/(\w+) ([^\0]+)\0([^\0]*)\0/g)].map(([, id = '', name = '', message = '']) => ({ id, name, message }))

/** The options for `git log` and `git rev-list` to leave out what `knownInput` names. */
export const lessKnown = ['--ignore-missing', '--stdin']
/** The input that leaves out these commits with all before them. One that is not on this computer is passed over. */
export const knownInput = (known: readonly string[]): string => known.map((id) => `^${id}\n`).join('')

/**
 * The arguments for git by which `hitsInLog` reads the commits of these revisions, without those its input names. Each
 * option undoes a setting of the person's that would change the form or leave a part out, and `--text` one of the
 * project's by which a text file counts as binary. Of a merge `-c` shows what none of its parents holds.
 */
export const logArgs = (revisions: readonly string[]): readonly string[] => [
  ...['-c', 'core.quotePath=false', 'log', '--format=%x00commit %H%n%B%x00', '-p', '-c', '-U3', '--root'],
  ...['--find-renames', '--no-relative', '--no-color', '--no-ext-diff', '--no-textconv', '--no-show-signature'],
  ...['--submodule=short', '--text', '--src-prefix=a/', '--dst-prefix=b/', ...lessKnown, ...revisions, '--'],
]
/**
 * A variable for that call: the project's attributes are read from a tree without files. Of a merge `--text` alone does
 * not show a text file that counts as binary. A Git before 2.41 passes it over (https://git-scm.com/docs/git,
 * "GIT_ATTR_SOURCE").
 */
export const logEnv = { GIT_ATTR_SOURCE: '4b825dc642cb6eb9a060e54bf8d69288fbee4904' }
/** What stands before each commit but the first. No line of a change can begin so. */
export const logBreak = '\n\0commit '

/** The keys in the log's text of whole commits: in a message, in the name of a new file, and in each added line. */
export function hitsInLog(log: string): readonly Hit[] {
  return `\n${log}`
    .split(logBreak)
    .slice(1)
    .flatMap((shown) => {
      const [, commit = '', message = '', patch = ''] = /^(\w{7})\w*\n([^\0]*)\0([^]*)$/.exec(shown) ?? []
      return [
        ...hitsIn(message, (line) => ({ at: 'message', commit, line })),
        ...cutBefore(patch, /\ndiff --(?:git|cc|combined) /g)
          .slice(1)
          .flatMap((file) => hitsInFile(file, commit)),
      ]
    })
}

/**
 * The text cut at each of these line breaks. `split` by a pattern takes seven seconds for 100 MB in Claude Code, which gives
 * a handler up as stuck after 20.
 */
function cutBefore(text: string, breaks: RegExp): readonly string[] {
  const starts = [0, ...Array.from(text.matchAll(breaks), ({ index }) => index + 1)]
  return starts.map((start, at) => text.slice(start, (starts[at + 1] ?? text.length + 1) - 1))
}

function hitsInFile(shown: string, commit: string): readonly Hit[] {
  const [head = '', ...hunks] = cutBefore(shown, /\n@@+ /g)
  const file = nameIn(head)
  const isNew = /^(?:new file mode|rename to) /m.test(head)
  return [
    ...(isNew ? hitsIn(file, () => ({ at: 'fileName', commit })) : []),
    ...hunks.flatMap((hunk) => hitsInHunk(hunk, commit, cleanPath(file))),
  ]
}

/** The file's name as it stands after the change. Git puts one with a rare sign in quotes. */
function nameIn(head: string): string {
  const named =
    /^\+\+\+ "?b\/(.*?)"?\t?$/m.exec(head) ??
    /^rename to "?(.*?)"?$/m.exec(head) ??
    /^diff --git "?a\/(.*?)"? "?b\/\1"?$/m.exec(head) ??
    /^diff --\w+ "?(.*?)"?$/m.exec(head)
  return named?.[1] ?? ''
}

/**
 * The keys of which an added line holds a part. The lines around the added ones are read with them, since a new key can
 * stand behind the old first line of the one before. Of a merge a line counts that none of its parents has.
 */
function hitsInHunk(hunk: string, commit: string, file: string): readonly Hit[] {
  const [, signs = '', first = ''] = /^(@@+) .*?\+(\d+)/.exec(hunk) ?? []
  const parents = signs.length - 1
  const lines = hunk
    .split('\n')
    .slice(1)
    .filter((line) => !line.startsWith('\\') && !line.slice(0, parents).includes('-'))
  // In a file in UTF-16, as PowerShell writes one by `>`, a NUL stands behind each plain letter.
  const text = lines
    .map((line) => line.slice(parents))
    .join('\n')
    .replace(/(?:[ -~]\0){8,}/g, (wide) => wide.replaceAll('\0', ''))
  return findKeys(text).flatMap(({ kind, start, end }: FoundKey) => {
    const from = linesBefore(text, start)
    const added = lines.slice(from, linesBefore(text, end) + 1).findIndex((line) => /^\++$/.test(line.slice(0, parents)))
    return added < 0 ? [] : [{ kind, place: { at: 'line', commit, file, line: Number(first) + from + added } }]
  })
}
