// Runs a list of sections, as `status` prints and `begin` answers with.
import type { EngineInterface } from 'claude-code'
import type { FaultPlace } from '../core/fault.ts'
import type { Call, Scope, Section } from '../core/types.ts'
import { recordFault, showFault } from '../io/fault.ts'
import { FileShut } from '../io/readings.ts'
import { step } from '../io/work.ts'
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
    try {
      return (await lines(call)).join('\n')
    } catch (error) {
      if (call.signal.aborted) throw error
      return commandStrings.sectionLeftOut(name, await tellFault($, call, error, call, operation))
    }
  }
  const printed = await Promise.all(sections.map(print))
  return printed.filter((text) => text !== '').join('\n\n')
}

/**
 * Records a fault within an operation and gives its sentence. The person is shown it, but for the answer to what they
 * typed, which holds it itself unless `isInAnswer` says otherwise. Where Claude Code has given up on the call there is no
 * fault, and whoever catches the error looks at the signal first, as `guard` does.
 */
export async function tellFault(
  $: EngineInterface,
  scope: Scope | null,
  error: unknown,
  call: Pick<Call, 'caller' | 'agentId'>,
  operation: string,
  isInAnswer = true,
): Promise<string> {
  const place = { ...placeOf(call, operation), isAnswered: isInAnswer && call.caller === 'person' }
  const told = await recordFault($, scope, error, place)
  showFault($, place, told)
  return told.text
}

/** What a step says beside what the operation has done, which stands by now, so that a fault here is only told. */
export async function stepBeside<T>(
  $: EngineInterface,
  call: Call,
  operation: string,
  name: string,
  look: () => Promise<readonly T[]>,
): Promise<readonly T[]> {
  try {
    return await step(name, look)
  } catch (error) {
    if (call.signal.aborted) throw error
    // `status` names a file that cannot be read.
    if (!(error instanceof FileShut)) call.notes.push(await tellFault($, call, error, call, operation))
    return []
  }
}

function placeOf(call: Pick<Call, 'caller' | 'agentId'>, operation: string): FaultPlace {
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
