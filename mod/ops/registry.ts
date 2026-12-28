// Every operation there is, and what holds for each of them. A later session adds a file beside this one and its one line
// to the list.
import type { EngineInterface } from 'claude-code'
import { isFromPerson } from '../core/holder.ts'
import type { Answer, Caller, DispatchHold, JsonObject, Operation, Outcome, StartSteps, Touch } from '../core/types.ts'
import { mayRun } from '../io/command-approval.ts'
import { treeOf } from '../io/tree-record.ts'
import { setUpNote } from '../io/tree-setup.ts'
import { stopTexts } from '../text/stop.ts'
import { answers } from './answers.ts'
import { away } from './away.ts'
import { begin } from './begin.ts'
import { config } from './config.ts'
import { doctor } from './doctor.ts'
import { end } from './end.ts'
import { estimate } from './estimate.ts'
import { gate } from './gate.ts'
import { issue } from './issue.ts'
import { open } from './open.ts'
import { override } from './override.ts'
import { remove } from './remove.ts'
import { render } from './render.ts'
import { rule } from './rule.ts'
import { settle } from './settle.ts'
import { show } from './show.ts'
import { status } from './status.ts'
import { stop, stopHold, type StopWords } from './stop.ts'
import { weekHold } from './week-hold.ts'

function operations($: EngineInterface): readonly Operation[] {
  return [
    begin($),
    open($),
    status($),
    doctor($),
    config($),
    override($),
    estimate($),
    settle($),
    rule($),
    show($),
    answers($),
    away($),
    stop($, stopWords()),
    gate($),
    end($),
    remove($),
    render($),
    issue($),
  ]
}

/**
 * What `stop` does and how it differs from the stop button, standing here once: its reply and docs/commands.md both take it
 * from here, so that they cannot differ, and every reply and text of a change of account takes `steps`.
 */
export function stopWords(): StopWords {
  const { atOnce, kept, noneStarts, howToGoOn, button, afterTurn, steps } = stopTexts
  return { atOnce, kept, noneStarts, howToGoOn, button, afterTurn, steps }
}

/** What is asked before an agent starts or is started again by a message. */
function dispatchHolds($: EngineInterface): readonly DispatchHold[] {
  return [stopHold($), weekHold($)]
}

/** What the start of an agent asks of the modules around it. */
export function startSteps($: EngineInterface): StartSteps {
  return {
    mayRun: (scope, command) => mayRun($, scope, command),
    treeOf: (asked) => treeOf($, asked),
    setUpNote: (agentId) => setUpNote($, agentId),
  }
}

/** What a call of an operation reads. */
export interface Registry {
  readonly operations: readonly Operation[]
}

export function makeRegistry($: EngineInterface): Registry & { readonly dispatchHolds: readonly DispatchHold[] } {
  return { operations: operations($), dispatchHolds: dispatchHolds($) }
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
  if (caller === 'agent') return false
  return callers.includes('coordinator') || (caller === 'person' && isFromPerson(origin))
}

/** The operation of this name, or `null`. */
export const findOperation = ({ operations }: Registry, name: string): Operation | null =>
  operations.find((operation) => operation.name === name) ?? null

/** An operation the person alone may call has no tool, since a tool is called by a model. */
export const hasTool = ({ callers }: Operation): boolean => callers.includes('coordinator')

export const changesOf = ({ changes }: Operation, input: JsonObject): Touch =>
  typeof changes === 'function' ? changes(input) : changes
