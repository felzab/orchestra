// Wires each event to its handler, and decides nothing itself.
import type { Register } from 'claude-code'
import { answerCommand } from './events/command.ts'
import { isOffered } from './events/offer.ts'
import { noteUsage } from './events/usage.ts'

export const register: Register = (on) => {
  on('command.run', { command: ['orchestra:do', 'orchestra:status'] }, ($, e) => answerCommand(e))
  on('session.measure', async ($, e, next) => {
    await noteUsage($, e, null)
    return next(e)
  })
  on('tool.offer', async ($, e, next) =>
    e.provider.plugin !== 'orchestra' || (await isOffered($)) ? next(e) : { isOffered: false },
  )
  on('agent.offer', async ($, e, next) =>
    e.provider.plugin !== 'orchestra' || (await isOffered($)) ? next(e) : { isOffered: false },
  )
}
