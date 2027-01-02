// The message on the person's phone. It stands alone, since the browser's test of a page loads `show` without Claude Code.
import type { EngineInterface } from 'claude-code'

/** Sends a message to their phone, and gives whether it went out. */
export async function sendToPhone($: EngineInterface, message: string): Promise<boolean> {
  const sent = await $.tool.call({ tool: 'PushNotification', message, status: 'proactive' }).catch(() => null)
  if (sent === null || sent.deny !== undefined || sent.isError === true) return false
  // Without Remote Control, or with the person at the keyboard, the call succeeds and nothing goes out (docs/platform.md, D32).
  return (Object(sent.result) as { readonly pushSent?: unknown }).pushSent !== false
}
