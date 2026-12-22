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
import { isOwnWrite, reach, readLines } from './store.ts'
import { readChanges, readStands } from './tree-setup.ts'
import { spellPath } from './workspace.ts'

interface Stand {
  readonly size: number
  readonly mtimeMs: number
}

interface Listing {
  /** When it was taken, in milliseconds. */
  readonly at: number
  /** Whether it holds the checkout, which it does where the folder has git. */
  readonly hasGit: boolean
  /** How each file stood, by its whole path. One of the checkout is there only while git reports it as uncommitted. */
  readonly files: Map<string, Stand>
}

/** The listing of each agent that has not ended, by Claude Code's id of it. */
const listings = new Map<string, Listing>()
/** The name of each agent that ran since the last comparison, by its id. */
const ran = new Map<string, string>()

/** The end of the last look. */
let turn: Promise<unknown> = Promise.resolve()

/** Lets the looks follow each other, so that of two ends at once the second knows what the first has named. */
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const mine = turn.then(run)
  turn = mine.catch(() => undefined)
  return mine
}

/** Takes the listing that the end of this agent is compared with: at each start of it, one by a message among them. */
export function noteListing($: EngineInterface, scope: Scope, agentId: string): Promise<void> {
  return inTurn(async () => {
    // One of an earlier round would name what changed before this start.
    listings.delete(agentId)
    const started = await findStarted($, agentId)
    ran.set(agentId, started.kind === 'found' ? started.value.name : agentId)
    // The end of an agent that no index names is not compared.
    if (started.kind !== 'found') return
    const { roots, workspace } = scope.place
    const at = await $.clock.now()
    const hasGit = (await historyOf($, workspace)).git === 'yes'
    const files = await listFiles($, scope, workFolder(roots, started.value.work), hasGit)
    listings.set(agentId, { at, hasGit, files })
  })
}

/**
 * The line that names each change since then that orchestra did not make itself, or `null` where there is none.
 * `isOwnWrite` in `store.ts` tells orchestra's own, the agent's record and the log's lines written just before among them.
 * It names every agent that ran since the last comparison, since nobody knows which of them it was, or whether it was one.
 */
export function nameChanges($: EngineInterface, scope: Scope, agentId: string): Promise<string | null> {
  return inTurn(() => compare($, scope, agentId))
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
  ran.clear()
  for (const one of running) if (one.agentId !== agentId) ran.set(one.agentId, one.name)
  if (paths.length === 0) return null
  // From here on the change is part of what each other agent is compared with, so that it is named once.
  for (const { files } of listings.values()) {
    for (const path of paths) {
      const stand = now.get(path)
      if (stand === undefined) files.delete(path)
      else files.set(path, stand)
    }
  }
  const written = await logLine($, scope, 'changedOutside', { paths, agents }, work, conversation)
  if (written !== null && written.kind !== 'written' && written.kind !== 'stopped') {
    const place = { event: 'agent.report', operation: null, tool: null, agentId, payload: null }
    const error = new StepFailed(endSteps.writeLog, new Error(written.kind))
    showFault($, place, await recordFault($, scope, error, place))
  }
  return outsideChangesTexts.told(agents, paths)
}

/** The paths that stand otherwise than before, but for what orchestra wrote and what the coordinator changed itself. */
async function leaveOutOwn(
  $: EngineInterface,
  folder: string,
  before: Listing,
  now: ReadonlyMap<string, Stand>,
): Promise<readonly string[]> {
  const changed = [...new Set([...before.files.keys(), ...now.keys()])]
    .filter((path) => !isSame(before.files.get(path), now.get(path)))
    .sort()
  // Asked anew, since orchestra may have written the file after the look.
  const isOwn = await Promise.all(changed.map(async (path) => isOwnWrite(path, await standOf($, path))))
  const others = changed.filter((_path, index) => isOwn[index] !== true)
  if (others.length === 0) return []
  const { items } = await readLines($, logFolder(folder), asLogLine)
  // The log's times are cut to the second.
  const since = Math.floor(before.at / 1000) * 1000
  const edits = items.flatMap((line) => (isOfKind(line, 'ownEdit') && Date.parse(line.at) >= since ? [line.path] : []))
  const edited = new Set(await Promise.all(edits.map((path) => spellPath($, path))))
  return others.filter((path) => !edited.has(path))
}

const isSame = (one: Stand | undefined, other: Stand | undefined): boolean =>
  one?.size === other?.size && one?.mtimeMs === other?.mtimeMs

/** How the file stands now, as a listing gives it, or `null` where there is none or nobody can tell. */
async function standOf($: EngineInterface, path: string): Promise<Stand | null> {
  const found = await reach($, path, $.fs.stat(path))
  return found.kind === 'found' ? { size: found.value.size, mtimeMs: found.value.mtimeMs } : null
}

async function listFiles(
  $: EngineInterface,
  scope: Scope,
  folder: string,
  hasGit: boolean,
): Promise<Map<string, Stand>> {
  const files = await listFolder($, folder)
  if (!hasGit) return files
  const { workspace } = scope.place
  // The agents' trees lie in the checkout too, and git reports each at most as a folder, which `readStands` leaves out.
  for (const [path, stand] of await readStands($, workspace, await readChanges($, workspace))) {
    files.set(`${workspace}/${path}`, stand)
  }
  return files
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
      return /\.tmp-[0-9a-f]{8}$/.test(name) ? [] : [[path, { size, mtimeMs }]]
    }),
  )
  return new Map(below.flatMap((some) => [...some]))
}
