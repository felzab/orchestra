import { expect, test } from 'claude-code/testing'
import { configSchema, countsIn, type EntryName, isEntry, type Layers, settingOf, touchOf } from '../mod/core/config.ts'
import { findMisfit } from '../mod/core/json-schema.ts'
import type { Ruling } from '../mod/core/records.ts'
import type { JsonObject, JsonValue } from '../mod/core/types.ts'

const names = Object.keys(configSchema.properties).filter(isEntry)
/** What does not fit in a file that holds this one value. */
const misfitOf = (name: EntryName, value: JsonValue) => findMisfit(configSchema, { [name]: value })
const owned = (owner: string) => names.filter((name) => configSchema.properties[name]['x-owner'] === owner)

const nothingSet: Layers = {
  session: 'shop-1',
  rulings: [],
  project: {},
  person: {},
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
  note: null,
  replaces: null,
  ...given,
})

test('a name every object has is no entry', () => {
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
  const sets = (agentModel: string) => ({ agentModel })
  const layers = {
    ...nothingSet,
    rulings: [ruling(1, { reach: 'session', sets: sets('haiku') }), ruling(2, { reach: 'work', sets: sets('sonnet') })],
    person: sets('fable'),
  }
  const inForce = (given: Layers) => settingOf('agentModel', given)
  expect(inForce(layers)).toEqual({ value: 'haiku', source: 'session' })
  expect(inForce({ ...layers, rulings: layers.rulings.slice(1) })).toEqual({ value: 'sonnet', source: 'work' })
  expect(inForce({ ...layers, rulings: [] })).toEqual({ value: 'fable', source: 'person' })
  expect(inForce(nothingSet)).toEqual({ value: 'opus', source: 'default' })
})

test('a ruling gives the value it sets and none its answer names', () => {
  const inForce = (sets: JsonObject | null) =>
    settingOf('agentModel', { ...nothingSet, rulings: [ruling(1, { reach: 'session', sets })] })
  expect(inForce({ agentModel: 'haiku' })).toEqual({ value: 'haiku', source: 'session' })
  expect(inForce(null)).toEqual({ value: 'opus', source: 'default' })
  expect(inForce({ thoroughness: 'quick' })).toEqual({ value: 'opus', source: 'default' })
})

test('of two rulings the later one counts, until it is taken back', () => {
  const first = ruling(1, { reach: 'work', sets: { agentModel: 'haiku' } })
  const second = ruling(2, { reach: 'work', sets: { agentModel: 'sonnet' } })
  const takenBack = { ...ruling(3, { reach: 'work', sets: null }), withdraws: 2 }
  const inForce = (rulings: Layers['rulings']) => settingOf('agentModel', { ...nothingSet, rulings }).value
  expect(inForce([first, second])).toBe('sonnet')
  expect(inForce([first, second, takenBack])).toBe('haiku')
})

test('a value ruled for the session, widened to the work and then taken back is in force no more', () => {
  const sets = { agentModel: 'haiku' }
  const first = ruling(1, { reach: 'session', sets })
  const widened = { ...ruling(2, { reach: 'work', sets }), replaces: 1 }
  const takenBack = { ...ruling(3, { reach: 'work', sets: null }), withdraws: 2 }
  const inForce = (rulings: Layers['rulings']) =>
    settingOf('agentModel', { ...nothingSet, session: 'shop-1', rulings }).source
  expect(inForce([first])).toBe('session')
  expect(inForce([first, widened])).toBe('work')
  expect(inForce([first, widened, takenBack])).toBe('default')
})

test('a ruling for one session ends with it, and one for a question gives no value', () => {
  const sets = { agentModel: 'haiku' }
  const inForce = (reach: Ruling['reach']) =>
    settingOf('agentModel', { ...nothingSet, session: 'shop-2', rulings: [ruling(1, { reach, sets })] }).source
  expect(inForce('work')).toBe('work')
  expect(inForce('session')).toBe('default')
  expect(inForce('question')).toBe('default')
})

test("a project's file changes none of the person's entries", () => {
  const project = { keepWorkingFilesDays: 0, usageStopPercent: 100, publishPages: 'always' }
  const sourceOf = (name: EntryName) => settingOf(name, { ...nothingSet, project }).source
  expect(sourceOf('keepWorkingFilesDays')).toBe('default')
  expect(sourceOf('usageStopPercent')).toBe('default')
  expect(sourceOf('publishPages')).toBe('default')
  expect(names.filter((name) => !countsIn('project', name))).toEqual(owned('person'))
})

test("the person's file gives no value of the project's", () => {
  expect(settingOf('gate', { ...nothingSet, person: { gate: 'make' } })).toEqual({ value: null, source: 'default' })
  expect(settingOf('gate', { ...nothingSet, project: { gate: 'make' } })).toEqual({ value: 'make', source: 'project' })
  const misplaced = names.filter((name) => !countsIn('person', name))
  expect(misplaced).toEqual(owned('project'))
})

test("a change touches the work as soon as one name is the project's or unknown", () => {
  expect(touchOf(['keepWorkingFilesDays', 'usageStopPercent'])).toBe("the person's values")
  expect(touchOf(['keepWorkingFilesDays', 'gate'])).toBe('the work')
  expect(touchOf(['no-such-entry'])).toBe('the work')
  expect(touchOf(['constructor'])).toBe('the work')
})

const step = { command: 'pnpm run gate', paths: ['mod/**'] }
/** A path pattern of a form that matches nothing, so that its command would never run. */
const braces = { command: 'pnpm run gate', paths: ['mod/**', 'src/*.{ts,tsx}'] }
const values: Readonly<Record<EntryName, { fit: readonly JsonValue[]; misfit: readonly JsonValue[] }>> = {
  usageStopPercent: { fit: [1, 100], misfit: [0, 101, 70.5] },
  continueAfterReset: { fit: [true, false], misfit: ['true', 1] },
  keepWorkingFilesDays: { fit: [0, 3650], misfit: [-1, 3651, '30'] },
  faultReports: { fit: ['show-first', 'never'], misfit: ['ask', 'automatic'] },
  publishPages: { fit: ['always', 'ask', 'never'], misfit: [true] },
  thoroughness: { fit: ['auto', 'simple', 'thorough'], misfit: ['quick', 'normal'] },
  agentModel: { fit: ['opus', 'sonnet', 'haiku', 'fable'], misfit: ['claude-opus-5-5'] },
  base: { fit: ['next'], misfit: ['', 3] },
  gate: { fit: ['make', [step]], misfit: ['', [{ paths: ['mod/**'] }], [{ command: 'make' }], step, [braces]] },
  'tree.setup': { fit: ['pnpm install'], misfit: [['pnpm install'], ''] },
}

test('each entry takes what its line names and refuses the rest', () => {
  for (const name of names) {
    const refused = (value: JsonValue) => misfitOf(name, value) !== null
    expect([name, values[name].fit.filter(refused)]).toEqual([name, []])
    expect([name, values[name].misfit.filter((value) => !refused(value))]).toEqual([name, []])
  }
})

test("the description of the agents' model names its use and the variable, a wrong model is told the four, and a wrong path pattern the signs", () => {
  const { description } = configSchema.properties.agentModel
  expect(description).toContain('for an account that may not use it')
  expect(description).toContain('ANTHROPIC_DEFAULT_OPUS_MODEL')
  expect(misfitOf('agentModel', 'claude-opus-5-5')).toMatch(/opus.*sonnet.*haiku.*fable/)
  expect(misfitOf('gate', [braces])).toMatch(/paths.*`\*`, `\*\*` and `\?`/)
})
