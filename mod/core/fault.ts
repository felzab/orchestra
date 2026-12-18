// What orchestra says of a fault of its own: structured values and never free text.
import { notBuilt } from './built.ts'
import type { JsonObject } from './types.ts'

/** What an operation throws where one of its steps breaks, so that its answer can name the step. */
export class StepFailed extends Error {
  readonly step: string

  constructor(step: string, cause: unknown) {
    super(step, { cause })
    this.name = 'StepFailed'
    this.step = step
  }
}

/** Where an error came up. `payload` is the event's, of which the fault keeps names and types alone. */
export interface FaultPlace {
  readonly event: string
  /** The operation, where one was running. */
  readonly operation: string | null
  readonly tool: string | null
  /** `null` for the main conversation. */
  readonly agentId: string | null
  readonly payload: unknown
}

/** What Claude Code is asked for once there is a fault, each `null` where it gave no answer. */
export interface Asked {
  readonly agentType: string | null
  readonly permissionMode: string | null
}

export interface FaultReport {
  /** The first 12 hex digits of the SHA-256 of the error's class, its first frame and the event. */
  readonly signature: string
  readonly versions: { readonly plugin: string; readonly claudeCode: string; readonly system: string }
  readonly where: JsonObject
  readonly what: JsonObject
  readonly payload: JsonObject
  /** The kinds of the last twenty log lines, each with its count. */
  readonly around: Readonly<Record<string, number>>
}

export function describeFault(
  error: unknown,
  place: FaultPlace,
  asked: Asked,
  versions: FaultReport['versions'],
  around: FaultReport['around'],
): Promise<FaultReport> {
  return notBuilt(error, place, asked, versions, around)
}
