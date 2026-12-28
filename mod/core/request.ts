// The person's request as its file holds it: their words unchanged, each sentence on a numbered line of its own.
import { lineBreaks } from './one-line.ts'

/** Each line break, CR and LF together as one, which becomes one space. */
const lineBreak = new RegExp(`\\r\\n|[${lineBreaks}]`, 'g')

/**
 * The text of `request.md` with these sentences after the ones it holds. They go on counting from its last number and
 * stand under `date`, such as `2026-01-02`. The first request, where `old` is `null`, has no date above it.
 */
export function addToRequest(old: string | null, sentences: readonly string[], date: string): string {
  const last = Number([...(old ?? '').matchAll(/^(\d+)\. /gm)].at(-1)?.[1] ?? 0)
  const lines = sentences.map((text, k) => `${String(last + k + 1)}. ${text.replace(lineBreak, ' ')}\n`).join('')
  return old === null ? lines : `${old}${old.endsWith('\n') ? '' : '\n'}\n## ${date}\n\n${lines}`
}
