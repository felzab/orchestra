// The project's own steps of a landing, run in the agent's tree.
import type { EngineInterface } from 'claude-code'
import type { Landing } from '../core/landing.ts'
import type { Phase } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'

interface StepsRun {
  readonly steps: readonly { readonly command: string; readonly exitCode: number }[]
}

/** Runs each step whose patterns match a path of the landing, and commits what the steps changed to the agent's branch. */
export function runSteps($: EngineInterface, landing: Landing): Promise<Phase<StepsRun>>
export function runSteps(): Promise<Phase<StepsRun>> {
  return Promise.resolve({ kind: 'stops', text: notYetTexts.step })
}
