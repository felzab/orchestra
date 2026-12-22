// What changed outside the agents' places while they worked, which no fence could see.
//
// Two places are looked at: the folder of the work, and what git reports as uncommitted in the session's checkout. What
// is noted here lives in this process alone, so after a new start of the program nothing is named until an agent starts.
import type { EngineInterface } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { logFolder, workFolder } from '../core/paths.ts'
import { asLogLine, isOfKind } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { outsideChangesTexts } from '../text/outside-changes.ts'
import { endSteps } from '../text/report.ts'
import { findRunning, findStarted } from './agents.ts'
import { recordFault, showFault } from './fault.ts'
import { historyOf } from './history.ts'
import { logLine } from './log.ts'
import { inTurn, isOwnWrite, isTemporary, reach, readLines, type Stand } from './store.ts'
import { readChanges, readStands } from './tree-setup.ts'
import { spellOrNull, spellPath } from './workspace.ts'

interface Listing {
  /** When it was taken, in milliseconds. */
  readonly at: number
  /** Whether it holds the checkout, which it does where the folder has git. */
  readonly hasGit: boolean
  /**
   * How each file stood, by its whole path. One of the checkout is there only while git reports it as uncommitted, with
   * `null` where git reports it as deleted.
   */
  readonly files: Map<string, Stand | null>
}

/** The listing of each agent that has not ended, by Claude Code's id of it. */
const listings = new Map<string, Listing>()
/** The name of each agent that ran since the last comparison, by its id. */
const ran = new Map<string, string>()

/** The queue of the looks, so that of two ends at once the second knows what the first has named. */
const looks = 'looks at what changed outside'

/** How the checkout stood before the step of orchestra's own that changes it now, or `null` where none does. */
let beforeStep: ReadonlyMap<string, Stand | null> | null = null

/**
 * Runs a step of orchestra's own that changes the session's checkout, as the merge of a landing or the revert of an undo.
 * Until git commits it reports what it staged, which nobody can tell from another's change. So a look that falls into the
 * step takes the checkout as it stood right before. No look waits for the step, so an agent may start or end within it.
 * What somebody only committed before leaves the listings first, since the step may change it.
 */
export async function runBetweenLooks<T>($: EngineInterface, scope: Scope, step: () => Promise<T>): Promise<T> {
  await inTurn(looks, async () => {
    // Where git does not say it, the step runs all the same.
    const checkout = await listCheckout($, scope.place.workspace).catch(() => null)
    beforeStep = checkout
    if (checkout !== null) await forgetCommitted($, scope, checkout).catch(() => undefined)
  })
  try {
    return await step()
  } finally {
    beforeStep = null
  }
}

/**
 * Takes each file of the checkout out of the listings that git reports no more and that stands on the disk as it did: it
 * was committed. One that was changed besides stays, and is named.
 */
async function forgetCommitted(
  $: EngineInterface,
  { place }: Scope,
  checkout: ReadonlyMap<string, Stand | null>,
): Promise<void> {
  for (const { files } of listings.values()) {
    for (const [path, stand] of files) {
      // The work's folder is listed too, and may lie in a project that is the person's home folder.
      if (checkout.has(path) || !path.startsWith(`${place.workspace}/`) || path.startsWith(`${place.roots.data}/`)) {
        continue
      }
      if (isSame(stand, await standOf($, path))) files.delete(path)
    }
  }
}

/** Takes the listing that the end of this agent is compared with: at each start of it, one by a message among them. */
export function noteListing($: EngineInterface, scope: Scope, agentId: string): Promise<void> {
  return inTurn(looks, async () => {
    // One of an earlier round would name what changed before this start.
    listings.delete(agentId)
    const started = await findStarted($, agentId)
    ran.set(agentId, started.kind === 'found' ? started.value.name : agentId)
    // The end of an agent that no index names is not compared.
    if (started.kind !== 'found') return
    const { roots, workspace } = scope.place
    const at = await $.clock.now()
    const history = await historyOf($, workspace)
    const hasGit = history.git === 'yes'
    const files = await listFiles($, scope, workFolder(roots, started.value.work), hasGit)
    listings.set(agentId, { at, hasGit, files })
    // The work's folder is compared all the same, and that the checkout is not is one fault.
    if (history.git === 'unreadable') throw new Error(history.refusal)
  })
}

/**
 * The line that names each change since then that orchestra did not make itself, or `null` where there is none.
 * `isOwnWrite` in `store.ts` tells orchestra's own, the agent's record and the log's lines written just before among them.
 * It names every agent that ran since the last comparison, since nobody knows which of them it was, or whether it was one.
 */
export function nameChanges($: EngineInterface, scope: Scope, agentId: string): Promise<string | null> {
  return inTurn(looks, () => compare($, scope, agentId))
}

async function compare($: EngineInterface, scope: Scope, agentId: string): Promise<string | null> {
  const started = await findStarted($, agentId)
  if (started.kind !== 'found') return null
  const { work, name, conversation } = started.value
  ran.set(agentId, name)
  const before = listings.get(agentId)
  listings.delete(agentId)
  if (before === undefined) return null
  const folder = workFolder(scope.place.roots, work)
  const now = await listFiles($, scope, folder, before.hasGit)
  const paths = await leaveOutOwn($, folder, before, now)
  const { agents: running } = await findRunning($, work, folder)
  for (const one of running) ran.set(one.agentId, one.name)
  const agents = [...ran.values()].sort()
  ran.delete(agentId)
  // One that ended without a comparison may have made a change that only an older listing shows.
  if ([...listings.values()].every(({ at }) => at >= before.at)) {
    for (const id of ran.keys()) if (!running.some((one) => one.agentId === id)) ran.delete(id)
  }
  if (paths.length === 0) return null
  // From here on the change is part of what each other agent is compared with, so that it is named once.
  for (const { files } of listings.values()) {
    for (const path of paths) {
      const stand = now.get(path)
      if (stand === undefined) files.delete(path)
      else files.set(path, stand)
    }
  }
  // The others will not name it any more, so it is told whatever comes of the log.
  const failure = await logLine($, scope, 'changedOutside', { paths, agents }, work, conversation).then(
    (written) =>
      written === null || written.kind === 'written' || written.kind === 'stopped' ? null : new Error(written.kind),
    (error: unknown) => error,
  )
  if (failure !== null) {
    const place = { event: 'agent.report', operation: null, tool: null, agentId }
    showFault($, place, await recordFault($, scope, new StepFailed(endSteps.writeLog, failure), place))
  }
  return outsideChangesTexts.told(agents, paths)
}

/** The paths that stand otherwise than before, but for what orchestra wrote and what the coordinator changed itself. */
async function leaveOutOwn(
  $: EngineInterface,
  folder: string,
  before: Listing,
  now: ReadonlyMap<string, Stand | null>,
): Promise<readonly string[]> {
  const changed = [...new Set([...before.files.keys(), ...now.keys()])]
    .filter((path) => before.files.has(path) !== now.has(path) || !isSame(before.files.get(path), now.get(path)))
    .sort()
  const isNamed = await Promise.all(
    changed.map((path) =>
      betweenWrites(folder, path, async () => {
        // Asked anew, since orchestra may have written the file after the look.
        const stand = await standOf($, path)
        // A file that was only committed is in the state of git no more, and stands on the disk as it did.
        const isOnlyCommitted = before.files.has(path) && isSame(before.files.get(path), stand)
        return !isOnlyCommitted && !isOwnWrite(path, stand)
      }),
    ),
  )
  const others = changed.filter((_path, index) => isNamed[index])
  if (others.length === 0) return []
  const { items } = await readLines($, logFolder(folder), asLogLine)
  // The log's times are cut to the second.
  const since = Math.floor(before.at / 1000) * 1000
  const edits = items.flatMap((line) => (isOfKind(line, 'ownEdit') && Date.parse(line.at) >= since ? [line.path] : []))
  const edited = new Set(await Promise.all(edits.map((path) => spellPath($, path).catch(() => path))))
  // The work's folder is listed as the data root names it, and the home folder may be reached through a link.
  const spelled = (await spellOrNull($, folder)) ?? folder
  return others.filter((path) => !edited.has(path.startsWith(`${folder}/`) ? spelled + path.slice(folder.length) : path))
}

/**
 * Runs while orchestra does not write the file itself. A line of the log is written in the turn of its folder, since the
 * log may have several files, so a file of the work's folder waits for that turn too.
 */
const betweenWrites = <T>(work: string, path: string, run: () => Promise<T>): Promise<T> =>
  path.startsWith(`${work}/`)
    ? inTurn(path.slice(0, path.lastIndexOf('/')), () => inTurn(path, run))
    : inTurn(path, run)

const isSame = (one: Stand | null | undefined, other: Stand | null | undefined): boolean =>
  one?.size === other?.size && one?.mtimeMs === other?.mtimeMs

/** How the file stands now, as a listing gives it, or `null` where there is none or nobody can tell. */
async function standOf($: EngineInterface, path: string): Promise<Stand | null> {
  const found = await reach($, path, $.fs.stat(path))
  if (found.kind !== 'found') return null
  const { kind, isLink, size, mtimeMs } = found.value
  // A listing gives 0 and 0 for a link, and this call what the link leads to. A folder is a submodule's.
  return isLink || kind === 'dir' ? { size: 0, mtimeMs: 0 } : { size, mtimeMs }
}

async function listFiles(
  $: EngineInterface,
  scope: Scope,
  folder: string,
  hasGit: boolean,
): Promise<Map<string, Stand | null>> {
  const record = await listFolder($, folder)
  return new Map([...record, ...(hasGit ? (beforeStep ?? (await listCheckout($, scope.place.workspace))) : [])])
}

/**
 * Each file that git reports as uncommitted, with `null` for one that is deleted. Of a submodule git reports the folder
 * alone, whatever changed in it, so its own git is asked for the files. The folder stands for one that only moved to
 * another commit.
 */
async function listCheckout($: EngineInterface, checkout: string): Promise<ReadonlyMap<string, Stand | null>> {
  const changes = await readChanges($, checkout)
  const stands = await readStands($, checkout, changes)
  const listed = await Promise.all(
    changes.map(async ({ path, code }): Promise<Iterable<[string, Stand | null]>> => {
      const whole = `${checkout}/${path}`
      const stand = stands.get(path)
      if (stand === undefined) {
        // The agents' trees lie in the checkout too, and git reports each at most as a folder it does not track.
        if (code === '??' || !(await $.fs.exists(`${whole}/.git`))) return []
        const inside = await listCheckout($, whole)
        return inside.size > 0 ? inside : [[whole, { size: 0, mtimeMs: 0 }]]
      }
      const isGone = code.includes('D') && stand.size === 0 && stand.mtimeMs === 0
      return [[whole, isGone ? null : stand]]
    }),
  )
  return new Map(listed.flatMap((some) => [...some]))
}

/** Each file in the folder and in those below it. A link is listed as what it is, and none is followed. */
async function listFolder($: EngineInterface, folder: string): Promise<Map<string, Stand>> {
  const listed = await reach($, folder, $.fs.list(folder))
  if (listed.kind === 'unreadable') throw new Error(listed.file.cause)
  const entries = listed.kind === 'found' ? listed.value : []
  const below = await Promise.all(
    entries.map(async ({ name, kind, size, mtimeMs }): Promise<Iterable<[string, Stand]>> => {
      const path = `${folder}/${name}`
      if (kind === 'dir') return listFolder($, path)
      // A file that orchestra is about to put in place.
      return isTemporary(name) ? [] : [[path, { size, mtimeMs }]]
    }),
  )
  return new Map(below.flatMap((some) => [...some]))
}
