// The frame Claude Code puts around a comment that a page sent. A recorded one stands in
// checks/payloads/windows/prompt.submit.artifact-comment.json.
import { commentFrame } from '../text/comment-frame.ts'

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
