// What the session's measurements say of the week's usage.
import type { EngineInterface, SessionMeasureInput } from 'claude-code'
import type { Scope } from '../core/types.ts'
import { isOffered } from './offer.ts'

/** A plain chat writes nothing, and neither does a session without a weekly window. */
export async function noteUsage($: EngineInterface, e: SessionMeasureInput, scope: Scope | null): Promise<void> {
  if (scope === null || e.rateLimits.length === 0 || !(await isOffered($))) return
}
