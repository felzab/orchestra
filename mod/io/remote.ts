// The project's remote.
import type { EngineInterface } from 'claude-code'
import { git } from './git.ts'

/**
 * The address of the remote `origin`, or of the only one, without a name and a password in it. It is `null` where there is
 * none, where of several none is named `origin`, and outside git.
 */
export async function remoteOf($: EngineInterface, folder: string): Promise<string | null> {
  const names = (await ask($, folder, ['remote'])).split('\n').filter((name) => name !== '')
  const [name] = names.includes('origin') ? ['origin'] : names.length === 1 ? names : []
  if (name === undefined) return null
  const address = (await ask($, folder, ['remote', 'get-url', name])).trim()
  // Up to the last `@` before the path, since a password may hold one.
  return address === '' ? null : address.replace(/^([^/]+:\/\/)[^/]*@/, '$1')
}

/** What git prints, and nothing where it fails or cannot be started. */
async function ask($: EngineInterface, folder: string, question: readonly string[]): Promise<string> {
  const answer = await git($, folder, question)
  return answer === 'missing' || answer.exitCode !== 0 ? '' : answer.stdout
}
