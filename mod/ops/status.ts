import type { EngineInterface } from 'claude-code'
import { configSchema } from '../core/config.ts'
import { findOpenSession } from '../core/holder.ts'
import { heldFile, ledgerFolder, policiesFolder, waitingFolder, workFile, workFolder } from '../core/paths.ts'
import { asLedgerLine, asPolicy, asWaitingEntry, asWork, openEntries, type Work } from '../core/records.ts'
import type { Call, Operation, Outcome, Scope, Section } from '../core/types.ts'
import { entryNames, readSettings } from '../io/config.ts'
import { health } from '../io/health.ts'
import { readHeld } from '../io/holder.ts'
import { readEntries, readJson, readLines } from '../io/store.ts'
import { describeWork, readState } from '../io/work.ts'
import { findWorks } from '../io/works.ts'
import { configFileTexts } from '../text/config-file.ts'
import { statusTexts } from '../text/status.ts'
import { printSections } from './sections.ts'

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
  return { kind: 'ran', text: await printSections($, call, 'status', sections($)) }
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
  const lines = [
    ...states.map((state) => `- ${describeWork(state, scope)}`),
    ...openEntries(ledger?.items ?? []).map(statusTexts.entry),
    ...left.items.map(({ value }) => statusTexts.leftEntry(value)),
  ]
  return lines.length === 0 ? [] : [statusTexts.waitsHeading, ...lines]
}

const dayLong = 24 * 60 * 60 * 1000

/** The open sessions of this folder in which nothing was written for longer than working files are kept. */
async function describeNeverEnded($: EngineInterface, scope: Scope): Promise<readonly string[]> {
  const { inForce } = await readSettings($, scope)
  // With 0 the files go at a session's end, which says nothing of one that is still being worked on.
  const keptDays = Math.max(Number(inForce.keepWorkingFilesDays.value), 1)
  const oldFrom = (await $.clock.now()) - keptDays * dayLong
  const lines: string[] = []
  for (const work of await findWaiting($, scope)) {
    const session = findOpenSession(work)
    if (session === null) continue
    const lastAt = (await readState($, scope, work)).lastLine?.at ?? session.start
    if (Date.parse(lastAt) < oldFrom) lines.push(statusTexts.neverEnded(session.name, lastAt))
  }
  return lines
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
