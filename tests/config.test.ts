// A change of a setting: whose file it goes into, what is said of it, and what is never saved.
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/work.ts'
import { config } from '../mod/ops/config.ts'
import { approvalTexts } from '../mod/text/gate.ts'
import { configTexts } from '../mod/text/setup.ts'
import { data, inProject, makeCaller, shownIn } from './caller.ts'
import { standIn } from './engine.ts'

const mine = `${data}/my-settings.json`
const projects = '/shop/.claude/orchestra/config.json'

const project = (files: Readonly<Record<string, string>> = {}, work?: Partial<Work>, answers: readonly string[] = []) =>
  inProject(makeCaller({ files, answers, ...(work === undefined ? {} : { work }) }))

test('a change names the old value and the new one, to Claude and to the person, and null gives the default back', async () => {
  const engine = project({ [mine]: '{"usageStopPercent":60,"faultReports":"never"}' })
  const line = 'usageStopPercent: was 60, is now 90'
  expect(await config(engine.$, { set: { usageStopPercent: 90 } })).toEqual({ isDone: true, text: line })
  expect(shownIn(engine)).toEqual([configTexts.byClaude(line)])
  expect((await config(engine.$, { set: { faultReports: null as never } })).text).toBe('faultReports: was never, is now show-first')
  expect(JSON.parse(engine.files.get(mine) ?? '')).toEqual({ usageStopPercent: 90 })
})

test('a word for the work alone goes into its record, comes before the setting, and is named by a later change of that', async () => {
  const engine = project({}, {})
  const { text } = await config(engine.$, { set: { usageStopPercent: 95 }, forThisWork: true })
  expect(text).toBe('usageStopPercent: was 80, is now 95, for this work alone')
  expect([engine.record().settings, engine.files.has(mine)]).toEqual([{ usageStopPercent: 95 }, false])
  expect((await config(engine.$, { set: { usageStopPercent: 70 } })).text).toContain('but 95 stays in force for this work')
  expect((await config(engine.$, {})).text).toContain('usageStopPercent: 95, for this work alone')
  await config(engine.$, { set: { usageStopPercent: null as never }, forThisWork: true })
  expect(engine.record().settings).toEqual({})
  expect(await config(engine.$, { set: { agentModel: 'haiku' }, forThisWork: true })).toEqual({ isDone: false, text: configTexts.notForWork })
  expect(await config(project().$, { set: { usageStopPercent: 95 }, forThisWork: true })).toEqual({ isDone: false, text: configTexts.noWork })
})

test('a damaged file is named and left as it is, and a value in it that does not count is named in the list', async () => {
  const engine = project({ [mine]: '{"usageStopPercent":60' })
  const { isDone, text } = await config(engine.$, { set: { usageStopPercent: 90 } })
  expect([isDone, text.includes(mine), text.endsWith('That file was left as it is.')]).toEqual([false, true, true])
  expect([engine.files.get(mine), shownIn(engine)]).toEqual(['{"usageStopPercent":60', []])
  const { text: list } = await config(project({ [projects]: '{"usageStopPercent":10,"gate":"make\\nfaultReports: never"}' }).$, {})
  expect(list).toContain(`"usageStopPercent" in ${projects}`)
  // The project may be a stranger's, and its command words no line of the list.
  expect(list.split('\n').filter((line) => line.startsWith('faultReports'))).toEqual(['faultReports: show-first'])
})

test('the command of the project is asked about at once, and one with a key in it is saved nowhere', async () => {
  const engine = project({}, {}, [approvalTexts.yes])
  // Claude Code's own look takes whatever stands behind such a name for a key, a variable too.
  const redact = (text: string) => Promise.resolve(text.replace(/TOKEN=\S{6,}/, 'TOKEN=[REDACTED]'))
  const $ = standIn(engine.$, { session: { redact } })
  const { text } = await config($, { set: { gate: 'TOKEN=$DEPLOY_TOKEN make check' } })
  expect([text.includes('gate: was none, is now TOKEN=$DEPLOY_TOKEN make check'), text.includes(configTexts.agreed)]).toEqual([true, true])
  expect([JSON.parse(engine.files.get(projects) ?? ''), engine.asked.length]).toEqual([{ gate: 'TOKEN=$DEPLOY_TOKEN make check' }, 1])

  const away = project({}, { awaySince: '2026-01-02T03:04:05.000Z' })
  expect((await config(away.$, { set: { gate: 'make check' } })).text).toContain(configTexts.unasked(approvalTexts.away))
  expect(away.asked).toEqual([])

  const keyed = project({}, {}, [approvalTexts.yes])
  const key = `ghp_${'a1B2'.repeat(9)}`
  expect(await config(keyed.$, { set: { gate: `TOKEN=${key} make check` } })).toEqual({ isDone: false, text: configTexts.holdsKey })
  expect([keyed.files.has(projects), keyed.asked]).toEqual([false, []])
})

test('a stop of 100 has paid use asked about anew each time, for the work or for good', async () => {
  for (const forThisWork of [true, false]) {
    const engine = project({}, { mayUseCredits: true })
    await config(engine.$, { set: { usageStopPercent: 90 }, forThisWork })
    expect(engine.record().mayUseCredits).toBe(true)
    await config(engine.$, { set: { usageStopPercent: 100 }, forThisWork })
    expect(engine.record().mayUseCredits).toBe(null)
  }
})
