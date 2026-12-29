// What a setting is, by who gave it: the work, the person or the project.
import { expect, test } from 'claude-code/testing'
import { configSchema, defaultsOn } from '../mod/core/settings.ts'
import { findMisfit } from '../mod/core/schema.ts'
import { changeSettings, readSettings } from '../mod/io/settings.ts'
import { data } from './caller.ts'
import { makeEngine } from './engine.ts'

const mine = `${data}/my-settings.json`
const projects = '/shop/.claude/orchestra/config.json'

const sit = (files: Readonly<Record<string, string>>) => makeEngine({ env: { HOME: '/home/ada' }, files })

test('each setting has a default that its own line takes, and the stop is 95 on Ultra alone', () => {
  // `gate` is what a project has or has not.
  const { gate, ...defaults } = defaultsOn(null)
  expect([gate, findMisfit(configSchema, defaults)]).toEqual([null, null])
  expect([defaultsOn('max_20x').usageStopPercent, defaultsOn('max_5x').usageStopPercent]).toEqual([95, 80])
})

test('what the person set for the work comes first, then the file of whoever a setting belongs to, then the default', async () => {
  const { $ } = sit({ [mine]: '{"usageStopPercent":60}', [projects]: '{"gate":"make check"}' })
  const { values, person, project } = await readSettings($, '/shop', { settings: {} })
  expect([values.usageStopPercent, values.gate, values.agentModel]).toEqual([60, 'make check', 'opus'])
  expect([person.isThere, project.isThere, person.wrong, project.wrong]).toEqual([true, true, [], []])
  const ofWork = await readSettings($, '/shop', { settings: { usageStopPercent: 90 } })
  expect(ofWork.values.usageStopPercent).toBe(90)
})

test('a value that does not count costs itself alone, and is named with its file', async () => {
  const { $ } = sit({
    [mine]: '{"usageStopPercent":"planted","faultReports":"never","gate":"make","colour":1}',
    [projects]: '{"usageStopPercent":10}',
  })
  const { values, person, project } = await readSettings($, '/shop', null)
  expect([values.usageStopPercent, values.faultReports, values.gate]).toEqual([80, 'never', null])
  expect(person.wrong.length).toBe(3)
  for (const name of ['usageStopPercent', 'gate', 'colour']) expect(person.wrong.join()).toContain(`"${name}"`)
  expect(person.wrong.join()).not.toContain('planted')
  expect([project.wrong.length, project.wrong[0]?.includes(projects)]).toEqual([1, true])
})

test('a file cut in half or without an object gives every setting its default, is named, and is never written over', async () => {
  for (const text of ['{"usageStopPercent":60', '', '[]', '3']) {
    const { $, files } = sit({ [mine]: text })
    const { values, person } = await readSettings($, '/shop', null)
    expect([values.usageStopPercent, person.wrong.length, person.wrong[0]?.includes(mine)]).toEqual([80, 1, true])
    await expect(changeSettings($, 'person', '/shop', { faultReports: 'never' })).rejects.toThrow(mine)
    expect(files.get(mine)).toBe(text)
  }
})

test('a change keeps whatever else stands in the file, and null takes a value out', async () => {
  const { $, files } = sit({ [mine]: '\uFEFF{"usageStopPercent":60,"colour":1}' })
  await changeSettings($, 'person', '/shop', { faultReports: 'never', usageStopPercent: null })
  expect(JSON.parse(files.get(mine) ?? '')).toEqual({ colour: 1, faultReports: 'never' })
  await changeSettings($, 'project', '/shop', {})
  expect(files.get(projects)).toBe('{}\n')
})
