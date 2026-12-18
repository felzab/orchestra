// Every operation there is, and what holds for each of them. A later session adds a file beside this one and its one line
// to the list.
import type { EngineInterface } from 'claude-code'
import { isFromPerson } from '../core/holder.ts'
import type { Answer, Caller, Hold, JsonObject, Operation, Outcome, Touch } from '../core/types.ts'
import { begin } from './begin.ts'
import { checked } from './checked.ts'
import { config } from './config.ts'
import { doctor } from './doctor.ts'
import { open } from './open.ts'
import { override } from './override.ts'
import { status } from './status.ts'
import { unchecked } from './unchecked.ts'

function operations($: EngineInterface): readonly Operation[] {
  return [begin($), open($), status($), doctor($), config($), override($), unchecked($), checked($)]
}

/** What is asked before an operation runs. The first hold brings `$` as a parameter, as `operations` has it. */
function holds(): readonly Hold[] {
  return []
}

export interface Registry {
  readonly operations: readonly Operation[]
  readonly holds: readonly Hold[]
}

export function makeRegistry($: EngineInterface): Registry {
  return { operations: operations($), holds: holds() }
}

/** What `claude -p '/orchestra:do <operation>'` ends with. An unknown operation counts as a malformed call. */
export const exitCodes = { ran: 0, failed: 1, refused: 1, malformed: 2 } as const satisfies Record<
  Outcome['kind'] | 'malformed',
  Answer['exitCode']
>

/**
 * The person may call whatever the coordinator may, and so may a script. What is the person's alone no script may, since
 * a model can start one with `claude -p`.
 */
export function mayCall({ callers }: Operation, caller: Caller, origin: string | null): boolean {
  if (caller !== 'person') return callers.includes(caller)
  return callers.includes('coordinator') || (callers.includes('person') && isFromPerson(origin))
}

/** The operation of this name, or `null`. */
export const findOperation = ({ operations }: Registry, name: string): Operation | null =>
  operations.find((operation) => operation.name === name) ?? null

/** An operation the person alone may call has no tool, since a tool is called by a model. */
export const hasTool = ({ callers }: Operation): boolean => callers.some((caller) => caller !== 'person')

export const changesOf = ({ changes }: Operation, input: JsonObject): Touch =>
  typeof changes === 'function' ? changes(input) : changes
