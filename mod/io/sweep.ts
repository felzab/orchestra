// The sweep of what ended sessions left. The program makes it at `begin` and at `end` by itself.
import type { EngineInterface } from 'claude-code'
import { settingOf } from '../core/config.ts'
import { sessionCacheFolder, workFile, workFolder } from '../core/paths.ts'
import { asWork, type Session, type Work } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Call, Unreadable } from '../core/types.ts'
import { sweepTexts } from '../text/sweep.ts'
import { mayDeleteWorkingFiles, readSettings } from './config.ts'
import { logLine } from './log.ts'
import { settleBranch } from './merged-branch.ts'
import { removeFolder } from './remove-folder.ts'
import { baseBelow } from './session-cut.ts'
import { changeJson, reach } from './store.ts'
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

/**
 * Removes the working files that are old enough and, of the works of this folder alone, has `settleBranch` look at the
 * branch of each of their sessions, the one that has just ended among them. It gives the sentences on what stays. What a deletion cut short leaves is taken by the next one, since the session's recorded end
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
  const gone: string[] = []
  for (const work of works) {
    const ended = work.sessions.filter(({ end, sweptAt }) => end !== null && sweptAt === undefined)
    if (ended.length === 0) continue
    const settings = await readSettings($, call, work.name)
    if (!mayDeleteWorkingFiles(settings)) continue
    const isOver = ({ name, end }: Session): boolean => {
      const days = Number(settingOf('keepWorkingFilesDays', { ...settings.layers, session: name }).value)
      return end !== null && Date.parse(end) + days * day <= now
    }
    for (const session of ended.filter(isOver)) {
      call.signal.throwIfAborted()
      if (isLate) break
      const { stayed, isEmptied } = await clearSession($, call, work, session.name)
      if (stayed.length > 0) said.push(sweepTexts.stayed(session.name, stayed))
      if (isEmptied) gone.push(session.name)
      isLate = (await $.clock.now()) - now > longest
    }
  }
  if (gone.length > 0) await logLine($, call, 'swept', { sessions: gone })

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

/** Deletes the session's folder under the cache root, and notes the date once it is gone. */
async function clearSession($: EngineInterface, call: Call, work: Work, session: string): Promise<Cleared> {
  const { roots } = call.place
  const folder = sessionCacheFolder(roots, work.name, session)
  const standing = await reach($, folder, $.fs.exists(folder))
  if (standing.kind === 'unreadable') return { stayed: [standing.file], isEmptied: false }
  if (standing.kind === 'missing' || !standing.value) {
    await noteSwept($, call, work.name, session)
    return { stayed: [], isEmptied: false }
  }
  const stayed = await removeFolder($, folder)
  if (stayed.length === 0) await noteSwept($, call, work.name, session)
  return { stayed, isEmptied: stayed.length === 0 }
}

/** Notes in the session's record, read anew, that its folder is gone. Where that cannot be written the next sweep does it. */
async function noteSwept($: EngineInterface, call: Call, work: string, session: string): Promise<void> {
  const sweptAt = timeAt(await $.clock.now())
  await changeJson($, call, workFile(workFolder(call.place.roots, work)), asWork, (old) =>
    old === null ? null : { sessions: old.sessions.map((one) => (one.name === session ? { ...one, sweptAt } : one)) },
  )
}
