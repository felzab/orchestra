import type { EngineInterface } from 'claude-code'
import {
  configSchema,
  countsIn,
  isEntry,
  touchOf,
  type EntryName,
  type Setting,
  type SettingsFile,
} from '../core/config.ts'
import type { Call, JsonObject, Operation, Outcome, Written } from '../core/types.ts'
import { commandsIn, commandsOf, withoutYes } from '../io/command-approval.ts'
import { changeSettings, entryNames, findWrongIn, isSame, readSettings, settingsPath, type Settings } from '../io/config.ts'
import { askCredits } from '../io/extra-usage.ts'
import { logLine } from '../io/log.ts'
import { refuse } from '../io/work.ts'
import { configTexts } from '../text/config.ts'
import { configFileTexts } from '../text/config-file.ts'
import { configProjectTexts } from '../text/config-project.ts'
import { faultTexts } from '../text/faults.ts'
import { askable } from '../text/setup.ts'
import { storeTexts } from '../text/store.ts'
import { noteByHand } from '../text/work.ts'
import { askAtOnce, holdKey, isFileChanged, saveProject } from './config-project.ts'
import { answerSetUp } from './config-setup.ts'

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
          description: configTexts.set,
          properties: settable,
          additionalProperties: false,
        },
        setup: { type: 'string', enum: ['questions', 'done'], description: configTexts.setup },
        answers: { type: 'object', description: configTexts.answers },
        project: { type: 'object', description: configTexts.project },
        words: { type: 'string', minLength: 1, description: configTexts.words },
      },
      additionalProperties: false,
    },
    // What is passed over in silence would read as saved.
    findMisfit: ({ set, setup, answers, project, words }) => {
      const wrong =
        findWrongIn('answers', answers, askable) ??
        findWrongIn('project', project, ['gate', 'land.steps', 'tree.setup'])
      if (wrong !== null) return wrong
      if ([set, setup, project].filter((field) => field !== undefined).length > 1) return configTexts.oneAlone
      if (words !== undefined && project === undefined) return configTexts.wordsAlone
      return answers !== undefined && setup !== 'done' ? configTexts.answersAlone : null
    },
    callers: ['coordinator'],
    changes: ({ set, setup, project }) => {
      if (project !== undefined) return 'the work'
      if (setup !== undefined) return "the person's values"
      const names = typeof set === 'object' && set !== null ? Object.keys(set) : []
      return names.length === 0 ? 'nothing' : touchOf(names)
    },
    handler: (call) => runAndAsk($, call),
    byHand: [...configTexts.byHand, noteByHand],
  }
}

/** A weekly stop of 100 is followed by the question about usage credits, as with `rule`. The set-up asks by itself. */
async function runAndAsk($: EngineInterface, call: Call): Promise<Outcome> {
  const outcome = await runConfig($, call)
  const { set } = call.input as { readonly set?: JsonObject }
  if (outcome.kind !== 'ran' || set?.usageStopPercent !== 100) return outcome
  const credits = await askCredits($, call)
  return credits === null ? outcome : { ...outcome, text: `${outcome.text}\n${credits}` }
}

async function runConfig($: EngineInterface, call: Call): Promise<Outcome> {
  if (call.input.project !== undefined) return saveProject($, call)
  if (call.input.setup !== undefined) return answerSetUp($, call)
  const set = (call.input.set ?? {}) as JsonObject
  const names = Object.keys(set).filter(isEntry)
  const before = await readSettings($, call, null, set.usageStopPercent !== undefined)
  if (names.length > 0) return change($, call, set, names, before)
  // By this Claude knows which of them to name to the person before the work begins.
  const isNew = await withoutYes($, call, [...new Set(commandsOf(before.inForce))])
  return { kind: 'ran', text: [listOf(before), ...(isNew.length === 0 ? [] : [configProjectTexts.withoutYes(isNew)])].join('\n') }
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
  // The project's file is made to be committed, and the log outlives the session.
  const commands = inProjects.flatMap((name) => commandsIn(set[name] ?? null))
  if (await holdKey($, call, commands)) return { kind: 'failed', text: configProjectTexts.holdsKey }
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

  const setsCommands = call.caller === 'coordinator' && commands.length > 0
  const wasChanged = setsCommands && (await isFileChanged($, call))

  /** The line on an entry of a file once it holds the given value, or gives its default back. */
  const told = (file: SettingsFile, name: EntryName): { readonly line: string; readonly isNew: boolean } => {
    const [old, unset, value = null] = [before.byFile[file][name], before.defaults[name], set[name]]
    const now: Setting = value === null ? unset : { value, source: file }
    const path = settingsPath(call, file)
    return before.refused.some((passed) => passed.path === path && passed.key === name)
      ? { line: configFileTexts.mended(name, now), isNew: true }
      : {
          line: configFileTexts.changed(name, old, now),
          isNew: !isSame(old.value, now.value) || old.source !== now.source,
        }
  }
  const saved: { name: EntryName; file: SettingsFile }[] = []
  const unsaved: string[] = []
  for (const { file, mine } of inUse) {
    const values = Object.fromEntries(mine.map((name) => [name, set[name] ?? null]))
    const written = await changeSettings($, call, file, values, { isAnswered: false })
    if (written.kind !== 'written') {
      unsaved.push(reasonOf(written))
      continue
    }
    saved.push(...mine.map((name) => ({ name, file })))
    if (call.caller !== 'coordinator') continue
    // Claude Code asks nothing about a tool of orchestra's, and the model need not tell what it changed. So the person
    // sees it before anything else can break or be stopped, and each by itself, since a terminal draws the first 2000
    // characters of a line.
    for (const { line, isNew } of mine.map((name) => told(file, name)))
      if (isNew) $.ui.log(configFileTexts.byClaude(line))
  }

  const after = await readSettings($, call)
  const changes = saved.map(({ name, file }) => {
    const inForce = after.inForce[name]
    const { line } = told(file, name)
    return inForce.source === after.byFile[file][name].source ? line : `${line}${configFileTexts.outranked(inForce)}`
  })
  // It writes nothing where another conversation holds the folder.
  if (saved.length > 0) {
    const logged = await logLine($, call, 'configured', {
      set: Object.fromEntries(saved.map(({ name }) => [name, set[name] ?? null])),
    })
    if (logged !== null && logged.kind !== 'written') unsaved.push(reasonOf(logged))
  }
  // Asked now, since the command may first run long after the person has gone.
  const kept = commandsOf(after.inForce).filter((command) => commands.includes(command))
  const isNew = setsCommands && kept.length > 0 ? await withoutYes($, call, [...new Set(kept)]) : []
  const { said, fault } = isNew.length === 0 ? { said: [], fault: null } : await askAtOnce($, call, isNew, wasChanged)
  if (fault !== null) unsaved.push(fault)
  return {
    kind: unsaved.length > 0 ? 'failed' : 'ran',
    text: [...changes, ...said, ...unsaved].join('\n'),
  }
}

function reasonOf(written: Exclude<Written, { kind: 'written' }>): string {
  if (written.kind === 'held') return storeTexts.held(written.path)
  if (written.kind === 'stopped') return faultTexts.stopped
  return configFileTexts.unread(written.file.path, written.file.reason)
}
