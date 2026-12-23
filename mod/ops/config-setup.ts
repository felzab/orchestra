import type { EngineInterface } from 'claude-code'
import type { Call, Outcome } from '../core/types.ts'
import { notBuilt } from '../text/not-built.ts'

/** With `questions` the questions of the set-up window that apply, and with `done` its `answers` saved. */
export function answerSetUp(_$: EngineInterface, _call: Call): Promise<Outcome> {
  return Promise.resolve({ kind: 'failed', text: notBuilt })
}
