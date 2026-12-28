// The sweep of what ended sessions left. The program makes it at `begin` and at `end` by itself.
import type { EngineInterface } from 'claude-code'
import { settingOf } from '../core/config.ts'
import { logFolder, sessionCacheFolder, workFile, workFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asWork, type Helper, isOfKind, type Session, type Work } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Call, Unreadable } from '../core/types.ts'
import { sweepTexts } from '../text/sweep.ts'
import { recordFile } from './agents.ts'
import { mayDeleteWorkingFiles, readSettings } from './config.ts'
import { git } from './git.ts'
import { logLine } from './log.ts'
import { settleBranch } from './merged-branch.ts'
import { removeFolder } from './remove-folder.ts'
import { baseBelow } from './session-cut.ts'
import { changeJson, reach, readJson, readLines } from './store.ts'
import { commitOf } from './tree-record.ts'
import { listTrees } from './unlanded.ts'
import { findAllWorks } from './works.ts'
import { listBranches } from './workspace.ts'

const day = 24 * 60 * 60 * 1000
/**
 * `begin` answers only behind the sweep. A large folder takes long to delete, and a server that does not answer costs
 * seconds at each branch, so past this no other session is looked at this time, neither for the one nor for the other.
 */
const longest = 10_000
/** Stands for the end of a session that is open. */
const never = new Date(0).toISOString()

/** Whether what was kept since this moment, of this session, has been kept long enough. */
type IsOver = (session: Session, since: string) => boolean

/**
 * Removes the working files that are old enough and, of the works of this folder alone, the branches of discarded work,
 * and has `settleBranch` look at the branch of each of their sessions, the one that has just ended among them. It gives
 * the sentences on what stays. What a deletion cut short leaves is taken by the next one, since the session's recorded end
 * decides and not what its folder holds. `isStart` is whether `begin` asks, whose reader has no closing message beside it.
 */
export async function sweep($: EngineInterface, call: Call, isStart = false): Promise<readonly string[]> {
  const { roots, workspace } = call.place
  const { items: works } = await findAllWorks($, roots)
  const here = works.filter((work) => work.workspace === workspace)
  const branches = here.length === 0 ? [] : (await listBranches($, workspace)).branches
  const now = await $.clock.now()
  let isLate = false
  const said: string[] = []
  const gone = { sessions: [] as string[], branches: [] as string[] }
  for (const work of works) {
    const ended = work.sessions.filter(({ end, sweptAt }) => end !== null && sweptAt === undefined)
    const discards = here.includes(work) ? await readDiscards($, call, work, branches) : []
    if (ended.length === 0 && discards.length === 0) continue
    const settings = await readSettings($, call, work.name)
    if (!mayDeleteWorkingFiles(settings)) continue
    const isOver: IsOver = ({ name, end }, since) => {
      const days = Number(settingOf('keepWorkingFilesDays', { ...settings.layers, session: name }).value)
      return end !== null && Math.max(Date.parse(end), Date.parse(since)) + days * day <= now
    }
    for (const session of ended.filter((one) => isOver(one, one.end ?? ''))) {
      call.signal.throwIfAborted()
      if (isLate) break
      const { stayed, isEmptied } = await clearSession($, call, work, session.name)
      if (stayed.length > 0) said.push(sweepTexts.stayed(session.name, stayed))
      if (isEmptied) gone.sessions.push(session.name)
      isLate = (await $.clock.now()) - now > longest
    }
    for (const { session, at, branch, tip } of discards) {
      call.signal.throwIfAborted()
      // Work discarded between two sessions is logged under the one before, which may have ended long ago.
      if (isOver(session, at) && (await deleteBranch($, workspace, branch, tip))) gone.branches.push(branch)
    }
  }
  if (gone.sessions.length + gone.branches.length > 0) await logLine($, call, 'swept', gone)

  const from = await $.clock.now()
  const sessions = here.flatMap((work) => work.sessions)
  const standing = sessions
    .filter(({ branch }) => branch !== null && branches.includes(branch))
    // The one that ended last comes first, so that old ones that stay for good use up no time that it needs.
    .sort((one, other) => Date.parse(other.end ?? never) - Date.parse(one.end ?? never))
  for (const session of standing) {
    call.signal.throwIfAborted()
    if ((await $.clock.now()) - from > longest) break
    const sentence = await settleBranch($, call, { ...session, base: rootOf(sessions, session.base) }, isStart)
    if (sentence !== null) said.push(sentence)
  }
  return said
}

/**
 * The base below the sessions that were cut one from the other, as a later wish is from work that is not merged. Work goes
 * into that one, and the branch of an earlier session is deleted once it is merged.
 */
function rootOf(sessions: readonly Session[], base: string | null): string | null {
  const below = baseBelow(sessions, base)
  return below === base ? base : rootOf(sessions, below)
}

interface Cleared {
  readonly stayed: readonly Unreadable[]
  /** Whether something went and nothing that was to go stayed. */
  readonly isEmptied: boolean
}

/**
 * Deletes the session's folder under the cache root, and notes the date once it is gone. What the set-up left in a tree
 * that git still lists stays, since a landing needs that list, and so does the folder of a stage of the review as long as
 * its tree stands there and git lists it.
 */
async function clearSession($: EngineInterface, call: Call, work: Work, session: string): Promise<Cleared> {
  const { roots } = call.place
  const folder = sessionCacheFolder(roots, work.name, session)
  const standing = await reach($, folder, $.fs.exists(folder))
  if (standing.kind === 'unreadable') return { stayed: [standing.file], isEmptied: false }
  if (standing.kind === 'missing' || !standing.value) {
    await noteSwept($, call, work.name, session)
    return { stayed: [], isEmptied: false }
  }
  const { doomed, isWhole, unread } = await chooseDoomed($, work.workspace, folder)
  const stayed = [...unread]
  for (const path of doomed) stayed.push(...(await removeFolder($, path)))
  if (isWhole && stayed.length === 0) await noteSwept($, call, work.name, session)
  return { stayed, isEmptied: doomed.length > 0 && stayed.length === 0 }
}

/**
 * What may go of a session's folder: the whole of it, or each entry beside those of the trees that stand, and nothing where
 * a folder in it cannot be listed.
 */
async function chooseDoomed(
  $: EngineInterface,
  workspace: string,
  folder: string,
): Promise<{
  readonly doomed: readonly string[]
  readonly isWhole: boolean
  readonly unread: readonly Unreadable[]
}> {
  const unread: Unreadable[] = []
  const list = async (path: string) => {
    const listed = await reach($, path, $.fs.list(path))
    if (listed.kind === 'unreadable') unread.push(listed.file)
    return listed.kind === 'found' ? listed.value : []
  }
  const inside = await list(folder)
  const below = async (parent: string): Promise<readonly string[]> => {
    const isThere = inside.some(({ name, kind, isLink }) => name === parent && kind === 'dir' && !isLink)
    return isThere ? (await list(`${folder}/${parent}`)).map(({ name }) => `${parent}/${name}`) : []
  }
  const names = [...(await below('scratch')), ...(await below('review'))]
  if (unread.length > 0) return { doomed: [], isWhole: false, unread }
  /** How the path of the tree ends that one of them belongs to. */
  const treeOf = (name: string): string =>
    name.startsWith('review/') ? `/${name}/tree` : name.slice('scratch'.length)
  const ofTrees: string[] = []
  for (const name of names) {
    if (name.startsWith('scratch/agent-') || (await $.fs.exists(`${folder}/${name}/tree/.git`))) ofTrees.push(name)
  }
  // Where git cannot say which trees stand, or the project's folder is out of reach, each counts as standing.
  const readTrees = async () => ((await $.fs.exists(workspace)) ? listTrees($, workspace) : null)
  const trees = ofTrees.length === 0 ? [] : await readTrees().catch(() => null)
  const kept = ofTrees.filter((name) => trees === null || trees.some(({ path }) => path.endsWith(treeOf(name))))
  if (kept.length === 0) return { doomed: [folder], isWhole: true, unread }
  const holdsKept = (parent: string): boolean => kept.some((name) => name.startsWith(`${parent}/`))
  const doomed = [
    ...inside.map(({ name }) => name).filter((name) => !holdsKept(name)),
    ...names.filter((name) => !kept.includes(name) && holdsKept(name.split('/')[0] ?? '')),
  ]
  return { doomed: doomed.map((name) => `${folder}/${name}`), isWhole: false, unread }
}

/** Notes in the session's record, read anew, that its folder is gone. Where that cannot be written the next sweep does it. */
async function noteSwept($: EngineInterface, call: Call, work: string, session: string): Promise<void> {
  const sweptAt = timeAt(await $.clock.now())
  await changeJson($, call, workFile(workFolder(call.place.roots, work)), asWork, (old) =>
    old === null ? null : { sessions: old.sessions.map((one) => (one.name === session ? { ...one, sweptAt } : one)) },
  )
}

interface Discard {
  readonly session: Session
  readonly at: string
  readonly branch: string
  readonly tip: string
}

/** Whether the person said to keep what the agent left, then or later. */
export const isKeptSince = ({ keptAt }: Helper, at: string): boolean =>
  typeof keptAt === 'string' && Date.parse(keptAt) >= Date.parse(at)

/**
 * Each branch of discarded work that still stands, by the last line of the work's log that names it, but of an agent whose
 * work the person said to keep since. A record that cannot be read may say so.
 */
async function readDiscards(
  $: EngineInterface,
  call: Call,
  { name, sessions }: Work,
  branches: readonly string[],
): Promise<readonly Discard[]> {
  // The whole log is read for them, so only where an agent's branch stands at all.
  if (!branches.some((branch) => branch.startsWith('worktree-agent-'))) return []
  const folder = workFolder(call.place.roots, name)
  const { items } = await readLines($, logFolder(folder), asLogLine)
  const found = new Map<string, Discard & { readonly agent: string }>()
  for (const line of items) {
    const session = sessions.find((one) => one.name === line.session)
    if (!isOfKind(line, 'discarded') || session === undefined) continue
    for (const { branch, tip } of line.branches) {
      found.set(branch, { session, at: line.at, branch, tip, agent: line.agent })
    }
  }
  const discards: Discard[] = []
  for (const one of found.values()) {
    if (!branches.includes(one.branch)) continue
    const record = await readJson($, recordFile(folder, one.agent), asHelper)
    const isKept = record.kind === 'unreadable' || (record.kind === 'found' && isKeptSince(record.value, one.at))
    if (!isKept) discards.push(one)
  }
  return discards
}

/** Deletes a branch that still ends where it did when its work was discarded. Git refuses one that a checkout stands on. */
async function deleteBranch($: EngineInterface, folder: string, branch: string, tip: string): Promise<boolean> {
  if ((await commitOf($, folder, `refs/heads/${branch}`)) !== tip) return false
  const deleted = await git($, folder, ['branch', '-D', branch])
  return deleted !== 'missing' && deleted.exitCode === 0
}
