// A text for orchestra's own tracker, and the link that opens the tracker's form with it filled in.
import { issueTexts as texts, repository } from '../text/issue.ts'

export type IssueKind = 'report' | 'question' | 'wish'

/** What stands in a form's fields, each under the field's id in `.github/ISSUE_TEMPLATE/`. */
export interface IssueFields {
  readonly versions: string
  readonly where: string
  readonly what: string
  readonly expected: string
  /** That of a fault, by which reports of the same one are found. */
  readonly signature?: string
}

export interface IssueText {
  /** The whole text in a block, which keeps each line where it stands and can be copied whole. */
  readonly block: string
  readonly link: string
  /** Whether the link fills in every field, and not the title alone. */
  readonly isFilled: boolean
}

/** Claude hands the link on in its reply, and a longer one only makes a slip in it more likely. */
const longestLink = 1900

/**
 * The link fills in the fields of a form by their ids:
 * https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-an-issue, "Creating an issue from
 * a URL query"
 */
export function issueText(kind: IssueKind, about: string, fields: IssueFields): IssueText {
  const title = `${kind}: ${about}`
  const linkWith = (parts: Readonly<Record<string, string>>): string =>
    `https://github.com/${repository}/issues/new?${new URLSearchParams({ template: `${kind}.yml`, title, ...parts }).toString()}`
  const given = Object.entries(fields) as (readonly [keyof IssueFields, string])[]
  const text = [`${texts.title}: ${title}`, ...given.map(([name, words]) => `${texts.fields[name]}: ${words}`)].join('\n')
  const fence = fenceOf(text)
  const filled = linkWith({ ...fields })
  const isFilled = filled.length <= longestLink
  return { block: `${fence}text\n${text}\n${fence}`, link: isFilled ? filled : linkWith({}), isFilled }
}

/**
 * One backtick more than the longest run of them in the text, and at least three: only a line of as many closes the block
 * (CommonMark 0.31.2, section 4.5, https://spec.commonmark.org/0.31.2/#fenced-code-blocks).
 */
const fenceOf = (text: string): string =>
  '`'.repeat(Math.max(3, ...(text.match(/`+/g) ?? []).map((run) => run.length + 1)))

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
