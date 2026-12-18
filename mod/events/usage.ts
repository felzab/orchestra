// What the session's measurements say of the week's usage.
import type { EngineInterface, SessionMeasureInput } from 'claude-code'
import { isOffered } from './offer.ts'

/** A plain chat writes nothing, and neither does a session without a weekly window. */
export async function noteUsage($: EngineInterface, e: SessionMeasureInput): Promise<void> {
  if (e.rateLimits.length === 0 || !(await isOffered($))) return
}
