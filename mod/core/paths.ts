// Where orchestra's files stand: the one place that puts a path together. The list of their names is files.ts.
import type { Place, Roots } from './types.ts'
import { notBuilt } from './built.ts'
import { ownFolders } from './files.ts'
import { stampAt, toHex } from './time.ts'

/** What decides the two roots, each `null` where it is not set. */
export interface Surroundings {
  readonly system: 'windows' | 'macos' | 'linux'
  readonly home: string
  readonly dataHome: string | null
  readonly cacheHome: string | null
}

export function rootsOf(surroundings: Surroundings): Roots {
  return notBuilt(surroundings)
}

/** The first 16 hex digits of the SHA-256 of a path, so that no path becomes a file's name. */
export async function keyOf(path: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(path))
  return toHex(new Uint8Array(digest)).slice(0, 16)
}

// Under the data root

export const settingsFile = (roots: Roots): string => `${roots.data}/my-settings.json`
export const goalsFile = (roots: Roots): string => `${roots.data}/goals.md`
export const privateFile = (roots: Roots): string => `${roots.data}/private.txt`
export const policiesFolder = (roots: Roots): string => `${roots.data}/policies`
export const accountsFolder = (roots: Roots): string => `${roots.data}/accounts`
export const writtenFolder = (roots: Roots): string => `${roots.data}/written`
export const issuesFolder = (roots: Roots): string => `${roots.data}/issues`
export const issueFile = (roots: Roots, signature: string): string => `${issuesFolder(roots)}/${signature}.json`
export const waitingFolder = (place: Place): string => `${place.roots.data}/waiting/${place.workspaceKey}`
export const heldFile = (place: Place): string => `${place.roots.data}/held/${place.workspaceKey}.json`

/** The folder of one work; the files below stand in it. */
export const workFolder = (roots: Roots, work: string): string => `${roots.data}/${work}`
/** Whether a path lies in the folder of a work under the data root. */
export function isInWork(roots: Roots, path: string): boolean {
  if (!path.startsWith(`${roots.data}/`)) return false
  const [first = '', ...below] = path.slice(roots.data.length + 1).split('/')
  return below.length > 0 && !ownFolders.includes(first)
}
export const workFile = (folder: string): string => `${folder}/work.json`
export const planFile = (folder: string): string => `${folder}/plan.json`
export const planPage = (folder: string): string => `${folder}/plan.md`
export const requestFile = (folder: string): string => `${folder}/request.md`
export const nowFile = (folder: string): string => `${folder}/now.md`
export const byHandFile = (folder: string): string => `${folder}/byhand.md`
export const rulingsFile = (folder: string): string => `${folder}/rulings.jsonl`
export const amendmentsFile = (folder: string): string => `${folder}/amendments.jsonl`
export const logFolder = (folder: string): string => `${folder}/log`
export const ledgerFolder = (folder: string): string => `${folder}/ledger`
export const agentsFolder = (folder: string): string => `${folder}/agents`
export const noteFile = (folder: string, session: string): string => `${folder}/notes/${session}.md`
export const handbackFile = (folder: string, session: string): string => `${folder}/handbacks/${session}.md`

// Under the cache root

export const resultsFolder = (roots: Roots): string => `${roots.cache}/results`
/** The whole text of a result too long to answer with. */
export const resultFile = (roots: Roots, operation: string, milliseconds: number): string =>
  `${resultsFolder(roots)}/${operation}-${stampAt(milliseconds)}.txt`
export const doctorFolder = (roots: Roots): string => `${roots.cache}/doctor`
export const trashFolder = (roots: Roots): string => `${roots.cache}/trash`
export const workingFolder = (roots: Roots, work: string, session: string): string =>
  `${roots.cache}/${work}/${session}`
