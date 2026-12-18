// The trace of a work. Its last line is the sign that a conversation is working, so no timer writes one.
import type { EngineInterface } from 'claude-code'
import { notBuilt } from '../core/built.ts'
import type { LogKind } from '../core/records.ts'
import type { JsonObject, Scope, Written } from '../core/types.ts'

/**
 * Adds a line to the log of the work this conversation holds, with the time, its session and the conversation filled in.
 * It writes nothing and answers `null` where the folder's file names another conversation or none.
 */
export function logLine($: EngineInterface, scope: Scope, kind: LogKind, fields: JsonObject): Promise<Written | null> {
  return notBuilt($, scope, kind, fields)
}
