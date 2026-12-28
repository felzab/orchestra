// Finds what waits in the folder and goes on with it. Nothing read before the folder was taken is used after it.
import type { EngineInterface } from 'claude-code'
import { findOpenSession, isFromPerson } from '../core/holder.ts'
import { byHandFile, logFolder, planFile, requestFile, rulingsFile, workFile, workFolder } from '../core/paths.ts'
import { isUnwanted } from '../core/ready.ts'
import { asLogLine, asPlan, asWork, readByHand, type Session, type Work } from '../core/records.ts'
import { isSimple, levelOf } from '../core/simple.ts'
import type { Call, Gathered, JsonObject, Operation, Outcome, Section, Unreadable } from '../core/types.ts'
import { endAway } from '../events/away.ts'
import { readSettings } from '../io/config.ts'
import { findUnreadable } from '../io/health.ts'
import { look, readHeld, settleFolder, takeFolder } from '../io/holder.ts'
import { logLine } from '../io/log.ts'
import { bringHere, findMoved, isGone, lastDayOf } from '../io/moved-folder.ts'
import { seeToBranch, takeBranch } from '../io/own-changes.ts'
import { readJson, readLines, readText } from '../io/store.ts'
import { sweep } from '../io/sweep.ts'
import {
  endUnreadable,
  endUnsettled,
  endUntaken,
  endUnwritten,
  nameFile,
  ran,
  readState,
  refuse,
  step,
  type WorkState,
} from '../io/work.ts'
import { maskWords } from '../io/words.ts'
import { findBothWorks, findShut, hasEndedHere } from '../io/works.ts'
import { awayTexts } from '../text/away.ts'
import { estimateSteps } from '../text/estimate.ts'
import { movedFolderSteps, movedFolderTexts } from '../text/moved-folder.ts'
import { startViewTexts } from '../text/start-view.ts'
import { simpleSteps } from '../text/simple.ts'
import { statusTexts } from '../text/status.ts'
import { noteByHand, statePage, type Unplanned, workSteps, workTexts } from '../text/work.ts'
import { sayNextCheck, sayStand } from './end-simple.ts'
import { pastSection } from './estimate-simple.ts'
import { endInOneLine } from './estimate.ts'
import { browserSection } from './render.ts'
import { printSections, tellFault } from './sections.ts'
import { type ByHand, parts, startParts, type View } from './start-parts.ts'
import { liftStop } from './stop.ts'
import { tookWork } from './taken.ts'
import { landingsIn, leadOf, undosIn } from './undo-parts.ts'

/** Which file in `held/` is the folder's, for the recipes. */
export const heldByHand =
  "the folder's file in held/, named by the first 16 digits that printf %s '<workspace of work.json>' | sha256sum prints, on a Mac shasum -a 256, and .json"
/** What a conversation writes into it. */
export const mineByHand =
  'its id as conversation, which the Bash tool holds in CLAUDE_CODE_SESSION_ID, null as title, and the name of the work as work'

export function begin($: EngineInterface): Operation {
  return {
    name: 'begin',
    summary: 'Finds the work that waits in this folder and goes on with it',
    input: {
      type: 'object',
      properties: {
        work: { type: 'string', description: 'The work to go on with, where several wait or its folder was moved here.' },
        new: { type: 'boolean', description: 'True for a new work.' },
      },
      additionalProperties: false,
    },
    findMisfit: ({ work, new: isNew }) => (work !== undefined && isNew === true ? workTexts.oneOrNew : null),
    callers: ['coordinator'],
    changes: 'outside the work',
    handler: (call) => runBegin($, call),
    byHand: [
      `Find the work whose work.json in the data root names this folder and has no end. ${statePage} says at its top where the data root lies.`,
      movedFolderTexts.byHand,
      `Read ${heldByHand}. It may name another conversation whose session has no end. If its log was written in the last five minutes, or in the last hour while an agent is running, say which one it is and ask before going on, unless the session's stoppedAt is set and no agent is recorded as running.`,
      `Write this conversation into that file: ${mineByHand}. In agents/ set state to stopped for each agent that is recorded as running and runs no more.`,
      'Where the open session in work.json has a branch and this folder is no linked worktree, check that branch out with git switch --no-overwrite-ignore --no-guess <branch>. Where Git refuses, change nothing and tell the person what it said.',
      'Where the person typed /orchestra:start and the open session of work.json has a stoppedAt, set it to null, and, where the week lets new agents start, name each open entry of the ledger whose trigger is go-on, slot or reset.',
      'Where the person typed /orchestra:start and work.json has the field away, take that field out.',
      "Read work.json, plan.json, the open entries in ledger/ and the last note in notes/ in the work's folder, and say what waits for the person.",
      'Where a session in work.json that has an end names this conversation, begin no planned one here: a new conversation in this folder does, or this one after /clear.',
      'Where no work waits here, look for one of this folder that has ended and whose last session in work.json has a nextStage: that is what comes next in it. Tell the person, and read its request.md and rulings.jsonl before you build it.',
      'Run the precondition commands of the next session and say what was found.',
      'Where no session of the work is open and the project has a remote, run git fetch origin <base> before the next one begins, and tell the person where it fails. Where the work of the session before is not merged, ask them first whether you merge it now, they wait, or you build on its branch. Recommend the merge only where its pull request was surely not closed, leave it out where it was, and say it where that can put the project online.',
      noteByHand,
    ],
  }
}

/** What a call of `begin` found before it took anything. */
interface Findings {
  /** The works that wait in this folder. */
  readonly here: Gathered<Work>
  readonly all: Gathered<Work>
  /** Those of this folder that have ended. */
  readonly ended: readonly Work[]
  readonly isUntyped: boolean
}

async function runBegin($: EngineInterface, call: Call): Promise<Outcome> {
  const { work: name, new: isNew = false } = call.input as JsonObject & {
    readonly work?: string
    readonly new?: boolean
  }

  const both = await step(workSteps.findWorks, () => findBothWorks($, call))
  const { items: waiting, unreadable } = both.here
  const ended = both.all.items.filter(({ workspace, end }) => workspace === call.place.workspace && end !== null)
  // Whether a work waits behind that file is not known, and a second wait would pass the time a call has. Where the data
  // root cannot be listed nothing is known of any work.
  const shut = unreadable.find(({ path, cause }) => cause === 'slow' || path === call.place.roots.data)
  if (shut !== undefined) return endUnreadable(shut)

  const standing = await look($, call)
  const { value: origin = null } = await $.state.get({ plugin: 'orchestra', key: 'startOrigin' })
  const isUntyped = call.caller === 'coordinator' && !call.isTyped && origin !== null && !isFromPerson(origin)
  const stages = await step(workSteps.findStages, () => nameStages($, call, both.all.items, waiting.length === 0))
  const found: Findings = { ...both, ended, isUntyped }

  /** The answer where no work is gone on with. `first` stand before the other sections. */
  const show = async (before: readonly (string | null)[], first: readonly Section[] = []): Promise<ReturnType<typeof ran>> => {
    // Side by side, so that a file that does not come back costs the wait of one.
    const [states, files] = await Promise.all([
      Promise.all(waiting.map((work) => readState($, call, work))),
      findUnreadable($, call, both.here),
    ])
    const view: View = { states, ended, goesOn: false, isUntyped, byHand: null, unreadable: files }
    const sections = [...first, ...parts($, view), ...startParts($, view)]
    return ran([...before, ...stages, await printSections($, call, 'begin', sections)])
  }
  if (isNew) {
    const settled = await settleFolder($, call, { kind: 'new' })
    if (settled.kind !== 'free') return endUnsettled(settled)
    const swept = await sweepUp($, call)
    // The note says that the other conversation steps back, which it does at `open`.
    return ran([(await show([], [browserSection($), levelSection($), pastSection($)])).text, ...swept])
  }

  if (name !== undefined) {
    if (waiting.some((work) => work.name === name)) return goOn($, call, name, found)
    const moved = both.all.items.find((work) => work.name === name && work.end === null)
    return moved !== undefined && (await isGone($, moved.workspace, call.place.workspace))
      ? takeMoved($, call, moved, both.all)
      : refuse(whyNotWaiting(call, name, waiting, unreadable))
  }
  // Who works in the folder already is not asked which of its works they mean.
  if (standing.kind === 'holds' && waiting.some((work) => work.name === standing.held.work)) {
    const others = waiting.map((work) => work.name).filter((other) => other !== standing.held.work)
    return goOn($, call, standing.held.work, found, others)
  }
  const newer = await findNewer($, call, unreadable)
  const [first] = waiting
  if (first === undefined && newer !== null) return refuse(newer)
  // A work that a later orchestra wrote waits here too, and so does the one that stands here where its record cannot be
  // read, so beside either one that can be read is not the only one.
  const standingShut = await findStandingShut($, call, unreadable)
  if (first !== undefined && waiting.length === 1 && newer === null && standingShut === null) {
    return goOn($, call, first.name, found)
  }
  const swept = await sweepUp($, call)
  const shown = await show(
    [
      standingShut !== null
        ? statusTexts.workNotKnown(standingShut)
        : first === undefined
          ? stages.length === 0 ? workTexts.noneWaits : null
          : workTexts.severalWait,
    ],
    standingShut === null && first === undefined ? [offerMoved($, both.all.items), browserSection($), levelSection($), pastSection($)] : [],
  )
  return { ...ran([shown.text, ...swept]), kind: standingShut === null ? 'ran' : 'failed' }
}

/** A stage that is still to be built, of the work of this name, whose `last` session named it as it ended. */
export interface NextStage {
  readonly name: string
  readonly last: Session
  readonly stage: string
}

/** The stages still to be built of those among these works that belong to the folder and have ended. */
export const stagesOf = (works: readonly Work[], workspace: string): readonly NextStage[] =>
  works.flatMap((work) => {
    const last = work.sessions.at(-1)
    const isMeant = work.workspace === workspace && work.end !== null && isSimple(work, null)
    return isMeant && last?.nextStage !== undefined ? [{ name: work.name, last, stage: last.nextStage }] : []
  })

/** Each stage still to be built in this folder with the call that begins it. `isAlone` is whether no work waits here. */
async function nameStages($: EngineInterface, call: Call, works: readonly Work[], isAlone: boolean): Promise<readonly string[]> {
  return Promise.all(
    stagesOf(works, call.place.workspace).map(async ({ name, last, stage }) => {
      const set = (await readSettings($, call, name)).inForce.thoroughness.value
      const way = set === 'simple' || set === 'thorough' ? set : levelOf(last.way)
      const fields = JSON.stringify({ work: name, way, request: [stage] }, null, 2)
      return workTexts.nextStage(name, stage, await namePages($, workFolder(call.place.roots, name)), fields, isAlone)
    }),
  )
}

/** Where the person's words on a work without a plan stand, in sentences. */
async function namePages($: EngineInterface, folder: string): Promise<readonly string[]> {
  const path = rulingsFile(folder)
  return [workTexts.request(requestFile(folder)), ...((await $.fs.exists(path)) ? [workTexts.rulings(path)] : [])]
}

/** The level the person set, before Claude chooses one. `auto` leaves it the choice. */
function levelSection($: EngineInterface, work?: string): Section {
  return {
    name: 'level',
    lines: async (scope) => {
      const { value } = (await readSettings($, scope, work)).inForce.thoroughness
      return value === 'auto' || typeof value !== 'string' ? [] : [startViewTexts.levelSet(value)]
    },
  }
}

/** The works whose folder is gone, one of which may be this one. */
function offerMoved($: EngineInterface, works: readonly Work[]): Section {
  return {
    name: 'works whose folder is gone',
    lines: async (scope) => {
      const moved = await findMoved($, scope, works)
      if (moved.length === 0) return []
      return [movedFolderTexts.offer, ...moved.map((work) => movedFolderTexts.moved(work, lastDayOf(work)))]
    },
  }
}

/** Brings a work whose folder is gone, and every other one of that folder, to this one, and goes on with it. */
async function takeMoved($: EngineInterface, call: Call, work: Work, all: Gathered<Work>): Promise<Outcome> {
  // Asked before anything is written. A yes is kept, so nobody is asked twice.
  const settled = await settleFolder($, call, { kind: 'named', work: work.name })
  if (settled.kind !== 'free') return endUnsettled(settled)
  const brought = await step(movedFolderSteps.bring, () => bringHere($, call, work, all))
  if (brought.kind === 'stops') {
    return { kind: 'failed', text: ran([brought.text, movedFolderTexts.cutShort(work.name)]).text }
  }
  // Its record names that folder now. In this one the work waits, and `begin` takes it as any other.
  return brought.folder === call.place.workspace
    ? runBegin($, call)
    : { kind: 'failed', text: workTexts.elsewhere(work.name, brought.folder) }
}

/** Deletes what ended sessions left, and gives the sentences on it. */
function sweepUp($: EngineInterface, call: Call): Promise<readonly string[]> {
  return follow($, call, workSteps.sweep, () => sweep($, call, true))
}

/**
 * Runs what follows beside the answer, and gives its sentences. Where it breaks, the sentence on the fault stands in their
 * place, since the folder is taken and the rest of the answer holds.
 */
async function follow(
  $: EngineInterface,
  call: Call,
  name: string,
  run: () => Promise<readonly string[]>,
): Promise<readonly string[]> {
  try {
    return await step(name, run)
  } catch (error) {
    if (call.signal.aborted) throw error
    return [await tellFault($, call, error, call, 'begin')]
  }
}

/** `others` are the works to name beside this one, where nobody chose it by its name. */
async function goOn(
  $: EngineInterface,
  call: Call,
  name: string,
  { here, all, ended, isUntyped }: Findings,
  others: readonly string[] = [],
): Promise<Outcome> {
  const folder = workFolder(call.place.roots, name)
  // Looked at first, so that nobody is asked about a folder that is not taken then.
  const plan = await readJson($, planFile(folder), asPlan)
  if (plan.kind === 'unreadable' && plan.file.cause === 'slow') return endUnreadable(plan.file)
  const known = here.items.find((work) => work.name === name)
  const isFull = hasEndedHere(all.items, call.place.conversation)
  if (known !== undefined && findOpenSession(known) === null && isFull) {
    const { next } = await readState($, call, known)
    if (next !== null) {
      // The start is used up, as where the folder is taken: one that still counted would take it back unasked from the
      // conversation that begins the session.
      await $.state.set({ plugin: 'orchestra', key: 'typedStart' }, null)
      return { kind: 'failed', text: workTexts.beginsElsewhere(next.name) }
    }
  }
  const settled = await settleFolder($, call, { kind: 'named', work: name })
  if (settled.kind !== 'free') return endUnsettled(settled)

  const standing = await look($, call)
  const isHolder = standing.kind === 'holds' && standing.held.work === name
  const taken = endUntaken(await step(workSteps.takeFolder, () => takeFolder($, call, name, settled.note)))
  if (taken !== null) return taken
  // This conversation held no work as the person's prompt came, so nothing has ended their being away yet.
  if (call.isTyped) {
    const back = await follow($, call, workSteps.endAway, async () => [(await endAway($, call)) ?? ''])
    const said = back.filter((text) => text !== '')
    if (said.length > 0) call.notes.unshift(...(call.caller === 'person' ? [] : [awayTexts.tell]), ...said)
  }
  const branchTaken = await step(workSteps.seeToBranch, () => takeBranch($, call, workFile(folder), all.items))
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind === 'missing') return refuse(workTexts.noWork(name))
  if (work.kind === 'unreadable') return endUnreadable(work.file)
  if (work.value.end !== null) return refuse(workTexts.workEnded(name))

  const [state, files] = await Promise.all([readState($, call, work.value), findUnreadable($, call, here)])
  const byHand = await step(workSteps.readByHand, () => findByHand($, call, byHandFile(folder)))
  // The folder's file names this conversation before the log does, so a call that was cut short left the line out.
  const logged =
    isHolder && state.lastLine?.conversation === call.place.conversation
      ? null
      : await step(workSteps.writeLog, () => logLine($, call, 'wentOn', { operation: 'begin' }))
  // A typed start is the person's word to go on after a stop, and the folder taken here uses it up. So the stop is lifted
  // before the branch can end this call, since the next `begin` no longer counts as typed.
  const lifted = call.isTyped ? await liftStop($, call, folder) : null
  // Before anything is dispatched or written in the project.
  const branch = await step(workSteps.seeToBranch, () => seeToBranch($, call, work.value))
  if (branch.kind === 'stops') {
    // What waited for the lift is named here, and each agent's tree starts at the commit that is checked out.
    const after = lifted === null ? [] : [workTexts.dispatchLater, lifted.text]
    return { kind: 'failed', text: ran([branch.text, ...after]).text }
  }

  const open = findOpenSession(work.value)
  const prepared =
    open === null
      ? []
      : await follow($, call, workSteps.takeWork, async () => {
          await tookWork($, call)
          return []
        })
  // Whoever comes back reads whether the end they were told still holds, before the first agent's end would say it.
  const end =
    open === null || !call.isTyped
      ? []
      : await follow($, call, estimateSteps.nameEnd, async () => [(await endInOneLine($, call)) ?? ''].filter((text) => text !== ''))
  const view: View = {
    states: [state],
    ended,
    goesOn: true,
    isUntyped,
    byHand,
    unreadable: [...files, ...byHand.unreadable],
  }
  const takenBack = open === null ? await follow($, call, workSteps.findTakenBack, () => listTakenBack($, call, state)) : []
  const unlogged = endUnwritten(logged)
  const stand = await sayStand($, call.place, work.value).catch(() => null)
  const isBySelf = open !== null && isSimple(work.value, state.plan)
  const nextCheck = isBySelf
    ? await follow($, call, simpleSteps.nextCheck, async () => [(await sayNextCheck($, call, { folder, kind: work.value.kind, session: open })) ?? ''])
    : []
  const said = ran([
    [
      open === null
        ? workTexts.goesOnBetween(name, findNext(state, planFile(folder), isFull))
        : workTexts.goesOnInSession(name, open.name, open.way),
      ...(stand === null ? [] : [stand]),
      ...(isBySelf ? await namePages($, folder) : [workTexts.request(requestFile(folder))]),
    ].join('\n'),
    ...takenBack,
    await printSections($, call, 'begin', [
      ...parts($, view),
      ...startParts($, view),
      ...(open === null ? [browserSection($)] : []),
      ...(isSimple(work.value, state.plan) ? [levelSection($, name)] : []),
    ]),
    ...nextCheck.filter((text) => text !== ''),
    others.length === 0
      ? null
      : [
          workTexts.waitToo(name, others),
          ...others.map((other) => startViewTexts.filesOf(other, workFolder(call.place.roots, other))),
        ].join('\n'),
    byHand.fault,
    lifted?.text ?? null,
    ...end,
    ...prepared,
    branchTaken,
    ...branch.said,
    ...(await sweepUp($, call)),
    unlogged?.text ?? null,
  ])
  return unlogged === null && lifted?.kind !== 'failed' ? said : { ...said, kind: 'failed' }
}

/**
 * Asks about the work the person had taken back since the last session ended. The plan still holds it, so that the next
 * session would build it anew unasked.
 */
async function listTakenBack($: EngineInterface, call: Call, { work, plan }: WorkState): Promise<readonly string[]> {
  const ended = work.sessions.at(-1)?.end ?? null
  if (ended === null || plan === null) return []
  const items = (plan.items ?? []).filter((item) => item.landed === undefined && item.dropped === undefined && !isUnwanted(item, plan))
  if (items.length === 0) return []
  const { items: lines } = await readLines($, logFolder(workFolder(call.place.roots, work.name)), asLogLine)
  const landings = landingsIn(lines)
  const undos = undosIn(lines)
  const since = undosIn(lines.filter(({ at }) => Date.parse(at) >= Date.parse(ended)))
  const ids = since.map(({ landing }) => leadOf(landings, undos, landing)?.landed.item)
  const taken = items.filter(({ id }) => ids.includes(id))
  return taken.length === 0 ? [] : [workTexts.takenBack(taken)]
}

/** The planned session that comes next by its name, that none is planned, or `null` where the plan cannot be read. */
function findNext({ next, unreadable }: WorkState, planPath: string, isFull: boolean): string | Unplanned | null {
  if (next !== null) return next.name
  return unreadable.some(({ path }) => path === planPath) ? null : { isFull }
}

/** The record of the work that stands in the folder where it is among the files that cannot be read, or `null`. */
async function findStandingShut(
  $: EngineInterface,
  call: Call,
  unreadable: readonly Unreadable[],
): Promise<string | null> {
  const held = await readHeld($, call)
  if (held.kind !== 'found') return null
  const file = findShut(call, held.value.work, unreadable)
  return file?.path ?? null
}

function whyNotWaiting(call: Call, name: string, waiting: readonly Work[], unreadable: readonly Unreadable[]): string {
  const file = findShut(call, name, unreadable)
  return file === undefined ? workTexts.notWaiting(waiting.map((work) => work.name)) : nameFile(file)
}

/**
 * The sentence on a work of this folder that a later orchestra wrote, or `null`. Its form is not known, so the
 * field that tells its folder is read for itself.
 */
async function findNewer(
  $: EngineInterface,
  { place }: Call,
  unreadable: readonly Unreadable[],
): Promise<string | null> {
  for (const { path, reason } of unreadable.filter(({ cause }) => cause === 'newer')) {
    const found = await readText($, path)
    if (found.kind !== 'found') continue
    const { workspace } = JSON.parse(found.value.replace(/^\uFEFF/, '')) as JsonObject
    if (workspace === place.workspace) return reason
  }
  return null
}

// What was done by hand

/**
 * Reads the lines and leaves the file as it is: it is the reminder until the coordinator has entered each. The text is
 * masked as a whole, since a private key runs over several lines.
 */
async function findByHand($: EngineInterface, call: Call, path: string): Promise<ByHand> {
  const found = await readText($, path)
  const { text, isMasked, fault } = await maskWords($, call, found.kind === 'found' ? found.value : '')
  return {
    path,
    lines: readByHand(text),
    unreadable: found.kind === 'unreadable' ? [found.file] : [],
    isMasked,
    fault,
  }
}
