import { expect, test } from 'claude-code/testing'
import { configSchema, countsIn, type EntryName, isEntry, type Layers, settingOf, touchOf } from '../mod/core/config.ts'
import { findMisfit } from '../mod/core/json-schema.ts'
import type { Ruling } from '../mod/core/records.ts'
import type { JsonObject, JsonValue } from '../mod/core/types.ts'
import { config } from '../mod/ops/config.ts'
import { answerCall } from '../mod/ops/do.ts'
import { storeTexts } from '../mod/text/store.ts'
import { callOf, data, makeCaller, me, run, worked } from './caller.ts'

const names = Object.keys(configSchema.properties).filter(isEntry)
/** What does not fit in a file that holds this one value. */
const misfitOf = (name: EntryName, value: JsonValue) => findMisfit(configSchema, { [name]: value })
const owned = (owner: string) => names.filter((name) => configSchema.properties[name]['x-owner'] === owner)

const nothingSet: Layers = {
  session: 'shop-1',
  rulings: [],
  project: {},
  person: {},
  account: {},
  defaultBranch: 'trunk',
}

const ruling = (number: number, given: Pick<Ruling, 'reach' | 'sets'>): Ruling => ({
  number,
  at: '2026-01-02T03:04:05Z',
  session: 'shop-1',
  question: null,
  options: [],
  recommended: null,
  answer: 'Nine rounds, please.',
  source: 'chat',
  withdraws: null,
  ...given,
})

test('the schema holds these entries, each with its owner, and no other', () => {
  expect(owned('person')).toEqual([
    'usageStopPercent',
    'spendStopUsd',
    'continueAfterReset',
    'keepWorkingFilesDays',
    'faultReports',
    'publishPages',
    'fixFindings',
    'allowStrongestModel',
    'agentModel',
    'searchTimeLimitSeconds',
  ])
  expect(owned('both')).toEqual(['reviewFixRounds'])
  expect(owned('project')).toEqual(['base', 'gate', 'land.steps', 'tree.setup'])
  expect(names).toHaveLength(15)
})

test('the schema knows no key of 0.5.3 that was dropped', () => {
  expect(['stateRoot', 'queues', 'claude', 'contextCeiling', 'models'].filter(isEntry)).toEqual([])
  expect(isEntry('constructor')).toBe(false)
})

test('each entry says what it decides and what it takes, and its default is one of those', () => {
  for (const name of names) {
    const entry = configSchema.properties[name]
    expect(entry.type === undefined).toBe(false)
    expect(/^[A-Z].*[a-z]\.$/.test(entry.description)).toBe(true)
    if (entry.default !== undefined) expect(misfitOf(name, entry.default)).toBe(null)
  }
  const without = names.filter((name) => configSchema.properties[name].default === undefined)
  expect(without).toEqual(['base', 'gate', 'tree.setup'])
})

test('a value is taken from the first place that holds one', () => {
  const sets = (reviewFixRounds: number) => ({ reviewFixRounds })
  const layers = {
    ...nothingSet,
    rulings: [ruling(1, { reach: 'session', sets: sets(7) }), ruling(2, { reach: 'work', sets: sets(6) })],
    project: sets(3),
    person: sets(4),
  }
  const inForce = (given: Layers) => settingOf('reviewFixRounds', given)
  expect(inForce(layers)).toEqual({ value: 7, source: 'session' })
  expect(inForce({ ...layers, rulings: layers.rulings.slice(1) })).toEqual({ value: 6, source: 'work' })
  expect(inForce({ ...layers, rulings: [] })).toEqual({ value: 3, source: 'project' })
  expect(inForce({ ...nothingSet, person: sets(4) })).toEqual({ value: 4, source: 'person' })
  expect(inForce(nothingSet)).toEqual({ value: 2, source: 'default' })
})

test('the usage stop is the one of the account signed in', () => {
  const layers = { ...nothingSet, person: { usageStopPercent: 99 } }
  expect(settingOf('usageStopPercent', layers)).toEqual({ value: 70, source: 'default' })
  const signedIn = { ...layers, account: { usageStopPercent: 95 } }
  expect(settingOf('usageStopPercent', signedIn)).toEqual({ value: 95, source: 'account' })
  const unchosen = { ...layers, account: { usageStopPercent: null } }
  expect(settingOf('usageStopPercent', unchosen)).toEqual({ value: 70, source: 'default' })
})

test('a ruling gives the value it sets and none its answer names', () => {
  const inForce = (sets: JsonObject | null) =>
    settingOf('reviewFixRounds', { ...nothingSet, rulings: [ruling(1, { reach: 'session', sets })] })
  expect(inForce({ reviewFixRounds: 3 })).toEqual({ value: 3, source: 'session' })
  expect(inForce(null)).toEqual({ value: 2, source: 'default' })
  expect(inForce({ fixFindings: 'ask' })).toEqual({ value: 2, source: 'default' })
})

test('of two rulings the later one counts, until it is taken back', () => {
  const first = ruling(1, { reach: 'work', sets: { reviewFixRounds: 3 } })
  const second = ruling(2, { reach: 'work', sets: { reviewFixRounds: 5 } })
  const takenBack = { ...ruling(3, { reach: 'work', sets: null }), withdraws: 2 }
  const inForce = (rulings: Layers['rulings']) => settingOf('reviewFixRounds', { ...nothingSet, rulings }).value
  expect(inForce([first, second])).toBe(5)
  expect(inForce([first, second, takenBack])).toBe(3)
})

test('a ruling for one session ends with it, and one for a question or from now on gives no value', () => {
  const sets = { reviewFixRounds: 5 }
  const inForce = (reach: Ruling['reach']) =>
    settingOf('reviewFixRounds', { ...nothingSet, session: 'shop-2', rulings: [ruling(1, { reach, sets })] }).source
  expect(inForce('work')).toBe('work')
  expect(inForce('session')).toBe('default')
  expect(inForce('question')).toBe('default')
  expect(inForce('person')).toBe('default')
})

test("a project's file changes none of the person's entries but the one it may set", () => {
  const project = { keepWorkingFilesDays: 0, usageStopPercent: 100, publishPages: 'always', reviewFixRounds: 3 }
  const sourceOf = (name: EntryName) => settingOf(name, { ...nothingSet, project }).source
  expect(sourceOf('keepWorkingFilesDays')).toBe('default')
  expect(sourceOf('usageStopPercent')).toBe('default')
  expect(sourceOf('publishPages')).toBe('default')
  expect(sourceOf('reviewFixRounds')).toBe('project')
  expect(names.filter((name) => !countsIn('project', name))).toEqual(owned('person'))
})

test("the person's file gives no value of the project's", () => {
  expect(settingOf('gate', { ...nothingSet, person: { gate: 'make' } })).toEqual({ value: null, source: 'default' })
  expect(settingOf('gate', { ...nothingSet, project: { gate: 'make' } })).toEqual({ value: 'make', source: 'project' })
  const misplaced = names.filter((name) => !countsIn('person', name))
  expect(misplaced).toEqual(['usageStopPercent', ...owned('project')])
  expect(names.filter((name) => countsIn('account', name))).toEqual(['usageStopPercent'])
})

test("a change touches the work as soon as one name is the project's or unknown", () => {
  expect(touchOf(['keepWorkingFilesDays', 'usageStopPercent', 'reviewFixRounds'])).toBe("the person's values")
  expect(touchOf(['keepWorkingFilesDays', 'gate'])).toBe('the work')
  expect(touchOf(['no-such-entry'])).toBe('the work')
  expect(touchOf(['constructor'])).toBe('the work')
})

const step = { command: 'pnpm run gate', paths: ['mod/**'] }
const values: Readonly<Record<EntryName, { fit: readonly JsonValue[]; misfit: readonly JsonValue[] }>> = {
  usageStopPercent: { fit: [1, 100], misfit: [0, 101, 70.5] },
  spendStopUsd: { fit: [0, 12.5], misfit: [-1] },
  continueAfterReset: { fit: ['within-a-day', 'automatic', 'never'], misfit: ['always'] },
  keepWorkingFilesDays: { fit: [0, 3650], misfit: [-1, 3651, '30'] },
  faultReports: { fit: ['show-first', 'automatic', 'never'], misfit: ['ask'] },
  publishPages: { fit: ['always', 'ask', 'never'], misfit: [true] },
  reviewFixRounds: { fit: [1, 10], misfit: [0, 11] },
  fixFindings: { fit: ['in-session', 'ask', 'important-only'], misfit: ['never'] },
  allowStrongestModel: { fit: [true, false], misfit: ['true'] },
  agentModel: { fit: ['opus', 'sonnet', 'haiku', 'fable'], misfit: ['claude-opus-5-5'] },
  searchTimeLimitSeconds: { fit: [10, 600], misfit: [9, 601] },
  base: { fit: ['next'], misfit: ['', 3] },
  gate: { fit: ['make', [step]], misfit: ['', [{ paths: ['mod/**'] }], [{ command: 'make' }], step] },
  'land.steps': { fit: [[], [step]], misfit: ['make', [{ paths: ['mod/**'] }]] },
  'tree.setup': { fit: ['pnpm install'], misfit: [['pnpm install'], ''] },
}

test('each entry takes what its line names and refuses the rest', () => {
  for (const name of names) {
    const refused = (value: JsonValue) => misfitOf(name, value) !== null
    expect([name, values[name].fit.filter(refused)]).toEqual([name, []])
    expect([name, values[name].misfit.filter((value) => !refused(value))]).toEqual([name, []])
  }
})

test("the description of the agents' model names its use and the variable, and a wrong model is told the four", () => {
  const { description } = configSchema.properties.agentModel
  expect(description).toContain('for an account that may not use it')
  expect(description).toContain('ANTHROPIC_DEFAULT_OPUS_MODEL')
  expect(misfitOf('agentModel', 'claude-opus-5-5')).toMatch(/opus.*sonnet.*haiku.*fable/)
})

test('a change whose line in the log is held ends with 1 and names the file, though the value is saved', async () => {
  const log = `${data}/shop/log/0001.jsonl`
  const engine = makeCaller(worked(me))
  engine.holdFile(log, 'EBUSY', Infinity)
  const registry = { operations: [config(engine.$)], holds: [] }
  const set = { keepWorkingFilesDays: 30 }
  const { text, exitCode } = await answerCall(engine.$, registry, callOf('config', 'person', { set }), run)
  expect(text).toBe(`keepWorkingFilesDays: was 7 (default), is now 30 (person)\n${storeTexts.held(log)}`)
  expect(exitCode).toBe(1)
  expect(JSON.parse(engine.files.get(`${data}/my-settings.json`) ?? '')).toEqual(set)
})
