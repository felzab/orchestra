// The window the person sets with `/autocompact`, which stands over orchestra's.
import type { EngineInterface } from 'claude-code'
import type { Run } from '../ops/do.ts'

/**
 * Run before Claude Code reads the command, so that a variable orchestra set is gone by then. `args` is what was typed
 * after it. Not built yet: nothing is noted.
 */
export function noteOwnWindow(_$: EngineInterface, _args: string, _run: Run): Promise<void> {
  return Promise.resolve()
}
