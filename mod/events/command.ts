// The commands a person types that the program answers itself, without calling a model.
import type { CommandRunInput, CommandRunResult } from 'claude-code'
import { strings } from '../text/strings.ts'

/** What `claude -p '/orchestra:do <operation>'` ends with. 1 is kept for an operation that was refused or failed. */
const exitCodes = { ran: 0, malformed: 2 }

export function answerCommand(e: CommandRunInput): CommandRunResult {
  if (e.command === 'orchestra:status') return { text: strings.nothingToReport, exitCode: exitCodes.ran }
  const [operation = ''] = e.args.trim().split(/\s+/)
  if (operation === '') return { text: strings.noOperations, exitCode: exitCodes.ran }
  return { text: strings.unknownOperation(operation), exitCode: exitCodes.malformed }
}
