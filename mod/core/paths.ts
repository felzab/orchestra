// Where orchestra's files stand: the one place that puts a path together. The list of their names is files.ts.
import type { Place, Roots } from './types.ts'
import { ownFolders } from './files.ts'
import type { Stage } from './records.ts'
import { toHex } from './time.ts'

/** What decides the two roots, each `null` where it is not set. */
export interface Surroundings {
  readonly system: 'windows' | 'macos' | 'linux'
  readonly home: string
  readonly dataHome: string | null
  readonly cacheHome: string | null
}

/** Whether a path is absolute on this system, as `$.session.info()` names it: on Windows one with its drive. */
export const isAbsoluteOn = (system: string | undefined, path: string): boolean =>
  (system === 'windows' ? /^[A-Za-z]:[\\/]/ : /^\//).test(path)

/**
 * The two roots by the XDG Base Directory Specification, where a variable that is empty counts as not set and one that
 * holds no absolute path is passed over. On Windows that is a path with its drive: Claude Code reaches no network location.
 */
export function rootsOf({ system, home, dataHome, cacheHome }: Surroundings): Roots {
  const passedOver: string[] = []
  const spell = (path: string): string => (system === 'windows' ? path.replaceAll('\\', '/') : path).replace(/\/+$/, '')
  const folder = (variable: string, value: string | null, otherwise: string): string => {
    if (value !== null && isAbsoluteOn(system, value)) return `${spell(value)}/orchestra`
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
export const policiesFolder = (roots: Roots): string => `${roots.data}/policies`
export const writtenFolder = (roots: Roots): string => `${roots.data}/written`
export const issuesFolder = (roots: Roots): string => `${roots.data}/issues`
export const issueFile = (roots: Roots, signature: string): string => `${issuesFolder(roots)}/${signature}.json`
/** `key` is the main checkout's: `waitingPlace` in mod/io/waiting.ts works it out. */
export const waitingFolder = (roots: Roots, key: string): string => `${roots.data}/waiting/${key}`
export const heldFolder = (roots: Roots): string => `${roots.data}/held`
export const heldFile = (place: Place): string => `${heldFolder(place.roots)}/${place.workspaceKey}.json`
/** Which work one of orchestra's agents belongs to, by Claude Code's id of it. */
export const startedFile = (roots: Roots, agentId: string): string => `${roots.data}/started/${agentId}.json`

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
export const requestFile = (folder: string): string => `${folder}/request.md`
export const byHandFile = (folder: string): string => `${folder}/byhand.md`
export const rulingsFile = (folder: string): string => `${folder}/rulings.jsonl`
export const amendmentsFile = (folder: string): string => `${folder}/amendments.jsonl`
export const logFolder = (folder: string): string => `${folder}/log`
export const ledgerFolder = (folder: string): string => `${folder}/ledger`
export const agentsFolder = (folder: string): string => `${folder}/agents`
/** An agent's order. Its name is taken once the file stands, whether or not the agent was dispatched. */
export const briefsFolder = (folder: string): string => `${folder}/briefs`
export const briefFile = (folder: string, name: string): string => `${briefsFolder(folder)}/${name}.md`
export const reportsFolder = (folder: string): string => `${folder}/reports`
/** What an agent reported in one round, as it gave it. */
export const reportFile = (folder: string, name: string, round: number): string =>
  `${reportsFolder(folder)}/${name}.${String(round)}.json`
/** The page people read of the same report. */
export const reportPage = (folder: string, name: string, round: number): string =>
  `${reportsFolder(folder)}/${name}.${String(round)}.md`
export const messagesFile = (folder: string, name: string): string => `${folder}/messages/${name}.md`
/** What a session leaves for the next one. */
export const noteFile = (folder: string, session: string): string => `${folder}/notes/${session}.md`
/** The closing message of a session with nothing left out, as it stood when the session ended. */
export const handbackFile = (folder: string, session: string): string => `${folder}/handbacks/${session}.md`
export const askedFolder = (folder: string): string => `${folder}/asked`
/** What a page put to the person, in each of its rounds. */
export const askedFile = (folder: string, page: string): string => `${askedFolder(folder)}/${page}.json`

// Under the cache root

export const doctorFolder = (roots: Roots): string => `${roots.cache}/doctor`
/** The folder of one session of a work under the cache root; the folders below stand in it. */
export const sessionCacheFolder = (roots: Roots, work: string, session: string): string =>
  `${roots.cache}/${work}/${session}`
/** An agent's scratch folder, where it writes what is neither its tree's nor a file of the work's. */
export const scratchFolder = (sessionFolder: string, name: string): string => `${sessionFolder}/scratch/${name}`
/** What the set-up of an agent's tree printed and left, in a folder that bears Claude Code's id of the agent. */
export const setUpFolder = (sessionFolder: string, agentId: string): string =>
  scratchFolder(sessionFolder, `agent-${agentId}`)
/** What the project's own commands printed at `gate` and `land`. */
export const gateFolder = (sessionFolder: string): string => `${sessionFolder}/gate`
/**
 * What the readers of one stage of the review read: `tree/`, `change.diff` and `messages.txt`, for each fix a
 * `fix-<n>.diff` and a `fix-<n>.md` with what its reader is asked, and for each reader a `so-far-<NAME>.md` with what was
 * found and decided.
 */
export const reviewFolder = (sessionFolder: string, stage: Stage, number: number): string =>
  `${sessionFolder}/review/${stage}-${String(number)}`
/** Pictures of what is built. */
export const capturesFolder = (sessionFolder: string): string => `${sessionFolder}/captures`
/** The pages the person decides on. */
export const pagesFolder = (sessionFolder: string): string => `${sessionFolder}/pages`
/**
 * The checkout in which `undo` takes this commit back, there only while it runs. Two undos at the same moment have one each,
 * since either would take the other's commit for its own.
 */
export const undoFolder = (sessionFolder: string, landing: string): string =>
  `${sessionFolder}/undo/${landing.slice(0, 12)}`
