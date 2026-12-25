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
 * The text with `~` in the place of the home folder, whose name is mostly the person's. `beside` is that of Windows where this
 * is a Linux within it. Without it, and on Windows for a Linux within it, nobody knows the name of the other side, so each
 * home folder there goes, and whoever a prompt names.
 */
export function withoutHome(text: string, home: string, beside: string | null = null): string {
  // The name on Windows comes first: its first word alone is often the name within Linux.
  const own = withoutFolder(beside === null ? text : withoutFolder(text, beside), home)
  if (isOfWindows(home)) {
    return own
      .replace(homeOfLinux, '~')
      .replace(/(?:--wsl-(?:localhost)?-[A-Za-z0-9-]{1,40}|(?<=[\\/]))-home-[A-Za-z0-9-]+/gi, '~')
      .replace(/(?<![\w.-])[\w.-]+@[\w.-]+(?=:(?:~|\/(?!\/)))/g, '~')
  }
  return own
    .replace(homeOfWindows, '~')
    .replace(/(?<![A-Za-z0-9])(?:-mnt-[a-z]|[a-z]-)-Users-[A-Za-z0-9-]+/gi, '~')
}

const isOfWindows = (home: string): boolean => /^[a-z]:/i.test(home)

/**
 * Without one known home folder, found by its own parts, whatever wrote it: with either slash, in an address
 * (`Anna%20Lee`), as Git Bash has it (`/c/Users/anna`), cut at the first space of the name, without the backslashes, which
 * Bash takes out, and as Claude Code names its folder of a project (`C--Users-anna-bakery`). A folder whose name only begins
 * so stays. The name goes from a prompt too (`anna@laptop`), and from a list of files.
 */
function withoutFolder(text: string, home: string): string {
  const [drive = '', ...parts] = home.replace(/[\\/]+$/, '').split(/[\\/]+/)
  const name = parts.pop()
  // One right below the root is `/root`, or `/app` in a container, which name nobody.
  if (name === undefined || (parts.length === 0 && !isOfWindows(home))) return text
  const folders = parts.map(spell)
  const [first = '', ...more] = name.split(' ')
  const whole = more.length === 0 ? spell(name) : `${spell(first)}(?:${spell(` ${more.join(' ')}`)})?`
  const dashed = `-${[...parts, name].join('-').replace(/[^A-Za-z0-9]/g, '-')}(?![A-Za-z0-9])`
  // The computer is often named after the person too. A version, as in `left-pad@1.2.3`, is no computer.
  const prompt = String.raw`(?:(?<![\p{L}\p{N}._-])|${behindCode})${whole}@(?:\d*\p{L}[\p{L}\p{N}-]*(?:\.[\p{L}\p{N}-]+)*|\d+(?:\.\d+){3})`
  // The owner or the group of a file, as `ls -l` lists it.
  const owner = String.raw`(?<= )${whole}(?= )(?<=[-dlbcps][-rwxsStT]{9}[.+@]? +\d+ +(?:\S+ +)?${whole})`
  if (!isOfWindows(home)) {
    // Bash on a Mac: `Annas-MacBook-Pro:shop anna$`.
    const promptOfMac = String.raw`${computer}:[^:\n]+ ${whole}(?=\$)`
    const ways = [`${slash}${[...folders, whole].join(`${slash}+`)}${nameEnds}`, dashed, prompt, promptOfMac, owner]
    return text.replace(new RegExp(ways.join('|'), 'gu'), '~')
  }

  const letter = drive.replace(':', '')
  // A path from another folder names no drive.
  const start = String.raw`(?:${letter}(?::|%3A)|(?:${slash}mnt)?${slash}${letter}|\.\.)`
  const orShort = String.raw`(?:[^\\/\s~]{1,8}~\d(?:\.\w{1,3})?|${whole})`
  const ways = [
    `${[start, ...folders, orShort].join(`${slash}+`)}${nameEnds}`,
    `${letter}:${folders.join('')}${whole}`,
    `(?:${letter}-|(?:-mnt)?-${letter})${dashed}`,
    prompt,
    owner,
    // The owner of a folder, as Git names it with the number of the account:
    // https://github.com/git/git/blob/master/compat/mingw.c, "is owned by"
    String.raw`${computer}[\\/]${whole}(?= \(S-1-)`,
  ]
  return text.replace(new RegExp(ways.join('|'), 'giu'), '~')
}

/** The home folder of Windows by the `PATH` of a Linux within it, which holds folders of the person's programs. */
export function homeBeside(path: string): string | null {
  const [, letter, name] = /\/mnt\/([a-z])\/Users\/([^/:]+)\/AppData\//.exec(path) ?? []
  return letter === undefined || name === undefined ? null : `${letter}:/Users/${name}`
}

/** Between two folders, also in an address. */
const slash = String.raw`(?:[\\/]|%5[Cc]|%2[Ff])`

/**
 * Each sign of a name as it is and as an address has it, also where it is written as two, and a space or a quotation mark
 * behind backslashes too. Two ways to read one sign alike would double with each sign what is tried on a name that only
 * begins so.
 */
const spell = (name: string): string =>
  Array.from(name.normalize('NFC'), (sign) => {
    const ways = [sign, sign.normalize('NFD')].flatMap((way) => [way, encodeURIComponent(way)])
    // In a name of another script each sign could be any other then.
    const isBroken = sign > '~' && /\p{Script=Latin}/u.test(sign)
    return `${/[ ']/.test(sign) ? String.raw`\\{0,4}` : ''}(?:${[...new Set(ways)].map(escape).join('|')}${isBroken ? broken : ''})`
  }).join('')

/** A letter beyond ASCII that a program printed in the wrong character set, or as JSON in ASCII alone. */
const broken = String.raw`|[^\0-\x7F]{1,4}|\?|\\{1,4}u[0-9A-Fa-f]{4}`

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The name of a computer, from its beginning alone, since a long word would else be tried from each of its letters. Any sign
 * beyond ASCII passes for a letter, since `\p{L}` takes longer to compile than all the rest to run.
 */
const computer = String.raw`(?<![\w.\x80-\u{10FFFF}-])[\w.\x80-\u{10FFFF}-]+`

/** Behind a line break as JSON writes it, or a colour of a terminal: its last sign is a letter, and of no name. */
const behindCode = String.raw`(?<=\\[nrt]|\[[\d;]*m)`

/** The scripts written without a space, so that a word of theirs can follow a path. */
const unspaced = String.raw`[\p{scx=Han}\p{scx=Hira}\p{scx=Kana}\p{scx=Hang}\p{scx=Thai}]`

/** No name goes on here. */
const nameEnds = String.raw`(?!\.?(?!${unspaced})[\p{L}\p{M}\p{N}_-])`

/** A name nobody knows: up to a word in one of those scripts, unless it begins in one. */
const anyName = [`(?!${unspaced})`, '']
  .map((but) => String.raw`(?:\.?(?!${slash})${but}[\p{L}\p{M}\p{N}%_-])+`)
  .join('|')

/** Any home folder of Windows, as Windows or Linux has it. A word behind a space that a shell keeps is of the name too. */
const homeOfWindows = new RegExp(
  `(?:${slash}mnt${slash}[a-z]|(?:(?<![A-Za-z0-9])|${behindCode})[a-z](?::|%3A))${slash}+Users${slash}+(?:${anyName})(?:\\\\{1,4} (?:${anyName}))*`,
  'giu',
)

/**
 * What stands in front of any home folder of a Linux within Windows: `\\wsl.localhost` or `\\wsl$` as Windows has it, or
 * nothing, as Linux prints it. Git Bash puts its own folder there before a program gets the path, which may print it with
 * backslashes: https://www.msys2.org/docs/filesystem-paths/
 */
const inFrontOfHome = [
  String.raw`(?<!${slash})${slash}{2,}wsl(?:\.localhost|\$)${slash}+[\w.-]+${slash}+`,
  String.raw`(?<=(?:Files|Programs)[\\/]+Git)${slash}+`,
  String.raw`(?:(?<![\p{L}\p{N}._~@-])|${behindCode})(?:/|%2F)`,
]
const homeOfLinux = new RegExp(`(?:${inFrontOfHome.join('|')})home${slash}+(?:${anyName})`, 'giu')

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
