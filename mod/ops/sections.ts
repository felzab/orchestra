// Runs a list of sections, as `status` prints and `begin` answers with.
import type { EngineInterface } from 'claude-code'
import { type FaultPlace, StepFailed } from '../core/fault.ts'
import type { Call, Scope, Section } from '../core/types.ts'
import { recordFault, showFault } from '../io/fault.ts'
import { commandStrings } from '../text/commands.ts'

/** Whether the person typed `status` without asking for everything. Claude goes on by what it reads, so it gets everything. */
export const isShort = ({ caller, input }: Call): boolean => caller === 'person' && input.full !== true

/**
 * The sections in the order of the list, with an empty line between two. They are read side by side, so that a file that
 * does not come back costs the wait of one. One that throws leaves the others standing.
 */
export async function printSections(
  $: EngineInterface,
  call: Call,
  operation: string,
  sections: readonly Section[],
): Promise<string> {
  const print = async ({ name, lines }: Section): Promise<string> => {
    const printed = await attempt($, call, operation, null, () => lines(call))
    return printed.isDone ? printed.value.join('\n') : commandStrings.sectionLeftOut(name, printed.fault)
  }
  const printed = await Promise.all(sections.map(print))
  return printed.filter((text) => text !== '').join('\n\n')
}

/** What came of a step, where the rest of the answer holds without it. `fault` is the sentence on what broke. */
type Attempt<T> =
  | { readonly isDone: true; readonly value: T; readonly fault: null }
  | { readonly isDone: false; readonly fault: string }

/** Runs a step of an operation that goes on where it breaks. `step` names it in the fault's record, where it has a name. */
export async function attempt<T>(
  $: EngineInterface,
  call: Call,
  operation: string,
  step: string | null,
  run: () => Promise<T>,
): Promise<Attempt<T>> {
  try {
    return { isDone: true, value: await run(), fault: null }
  } catch (error) {
    if (call.signal.aborted) throw error
    const broken = step === null ? error : new StepFailed(step, error)
    return { isDone: false, fault: await tellFault($, call, broken, call, operation) }
  }
}

/** What such a step says, or the sentence on what broke in its place. */
export async function sayOrFault(
  $: EngineInterface,
  call: Call,
  operation: string,
  step: string,
  run: () => Promise<string | null>,
): Promise<string | null> {
  const said = await attempt($, call, operation, step, run)
  return said.isDone ? said.value : said.fault
}

/**
 * Records a fault within an operation and gives its sentence. The person is shown it, but for the answer to what they
 * typed, which holds it itself. Where Claude Code has given up on the call there is no fault, and whoever catches the
 * error looks at the signal first, as `guard` does.
 */
export async function tellFault(
  $: EngineInterface,
  scope: Scope | null,
  error: unknown,
  call: Pick<Call, 'caller' | 'agentId'>,
  operation: string,
): Promise<string> {
  const place = { ...placeOf(call, operation), isAnswered: call.caller === 'person' }
  const told = await recordFault($, scope, error, place)
  showFault($, place, told)
  return told.text
}

/** Where a fault within an operation came up. */
export function placeOf(call: Pick<Call, 'caller' | 'agentId'>, operation: string): FaultPlace {
  const isTool = call.caller !== 'person'
  return {
    event: isTool ? 'tool.call' : 'command.run',
    operation,
    tool: isTool ? toolOf(operation) : null,
    agentId: call.agentId,
  }
}

const toolPrefix = 'mcp__orchestra__'

/** The name Claude Code gives the tool of an operation, by which `tool.call` then names it. */
export const toolOf = (operation: string): string => `${toolPrefix}${operation}`

/** The operation whose tool bears this name. */
export const operationOf = (tool: string): string => tool.slice(toolPrefix.length)
