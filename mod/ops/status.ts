import type { EngineInterface } from 'claude-code'
import { configSchema } from '../core/config.ts'
import { findOpenSession } from '../core/holder.ts'
import {
  heldFile,
  ledgerFolder,
  logFolder,
  policiesFolder,
  waitingFolder,
  workFile,
  workFolder,
} from '../core/paths.ts'
import { asLedgerLine, asPolicy, asWaitingEntry, asWork, openEntries, type Work } from '../core/records.ts'
import type { Answer, Call, Operation, Outcome, Scope, Section } from '../core/types.ts'
import { entryNames, readRefused, readSettings } from '../io/config.ts'
import { recordFault } from '../io/fault.ts'
import { health } from '../io/health.ts'
import { readHeld } from '../io/holder.ts'
import { readEntries, readJson, readLines } from '../io/store.ts'
import { describeWork, readState } from '../io/work.ts'
import { findWorks } from '../io/works.ts'
import { configFileTexts } from '../text/config-file.ts'
import { statusTexts } from '../text/status.ts'
import { workTexts } from '../text/work.ts'
import { placeOf, printSections } from './sections.ts'

export function status($: EngineInterface): Operation {
  return {
    name: 'status',
    summary: 'Prints where the work stands',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'nothing',
    handler: (call) => runStatus($, call),
    byHand: ['Read the state files that docs/state.md names: work.json, plan.json, held/ and log/.'],
  }
}

/** What `status` prints, in this order. A later session adds its section in a file of its own and its line here. */
function sections($: EngineInterface): readonly Section[] {
  return [
    { name: 'work', lines: (scope) => describeHere($, scope) },
    { name: 'waiting', lines: (scope) => describeWaiting($, scope) },
    { name: 'never ended', lines: (scope) => describeNeverEnded($, scope) },
    { name: 'standing answers', lines: (scope) => describePolicies($, scope) },
    { name: 'settings', lines: (scope) => describeSettings($, scope) },
    health($),
  ]
}

async function runStatus($: EngineInterface, call: Call): Promise<Outcome> {
  // Side by side, so that a file that does not come back costs the wait of one and not one for each section.
  const found = sections($).map(({ name, lines }) => {
    const reading = lines(call)
    // Where it throws, the runner of the sections says so once their turn has come.
    reading.catch(() => undefined)
    return { name, lines: () => reading }
  })
  return { kind: 'ran', text: await printSections($, call, 'status', found) }
}

// Each section reads for itself, so that a file that cannot be read costs the others nothing. The health block names it.

async function describeHere($: EngineInterface, scope: Scope): Promise<readonly string[]> {
  const held = await readHeld($, scope)
  if (held.kind === 'missing') return [statusTexts.noWork]
  if (held.kind === 'unreadable') return [statusTexts.workNotKnown(heldFile(scope.place))]
  const { work: name, title, conversation } = held.value
  const path = workFile(workFolder(scope.place.roots, name))
  const work = await readJson($, path, asWork)
  if (work.kind === 'unreadable') return [statusTexts.workNotKnown(path)]
  // A finished work stands in no folder any more.
  if (work.kind === 'missing' || work.value.end !== null) return [statusTexts.noWork]
  if (work.value.workspace !== scope.place.workspace) return [workTexts.elsewhere(name, work.value.workspace)]
  return [
    statusTexts.workHeading,
    `- ${describeWork(await readState($, scope, work.value), scope)}`,
    statusTexts.worksHere(title, conversation === scope.place.conversation),
    ...(findOpenSession(work.value)?.unchecked === true ? [statusTexts.holdsUnchecked] : []),
  ]
}

/** The unfinished works that name this folder, without those that were copied away from it. */
async function findWaiting($: EngineInterface, scope: Scope): Promise<readonly Work[]> {
  const { items } = await findWorks($, scope)
  return items.filter(({ workspace }) => workspace === scope.place.workspace)
}

/** The other works of this folder, what the work at hand left open, and what an ended one left. */
async function describeWaiting($: EngineInterface, scope: Scope): Promise<readonly string[]> {
  const held = await readHeld($, scope)
  const standing = held.kind === 'found' ? held.value.work : null
  const [waiting, ledger, left] = await Promise.all([
    findWaiting($, scope),
    standing === null ? null : readLines($, ledgerFolder(workFolder(scope.place.roots, standing)), asLedgerLine),
    readEntries($, waitingFolder(scope.place), asWaitingEntry),
  ])
  const others = waiting.filter(({ name }) => name !== standing)
  const states = await Promise.all(others.map((work) => readState($, scope, work)))
  // What an ended work left open has its own file in `waiting/`, and its ledger is written no more.
  const isGoingOn = others.length < waiting.length
  const lines = [
    ...states.map((state) => `- ${describeWork(state, scope)}`),
    ...(isGoingOn ? openEntries(ledger?.items ?? []) : []).map(statusTexts.entry),
    ...left.items.map(({ value }) => statusTexts.leftEntry(value)),
  ]
  return lines.length === 0 ? [] : [statusTexts.waitsHeading, ...lines]
}

const dayLong = 24 * 60 * 60 * 1000

/** The open sessions of this folder in which nothing was written for longer than working files are kept. */
async function describeNeverEnded($: EngineInterface, scope: Scope): Promise<readonly string[]> {
  const [{ inForce }, works] = await Promise.all([readSettings($, scope), findWaiting($, scope)])
  // With 0 the files go at a session's end, which says nothing of one that is still being worked on.
  const keptDays = Math.max(Number(inForce.keepWorkingFilesDays.value), 1)
  const oldFrom = (await $.clock.now()) - keptDays * dayLong
  const describe = async (work: Work): Promise<readonly string[]> => {
    const session = findOpenSession(work)
    if (session === null) return []
    const { lastLine, unreadable } = await readState($, scope, work)
    const log = logFolder(workFolder(scope.place.roots, work.name))
    // What cannot be read there is newer than the last line that can, so when somebody last wrote is not known.
    if (unreadable.some(({ path }) => path === log || path.startsWith(`${log}/`))) return []
    if (Date.parse(lastLine?.at ?? session.start) >= oldFrom) return []
    return [
      lastLine === null
        ? statusTexts.neverLogged(session.name, session.start)
        : statusTexts.neverEnded(session.name, lastLine.at),
    ]
  }
  return (await Promise.all(works.map(describe))).flat()
}

async function describePolicies($: EngineInterface, { place }: Scope): Promise<readonly string[]> {
  const { items } = await readEntries($, policiesFolder(place.roots), asPolicy)
  return items.length === 0 ? [] : [statusTexts.policiesHeading, ...items.map(({ value }) => statusTexts.policy(value))]
}

async function describeSettings($: EngineInterface, scope: Scope): Promise<readonly string[]> {
  const { inForce } = await readSettings($, scope)
  const lines = entryNames.flatMap((name) => {
    const setting = inForce[name]
    if (name === 'spendStopUsd' && setting.value === 0) {
      return [configFileTexts.line(name, { ...setting, value: statusTexts.noStop })]
    }
    const isDefault = JSON.stringify(setting.value) === JSON.stringify(configSchema.properties[name].default)
    return name !== 'spendStopUsd' && (setting.source === 'default' || isDefault)
      ? []
      : [configFileTexts.line(name, setting)]
  })
  return [statusTexts.settingsHeading, ...lines.map((line) => `- ${line}`)]
}

/**
 * What somebody set in a file and orchestra could not take, beside the answer of an operation. Each sentence is said once
 * in a conversation, and one the answer holds itself, as that of `config` does, counts as said. One whose cause was
 * mended is forgotten, so that it is said again where the same value comes back.
 *
 * An agent is not told, since the person does not read its answers. An answer that did not go through leaves the look to
 * the next one: its reason may be a file that does not open, for which this would wait once more. So does one that holds
 * the health block, which names the settings itself.
 */
export async function tellRefusedSettings(
  $: EngineInterface,
  call: Call,
  operation: string,
  { text: said, exitCode }: Answer,
): Promise<readonly string[]> {
  if (call.caller === 'agent' || exitCode !== 0 || said.includes(statusTexts.health)) return []
  try {
    const { value: told = [] } = await $.state.get({ plugin: 'orchestra', key: 'toldSettings' })
    const refused = (await readRefused($, call)).map(({ text }) => text)
    if (refused.join('\n') !== told.join('\n')) {
      await $.state.set({ plugin: 'orchestra', key: 'toldSettings' }, refused)
    }
    return refused.filter((text) => !told.includes(text) && !said.includes(text))
  } catch (error) {
    // The operation has run by now, and its answer stands.
    return [(await recordFault($, call, error, placeOf(call, operation))).text]
  }
}
