// The conversation that holds a work: as it is taken up again, as another one goes on with the work, and as it is compacted.
import type { EngineInterface, SessionCompactInput, SessionLoadInput } from 'claude-code'
import { mayStand, reportsOf, wholeLooks } from '../core/check.ts'
import { answersFile, holderOf, type Look } from '../core/work.ts'
import { findRunning, stopOne } from '../io/agents.ts'
import { findWaitingPage } from '../io/asked.ts'
import { seeBranch } from '../io/branches.ts'
import { settleLooks } from '../io/looks.ts'
import { setOffered } from '../io/offered.ts'
import { beginWords } from '../io/said.ts'
import { changeWork, FileTrouble, findOwnWork, noteCleared, readWork, workFolder } from '../io/store.ts'
import { tellModel } from '../io/tell-model.ts'
import { tellCanChange } from '../ops/stop.ts'
import { sessionTexts, workTexts } from '../text/work.ts'

/**
 * Run at each start of a process and wherever Claude Code gives back the work that a transcript held, `kept`: offers the tools
 * where this conversation still holds one, also once it has ended: they answer the closing message here, as with a further wish
 * or "push it", which is looked through where the tools are offered.
 */
export async function takeUp($: EngineInterface, kept: string | null): Promise<void> {
  if (kept === null) return
  const read = await readWork($, kept)
  if (read.kind === 'unreadable') throw new FileTrouble(read.why)
  const isHeld = read.kind === 'found' && holderOf(read.value) === (await $.session.id())
  if (isHeld) await setOffered($, true)
}

/**
 * Run once another state of the conversation was loaded: keeps the work, which a rewind behind its `open` empties. A
 * `$.state.get` still reads what stood there before (docs/platform.md, "What outlives a reload, a clear and a resume").
 */
export async function keepWork($: EngineInterface, { id, messages }: SessionLoadInput): Promise<void> {
  const { value: name = null } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
  if (name === null || messages === undefined) return
  if (id !== undefined) await $.state.set({ plugin: 'orchestra', key: 'heldWork' }, name, { lasts: 'transcript' })
  else if (messages.length === 0) noteCleared(name)
}

/**
 * Run at the start of each turn: writes down which looks are answered (`settleLooks`), and where another conversation went on
 * with the work, or took the folder for another one, it says so once, to the person and to Claude, and stops the agents of this one.
 */
export async function beginTurn($: EngineInterface): Promise<void> {
  const { value: name = null } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
  if (name === null) return
  const read = await readWork($, name)
  if (read.kind !== 'found') return
  const work = read.value
  const own = await $.session.id()
  // Also of a work that is held here no more, before its agents are stopped: nobody else hears that one of them has ended.
  if (work.endedAt === null) await settleLooks($, work)
  if (holderOf(work) === own) {
    await tellCanChange($, work)
    return
  }
  if ((await $.state.get({ plugin: 'orchestra', key: 'isReplaced' })).value === true) return
  await $.state.set({ plugin: 'orchestra', key: 'isReplaced' }, true)
  // A branch of the conversation holds the work no more either, and the agents of the one it came from go on.
  const isOwn = (id: string): boolean => work.checks.some(({ agentId, startedIn }) => agentId === id && startedIn === own)
  const running = (await findRunning($)).filter(({ id }) => isOwn(id))
  for (const { id } of running) await stopOne($, id)
  // Nothing of theirs is lost where it answers what this work had asked: it waits for the next `open`.
  await beginWords($)
  const said =
    work.gaveWayTo === null ? sessionTexts.wentOn(name, work.title, running.length) : sessionTexts.gaveWay(name, work.gaveWayTo, running.length)
  $.ui.log(said, { to: 'transcript' })
  await tellModel($, sessionTexts.wentOnForModel(said))
}

const minute = 60_000

/** Run at each tool call: keeps `workedAt` of the work this conversation holds, and its branch, at most once a minute. */
export async function noteWorking($: EngineInterface): Promise<void> {
  const work = await findOwnWork($)
  if (work === null) return
  const now = await $.clock.now()
  if (now - Date.parse(work.workedAt) < minute) return
  const branch = work.kind === 'build' ? await seeBranch($, work) : work.branch
  await changeWork($, work.name, () => ({ workedAt: new Date(now).toISOString(), branch }))
}

/** Where Claude finds the page of `/orchestra:start`, by the folder of the plugin. */
export const startPage = (root: string): string => `${root.replaceAll('\\', '/')}/skills/start/SKILL.md`

/**
 * Run behind a compaction: names the files of the work to Claude, with what its agents found, and the page that waits for the
 * person. One that is only prepared, or an agent's, changes nothing here.
 */
export async function nameFiles($: EngineInterface, { trigger, agentId }: SessionCompactInput): Promise<void> {
  if (trigger === 'precompute' || agentId !== undefined) return
  const held = await findOwnWork($)
  if (held === null) return
  // An agent may have answered within this turn.
  const work = await settleLooks($, held)
  const folder = await workFolder($, work.name)
  const said = [sessionTexts.compacted(work.name, startPage($.plugin.root), answersFile(folder))]
  const isMeant = (look: Look): boolean => mayStand(work, look)
  const reports = reportsOf(folder, work.checks, isMeant)
  const found = wholeLooks(work).some(isMeant) ? workTexts.wasChecked : workTexts.wasFound
  if (reports.length > 0) said.push((work.kind === 'question' ? workTexts.wasReviewed : found)(reports))
  const page = await findWaitingPage($, work.name)
  if (page !== null) said.push(workTexts.pageWaits(page))
  await tellModel($, said.join('\n'))
}
