// The settings, and the set-up's questions.
import type { EngineInterface } from 'claude-code'
import { configSchema, ownerOf, type SettingName, settingNames, type Settings } from '../core/settings.ts'
import type { Answer, ToolForm } from '../core/types.ts'
import type { Work } from '../core/work.ts'
import { askFor } from '../io/approval.ts'
import { askCredits } from '../io/credits.ts'
import { findFolder } from '../io/scope.ts'
import { changeSettings, readSettings } from '../io/settings.ts'
import { changeWork, FileTrouble, findLastWork } from '../io/store.ts'
import { readWeek } from '../io/usage.ts'
import { maskWords } from '../io/words.ts'
import { configTexts } from '../text/setup.ts'
import { giveQuestions, goOnWithSetUp } from './setup.ts'

export const configForm: ToolForm = {
  name: 'config',
  summary:
    'Shows the settings, changes one, or asks the questions of the set-up. A wish of the person on a setting, in any later ' +
    'message too, goes here',
  input: {
    type: 'object',
    properties: {
      set: {
        type: 'object',
        description: configTexts.set,
        properties: Object.fromEntries(
          settingNames.map((name) => [name, { anyOf: [configSchema.properties[name], { type: 'null' }] }]),
        ),
        additionalProperties: false,
      },
      forThisWork: { type: 'boolean', description: configTexts.forThisWork },
      setup: { enum: ['questions', 'done'], description: configTexts.setup },
    },
    additionalProperties: false,
  },
}

type Values = Readonly<Partial<Record<SettingName, Settings[SettingName]>>>

export interface ConfigInput {
  readonly set?: Values
  readonly forThisWork?: boolean
  readonly setup?: 'questions' | 'done'
}

const refuse = (text: string): Answer => ({ isDone: false, text })

/** Changes what the call sets, for good or with a word of the person's for this work alone, and lists what is in force. */
export async function config($: EngineInterface, { set = {}, forThisWork = false, setup }: ConfigInput): Promise<Answer> {
  try {
    if (setup === 'questions') return await giveQuestions($, await readWeek($))
    const last = await findLastWork($)
    const work = last?.endedAt === null ? last : null
    const names = settingNames.filter((name) => name in set)
    if (names.length === 0 && setup === undefined) return await listAll($, work)
    const changed = forThisWork ? await changeForWork($, work, set, names) : await changeForGood($, work, set, names)
    if (typeof changed === 'string') return refuse(changed)
    if (setup === undefined) for (const line of changed) $.ui.log(configTexts.byClaude(line))
    const said = [
      ...(setup === 'done' ? await goOnWithSetUp($, await readWeek($)) : changed),
      ...(typeof set.gate === 'string' ? await askForGate($, set.gate, last?.awaySince ?? null) : []),
      work !== null && set.usageStopPercent === 100 ? await askAnew($, work) : null,
    ]
    return { isDone: true, text: said.filter((one) => one !== null).join('\n') }
  } catch (error) {
    if (error instanceof FileTrouble) return refuse(configTexts.leftAsItIs(error.message))
    throw error
  }
}

async function listAll($: EngineInterface, work: Work | null): Promise<Answer> {
  const { values, person, project } = await readSettings($, await findFolder($), work)
  const lines = settingNames.map((name) =>
    configTexts[name in (work?.settings ?? {}) ? 'forWork' : 'line'](name, values[name]),
  )
  return { isDone: true, text: [configTexts.heading, ...lines, ...person.wrong, ...project.wrong].join('\n') }
}

/** Gives a line on each change, or why nothing was changed. */
async function changeForWork(
  $: EngineInterface,
  work: Work | null,
  set: Values,
  names: readonly SettingName[],
): Promise<readonly string[] | string> {
  if (names.some((name) => name !== 'usageStopPercent' && name !== 'continueAfterReset')) return configTexts.notForWork
  if (work === null) return configTexts.noWork
  const folder = await findFolder($)
  const { values: before } = await readSettings($, folder, work)
  const changed = await changeWork($, work.name, ({ settings }) => ({
    settings: Object.fromEntries(Object.entries({ ...settings, ...set }).filter(([, value]) => value !== null)),
  }))
  if (changed === null) return configTexts.noWork
  const { values: after } = await readSettings($, folder, changed)
  return names.map((name) => `${configTexts.changed(name, before[name], after[name])}${configTexts.whileOpen}`)
}

/** The same, in the file of whoever each setting belongs to. */
async function changeForGood(
  $: EngineInterface,
  work: Work | null,
  set: Values,
  names: readonly SettingName[],
): Promise<readonly string[] | string> {
  if (typeof set.gate === 'string' && (await holdsKey($, set.gate))) return configTexts.holdsKey
  const folder = await findFolder($)
  const { values: before } = await readSettings($, folder, null)
  for (const [owner, whose] of [['project', { project: folder }], ['person', 'person']] as const) {
    const mine = names.filter((name) => ownerOf(name) === owner)
    if (mine.length > 0) await changeSettings($, whose, Object.fromEntries(mine.map((name) => [name, set[name] ?? null])))
  }
  const { values: after } = await readSettings($, folder, null)
  const own: Partial<Settings> = work?.settings ?? {}
  return names.map((name) => {
    const inForce = own[name]
    return `${configTexts.changed(name, before[name], after[name])}${inForce === undefined ? '' : configTexts.outranked(inForce)}`
  })
}

/**
 * A variable the command names, which stands by itself: behind any other sign it may be a part of a password. Claude Code takes
 * `TOKEN=$TOKEN` for a key, though it holds none.
 */
const variable = /(?<![^\s"'=:/@])\$(?:[A-Z_][A-Z0-9_]*(?!\w)|\{[A-Z_][A-Z0-9_]*\})/g

async function holdsKey($: EngineInterface, command: string): Promise<boolean> {
  return (await maskWords($, command.replaceAll(variable, 'x'))).isMasked
}

/** Asked now, since the command may first run long after the person has gone. */
async function askForGate($: EngineInterface, command: string, awaySince: string | null): Promise<readonly string[]> {
  const approval = await askFor($, { folder: await findFolder($), awaySince }, command)
  const said = {
    allowed: configTexts.agreed,
    refused: configTexts.refused,
    barred: configTexts.barred,
    unasked: approval.kind === 'unasked' ? configTexts.unasked(approval.why) : '',
  }
  return [configTexts.commit, said[approval.kind]]
}

/** "Run to the limit" asks about paid use each time it is said. */
async function askAnew($: EngineInterface, { name }: Work): Promise<string | null> {
  const work = await changeWork($, name, () => ({ mayUseCredits: null }))
  return work === null ? null : askCredits($, work)
}
