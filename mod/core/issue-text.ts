// Every text orchestra gives for its own tracker: one title, seven sections, and the link that opens the tracker's form
// with both filled in. Orchestra sends none of them; the person does, on GitHub.
import { issueTexts as texts, repository } from '../text/issue.ts'
import type { FaultReport } from './fault.ts'

export type IssueKind = 'fault' | 'report' | 'question' | 'wish'

export interface IssueSections {
  /** What stands behind the kind in the title. */
  readonly line: string
  readonly versions: FaultReport['versions']
  readonly where: string
  readonly what: string
  readonly expected: string
  /** That of a fault. */
  readonly signature?: string
}

export interface IssueText {
  readonly title: string
  readonly body: string
  readonly link: string
  /** Whether the link fills in every field, and not the title alone. */
  readonly isFilled: boolean
}

/**
 * A terminal draws the first 2,000 characters of a line of `$.ui.log`, and Claude Code writes the plugin's name in front.
 */
const longestLink = 1900

/**
 * The one text of its kind. Words of a person's are masked before they come here. The link fills in the fields of a form
 * by their ids:
 * https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-an-issue, "Creating an issue from
 * a URL query"
 */
export function issueText(kind: IssueKind, { line, versions, where, what, expected, signature }: IssueSections): IssueText {
  const title = `${kind}: ${line}`
  const fields: Readonly<Record<keyof typeof texts.headings, string>> = {
    kind,
    versions: texts.versions(versions.plugin, versions.claudeCode, versions.system),
    where,
    what,
    expected,
    signature: signature ?? texts.noSignature,
    'filed-by': texts.filedBy,
  }
  // The tracker has no form of its own for a fault.
  const template = `${kind === 'fault' ? 'report' : kind}.yml`
  const linkWith = (parts: Readonly<Record<string, string>>): string =>
    `https://github.com/${repository}/issues/new?${new URLSearchParams(parts).toString()}`
  const filled = linkWith({ template, title, ...fields })
  const isFilled = filled.length <= longestLink
  const names = Object.keys(texts.headings) as (keyof typeof texts.headings)[]
  return {
    title,
    body: names.map((name) => `${texts.headings[name]}: ${fields[name]}`).join('\n'),
    link: isFilled ? filled : linkWith({ template, title }),
    isFilled,
  }
}

/**
 * The text with `~` in the place of the home folder, whose name is mostly the person's, however it is written: with either
 * slash, in an address (`Anna%20Lee`), as Git Bash has it (`/c/Users/anna`), with a space as a shell has it (`Anna\ Lee`), by
 * its short name on Windows (`ANNALE~1`), and as Claude Code names its folder of a project (`C--Users-anna-bakery`). A
 * folder whose name only begins so stays. Each home folder of the other side of WSL goes too, whose name can be another one.
 */
export function withoutHome(text: string, home: string, isWindows: boolean): string {
  const [drive = '', ...parts] = home.replace(/[\\/]+$/, '').split(/[\\/]+/)
  const name = parts.pop()
  if (name === undefined) return text
  const letter = drive.replace(':', '')
  // A path from another folder names no drive.
  const start = letter === '' ? slash : String.raw`(?:${letter}(?::|%3A)|/(?:mnt/)?${letter}|\.\.)${slash}+`
  const last = isWindows ? String.raw`(?:${spell(name)}|[^\\/\s~]{1,8}~\d(?:\.\w{1,3})?)` : spell(name)
  const path = start + [...parts.map(spell), last].join(`${slash}+`)
  const flags = isWindows ? 'giu' : 'gu'
  const own = text
    .replace(new RegExp(path + nameEnds, flags), '~')
    .replace(new RegExp(`(?<![A-Za-z0-9])${[drive, ...parts, name].join('/').replace(/[^A-Za-z0-9]/g, '-')}(?![A-Za-z0-9])`, flags), '~')
  // Bash takes the backslashes out of a path that stands without quotation marks.
  if (isWindows) {
    const eaten = new RegExp(`${letter}:${[...parts, name].map(spell).join('')}`, flags)
    return own.replace(eaten, '~').replace(homeInWsl, '~').replace(/(?<![A-Za-z0-9])--wsl-(?:localhost)?-[A-Za-z0-9-]{1,40}-home-[A-Za-z0-9-]+/gi, '~')
  }
  return own.replace(homeOfWindows, '~').replace(/(?<![A-Za-z0-9])(?:-mnt-[a-z]|[a-z]-)-Users-[A-Za-z0-9-]+/gi, '~')
}

/** Between two folders, also in an address. */
const slash = String.raw`(?:[\\/]|%5[Cc]|%2[Ff])`

/**
 * Each sign of a name as it is and as an address has it, also where it is written as two, and a space behind backslashes
 * too. Two ways to read one sign alike would double with each sign what is tried on a name that only begins so.
 */
const spell = (name: string): string =>
  Array.from(name.normalize('NFC'), (sign) => {
    if (sign === ' ') return space
    const ways = [sign, sign.normalize('NFD')].flatMap((way) => [way, encodeURIComponent(way)])
    return `(?:${[...new Set(ways)].map(escape).join('|')})`
  }).join('')

const space = String.raw`(?:\\{0,4} |%20)`

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The scripts written without a space, so that a word of theirs can follow a path. */
const unspaced = String.raw`[\p{scx=Han}\p{scx=Hira}\p{scx=Kana}\p{scx=Hang}\p{scx=Thai}]`

/** No name goes on here. */
const nameEnds = String.raw`(?!\.?(?!${unspaced})[\p{L}\p{M}\p{N}_-])`

/** A name nobody knows: up to a word in one of those scripts, unless it begins in one. */
const anyName = [`(?!${unspaced})`, '']
  .map((but) => String.raw`(?:\.?(?!${slash})${but}[\p{L}\p{M}\p{N}%_-])+`)
  .join('|')

/**
 * Any home folder of Windows, as Windows or Linux has it. A second word is of the name where the path goes on behind it or
 * its quotation ends.
 */
const homeOfWindows = new RegExp(
  `(?:${slash}mnt${slash}[a-z]|(?<![A-Za-z0-9])[a-z](?::|%3A))${slash}+Users${slash}+(?:${anyName})(?:${space}(?:${anyName})(?=${slash}|["']))?`,
  'giu',
)

/** Any home folder of a Linux within Windows, as Windows has it, behind `\\wsl.localhost` or `\\wsl$`. */
const homeInWsl = new RegExp(
  String.raw`(?<!${slash})${slash}{2,}wsl(?:\.localhost|\$)${slash}+[\w.-]+${slash}+home${slash}+(?:${anyName})`,
  'giu',
)

/**
 * The text as the person is shown it, each entry a line, and an empty one a space, since `showLines` draws no line without a
 * sign. `last` is the one on an update.
 */
export const linesOf = ({ title, body, link }: IssueText, opening: readonly string[], last: string): readonly string[] =>
  [...opening, link, texts.title(title), ...body.split(/\r?\n/).map((line) => (line === '' ? ' ' : line)), last]

/** What a recorded fault says, out of its own fields and nothing else. */
export function sectionsOf({ signature, versions, where, what }: FaultReport): IssueSections {
  const read = (value: unknown): string | null => (typeof value === 'string' ? value : null)
  const name = read(what.class) ?? ''
  const message = read(what.message)
  // GitHub reads a field as Markdown, in which angle brackets make a tag that does not show.
  const frames = Array.isArray(what.frames) ? what.frames.map((one) => String(one).replace('<anonymous>', 'anonymous')) : []
  // The error of a failed call has no frame of its own. Those beside it are of the helpers that wrap a step or a part, and
  // say nothing of what broke.
  const own = frames.find((frame) => !/^(?:step|askPart|orFault):/.test(frame))
  const place = /^\$(?:\.\w+)+/.exec(message ?? '')?.[0] ?? own ?? null
  const operation = read(where.operation)
  const places = Object.entries(texts.places).flatMap(([field, label]) => {
    const value = read(where[field])
    // "another tool" and "another agent" say already what they are.
    return value === null ? [] : [value.startsWith('another ') ? value : `${label} ${value}`]
  })
  return {
    line: [name, ...(operation === null ? [] : ['in', operation]), ...(place === null ? [] : ['at', place])].join(' '),
    versions,
    where: places.join(', '),
    what:
      [name, ...(message === null ? [] : [message])].join(': ') +
      (frames.length === 0 ? '' : `, at ${frames.join(', ')}`),
    expected: texts.noError,
    signature,
  }
}
