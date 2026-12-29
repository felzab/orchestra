// What Claude Code makes of a comment that a page sent: a message with a frame around it, as recorded with 2.1.352, or a
// notice that it waits, with 2.1.358.
import { commentFrame, commentNotice } from '../text/comment-frame.ts'

/**
 * The comment within a message of that form, as the page sent it, or `null` for any other message. Each line of the comment
 * stands behind `> `, so only the END line of Claude Code's own ends it, and never one that the comment holds.
 */
export function readComment(message: string): string | null {
  const lines = message.split('\n')
  if (lines.find((line) => line.trim() !== '') !== commentFrame.opening) return null
  const begin = lines.findIndex((line) => line.startsWith(commentFrame.begin))
  const token = lines[begin]?.slice(commentFrame.begin.length)
  const end = lines.indexOf(`${commentFrame.end}${token ?? ''}`, begin)
  if (token === undefined || end < 0) return null
  return lines
    .slice(begin + 1, end)
    .map((line) => line.replace(/^> ?/, ''))
    .join('\n')
}

/** The id of the comment's thread, which that frame names above the comment, or `null` for any other message. */
export function threadOf(message: string): string | null {
  if (readComment(message) === null) return null
  const line = message.split('\n').find((one) => one.startsWith(commentFrame.thread))
  return line?.slice(commentFrame.thread.length).trim() ?? null
}

/** The thread and the page's link that a notice names, or `null` for any other text. */
export function readNotice(text: string): { readonly thread: string; readonly link: string } | null {
  const [, thread, link] = (text.includes(commentNotice.type) && commentNotice.place.exec(text)) || []
  return thread === undefined || link === undefined ? null : { thread, link }
}
