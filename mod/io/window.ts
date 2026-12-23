// The size at which Claude Code compacts this conversation, set and taken back by a variable of the process alone. What
// the variable holds is all that says whose the size is: it outlives a clear and a reload of the mod, and no note does both.
import type { EngineInterface, SessionContextBreakdown } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import type { Scope } from '../core/types.ts'
import { recordFault, showFault } from './fault.ts'

const ownSize = 500_000

/** The sources of a size that somebody chose: the person, whoever started the process, or the account's organization. */
const chosen: readonly SessionContextBreakdown['autocompactSource'][] = ['settings', 'env', 'clientdata']

/** Whether orchestra set the size in force. A person who gave exactly this one by the variable is not told apart. */
export async function isOwnWindow($: EngineInterface): Promise<boolean> {
  return (await $.env.get('CLAUDE_CODE_AUTO_COMPACT_WINDOW')) === String(ownSize)
}

/**
 * Sets the window of a conversation that has taken a work, where nobody chose a size and Claude Code's own is smaller.
 * Where the call is refused or breaks, the work goes on at Claude Code's own size.
 */
export async function setWindow($: EngineInterface, scope: Scope): Promise<void> {
  try {
    if ((await $.state.get({ plugin: 'orchestra', key: 'choseWindow' })).value === true) return
    const { breakdown } = (await $.session.usage({ breakdown: 'summary' })).context
    if (breakdown === undefined || chosen.includes(breakdown.autocompactSource)) return
    if (breakdown.rawMaxTokens >= ownSize) return
    await $.env.set('CLAUDE_CODE_AUTO_COMPACT_WINDOW', String(ownSize))
  } catch (error) {
    if (scope.signal.aborted) throw error
    const place = { event: 'folder.take', operation: null, tool: null, agentId: null }
    showFault($, place, await recordFault($, scope, new StepFailed('set the window', error), place))
  }
}

/** Unsets what orchestra set, so that the size is Claude Code's own again, and leaves any other. */
export async function takeWindowBack($: EngineInterface): Promise<void> {
  if (await isOwnWindow($)) await $.env.set('CLAUDE_CODE_AUTO_COMPACT_WINDOW', undefined)
}
