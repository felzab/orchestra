// The settings in force, and a change of one. A file of settings is read entry by entry, so that a value that is refused
// costs no other, and one that does not parse is named and never written over.
import type { EngineInterface } from 'claude-code'
import { configSchema, countsIn, isEntry, settingOf } from '../core/config.ts'
import type { EntryName, Layers, Setting } from '../core/config.ts'
import { jsonFaultAt } from '../core/fields.ts'
import { findOpenSession } from '../core/holder.ts'
import { findMisfit } from '../core/json-schema.ts'
import { rulingsFile, settingsFile, workFile, workFolder, writtenFolder } from '../core/paths.ts'
import { asRuling, asWork, type Ruling, type WrittenThing } from '../core/records.ts'
import { parseAs } from '../core/segments.ts'
import { entryId, timeAt } from '../core/time.ts'
import type { Form, JsonObject, JsonValue, Scope, Written } from '../core/types.ts'
import { configFileTexts } from '../text/config-file.ts'
import { storeTexts } from '../text/store.ts'
import { readHeld } from './holder.ts'
import { changeJson, readJson, readLines, readText, removeFile, writeJson } from './store.ts'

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
  /** What each file alone gives: its value, or the default where it holds none that counts. */
  readonly byFile: Readonly<Record<SettingsFile, Values>>
  /** What somebody set and orchestra could not take. `status` says it, and the next reply says it once. */
  readonly refused: readonly PassedOver[]
  /** Names this release does not know, and entries in the wrong file. `status` alone says it. */
  readonly ignored: readonly PassedOver[]
  /** The entries for which a file or a ruling may say something that could not be read. */
  readonly unsure: readonly EntryName[]
}

/** The files a person or a project sets values in. */
export type SettingsFile = 'project' | 'person'

export const entryNames: readonly EntryName[] = Object.keys(configSchema.properties).filter(isEntry)

export function settingsPath(scope: Scope, file: SettingsFile): string {
  const { roots, workspace } = scope.place
  return file === 'person' ? settingsFile(roots) : `${workspace}/.claude/orchestra/config.json`
}

/** Every value in force with its source, and what in the files does not count. It writes nothing. */
export async function readSettings($: EngineInterface, scope: Scope): Promise<Settings> {
  const [project, person, ruled, copy] = await Promise.all([
    readLayer($, scope, 'project'),
    readLayer($, scope, 'person'),
    readRulings($, scope),
    // Its `defaultBranch` is "the line of work changes land on", by Claude Code's own declarations (`VcsWorkingCopy`).
    $.vcs.detect({ path: scope.place.workspace }),
  ])
  const layers: Layers = {
    session: ruled.session,
    rulings: ruled.rulings,
    project: project.values,
    person: person.values,
    // Nothing recognises the account signed in yet.
    account: {},
    defaultBranch: copy?.defaultBranch ?? null,
  }
  return {
    inForce: valuesOf(layers),
    byFile: {
      project: valuesOf({ ...layers, rulings: [], person: {} }),
      person: valuesOf({ ...layers, rulings: [], project: {} }),
    },
    refused: [...project.refused, ...person.refused, ...ruled.refused],
    ignored: [...project.ignored, ...person.ignored],
    unsure: [...project.unsure, ...person.unsure, ...ruled.unsure],
  }
}

/** What is refused in the two files of settings. It reads nothing else, so that it can be asked at each operation. */
export async function readRefused($: EngineInterface, scope: Scope): Promise<readonly PassedOver[]> {
  const layers = await Promise.all([readLayer($, scope, 'project'), readLayer($, scope, 'person')])
  return layers.flatMap(({ refused }) => refused)
}

const valuesOf = (layers: Layers): Values =>
  Object.fromEntries(entryNames.map((name) => [name, settingOf(name, layers)])) as Values

/**
 * Whether something may be deleted by this entry. `false` while a file that can hold the entry, the rulings of the work
 * among them, cannot be read or holds a value for it that is refused: it may say there that nothing is to go.
 */
export function mayDeleteBy(settings: Settings, entry: 'keepWorkingFilesDays' | 'deleteMergedBranches'): boolean {
  return !settings.unsure.includes(entry)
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
  const reason = found.kind === 'found' ? (placeOfFault(found.value) ?? read?.reason ?? '') : found.file.reason
  return {
    values: {},
    refused: [{ path, key: null, text: configFileTexts.unreadable(path, reason) }],
    ignored: [],
    unsure: entryNames.filter((name) => countsIn(file, name)),
  }
}

/** Where a text is no valid JSON, which the engine's own words do not say. `null` for an empty one and for valid JSON. */
function placeOfFault(text: string): string | null {
  const json = text.replace(/^\uFEFF/, '')
  const at = json.trim() === '' ? null : jsonFaultAt(json)
  if (at === null) return null
  const before = json.slice(0, at).split('\n')
  return storeTexts.noJson(configFileTexts.place(before.length, (before.at(-1)?.length ?? 0) + 1))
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
      const owner = (['project', 'person'] as const).find((holder) => countsIn(holder, key)) ?? 'account'
      ignored.push({ path, key, text: configFileTexts.misplaced(path, key, owner) })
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

/** What the person ruled for the work in this folder, each value checked as one in a file is. */
async function readRulings($: EngineInterface, scope: Scope): Promise<Ruled> {
  const { work, session, isUnsure } = await findStanding($, scope)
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

/** What became of a change. `unrecorded`: it could not be written down in `folder`, so it was not made. */
export type Changed = Written | { readonly kind: 'unrecorded'; readonly folder: string }

/**
 * Replaces the named values of one file and keeps whatever else stands there. `null` takes an entry out. A change of the
 * project's file, which lies outside orchestra's own folders, is first written down in `written/`. A change that would
 * leave the file as it is makes neither a file nor a record.
 */
export async function changeSettings(
  $: EngineInterface,
  scope: Scope,
  file: SettingsFile,
  values: JsonObject,
): Promise<Changed> {
  const path = settingsPath(scope, file)
  const fields = Object.entries(values).map(
    ([name, value]) => [name, isLeftOut(file, name, value) ? undefined : value] as const,
  )
  const alters = (old: JsonObject | null): boolean => fields.some(([name, value]) => !isSame(old?.[name], value))
  if (file === 'project') {
    const old = await readJson($, path, asObject)
    if (old.kind === 'unreadable') return old
    if (!alters(old.kind === 'found' ? old.value : null)) return { kind: 'written' }
    const noted = await noteProjectChange($, scope, path, values)
    if (noted.kind !== 'written') return noted
  }
  return changeJson($, scope, path, asObject, (old) => (alters(old) ? Object.fromEntries(fields) : null))
}

/** The person's file holds only what differs from a default, so that a later release can better a default. */
function isLeftOut(file: SettingsFile, name: string, value: JsonValue): boolean {
  if (value === null) return true
  return file === 'person' && isEntry(name) && isSame(value, configSchema.properties[name].default)
}

const isSame = (one: JsonValue | undefined, other: JsonValue | undefined): boolean =>
  JSON.stringify(one) === JSON.stringify(other)

async function noteProjectChange(
  $: EngineInterface,
  scope: Scope,
  target: string,
  value: JsonObject,
): Promise<Changed> {
  const now = await $.clock.now()
  const { work, session } = await findStanding($, scope)
  const thing: WrittenThing = {
    kind: 'projectConfig',
    target,
    value,
    work,
    session,
    at: timeAt(now),
    takenBack: null,
  }
  const folder = writtenFolder(scope.place.roots)
  const path = `${folder}/${entryId(now)}.json`
  const noted = await writeJson($, scope, path, thing)
  if (noted.kind !== 'held') return noted
  // The store would write it with a later change, and it would then tell of one that nobody made.
  await removeFile($, scope, path)
  return { kind: 'unrecorded', folder }
}
