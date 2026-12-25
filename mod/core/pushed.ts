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
const textOptions = ['--title', '--body', '--body-file', '--notes', '--notes-file', '--repo']
/** Behind what `gh` is to do. `-p` names a project, and at a release it takes no value. */
const postForms = {
  pr: { valued: 'tbFRBHlarmTp', attached: '', long: textOptions },
  issue: { valued: 'tbFRBHlarmTp', attached: '', long: textOptions },
  release: { valued: 'tnFR', attached: '', long: textOptions },
} as const satisfies Readonly<Record<string, OptionForm>>

// What a command would make public

export interface Push {
  readonly kind: 'push'
  /** The folder whose repository is pushed, which may open with `~`, or `null` where the command does not tell. */
  readonly folder: string | null
  /** Empty where the command names none, and `null` where it gives an address, or a name it does not write out. */
  readonly remote: string | null
  /** `all` is each local branch and tag, and `every` each ref there is, as `--mirror` sends them. */
  readonly refs: readonly { readonly source: string; readonly target: string }[] | 'all' | 'every'
  /** Whether every tag goes along. */
  readonly hasTags: boolean
}

export interface Post {
  readonly kind: 'post'
  readonly thing: keyof typeof postForms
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
export const mayPublish = /\bgit\b[^\n;|&]*\spush\b|\bgh\s[^\n;|&]*\b(?:create|new|edit|comment)\b/

/** What the command publishes, or `null`. `cwd` is the folder it starts in. */
export function publishingIn({ command, tool }: Pick<ShellCall, 'command' | 'tool'>, cwd: string): Publishing | null {
  const read = readShell(command, tool, cwd)
  const at = read.parts.findLastIndex((part) => publishedBy(part) !== null)
  const part = read.parts[at]
  const published = part === undefined ? null : publishedBy(part)
  if (part === undefined || published === null) {
    return !read.isWhole && mayPublish.test(command) ? { refusal: 'notAlone', what: null } : null
  }
  // A commit made before it in the same call would go out unread.
  const [first, second] = read.parts.slice(0, at).filter((one) => !isHeredocAlone(one))
  if (second !== undefined || (first !== undefined && !isMove(first))) return { refusal: 'notAlone', what: null }
  if (published === 'repo') return { refusal: 'pushesToo', what: null }
  if (published !== 'push') return { refusal: null, what: postOf(part, published, read.variables, tool) }
  const { args } = startedBy(part.words)
  const { options } = readOptions(gitCallOf(args).args, pushForm)
  const skipsHooks = options.some(({ name }) => name === '--no-verify')
  return { refusal: skipsHooks ? 'skipsHooks' : null, what: pushOf(part, read.variables, tool) }
}

/** What the part publishes, or `null`. `gh` knows `new` as another name for `create`. */
function publishedBy({ words }: Part): 'push' | 'repo' | keyof typeof postForms | null {
  const { program, args } = startedBy(words)
  if (program === 'git') return gitCallOf(args).command === 'push' ? 'push' : null
  if (program !== 'gh') return null
  const { options, operands } = readOptions(args, ghForm)
  const [thing = '', verb = ''] = operands
  if (thing === 'repo') {
    return ['create', 'new'].includes(verb) && options.some(({ name }) => name === '--push') ? 'repo' : null
  }
  return Object.hasOwn(postForms, thing) && ['create', 'new', 'edit', 'comment'].includes(verb)
    ? (thing as keyof typeof postForms)
    : null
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
  const { args, folders, namesCheckout } = gitCallOf(startedBy(part.words).args)
  const isElsewhere = namesCheckout || ['GIT_DIR', 'GIT_WORK_TREE'].some((name) => Object.hasOwn(variables, name))
  const folder = isElsewhere ? null : folders.reduce(pathFrom, part.folder)
  // The words of PowerShell hold its redirects.
  const end = tool === 'PowerShell' ? args.findIndex((arg) => /^[\d*]?>/.test(arg)) : -1
  const { options, operands } = readOptions(end < 0 ? args : args.slice(0, end), pushForm)
  const has = (...names: readonly string[]): boolean => options.some(({ name }) => names.includes(name))
  const [named = options.find(({ name }) => name === '--repo')?.value ?? '', ...specs] = operands
  return {
    kind: 'push',
    folder,
    remote: /^[\w.-]*$/.test(named) ? named : null,
    refs: has('--mirror') ? 'every' : has('--all', '--branches') ? 'all' : has('--delete', '-d') ? [] : refsOf(specs),
    hasTags: has('--tags', '--follow-tags'),
  }
}

function refsOf(specs: readonly string[]): Push['refs'] {
  if (specs.length === 0) return [{ source: 'HEAD', target: 'HEAD' }]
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

function postOf(
  part: Part,
  thing: Post['thing'],
  variables: ShellCommand['variables'],
  tool: ShellCall['tool'],
): Post {
  const { options, operands } = readOptions(startedBy(part.words).args, postForms[thing])
  const texts: { what: 'title' | 'text' | 'tag'; text: string }[] = []
  const files: string[] = []
  let isUnread = false
  const add = <T>(list: T[], found: readonly T[] | null): void => {
    if (found === null) isUnread = true
    else list.push(...found)
  }
  const wordsIn = (word: string): readonly string[] | null => {
    // A bracket of PowerShell ends the command, so what it works out leaves no word here.
    if (word === '' && tool === 'PowerShell') return null
    const typed = /^\$\(\s*cat\s*<<[^\n]*\n([^]*)\)$/.exec(word)?.[1]
    if (typed !== undefined) return [typed]
    const values = Object.entries(variables)
      .filter(([name]) => new RegExp(`\\$\\{?${name}\\b`, 'i').test(word))
      .flatMap(([, written]) => written)
    if (!/^\$(?:[({]|[A-Za-z_][\w:]*$)/.test(word)) return [word, ...values]
    return values.length > 0 ? values : null
  }
  const addTexts = (what: 'title' | 'text', word: string): void => {
    add(texts, wordsIn(word)?.map((text) => ({ what, text })) ?? null)
  }
  for (const { name, value: given } of options) {
    // `-b=text` is `-b text` to `gh`.
    const value = /^-\w$/.test(name) ? given.replace(/^=/, '') : given
    if (['-t', '--title'].includes(name)) addTexts('title', value)
    else if (['-b', '--body', '-n', '--notes'].includes(name)) addTexts('text', value)
    else if (['-F', '--body-file', '--notes-file'].includes(name)) {
      const input = value === '-' ? part.redirects.findLast(({ operator }) => operator.startsWith('<')) : undefined
      if (value !== '-') add(files, wordsIn(value))
      else if (input === undefined) isUnread = true
      else if (input.operator === '<') add(files, wordsIn(input.target))
      else addTexts('text', input.target)
    }
  }
  const tag = thing === 'release' ? operands[2] : undefined
  if (tag !== undefined) texts.push({ what: 'tag', text: tag })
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

/**
 * The arguments for git by which `hitsInLog` reads the commits of these revisions. Each option undoes a setting of the
 * person's that would change the form or leave a part out. Of a merge `-c` shows what none of its parents holds.
 */
export const logArgs = (revisions: readonly string[]): readonly string[] => [
  ...['-c', 'core.quotePath=false', 'log', '--format=%x00commit %H%n%B%x00', '-p', '-c', '-U3', '--root'],
  ...['--find-renames', '--no-relative', '--no-color', '--no-ext-diff', '--no-textconv', '--no-show-signature'],
  ...['--submodule=short', '--src-prefix=a/', '--dst-prefix=b/', ...revisions, '--'],
]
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
        ...patch
          .split(/\n(?=diff --(?:git|cc|combined) )/)
          .slice(1)
          .flatMap((file) => hitsInFile(file, commit)),
      ]
    })
}

function hitsInFile(shown: string, commit: string): readonly Hit[] {
  const [head = '', ...hunks] = shown.split(/\n(?=@@+ )/)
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
  const text = lines.map((line) => line.slice(parents)).join('\n')
  return findKeys(text).flatMap(({ kind, start, end }: FoundKey) => {
    const from = linesBefore(text, start)
    const added = lines.slice(from, linesBefore(text, end) + 1).findIndex((line) => /^\++$/.test(line.slice(0, parents)))
    return added < 0 ? [] : [{ kind, place: { at: 'line', commit, file, line: Number(first) + from + added } }]
  })
}
