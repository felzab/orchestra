// What `begin` says of what earlier works left behind.
import { asOneLine } from '../core/one-line.ts'

export const startLeftTexts = {
  waits:
    'Still open in this project, left by works that have ended. Once one is done or answered, close it with `settle` by ' +
    'its name:',

  /** For the model, before what ended works left as it is. No program knows by then what the new wish is about. */
  letStand:
    'Ended works left these as they are, so nobody has to do anything about them. Say nothing of them to the person, but for one ' +
    'that names a file the new wish is about. "You" in these lines is the person:',
  manyLetStand: (count: number): string =>
    `Ended works left ${String(count)} things as they are, so nobody has to do anything about them. Say nothing of them to the person, but for one ` +
    'that names a file the new wish is about: `status` lists them all.',

  /** For the model, before the lines of `copy`. */
  copies:
    'Agents of works that have ended left their copies of the project behind, or a Git branch alone. Orchestra deletes none of ' +
    'them and names them this once. Tell the person how many there are, where they stand, and that each may hold work that is in ' +
    'no Git commit or on no other branch. Delete one only where they say so:',
  /** `path` is `null` where the copy is gone. */
  copy: (work: string, agent: string, path: string | null, branches: readonly string[]): string =>
    `- ${asOneLine(agent)} of the work ${JSON.stringify(work)}: ` +
    [...(path === null ? [] : [path]), ...branches.map((branch) => `the Git branch ${branch}`)].join(', '),
}
