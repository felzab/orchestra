// Wires each event to its handler, and decides nothing itself.
import type { Register } from 'claude-code'
import { answerCommand } from './events/command.ts'

export const register: Register = (on) => {
  on('command.run', { command: ['orchestra:do', 'orchestra:status'] }, ($, e) => answerCommand(e))
}
