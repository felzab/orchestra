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
 * The text with `~` in the place of the home folder, whose name is mostly the person's. Each slash counts as the other, and
 * on Windows so do upper and lower case, and Git Bash's `/c/Users/ada`. A folder whose name only begins so stays.
 */
export function withoutHome(text: string, home: string, isWindows: boolean): string {
  const [first = '', ...below] = home.split(/[\\/]+/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const names = below.filter((name) => name !== '')
  if (names.length === 0) return text
  const start = isWindows && first.endsWith(':') ? `(?:${first}|/(?:mnt/)?${first.slice(0, -1)})` : first
  const shape = `${[start, ...names].join(String.raw`[\\/]+`)}${String.raw`(?![\p{L}\p{M}\p{N}_-]|\.[\p{L}\p{N}])`}`
  return text.replace(new RegExp(shape, isWindows ? 'giu' : 'gu'), '~')
}

/** The text as the person is shown it, each entry a line. `last` is the one on an update. */
export const linesOf = ({ title, body, link }: IssueText, opening: readonly string[], last: string): readonly string[] =>
  [...opening, link, texts.title(title), ...body.split(/\r?\n/), last].filter((line) => line !== '')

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
