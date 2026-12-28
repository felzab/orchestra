// The page people read of an agent's answer. Pure: the end of the agent writes what this gives.
import { reportTexts as texts } from '../text/report.ts'
import type { Report } from './records.ts'

/** The page `reports/<NAME>.<round>.md` of a stored answer. What the agent wrote adds no block to it: see `prose`. */
export const renderReport = ({ name, round, at, unstructured = '' }: Report): string =>
  `${[texts.title(name, round), '', texts.filed(at), '', ...prose(unstructured)].join('\n').trimEnd()}\n`

/**
 * Where a text opens a line, the first character that leaves it a paragraph. A backtick does, as a code span, but for a
 * run of three or more, which opens a fence (CommonMark 0.31.2, section 4.5).
 */
const opensParagraph = /^(?!\d{1,9}[.)])(?!`{3})[\p{L}\p{N}"'(`]/u

/**
 * The fence around a text: backticks, one more than the longest run of them in the text and at least three. Only a line
 * of as many backticks closes it, so the text stands between the two fences character for character (CommonMark 0.31.2,
 * section 4.5, https://spec.commonmark.org/0.31.2/#fenced-code-blocks).
 */
export function fenceOf(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length))
  return '`'.repeat(Math.max(3, longest + 1))
}

/**
 * Where a line of prose opens, what could start a block (sections 4 and 5), underline the line before as a heading
 * (section 4.3), open a table's row (GFM, section 4.10) or define a link (section 4.7).
 */
const opensBlock = /^(?:[#>+*=|:[_-]|`{3}|~{3})/

/**
 * The lines of a text as paragraphs, so that a page shown rendered wraps them, and so that CommonMark 0.31.2 reads it as
 * that text and adds no heading, list item, table or HTML block. Each line stands without the white space it had, and one
 * that could open a block starts with a backslash, which is shown as nothing (section 2.4). A text that holds raw HTML,
 * which a browser may read the rest of the page into (section 6.6), and one of one line that could open a block stand whole
 * in a fence.
 */
function prose(text: string): readonly string[] {
  const lines = text.trim().split(/\r\n|\r|\n/)
  const [only = ''] = lines
  if (text.includes('<') || (lines.length === 1 && !opensParagraph.test(only))) {
    const fence = fenceOf(text)
    return [fence, ...lines, fence]
  }
  if (lines.length === 1) return lines
  return lines
    .map((line) => line.trim())
    .map((line) => (opensBlock.test(line) ? `\\${line}` : line.replace(/^(\d{1,9})([.)])/, '$1\\$2')))
}
