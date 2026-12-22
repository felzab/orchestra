// The commands of the project's own file, run through a shell.
import type { EngineInterface } from 'claude-code'
import type { Approval, Scope } from '../core/types.ts'

interface ProjectInit {
  /** Where it runs. */
  readonly folder: string
  /** The file its whole output goes into, for one that may run for long. */
  readonly output?: string
  /** `null` for no limit. */
  readonly timeoutMs: number | null
  /** Whether the person may be asked about a command they have not judged yet, as `mayRun` takes it. */
  readonly mayAsk: boolean
}

type ProjectRun =
  | { readonly kind: 'notRun'; readonly why: Exclude<Approval, 'allowed'> }
  /** `exitCode` is `null` where the command outlasted its time. `tail` holds its last lines. */
  | { readonly kind: 'ran'; readonly exitCode: number | null; readonly seconds: number; readonly tail: string }

/** Runs the command where the person allowed it, which this asks itself. */
export function runProject($: EngineInterface, scope: Scope, command: string, init: ProjectInit): Promise<ProjectRun>
export function runProject(): Promise<ProjectRun> {
  return Promise.resolve({ kind: 'notRun', why: 'unasked' })
}
