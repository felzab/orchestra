// How git is asked for what a push sends, and where a key stands in what it prints.
import { findKeys, type FoundKey, takeOut } from './secrets.ts'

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

// What git is asked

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
