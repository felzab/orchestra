// Where orchestra's files stand: the one place that puts a path together. The list of their names is files.ts.
import type { Place, Roots } from './types.ts'
import { ownFolders } from './files.ts'
import { entryId, toHex } from './time.ts'

/** What decides the two roots, each `null` where it is not set. */
export interface Surroundings {
  readonly system: 'windows' | 'macos' | 'linux'
  readonly home: string
  readonly dataHome: string | null
  readonly cacheHome: string | null
}

/**
 * The two roots by the XDG Base Directory Specification, where a variable that is empty counts as not set and one that
 * holds no absolute path is passed over. On Windows that is a path with its drive: Claude Code reaches no network location.
 */
export function rootsOf({ system, home, dataHome, cacheHome }: Surroundings): Roots {
  const passedOver: string[] = []
  const spell = (path: string): string => (system === 'windows' ? path.replaceAll('\\', '/') : path).replace(/\/+$/, '')
  const isAbsolute = (path: string): boolean => (system === 'windows' ? /^[A-Za-z]:[\\/]/ : /^\//).test(path)
  const folder = (variable: string, value: string | null, otherwise: string): string => {
    if (value !== null && isAbsolute(value)) return `${spell(value)}/orchestra`
    if (value !== null && value !== '') passedOver.push(variable)
    return `${spell(home)}/${otherwise}/orchestra`
  }
  const isMac = system === 'macos'
  return {
    data: folder('XDG_DATA_HOME', dataHome, isMac ? 'Library/Application Support' : '.local/share'),
    cache: folder('XDG_CACHE_HOME', cacheHome, isMac ? 'Library/Caches' : '.cache'),
    passedOver,
  }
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
export const heldFolder = (roots: Roots): string => `${roots.data}/held`
export const heldFile = (place: Place): string => `${heldFolder(place.roots)}/${place.workspaceKey}.json`

/** The folder of one work; the files below stand in it. */
export const workFolder = (roots: Roots, work: string): string => `${roots.data}/${work}`
/** Whether a path lies in the folder of a work under the data root. */
export function isInWork(roots: Roots, path: string): boolean {
  if (!path.startsWith(`${roots.data}/`)) return false
  const [first = '', ...below] = path.slice(roots.data.length + 1).split('/')
  return below.length > 0 && !ownFolders.includes(first)
}
/** Where `doctor` tries the data root. What it tries first, it tries in `doctorFolder` as well. */
export const doctorDataFolder = (roots: Roots): string => `${roots.data}/doctor`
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
/** The whole text of a result too long to answer with. Two calls in one second get a name each. */
export const resultFile = (roots: Roots, operation: string, milliseconds: number): string =>
  `${resultsFolder(roots)}/${operation}-${entryId(milliseconds)}.txt`
export const doctorFolder = (roots: Roots): string => `${roots.cache}/doctor`
export const trashFolder = (roots: Roots): string => `${roots.cache}/trash`
export const workingFolder = (roots: Roots, work: string, session: string): string =>
  `${roots.cache}/${work}/${session}`
// The folders below stand in a session's working folder.
export const scratchFolder = (folder: string, agent: string): string => `${folder}/scratch/${agent}`
/** What the set-up of an agent's tree printed. The agent has no name yet, so its id stands there. */
export const setUpFile = (folder: string, agentId: string): string => `${folder}/scratch/agent-${agentId}/set-up.txt`
export const capturesFolder = (folder: string): string => `${folder}/captures`
export const pagesFolder = (folder: string): string => `${folder}/pages`
export const gateFolder = (folder: string): string => `${folder}/gate`
