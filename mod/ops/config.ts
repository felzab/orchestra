import type { EngineInterface } from 'claude-code'
import { configSchema, countsIn, isEntry, touchOf, type EntryName } from '../core/config.ts'
import type { Call, JsonObject, Operation, Outcome } from '../core/types.ts'
import {
  changeSettings,
  entryNames,
  readSettings,
  settingsPath,
  type Changed,
  type Settings,
  type SettingsFile,
} from '../io/config.ts'
import { logLine } from '../io/log.ts'
import { configFileTexts } from '../text/config-file.ts'
import { faultTexts } from '../text/faults.ts'
import { storeTexts } from '../text/store.ts'

/** What `set` takes, so that a wrong name or value is refused before anybody's folder is taken. */
const settable = Object.fromEntries(
  entryNames.map((name) => [name, { anyOf: [configSchema.properties[name], { type: 'null' }] }] as const),
)

export function config($: EngineInterface): Operation {
  return {
    name: 'config',
    summary: 'Prints the settings in force, or changes some',
    input: {
      type: 'object',
      properties: {
        set: {
          type: 'object',
          description: 'The names and their new values; null gives a default back.',
          properties: settable,
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: ({ set }) => {
      const names = typeof set === 'object' && set !== null ? Object.keys(set) : []
      // With no account known such a call changes nothing, so it takes nobody's folder for the values beside it either.
      return names.length === 0 || names.includes('usageStopPercent') ? 'nothing' : touchOf(names)
    },
    handler: (call) => runConfig($, call),
    byHand: [
      "Change one of the person's values in my-settings.json with the Edit tool; docs/configuration.md lists them.",
      "Change the weekly stop in the account's file under accounts/.",
      "Change one of the project's values in .claude/orchestra/config.json.",
    ],
  }
}

async function runConfig($: EngineInterface, call: Call): Promise<Outcome> {
  const set = (call.input.set ?? {}) as JsonObject
  const names = Object.keys(set).filter(isEntry)
  const before = await readSettings($, call)
  return names.length === 0 ? { kind: 'ran', text: listOf(before) } : change($, call, set, names, before)
}

function listOf({ inForce, refused }: Settings): string {
  const lines = entryNames.map((name) => {
    const line = configFileTexts.line(name, inForce[name])
    const isStop = name === 'usageStopPercent' && inForce[name].source === 'default'
    return isStop ? `${line}. ${configFileTexts.noAccount}` : line
  })
  return [configFileTexts.heading, ...lines, ...refused.map(({ text }) => text)].join('\n')
}

async function change(
  $: EngineInterface,
  call: Call,
  set: JsonObject,
  names: readonly EntryName[],
  before: Settings,
): Promise<Outcome> {
  const no = (...sentences: string[]): Outcome => ({ kind: 'failed', text: sentences.join(' ') })
  if (names.includes('usageStopPercent')) return no(configFileTexts.noAccount, configFileTexts.nothingChanged)

  const inPersons = names.filter((name) => countsIn('person', name))
  const inProjects = names.filter((name) => !inPersons.includes(name))
  const parts = [
    { file: 'project', mine: inProjects },
    { file: 'person', mine: inPersons },
  ] as const
  const inUse = parts.filter(({ mine }) => mine.length > 0)
  const paths = inUse.map(({ file }) => settingsPath(call, file))
  const broken = before.refused.filter(({ path, key }) => key === null && paths.includes(path))
  if (broken.length > 0) return no(...broken.map(({ text }) => text), configFileTexts.noSettingChanged)

  const saved: { name: EntryName; file: SettingsFile }[] = []
  const unsaved: string[] = []
  for (const { file, mine } of inUse) {
    const values = Object.fromEntries(mine.map((name) => [name, set[name] ?? null]))
    const written = await changeSettings($, call, file, values)
    if (written.kind === 'written') saved.push(...mine.map((name) => ({ name, file })))
    else unsaved.push(reasonOf(written))
  }

  const after = await readSettings($, call)
  const lines = saved.map(({ name, file }) => {
    const now = after.byFile[file][name]
    const inForce = after.inForce[name]
    const line = configFileTexts.changed(name, before.byFile[file][name], now)
    return inForce.source === now.source ? line : `${line}${configFileTexts.outranked(inForce)}`
  })
  // It writes nothing where another conversation holds the folder.
  if (saved.length > 0) {
    const logged = await logLine($, call, 'configured', {
      set: Object.fromEntries(saved.map(({ name }) => [name, set[name] ?? null])),
    })
    if (logged !== null && logged.kind !== 'written') unsaved.push(reasonOf(logged))
  }
  return { kind: unsaved.length > 0 ? 'failed' : 'ran', text: [...lines, ...unsaved].join('\n') }
}

function reasonOf(written: Exclude<Changed, { kind: 'written' }>): string {
  if (written.kind === 'unrecorded') return configFileTexts.unrecorded(written.folder)
  if (written.kind === 'held') return storeTexts.held(written.path)
  if (written.kind === 'stopped') return faultTexts.stopped
  return configFileTexts.unread(written.file.path, written.file.reason)
}
