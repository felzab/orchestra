// Somebody else's text on one line, so that it cannot word a line of ours.
import type { JsonValue } from './types.ts'

/**
 * What ends a line, as the body of a class of a regular expression: CR and LF, NEL (U+0085), the line and paragraph
 * separators (U+2028, U+2029), and form feed and vertical tab. Each forces a break in Unicode's line breaking (UAX #14),
 * and the Unicode Standard's section 5.8, "Newline Guidelines", counts all but vertical tab. A text on one line holds
 * none, and the notes are indented after each.
 */
export const lineBreaks = '\\r\\n\\f\\v\\u0085\\u2028\\u2029'

const eachBreak = new RegExp(`[${lineBreaks}]`, 'g')

/**
 * A value written as JSON on one line, so that a text of somebody else's cannot word a line of ours: JSON writes CR, LF,
 * form feed and vertical tab as escapes, and each break it keeps as it is is written as one too.
 */
export const onOneLine = (value: JsonValue): string =>
  JSON.stringify(value).replace(eachBreak, (one) => `\\u${one.charCodeAt(0).toString(16).padStart(4, '0')}`)

/** A text as it stands where it holds no line break, and else as `onOneLine` writes it. */
export const asOneLine = (text: string): string => (text.search(eachBreak) === -1 ? text : onOneLine(text))
