// The health block: what somebody needs to see where orchestra does not do what it should.
//
// Its parts stand side by side: one that cannot be found out says so, and the others are printed all the same.
import type { EngineInterface } from 'claude-code'
import { messageOf } from '../core/fault.ts'
import { countFaults, releaseIn, isOlder } from '../core/health.ts'
import { issuesFolder, logFolder, policiesFolder, workFolder, writtenFolder } from '../core/paths.ts'
import { asIssue, asPolicy, asWaitingEntry, asWrittenThing, type Work } from '../core/records.ts'
import type { Form, Gathered, Scope, Unreadable } from '../core/types.ts'
import { faultTexts } from '../text/faults.ts'
import { statusTexts } from '../text/status.ts'
import { readSettings, type Settings } from './config.ts'
import { readVersions } from './fault.ts'
import { readHeld } from './holder.ts'
import { readManifest } from './manifest.ts'
import { refusedTools } from './refused-tools.ts'
import { isSandboxed } from './sandbox.ts'
import { readEntries, readLines } from './store.ts'
import { waitingPlace } from './waiting.ts'
import { type WorkFiles, workFiles } from './work-files.ts'
import { findWorks } from './works.ts'

/** What somebody read for the same answer, so that it is not read again. */
interface Known {
  readonly works?: Gathered<Work> | Promise<Gathered<Work>>
  readonly settings?: Promise<Settings>
  /** What lies in the folder of the work at hand. */
  readonly files?: Promise<WorkFiles | null>
}

/** A line of the health block by what it tells: what runs and where, what is only set, a fault of orchestra's own, or something that it cannot use. */
export interface HealthLine {
  readonly kind: 'version' | 'folder' | 'setting' | 'fault' | 'unusable'
  readonly line: string
}

export const healthBlock = (lines: readonly HealthLine[]): readonly string[] =>
  lines.length === 0 ? [] : [statusTexts.health, ...lines.map(({ line }) => line)]

export async function readHealth($: EngineInterface, scope: Scope, known: Known = {}): Promise<readonly HealthLine[]> {
  const { data, cache } = scope.place.roots
  const folders = statusTexts.folders(data, cache).map(of('folder'))
  const tools = refusedTools().map(({ operation, reason }) => of('unusable')(statusTexts.toolRefused(operation, reason)))
  const [versions, refusals, faults, files, values, own] = await Promise.all([
    partOf(statusTexts.partVersions, () => describeVersions($)),
    partOf(statusTexts.partRefusals, () => describeRefusals($)),
    partOf(statusTexts.partFaults, () => describeFaults($, scope)),
    partOf(statusTexts.partFiles, async () => (await findUnreadable($, scope, known)).map(statusTexts.fileUnreadable).map(of('unusable'))),
    partOf(statusTexts.partValues, () => describePassedOver(known.settings ?? readSettings($, scope))),
    partOf(statusTexts.partSettings, () => describeSettings($)),
  ])
  return [...versions, ...folders, ...tools, ...refusals, ...faults, ...files, ...values, ...own]
}

const of =
  (kind: HealthLine['kind']) =>
  (line: string): HealthLine => ({ kind, line })

async function partOf(name: string, find: () => Promise<readonly HealthLine[]>): Promise<readonly HealthLine[]> {
  try {
    return await find()
  } catch (error) {
    return [of('unusable')(statusTexts.notFound(name, messageOf(error)))]
  }
}

async function describeVersions($: EngineInterface): Promise<readonly HealthLine[]> {
  const { plugin, claudeCode, system } = await readVersions($)
  const lines = [of('version')(statusTexts.versions(plugin, claudeCode, system))]
  const { engines } = await readManifest($)
  const floor = releaseIn(engines?.['claude-code'] ?? '')
  if (floor !== null && isOlder(claudeCode, floor)) lines.push(of('unusable')(statusTexts.tooOld(claudeCode, floor)))
  return lines
}

async function describeRefusals($: EngineInterface): Promise<readonly HealthLine[]> {
  const { value: calls = [] } = await $.state.get({ plugin: 'orchestra', key: 'refusedCalls' })
  return calls.map((call) => of('unusable')(`- ${faultTexts.refused(call)}`))
}

async function describeFaults($: EngineInterface, { place }: Scope): Promise<readonly HealthLine[]> {
  const { items } = await readEntries($, issuesFolder(place.roots), asIssue)
  const faults = countFaults(items.map(({ value }) => value))
  return faults === null ? [] : [of('fault')(statusTexts.faults(faults))]
}

/** What in the two files of settings does not count, a file that does not parse among it. */
async function describePassedOver(settings: Promise<Settings>): Promise<readonly HealthLine[]> {
  const { refused, ignored } = await settings
  return [...refused, ...ignored].map(({ text }) => of('unusable')(`- ${text}`))
}

/** Claude Code's own settings that change how orchestra works. Of the variables only this one's value is shown. */
async function describeSettings($: EngineInterface): Promise<readonly HealthLine[]> {
  const { value: mode } = await $.state.get({ plugin: 'engine', key: 'mode' })
  const isOn = await isSandboxed($)
  const window = await $.env.get('CLAUDE_CODE_AUTO_COMPACT_WINDOW')
  return [
    ...(mode === undefined ? [] : [statusTexts.mode(mode)]),
    ...(isOn ? [statusTexts.sandbox] : []),
    ...(window === undefined || window === '' ? [] : [statusTexts.window(window)]),
  ].map(of('setting'))
}

// The files

/** For the log, where only a line that is no valid JSON is named: to check the form of each took seconds in a year's log. */
const asIs: Form<unknown> = (value) => ({ kind: 'fits', value })

/**
 * Reads every file of orchestra's that concerns this folder, and gives those that cannot be read. `status` and `begin` both
 * name these.
 */
export async function findUnreadable($: EngineInterface, scope: Scope, known: Known = {}): Promise<readonly Unreadable[]> {
  const { roots } = scope.place
  const held = await readHeld($, scope)
  const standing = held.kind === 'found' ? held.value.work : null
  const works = Promise.resolve(known.works ?? findWorks($, scope))
  const files = standing === null ? null : ((await known.files) ?? workFiles($, workFolder(roots, standing)))
  const gathered: readonly Gathered<unknown>[] = await Promise.all([
    works,
    works.then(({ items }) => readWaiting($, scope, items, standing)),
    readEntries($, policiesFolder(roots), asPolicy),
    readEntries($, writtenFolder(roots), asWrittenThing),
    readWaitingList($, scope),
    readEntries($, issuesFolder(roots), asIssue),
    ...(files === null ? [] : readWorkFiles($, files)),
  ])
  return [...(held.kind === 'unreadable' ? [held.file] : []), ...gathered.flatMap(({ unreadable }) => unreadable)]
}

/**
 * What ended works left for this project. Where git cannot say which project it is, none is read, and nobody has to hear
 * of it here: `begin` shows git's words, and so does `status` in the place of the list.
 */
async function readWaitingList($: EngineInterface, { place }: Scope): Promise<Gathered<unknown>> {
  const folder = await waitingPlace($, place).catch(() => null)
  return folder === null ? { items: [], unreadable: [] } : readEntries($, folder, asWaitingEntry)
}

/** The files of the works that wait in this folder, beside the one at hand. */
async function readWaiting(
  $: EngineInterface,
  { place }: Scope,
  works: readonly Work[],
  standing: string | null,
): Promise<Gathered<unknown>> {
  const waiting = works.filter(({ name, workspace }) => workspace === place.workspace && name !== standing)
  const files = await Promise.all(waiting.flatMap(({ name }) => readWorkFiles($, workFiles($, workFolder(place.roots, name)))))
  return { items: [], unreadable: files.flatMap(({ unreadable }) => unreadable) }
}

/** The files of a work but `work.json`, which is read among the works, and the rulings, among the settings. */
function readWorkFiles($: EngineInterface, { folder, agents, reports, asked, ledger }: WorkFiles): readonly Promise<Gathered<unknown>>[] {
  // The page beside each report is no `.json` file, so it stays out.
  return [agents(), reports(), asked(), ledger(), readLines($, logFolder(folder), asIs)]
}
