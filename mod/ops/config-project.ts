import type { EngineInterface } from 'claude-code'
import type { Call, Outcome } from '../core/types.ts'
import { notBuilt } from '../text/not-built.ts'

/** Keeps the person's yes to the commands in `project`, and saves and commits them in the project's file. */
export function saveProject(_$: EngineInterface, _call: Call): Promise<Outcome> {
  return Promise.resolve({ kind: 'failed', text: notBuilt })
}
