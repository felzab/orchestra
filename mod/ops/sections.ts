// Runs a list of sections, as `status` prints and `begin` answers with.
import type { EngineInterface } from 'claude-code'
import type { FaultPlace } from '../core/fault.ts'
import type { Call, Section } from '../core/types.ts'
import { recordFault } from '../io/fault.ts'
import { commandStrings } from '../text/commands.ts'

/** The sections in the order of the list, with an empty line between two. One that throws leaves the others standing. */
export async function printSections(
  $: EngineInterface,
  call: Call,
  operation: string,
  sections: readonly Section[],
): Promise<string> {
  const printed: string[] = []
  for (const { name, lines } of sections) {
    try {
      printed.push((await lines(call)).join('\n'))
    } catch (error) {
      const told = await recordFault($, call, error, placeOf(call, operation))
      printed.push(commandStrings.sectionLeftOut(name, told.text))
    }
  }
  return printed.filter((text) => text !== '').join('\n\n')
}

/** Where a fault of an operation came up. */
export function placeOf(call: Pick<Call, 'caller' | 'agentId' | 'input'>, operation: string): FaultPlace {
  const isTool = call.caller !== 'person'
  return {
    event: isTool ? 'tool.call' : 'command.run',
    operation,
    tool: isTool ? toolOf(operation) : null,
    agentId: call.agentId,
    payload: call.input,
  }
}

const toolPrefix = 'mcp__orchestra__'

/** The name Claude Code gives the tool of an operation, by which `tool.call` then names it. */
export const toolOf = (operation: string): string => `${toolPrefix}${operation}`

/** The operation whose tool bears this name. */
export const operationOf = (tool: string): string => tool.slice(toolPrefix.length)
