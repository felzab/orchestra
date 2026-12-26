// Every text orchestra gives for its own tracker: one title, seven sections, and the link that opens the tracker's form
// with both filled in. Orchestra sends none of them; the person does, on GitHub.
import { issueTexts as texts, repository } from '../text/issue.ts'
import type { FaultReport } from './fault.ts'
import { fenceOf } from './report.ts'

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

/** Claude hands the link on in its reply, and a longer one only makes a slip in it more likely. */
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
 * The text with `~` in the place of the home folder, whose name is mostly the person's, as programs usually write it: with
 * either slash, doubled as in JSON, in an address (`Anna%20Lee`), by Git Bash (`/c/Users/anna`), by its short name on
 * Windows, which its folder for temporary files bears (`ANNALE~1`), and as Claude Code names its folder of a project
 * (`C--Users-anna-bakery`). A folder whose name only begins so stays. Any other trace of the name is left to the person, who
 * reads the text before they send it.
 */
export function withoutHome(text: string, home: string): string {
  const [drive = '', ...parts] = home.replace(/[\\/]+$/, '').split(/[\\/]+/)
  // One right below the root is `/root`, or `/app` in a container, which name nobody.
  if (parts.length < 2) return text
  const isWindows = drive !== ''
  const folders = parts.map((part) => [part, encodeURI(part)].map(escape).join('|'))
  if (isWindows) folders.push(String.raw`${folders.pop() ?? ''}|[^\\/\s]{1,6}~\d`)
  const path = folders.map((one) => `${isWindows ? String.raw`[\\/]+` : '/'}(?:${one})`).join('')
  const start = isWindows ? `(?:${drive}|/${drive.charAt(0)})` : ''
  const dashed = [drive, ...parts].join('/').replace(/[^A-Za-z0-9]/g, '-')
  return text.replace(new RegExp(String.raw`${start}${path}(?!\.?[\w-])|${dashed}(?![A-Za-z0-9])`, isWindows ? 'giu' : 'gu'), '~')
}

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The text as the person reads it: the link by itself, and what it is to publish in one block, which keeps each line where it
 * stands and can be copied whole. `last` is the sentence on an update.
 */
export function shownText({ title, body, link }: IssueText, opening: string, last: string): string {
  const text = `${texts.title(title)}\n${body}`
  const fence = fenceOf(text)
  return [opening, link, `${fence}text\n${text}\n${fence}`, last].join('\n\n')
}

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
