import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/records.ts'
import type { Answer, Caller, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { workTexts } from '../mod/text/work.ts'
import { callOf, data, makeCaller, me, run, shownIn, worked } from './caller.ts'
import type { Engine, Given } from './engine.ts'

// Every value here is made up and put together as the test runs, so that no scanner takes this file for a leak.
const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
/** No shape of orchestra's finds this one, so only Claude Code can. */
const unknown = `plum.${'orchard'.repeat(4)}`
const { removed, notKept } = secretStrings

const shop = `${data}/shop`
const request = ['Make a shop.']

type Redact = (text: string) => Promise<string>
const maskUnknown: Redact = (text) => Promise.resolve(text.replaceAll(unknown, '[REDACTED]'))
const breakDown: Redact = () => Promise.reject(new Error('it broke'))

/** A folder whose Claude Code masks `unknown` alone, unless a test says otherwise. */
function folderOf(given: Given = {}, redact = maskUnknown): Engine {
  const engine = makeCaller({
    ...given,
    files: { '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}', ...given.files },
  })
  const session = { ...engine.$.session, redact }
  const agent = { ...engine.$.agent, list: () => Promise.resolve([]) }
  const $ = { ...engine.$, plugin: { name: 'orchestra', root: '/plugin' }, session, agent }
  return { ...engine, $ }
}

const call = ({ $ }: Engine, operation: string, input: JsonObject, caller: Caller = 'person'): Promise<Answer> =>
  answerCall($, makeRegistry($), callOf(operation, caller, input), run)

const timesIn = (text: string, part: string): number => text.split(part).length - 1
const readWork = ({ files }: Engine): Work => JSON.parse(files.get(`${shop}/work.json`) ?? 'null') as Work

/** Neither a file nor the answer nor what was shown holds one of the values. */
function expectNowhere({ files, logged }: Engine, { text }: Answer, ...values: readonly string[]): void {
  const all = [...files.values(), text, ...logged.map((one) => one.text)].join('\n')
  for (const value of values) expect(all).not.toContain(value)
}

test('a secret in the reason for a way of working is not kept, and the person is told once', async () => {
  const wayReason = `It is small, says Ada: use ${key} and ${unknown}.`
  for (const words of [request, [`Use ${key} for it.`]]) {
    const folder = folderOf()
    const answer = await call(folder, 'open', {
      work: 'shop',
      kind: 'research',
      request: words,
      way: 'simple',
      wayReason,
    })
    expect(answer.exitCode).toBe(0)
    expect(readWork(folder).sessions).toMatchObject([
      { way: 'simple', wayReason: `It is small, says Ada: use ${removed} and ${removed}.` },
    ])
    expect(timesIn(answer.text, notKept)).toBe(1)
    expectNowhere(folder, answer, key, unknown)
  }
})

test('the name of a field that is refused is shown without a secret', async () => {
  for (const caller of ['person', 'coordinator'] as const) {
    const { text, exitCode } = await call(folderOf(), 'open', { work: 'shop', [key]: 'x' }, caller)
    expect(exitCode).toBe(2)
    expect(text).toContain('there is no field')
    expect(text).not.toContain(key)
  }
})

test('the reason of a new level is masked as well', async () => {
  const folder = folderOf()
  await call(folder, 'open', { work: 'shop', kind: 'research', request, way: 'simple' })
  const answer = await call(folder, 'open', { work: 'shop', request: ['It sells tea.'], way: 'thorough', wayReason: `Because of ${key}.` })
  expect(answer.exitCode).toBe(0)
  expect(readWork(folder).sessions).toMatchObject([{ way: 'thorough', wayReason: `Because of ${removed}.` }])
  expect(timesIn(answer.text, notKept)).toBe(1)
  expectNowhere(folder, answer, key)
})

// Where Claude Code's masking breaks

test('a fault of the masking is shown to the person once, whoever called', async () => {
  const fault = 'Orchestra had a fault of its own'
  const input = { work: 'shop', kind: 'research', request, way: 'simple', wayReason: 'It is small.' }
  const ofCoordinator = folderOf({}, breakDown)
  expect(timesIn((await call(ofCoordinator, 'open', input, 'coordinator')).text, fault)).toBe(1)
  await call(ofCoordinator, 'open', input, 'coordinator')
  expect(shownIn(ofCoordinator).filter((text) => text.startsWith(fault))).toHaveLength(1)

  // What the person types is answered with it, so it is not shown beside the answer.
  const typed = folderOf({}, breakDown)
  expect(timesIn((await call(typed, 'open', input)).text, fault)).toBe(1)
  expect(shownIn(typed)).toEqual([])

  const conversations = [{ id: me, title: null, since: '2026-01-02T03:04:05+00:00' }]
  const open = { ...worked(me, { conversations }).files, [`${shop}/request.md`]: '1. Make a shop.\n' }
  const again = folderOf({ files: open }, breakDown)
  const answer = await call(again, 'open', input)
  expect(answer.text).toStartWith(workTexts.openAlready('shop-1', 'shop'))
  expect(timesIn(answer.text, fault)).toBe(1)
})
