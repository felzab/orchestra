// The settings in force, and a change of one. A file of settings is read entry by entry, so that a value that is refused
// costs no other, and one that does not parse is named and never written over.
import type { EngineInterface } from 'claude-code'
import { configSchema, countsIn, isEntry, settingOf } from '../core/config.ts'
import type { EntryName, Layers, Setting, SettingsFile } from '../core/config.ts'
import { findOpenSession } from '../core/holder.ts'
import { findMisfit, findMisfits } from '../core/json-schema.ts'
import { rulingsFile, settingsFile, workFile, workFolder } from '../core/paths.ts'
import { asRuling, asWork, type Ruling } from '../core/records.ts'
import { parseAs } from '../core/segments.ts'
import type { Form, JsonObject, JsonValue, Schema, Scope, Written } from '../core/types.ts'
import { configFileTexts } from '../text/config-file.ts'
import { readHeld } from './holder.ts'
import { readTier } from './plan-tier.ts'
import { changeJson, readJson, readLines, readText } from './store.ts'

/** Something in a file that does not count. */
interface PassedOver {
  readonly path: string
  /** The name that stands in the file, or `null` where the whole file or a line of it cannot be read. */
  readonly key: string | null
  /** One whole sentence, with the path, the key and, in a file that does not parse, the place. */
  readonly text: string
}

type Values = Readonly<Record<EntryName, Setting>>

export interface Settings {
  readonly inForce: Values
  /**
   * What each file alone gives: its value, or the default where it holds none that counts. Here and in `defaults` the
   * default of the weekly stop is right on every plan only where no stop is stored, or with `needsDefaultStop`.
   */
  readonly byFile: Readonly<Record<SettingsFile, Values>>
  /** What counts where nobody set anything. */
  readonly defaults: Values
  /** What somebody set and orchestra could not take. `status` says it, and the next reply says it once. */
  readonly refused: readonly PassedOver[]
  /** Names this release does not know, and entries in the wrong file. `status` alone says it. */
  readonly ignored: readonly PassedOver[]
  /** The entries for which a file or a ruling may say something that could not be read. */
  readonly unsure: readonly EntryName[]
  /** What the values in force are drawn from, for a rule that weighs the layers itself, such as `modelOf`. */
  readonly layers: Layers
}

export const entryNames: readonly EntryName[] = Object.keys(configSchema.properties).filter(isEntry)

export function settingsPath(scope: Scope, file: SettingsFile): string {
  const { roots, workspace } = scope.place
  return file === 'person' ? settingsFile(roots) : `${workspace}/.claude/orchestra/config.json`
}

/**
 * Every value in force with its source, and what in the files does not count. It writes nothing. `about` names the work
 * whose rulings count, and without it that is the one that stands in this folder.
 *
 * The weekly stop's default depends on the person's plan. Claude Code is asked for that only where no stop is stored, or
 * where the caller has to name the default beside a stored one, as `config` does when it changes the stop.
 */
export async function readSettings(
  $: EngineInterface,
  scope: Scope,
  about: string | null = null,
  needsDefaultStop = false,
): Promise<Settings> {
  const [project, person, ruled, copy] = await Promise.all([
    readLayer($, scope, 'project'),
    readLayer($, scope, 'person'),
    readRulings($, scope, about),
    // Its `defaultBranch` is "the line of work changes land on", by Claude Code's own declarations (`VcsWorkingCopy`).
    $.vcs.detect({ path: scope.place.workspace }),
  ])
  const stored: Layers = {
    session: ruled.session,
    rulings: ruled.rulings,
    project: project.values,
    person: person.values,
    defaultBranch: copy?.defaultBranch ?? null,
  }
  const isPlanAsked = needsDefaultStop || settingOf('usageStopPercent', stored).source === 'default'
  const layers: Layers = isPlanAsked ? { ...stored, tier: await readTier($) } : stored
  return {
    inForce: valuesOf(layers),
    byFile: {
      project: valuesOf({ ...layers, rulings: [], person: {} }),
      person: valuesOf({ ...layers, rulings: [], project: {} }),
    },
    defaults: valuesOf({ ...layers, rulings: [], project: {}, person: {} }),
    refused: [...project.refused, ...person.refused, ...ruled.refused],
    ignored: [...project.ignored, ...person.ignored],
    unsure: [...project.unsure, ...person.unsure, ...ruled.unsure],
    layers,
  }
}

/** What is refused in the two files of settings. It reads nothing else, so that it can be asked at each operation. */
export async function readRefused($: EngineInterface, scope: Scope): Promise<readonly PassedOver[]> {
  const layers = await Promise.all([readLayer($, scope, 'project'), readLayer($, scope, 'person')])
  return layers.flatMap(({ refused }) => refused)
}

/**
 * `faultReports` in force, out of the person's file and their rulings alone. It is read while a fault is recorded, and git
 * and the plan, which `readSettings` asks for other entries, may be what broke.
 */
export async function readFaultReports($: EngineInterface, scope: Scope): Promise<JsonValue> {
  const [person, { session, rulings }] = await Promise.all([readLayer($, scope, 'person'), readRulings($, scope, null)])
  return settingOf('faultReports', { session, rulings, project: {}, person: person.values, defaultBranch: null }).value
}

const valuesOf = (layers: Layers): Values =>
  Object.fromEntries(entryNames.map((name) => [name, settingOf(name, layers)])) as Values

/**
 * Whether something may be deleted by `keepWorkingFilesDays`. `false` while a file that can hold the entry, the rulings of
 * the work among them, cannot be read or holds a value for it that is refused: it may say there that nothing is to go.
 */
export function mayDeleteWorkingFiles(settings: Settings): boolean {
  return !settings.unsure.includes('keepWorkingFilesDays')
}

interface Layer extends Pick<Settings, 'refused' | 'ignored' | 'unsure'> {
  readonly values: JsonObject
}

const asObject: Form<JsonObject> = (value) =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? { kind: 'fits', value: value as JsonObject }
    : { kind: 'misfit', cause: 'broken', reason: configFileTexts.noObject }

async function readLayer($: EngineInterface, scope: Scope, file: SettingsFile): Promise<Layer> {
  const path = settingsPath(scope, file)
  const found = await readText($, path)
  if (found.kind === 'missing') return { values: {}, refused: [], ignored: [], unsure: [] }
  const read = found.kind === 'found' ? parseAs(found.value, asObject) : null
  if (read?.kind === 'fits') return sortOut(path, file, read.value)
  const reason = found.kind === 'found' ? (read?.reason ?? '') : found.file.reason
  return {
    values: {},
    refused: [{ path, key: null, text: configFileTexts.unreadable(path, reason) }],
    ignored: [],
    unsure: entryNames.filter((name) => countsIn(file, name)),
  }
}

function sortOut(path: string, file: SettingsFile, given: JsonObject): Layer {
  const values: Record<string, JsonValue> = {}
  const refused: PassedOver[] = []
  const ignored: PassedOver[] = []
  const unsure: EntryName[] = []
  for (const [key, value] of Object.entries(given)) {
    // The line by which an editor finds the schema.
    if (key === '$schema') continue
    if (!isEntry(key)) {
      ignored.push({ path, key, text: configFileTexts.unknown(path, key) })
      continue
    }
    if (!countsIn(file, key)) {
      ignored.push({ path, key, text: configFileTexts.misplaced(path, key, file) })
      continue
    }
    const misfit = findMisfit(configSchema, { [key]: value })
    if (misfit === null) {
      values[key] = value
      continue
    }
    refused.push({ path, key, text: configFileTexts.refused(path, misfit) })
    unsure.push(key)
  }
  return { values, refused, ignored, unsure }
}

// The work of the folder

interface Standing {
  /** The work that stands in this folder and has no end, or `null` for none. */
  readonly work: string | null
  /** Its open session, or `null` for none. */
  readonly session: string | null
  /** Whether a file could not be read that says which work stands here, or whether it has ended. */
  readonly isUnsure: boolean
}

async function findStanding($: EngineInterface, scope: Scope): Promise<Standing> {
  const none = { work: null, session: null }
  // `status` and the folder's own rules name either file where it cannot be read.
  const held = await readHeld($, scope)
  if (held.kind !== 'found') return { ...none, isUnsure: held.kind === 'unreadable' }
  const work = await readJson($, workFile(workFolder(scope.place.roots, held.value.work)), asWork)
  if (work.kind !== 'found') return { ...none, isUnsure: work.kind === 'unreadable' }
  if (work.value.end !== null) return { ...none, isUnsure: false }
  return { work: held.value.work, session: findOpenSession(work.value)?.name ?? null, isUnsure: false }
}

interface Ruled extends Pick<Settings, 'refused' | 'unsure'> {
  readonly rulings: readonly Ruling[]
  readonly session: string | null
}

/** What the person ruled for the work `about`, or without one for that in this folder, each value checked as in a file. */
async function readRulings($: EngineInterface, scope: Scope, about: string | null): Promise<Ruled> {
  const { work, session, isUnsure } =
    about === null ? await findStanding($, scope) : { work: about, session: null, isUnsure: false }
  if (work === null) return { rulings: [], session, refused: [], unsure: isUnsure ? entryNames : [] }
  const path = rulingsFile(workFolder(scope.place.roots, work))
  const { items, unreadable } = await readLines($, path, asRuling)
  const refused: PassedOver[] = unreadable.map(({ line, reason }) => ({
    path,
    key: null,
    text: configFileTexts.unreadableRulings(path, line, reason),
  }))
  const unsure: EntryName[] = unreadable.length > 0 ? [...entryNames] : []
  const rulings = items.map((ruling) => {
    if (ruling.sets === null) return ruling
    const fits = Object.entries(ruling.sets).filter(([key, value]) => {
      const misfit = findMisfit(configSchema, { [key]: value })
      if (misfit === null) return true
      refused.push({ path, key, text: configFileTexts.refused(path, misfit) })
      if (isEntry(key)) unsure.push(key)
      return false
    })
    return { ...ruling, sets: Object.fromEntries(fits) }
  })
  return { rulings, session, refused, unsure }
}

// A change

/**
 * What is wrong with the settings a field of a call gives, in the words the dispatch has for a field it knows, or `null`.
 * The definition of such a field lists none of them, since `set` of `config` does and a conversation pays for each list.
 */
export function findWrongIn(
  field: string,
  given: JsonValue | undefined,
  names: readonly EntryName[] = entryNames,
): string | null {
  if (given === undefined) return null
  const properties = Object.fromEntries(names.map((name) => [name, configSchema.properties[name]]))
  const schema: Schema = { properties: { [field]: { type: 'object', properties, additionalProperties: false } } }
  return findMisfits(schema, { [field]: given }).join('; ') || null
}

/**
 * Replaces the named values of one file and keeps whatever else stands there. `null` alone takes an entry out: a value
 * that is the default is kept too, since a later release may change the default and not what somebody chose. A change
 * that would leave the file as it is makes none. `isAnswered` says that the set-up window was shown: the file is then made
 * also without a value, since by it a later start knows that the person has seen the window.
 */
export function changeSettings(
  $: EngineInterface,
  scope: Scope,
  file: SettingsFile,
  values: JsonObject,
  { isAnswered }: { readonly isAnswered: boolean },
): Promise<Written> {
  const path = settingsPath(scope, file)
  const fields = Object.entries(values).map(([name, value]) => [name, value ?? undefined] as const)
  return changeJson($, scope, path, asObject, (old) =>
    (isAnswered && old === null) || fields.some(([name, value]) => !isSame(old?.[name], value))
      ? Object.fromEntries(fields)
      : null,
  )
}

export const isSame = (one: JsonValue | undefined, other: JsonValue | undefined): boolean =>
  JSON.stringify(one) === JSON.stringify(other)
