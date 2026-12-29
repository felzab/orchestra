// The settings in force, and a change of them. A file is read entry by entry, so that a value that does not fit costs no other.
import type { EngineInterface } from 'claude-code'
import { findMisfit } from '../core/schema.ts'
import {
  configSchema,
  defaultsOn,
  isSettingName,
  ownerOf,
  type Owner,
  type SettingName,
  type Settings,
} from '../core/settings.ts'
import type { JsonObject } from '../core/types.ts'
import type { Work } from '../core/work.ts'
import { settingTexts, storeTexts } from '../text/store.ts'
import { readTier } from './plan-tier.ts'
import { changeText, dataFolder, FileTrouble, readText, toText } from './store.ts'

/** What one file gives. */
export interface Given {
  readonly path: string
  readonly isThere: boolean
  readonly values: Partial<Settings>
  /** What in it does not count, each a sentence for the person. */
  readonly wrong: readonly string[]
}

export interface SettingsInForce {
  readonly values: Settings
  readonly person: Given
  readonly project: Given
}

async function pathOf($: EngineInterface, owner: Owner, folder: string): Promise<string> {
  return owner === 'person' ? `${await dataFolder($)}/my-settings.json` : `${folder}/.claude/orchestra/config.json`
}

/** What one file of settings holds, `folder` being the project's. It asks no other program, so a fault can be recorded by it. */
export async function readGiven($: EngineInterface, owner: Owner, folder: string): Promise<Given> {
  const path = await pathOf($, owner, folder)
  const read = await readText($, path)
  if (read.kind === 'missing') return { path, isThere: false, values: {}, wrong: [] }
  const given = read.kind === 'found' ? objectIn(read.value) : null
  if (given === null || typeof given === 'string') {
    const why = read.kind === 'unreadable' ? read.why : `${path}: ${given ?? ''}`
    return { path, isThere: true, values: {}, wrong: [settingTexts.unreadable(why)] }
  }
  const values: Record<string, unknown> = {}
  const wrong: string[] = []
  for (const [name, value] of Object.entries(given)) {
    const misfit = findMisfit(configSchema, { [name]: value })
    if (name === '$schema') continue
    if (misfit !== null) wrong.push(settingTexts.refused(path, misfit))
    else if (isSettingName(name) && ownerOf(name) !== owner) wrong.push(settingTexts.misplaced(path, name, owner === 'project'))
    else values[name] = value
  }
  return { path, isThere: true, values, wrong }
}

function objectIn(text: string): JsonObject | string {
  try {
    const value = JSON.parse(text.replace(/^\uFEFF/, '')) as unknown
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as JsonObject) : storeTexts.noObject
  } catch (error) {
    return String(error)
  }
}

/**
 * Every value in force in the project's folder. What the person set for the work alone comes first, then the file of whoever
 * a setting belongs to. Claude Code is asked for their plan only where no weekly stop is set.
 */
export async function readSettings(
  $: EngineInterface,
  folder: string,
  work: Pick<Work, 'settings'> | null,
): Promise<SettingsInForce> {
  const [person, project] = await Promise.all([readGiven($, 'person', folder), readGiven($, 'project', folder)])
  const given = { ...project.values, ...person.values, ...work?.settings }
  const tier = given.usageStopPercent === undefined ? await readTier($) : null
  return { values: { ...defaultsOn(tier), ...given }, person, project }
}

/**
 * Sets values in one file and keeps whatever else stands there; `null` takes one out. The file is made also without a value,
 * since by the person's a later start knows that they were asked. The values were held against the schema before.
 */
export async function changeSettings(
  $: EngineInterface,
  owner: Owner,
  folder: string,
  values: Readonly<Partial<Record<SettingName, Settings[SettingName]>>>,
): Promise<void> {
  const path = await pathOf($, owner, folder)
  await changeText($, path, (text) => {
    const old = text === null ? {} : objectIn(text)
    if (typeof old === 'string') throw new FileTrouble(`${path}: ${old}`)
    const all = Object.entries({ ...old, ...values }).filter(([, value]) => value !== null)
    return toText(Object.fromEntries(all))
  })
}
