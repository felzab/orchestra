// The small words that several texts build alike.

/** `a`, `a and b`, or `a, b and c`. */
export const joined = (parts: readonly string[], joint = 'and'): string =>
  parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} ${joint} ${parts.slice(-1).join('')}`

/** `1 line`, or `3 lines`. */
export const counted = (count: number, one: string, many = `${one}s`): string => `${String(count)} ${count === 1 ? one : many}`

/** `3 lines in 2 files changed`. `lines` is `null` where Git counts none in a file that changed. */
export const changed = (lines: number | null, files: number): string =>
  `${lines === null ? '' : `${counted(lines, 'line')} in `}${counted(files, 'file')} changed`

/** With its first letter in upper case. */
export const raised = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`
