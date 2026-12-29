// The set-up of Git in a folder that has none, after the person's yes.
import type { EngineInterface } from 'claude-code'

/** `said` holds the sentences for Claude's reply, such as which files were left out; `why` says what stopped it. */
export type SetUp = { readonly isDone: true; readonly said: readonly string[] } | { readonly isDone: false; readonly why: string }

/** Makes the repository with a first commit of the folder as it is, and goes on where an earlier call was cut short. */
export function setUpGit($: EngineInterface, folder: string): Promise<SetUp>
export function setUpGit(): Promise<SetUp> {
  return Promise.resolve({ isDone: false, why: '' })
}
