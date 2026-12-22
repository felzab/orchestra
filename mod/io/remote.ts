// The project's remote.
import type { EngineInterface } from 'claude-code'
import { git } from './git.ts'

/** `origin`, else the only remote, else `null`, as outside git. */
export async function remoteName($: EngineInterface, folder: string): Promise<string | null> {
  const listed = await git($, folder, ['remote'])
  const names = listed === 'missing' ? [] : listed.stdout.split('\n').filter((one) => one !== '')
  return names.includes('origin') ? 'origin' : names.length === 1 ? (names[0] ?? null) : null
}

/** The address of that remote, without a name and a password in it, or `null` where there is none. */
export async function remoteOf($: EngineInterface, folder: string): Promise<string | null> {
  const name = await remoteName($, folder)
  if (name === null) return null
  const answer = await git($, folder, ['remote', 'get-url', name])
  if (answer === 'missing' || answer.exitCode !== 0) return null
  // Up to the last `@` before the path, since a password may hold one.
  return answer.stdout.trim().replace(/^([^/]+:\/\/)[^/]*@/, '$1')
}
