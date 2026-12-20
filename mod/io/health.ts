// The health block: what somebody needs to see where orchestra does not do what it should.
//
// Its parts stand side by side: one that cannot be found out says so, and the others are printed all the same.
import type { EngineInterface } from 'claude-code'
import { countFaults, releaseIn, isOlder } from '../core/health.ts'
import {
  agentsFolder,
  amendmentsFile,
  issuesFolder,
  ledgerFolder,
  logFolder,
  planFile,
  policiesFolder,
  reportFile,
  reportsFolder,
  waitingFolder,
  workFolder,
  writtenFolder,
} from '../core/paths.ts'
import {
  asAmendment,
  asHelper,
  asIssue,
  asIssueDraft,
  asLedgerLine,
  asPlan,
  asPolicy,
  asReport,
  asWaitingEntry,
  asWrittenThing,
  type Issue,
  type IssueDraft,
  type Report,
  type Work,
} from '../core/records.ts'
import type { Form, Gathered, Scope, Section, Unreadable } from '../core/types.ts'
import { refusedTools } from '../events/session.ts'
import { faultTexts } from '../text/faults.ts'
import { reportTexts } from '../text/report.ts'
import { statusTexts } from '../text/status.ts'
import { storeTexts } from '../text/store.ts'
import { readSettings, type Settings } from './config.ts'
import { readVersions } from './fault.ts'
import { readHeld } from './holder.ts'
import { readEntries, readJson, readLines } from './store.ts'
import { findWorks } from './works.ts'

/** `status` hands over the works and the settings, which it reads for its other sections too. */
export function health($: EngineInterface, works?: Promise<Gathered<Work>>, settings?: Promise<Settings>): Section {
  return { name: 'health', lines: (scope) => describeHealth($, scope, works, settings) }
}

async function describeHealth(
  $: EngineInterface,
  scope: Scope,
  works?: Promise<Gathered<Work>>,
  settings?: Promise<Settings>,
): Promise<readonly string[]> {
  const { data, cache, passedOver } = scope.place.roots
  const folders = [
    ...statusTexts.folders(data, cache),
    ...passedOver.map((variable) => `- ${storeTexts.passedOver(variable)}`),
  ]
  const tools = refusedTools().map(({ operation, reason }) => statusTexts.toolRefused(operation, reason))
  const [versions, refusals, faults, files, values, own] = await Promise.all([
    partOf(statusTexts.partVersions, () => describeVersions($)),
    partOf(statusTexts.partRefusals, () => describeRefusals($)),
    partOf(statusTexts.partFaults, () => describeFaults($, scope)),
    partOf(statusTexts.partFiles, async () => (await findUnreadable($, scope, works)).map(statusTexts.fileUnreadable)),
    partOf(statusTexts.partValues, () => describePassedOver(settings ?? readSettings($, scope))),
    partOf(statusTexts.partSettings, () => describeSettings($)),
  ])
  return [statusTexts.health, ...versions, ...folders, ...tools, ...refusals, ...faults, ...files, ...values, ...own]
}

async function partOf(name: string, find: () => Promise<readonly string[]>): Promise<readonly string[]> {
  try {
    return await find()
  } catch (error) {
    return [statusTexts.notFound(name, messageOf(error))]
  }
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

async function describeVersions($: EngineInterface): Promise<readonly string[]> {
  const { plugin, claudeCode, system } = await readVersions($)
  const lines = [statusTexts.versions(plugin, claudeCode, system)]
  const manifest = JSON.parse(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`)) as {
    engines?: Readonly<Record<string, string>>
  }
  const floor = releaseIn(manifest.engines?.['claude-code'] ?? '')
  if (floor !== null && isOlder(claudeCode, floor)) lines.push(statusTexts.tooOld(claudeCode, floor))
  return lines
}

async function describeRefusals($: EngineInterface): Promise<readonly string[]> {
  const { value: calls = [] } = await $.state.get({ plugin: 'orchestra', key: 'refusedCalls' })
  return calls.map((call) => `- ${faultTexts.refused(call)}`)
}

async function describeFaults($: EngineInterface, { place }: Scope): Promise<readonly string[]> {
  const { items } = await readEntries($, issuesFolder(place.roots), asAnyIssue)
  const faults = countFaults(items.flatMap(({ value }) => ('signature' in value ? [value] : [])))
  return faults === null ? [] : [statusTexts.faults(faults)]
}

/** What in the two files of settings does not count, a file that does not parse among it. */
async function describePassedOver(settings: Promise<Settings>): Promise<readonly string[]> {
  const { refused, ignored } = await settings
  return [...refused, ...ignored].map(({ text }) => `- ${text}`)
}

/** Claude Code's own settings that change how orchestra works. Of the variables only this one's value is shown. */
async function describeSettings($: EngineInterface): Promise<readonly string[]> {
  const { value: mode } = await $.state.get({ plugin: 'engine', key: 'mode' })
  const sandbox = await $.settings.read({ key: 'sandbox' })
  const isSandboxed =
    typeof sandbox === 'object' && sandbox !== null && 'enabled' in sandbox && sandbox.enabled === true
  const window = await $.env.get('CLAUDE_CODE_AUTO_COMPACT_WINDOW')
  return [
    ...(mode === undefined ? [] : [statusTexts.mode(mode)]),
    ...(isSandboxed ? [statusTexts.sandbox] : []),
    ...(window === undefined || window === '' ? [] : [statusTexts.window(window)]),
  ]
}

// The files

/** `issues/` holds entries of two forms, and only a fault has a signature. */
const asAnyIssue: Form<Issue | IssueDraft> = (value) =>
  typeof value === 'object' && value !== null && 'signature' in value ? asIssue(value) : asIssueDraft(value)
/** For the log, where only a line that is no valid JSON is named: to check the form of each took seconds in a year's log. */
const asIs: Form<unknown> = (value) => ({ kind: 'fits', value })

/**
 * Reads every file of orchestra's that concerns this folder, and gives those that cannot be read. `status` and `begin` both
 * name these. Whoever has looked for the works already hands them over, since that look reads every work there is.
 */
export async function findUnreadable(
  $: EngineInterface,
  scope: Scope,
  found?: Gathered<Work> | Promise<Gathered<Work>>,
): Promise<readonly Unreadable[]> {
  const { roots } = scope.place
  const held = await readHeld($, scope)
  const standing = held.kind === 'found' ? held.value.work : null
  const works = found ? Promise.resolve(found) : findWorks($, scope)
  const gathered: readonly Gathered<unknown>[] = await Promise.all([
    works,
    works.then(({ items }) => readWaiting($, scope, items, standing)),
    readEntries($, policiesFolder(roots), asPolicy),
    readEntries($, writtenFolder(roots), asWrittenThing),
    readEntries($, waitingFolder(scope.place), asWaitingEntry),
    readEntries($, issuesFolder(roots), asAnyIssue),
    ...(standing === null ? [] : readWorkFiles($, workFolder(roots, standing))),
  ])
  return [...(held.kind === 'unreadable' ? [held.file] : []), ...gathered.flatMap(({ unreadable }) => unreadable)]
}

/** The files of the works that wait in this folder, beside the one at hand. */
async function readWaiting(
  $: EngineInterface,
  { place }: Scope,
  works: readonly Work[],
  standing: string | null,
): Promise<Gathered<unknown>> {
  const waiting = works.filter(({ name, workspace }) => workspace === place.workspace && name !== standing)
  const files = await Promise.all(waiting.flatMap(({ name }) => readWorkFiles($, workFolder(place.roots, name))))
  return { items: [], unreadable: files.flatMap(({ unreadable }) => unreadable) }
}

/** The files of a work but `work.json`, which is read among the works, and the rulings, among the settings. */
function readWorkFiles($: EngineInterface, folder: string): readonly Promise<Gathered<unknown>>[] {
  return [
    readJson($, planFile(folder), asPlan).then((plan) => ({
      items: [],
      unreadable: plan.kind === 'unreadable' ? [plan.file] : [],
    })),
    readEntries($, agentsFolder(folder), asHelper),
    // The page beside each report is no `.json` file, so it stays out.
    readEntries($, reportsFolder(folder), asReport).then(({ items, unreadable }) => ({
      items: [],
      unreadable: [...unreadable, ...items.flatMap(({ id, value }) => findMisnamed(folder, id, value))],
    })),
    readLines($, amendmentsFile(folder), asAmendment),
    readLines($, ledgerFolder(folder), asLedgerLine),
    readLines($, logFolder(folder), asIs),
  ]
}

/** A report whose file is not named for its agent and its round, by which every reader finds it. */
function findMisnamed(folder: string, id: string, { name, round }: Report): readonly Unreadable[] {
  const path = `${reportsFolder(folder)}/${id}.json`
  const right = reportFile(folder, name, round)
  const reason = reportTexts.misnamed(right.slice(right.lastIndexOf('/') + 1))
  return path === right ? [] : [{ path, line: null, cause: 'broken', reason }]
}
