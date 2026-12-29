// What Claude Code makes of a comment that a page sent: a message with a frame around it, as recorded with 2.1.352, or a
// notice that it waits, with 2.1.358. The words are Claude Code's own.

const opening = '[Artifact comment sent to Claude]'
const begin = '=== BEGIN ARTIFACT COMMENT '
const end = '=== END ARTIFACT COMMENT '

/**
 * The comment within a message of that form, as the page sent it, or `null` for any other message. Each line of the comment
 * stands behind `> `, so only the END line of Claude Code's own ends it, and never one that the comment holds.
 */
export function readComment(message: string): string | null {
  const lines = message.split('\n')
  if (lines.find((line) => line.trim() !== '') !== opening) return null
  const first = lines.findIndex((line) => line.startsWith(begin))
  const token = lines[first]?.slice(begin.length)
  const last = lines.indexOf(`${end}${token ?? ''}`, first)
  if (token === undefined || last < 0) return null
  return lines
    .slice(first + 1, last)
    .map((line) => line.replace(/^> ?/, ''))
    .join('\n')
}

/** The thread and the page's link that a notice names, or `null` for any other text. */
export function readNotice(text: string): { readonly thread: string; readonly link: string } | null {
  if (!text.includes('<task-type>artifact-auto-react</task-type>')) return null
  const [, thread, link] = /\bwaiting in thread (\S+) of artifact (https:\/\/\S+?)\.?\s/.exec(text) ?? []
  return thread === undefined || link === undefined ? null : { thread, link }
}
