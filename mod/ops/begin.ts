// Finds what waits in the folder and goes on with it. Nothing read before the folder was taken is used after it.
import type { EngineInterface } from 'claude-code'
import { isFromPerson } from '../core/holder.ts'
import { requestFile, rulingsFile, workFolder } from '../core/paths.ts'
import type { Work } from '../core/records.ts'
import { levelOf } from '../core/check.ts'
import type { Call, Gathered, JsonObject, Operation, Outcome, Section, Unreadable } from '../core/types.ts'
import { endAway } from '../io/away.ts'
import { stagesOf } from '../core/stages.ts'
import { readSettings } from '../io/config.ts'
import { findUnreadable } from '../io/health.ts'
import { look, readHeld, settleFolder, takeFolder } from '../io/holder.ts'
import { logLine } from '../io/log.ts'
import { seeToBranch, takeBranch } from '../io/own-changes.ts'
import { readText } from '../io/store.ts'
import { sweep } from '../io/sweep.ts'
import { noteWeek } from '../io/week-log.ts'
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
} from '../io/work.ts'
import { findLost, readRecord } from '../io/work-record.ts'
import { findBothWorks, findShut } from '../io/works.ts'
import { awayTexts } from '../text/away.ts'
import { startViewTexts } from '../text/start-view.ts'
import { checkSteps } from '../text/check.ts'
import { statusTexts } from '../text/status.ts'
import { workSteps, workTexts } from '../text/work.ts'
import { sayNextCheck, sayStand } from './end-check.ts'
import { pastSection } from './likely-end.ts'
import { endBeside, findAtWork } from './estimate.ts'
import { progressOf } from './progress.ts'
import { browserSection } from './render.ts'
import { attempt, printSections, sayOrFault } from './sections.ts'
import { parts, startParts, type View } from './start-parts.ts'
import { liftStop } from './stop.ts'

export function begin($: EngineInterface): Operation {
  return {
    name: 'begin',
    summary: 'Finds the work that waits in this folder and goes on with it',
    input: {
      type: 'object',
      properties: {
        work: { type: 'string', description: 'The work to go on with, where several wait.' },
        new: { type: 'boolean', description: 'True for a new work.' },
      },
      additionalProperties: false,
    },
    findMisfit: ({ work, new: isNew }) => (work !== undefined && isNew === true ? workTexts.oneOrNew : null),
    callers: ['coordinator'],
    changes: 'outside the work',
    handler: (call) => runBegin($, call),
  }
}

/** What a call of `begin` found before it took anything. */
interface Findings {
  /** The works that wait in this folder. */
  readonly here: Gathered<Work>
  readonly isUntyped: boolean
}

async function runBegin($: EngineInterface, call: Call): Promise<Outcome> {
  const { work: name, new: isNew = false } = call.input as JsonObject & {
    readonly work?: string
    readonly new?: boolean
  }

  const both = await step(workSteps.findWorks, () => findBothWorks($, call))
  const { items: waiting, unreadable } = both.here
  // Whether a work waits behind that file is not known, and a second wait would pass the time a call has. Where the data
  // root cannot be listed nothing is known of any work.
  const shut = unreadable.find(({ path, cause }) => cause === 'slow' || path === call.place.roots.data)
  if (shut !== undefined) return endUnreadable(shut)

  const standing = await look($, call)
  const { value: origin = null } = await $.state.get({ plugin: 'orchestra', key: 'startOrigin' })
  const isUntyped = call.caller === 'coordinator' && !call.isTyped && origin !== null && !isFromPerson(origin)
  const stages = await step(workSteps.findStages, () => nameStages($, call, both.all.items, waiting.length === 0))
  const found: Findings = { here: both.here, isUntyped }

  /** The answer where no work is gone on with. `first` stand before the other sections. */
  const show = async (before: readonly (string | null)[], first: readonly Section[] = []): Promise<ReturnType<typeof ran>> => {
    // Side by side, so that a file that does not come back costs the wait of one.
    const [states, files] = await Promise.all([
      Promise.all(waiting.map((work) => readState($, call, work))),
      findUnreadable($, call, { works: both.here }),
    ])
    const view: View = { states, goesOn: false, isUntyped, unreadable: files }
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
    return refuse(whyNotWaiting(call, name, waiting, unreadable))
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
  const sayNone = async (): Promise<string> => {
    const lost = await step(workSteps.findWorks, () => findLost($, call, both.all.items))
    return lost.map((work) => workTexts.folderGone(work.name, work.workspace)).join('\n') || workTexts.noneWaits
  }
  const swept = await sweepUp($, call)
  const shown = await show(
    [
      standingShut !== null
        ? statusTexts.workNotKnown(standingShut)
        : first === undefined
          ? stages.length === 0 ? await sayNone() : null
          : workTexts.severalWait,
    ],
    standingShut === null && first === undefined ? [browserSection($), levelSection($), pastSection($)] : [],
  )
  return { ...ran([shown.text, ...swept]), kind: standingShut === null ? 'ran' : 'failed' }
}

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

/** Where the person's words on a work stand, in sentences. */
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

/** Deletes what ended sessions left, and gives the sentences on it. The folder is taken, and the rest of the answer holds. */
async function sweepUp($: EngineInterface, call: Call): Promise<readonly string[]> {
  const swept = await attempt($, call, 'begin', workSteps.sweep, () => sweep($, call, true))
  return swept.isDone ? swept.value : [swept.fault]
}

/** `others` are the works to name beside this one, where nobody chose it by its name. */
async function goOn(
  $: EngineInterface,
  call: Call,
  name: string,
  { here, isUntyped }: Findings,
  others: readonly string[] = [],
): Promise<Outcome> {
  const folder = workFolder(call.place.roots, name)
  const settled = await settleFolder($, call, { kind: 'named', work: name })
  if (settled.kind !== 'free') return endUnsettled(settled)

  const standing = await look($, call)
  const isHolder = standing.kind === 'holds' && standing.held.work === name
  const taken = endUntaken(await step(workSteps.takeFolder, () => takeFolder($, call, name, settled.note)))
  if (taken !== null) return taken
  // This conversation held no work as the person's prompt came, so nothing has ended their being away yet.
  if (call.isTyped) {
    const back = await sayOrFault($, call, 'begin', workSteps.endAway, () => endAway($, call))
    if (back !== null) call.notes.unshift(...(call.caller === 'person' ? [] : [awayTexts.tell]), back)
  }
  await step(workSteps.seeToBranch, () => takeBranch($, call))
  const found = await readRecord($, call, name)
  if (found.kind === 'unreadable') return endUnreadable(found.file)
  if (found.kind !== 'found') return refuse(workTexts.noWork(name))
  const { work, session: open } = found
  if (open === null) return refuse(workTexts.workEnded(name))

  const [state, files] = await Promise.all([readState($, call, work), findUnreadable($, call, { works: here })])
  // The folder's file names this conversation before the log does, so a call that was cut short left the line out.
  const logged =
    isHolder && state.lastLine?.conversation === call.place.conversation
      ? null
      : await step(workSteps.writeLog, () => logLine($, call, 'wentOn', { operation: 'begin' }))
  // A typed start is the person's word to go on after a stop, and the folder taken here uses it up. So the stop is lifted
  // before the branch can end this call, since the next `begin` no longer counts as typed.
  const lifted = call.isTyped ? await liftStop($, call, folder) : null
  // Before anything is dispatched or written in the project.
  const branch = await step(workSteps.seeToBranch, () => seeToBranch($, call, work))
  if (branch.kind === 'stops') {
    // What waited for the lift is named here, and each agent's tree starts at the commit that is checked out.
    const after = lifted === null ? [] : [workTexts.dispatchLater, lifted.text]
    return { kind: 'failed', text: ran([branch.text, ...after]).text }
  }

  const taking = await attempt($, call, 'begin', workSteps.takeWork, () => noteWeek($, call, 'start'))
  const progress = progressOf($, call.place.workspace, { folder, session: open })
  const end = call.isTyped ? await endBeside($, call, 'begin', findAtWork($, call)) : null
  const view: View = {
    states: [state],
    goesOn: true,
    isUntyped,
    unreadable: files,
  }
  const unlogged = endUnwritten(logged)
  const stand = await sayStand($, progress).catch(() => null)
  const nextCheck = await sayOrFault($, call, 'begin', checkSteps.nextCheck, () => sayNextCheck($, call, progress, work.kind))
  const said = ran([
    [
      workTexts.goesOnInSession(name, open.name, open.way),
      ...(stand === null ? [] : [stand]),
      ...(await namePages($, folder)),
    ].join('\n'),
    await printSections($, call, 'begin', [
      ...parts($, view),
      ...startParts($, view),
      levelSection($, name),
    ]),
    nextCheck,
    others.length === 0
      ? null
      : [
          workTexts.waitToo(name, others),
          ...others.map((other) => startViewTexts.filesOf(other, workFolder(call.place.roots, other))),
        ].join('\n'),
    lifted?.text ?? null,
    end,
    taking.fault,
    ...branch.said,
    ...(await sweepUp($, call)),
    unlogged?.text ?? null,
  ])
  return unlogged === null && lifted?.kind !== 'failed' ? said : { ...said, kind: 'failed' }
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
