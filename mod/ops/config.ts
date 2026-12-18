import type { EngineInterface } from 'claude-code'
import { configSchema, countsIn, isEntry, touchOf, type EntryName, type SettingsFile } from '../core/config.ts'
import type { Call, JsonObject, Operation, Outcome } from '../core/types.ts'
import { changeSettings, entryNames, readSettings, settingsPath, type Changed, type Settings } from '../io/config.ts'
import { logLine } from '../io/log.ts'
import { refuse } from '../io/work.ts'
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
      return names.length === 0 ? 'nothing' : touchOf(names)
    },
    handler: (call) => runConfig($, call),
    byHand: [
      "Change one of the person's values in my-settings.json with the Edit tool; docs/configuration.md lists them.",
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
  const lines = entryNames.map((name) => configFileTexts.line(name, inForce[name]))
  return [configFileTexts.heading, ...lines, ...refused.map(({ text }) => text)].join('\n')
}

async function change(
  $: EngineInterface,
  call: Call,
  set: JsonObject,
  names: readonly EntryName[],
  before: Settings,
): Promise<Outcome> {
  const inPersons = names.filter((name) => countsIn('person', name))
  // A model can start a script, so this one may not lower a guard of the person's.
  const isScript = call.caller === 'person' && !call.isTyped
  if (isScript && inPersons.length > 0) return refuse(configFileTexts.notByScript)
  const inProjects = names.filter((name) => !inPersons.includes(name))
  const parts = [
    { file: 'project', mine: inProjects },
    { file: 'person', mine: inPersons },
  ] as const
  const inUse = parts.filter(({ mine }) => mine.length > 0)
  const paths = inUse.map(({ file }) => settingsPath(call, file))
  const broken = before.refused.filter(({ path, key }) => key === null && paths.includes(path))
  if (broken.length > 0) {
    return { kind: 'failed', text: [...broken.map(({ text }) => text), configFileTexts.noSettingChanged].join(' ') }
  }

  const saved: { name: EntryName; file: SettingsFile }[] = []
  const unsaved: string[] = []
  for (const { file, mine } of inUse) {
    const values = Object.fromEntries(mine.map((name) => [name, set[name] ?? null]))
    const written = await changeSettings($, call, file, values)
    if (written.kind === 'written') saved.push(...mine.map((name) => ({ name, file })))
    else unsaved.push(reasonOf(written))
  }

  const after = await readSettings($, call)
  const changes = saved.map(({ name, file }) => {
    const old = before.byFile[file][name]
    const now = after.byFile[file][name]
    const inForce = after.inForce[name]
    const line = configFileTexts.changed(name, old, now)
    return {
      isNew: JSON.stringify(old) !== JSON.stringify(now),
      line: inForce.source === now.source ? line : `${line}${configFileTexts.outranked(inForce)}`,
    }
  })
  // Claude Code asks nothing about a tool of orchestra's, and the model need not tell what it changed.
  const unseen = call.caller === 'coordinator' ? changes.filter(({ isNew }) => isNew) : []
  if (unseen.length > 0) $.ui.log(configFileTexts.byClaude(unseen.map(({ line }) => line)))
  // It writes nothing where another conversation holds the folder.
  if (saved.length > 0) {
    const logged = await logLine($, call, 'configured', {
      set: Object.fromEntries(saved.map(({ name }) => [name, set[name] ?? null])),
    })
    if (logged !== null && logged.kind !== 'written') unsaved.push(reasonOf(logged))
  }
  return {
    kind: unsaved.length > 0 ? 'failed' : 'ran',
    text: [...changes.map(({ line }) => line), ...unsaved].join('\n'),
  }
}

function reasonOf(written: Exclude<Changed, { kind: 'written' }>): string {
  if (written.kind === 'unrecorded') return configFileTexts.unrecorded(written.folder)
  if (written.kind === 'held') return storeTexts.held(written.path)
  if (written.kind === 'stopped') return faultTexts.stopped
  return configFileTexts.unread(written.file.path, written.file.reason)
}
