// The window the person sets with `/autocompact`, which stands over orchestra's.
import type { EngineInterface } from 'claude-code'
import { takeWindowBack } from '../io/window.ts'
import type { Run } from '../ops/do.ts'

/**
 * Run before Claude Code reads the command, which it refuses while the variable is set. `args` is what was typed after
 * it: a value is the person's choice for this conversation, and the bare command only shows the size. In a plain chat too
 * the choice is noted, since a work may follow there.
 */
export async function noteOwnWindow($: EngineInterface, args: string, _run: Run): Promise<void> {
  if (args.trim() === '') return
  await $.state.set({ plugin: 'orchestra', key: 'choseWindow' }, true)
  await takeWindowBack($)
}
