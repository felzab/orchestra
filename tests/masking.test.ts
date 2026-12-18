import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/records.ts'
import type { Answer, Caller, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { workTexts } from '../mod/text/work.ts'
import { callOf, data, held, makeCaller, me, recorded, run, shownIn, worked } from './caller.ts'
import type { Engine, Given } from './engine.ts'

// Every value here is made up and put together as the test runs, so that no scanner takes this file for a leak.
const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
/** No shape of orchestra's finds this one, so only Claude Code can. */
const unknown = `plum.${'orchard'.repeat(4)}`
const { removed, notKept } = secretStrings

const shop = `${data}/shop`
const byHandPath = `${shop}/byhand.md`
const logPath = `${shop}/log/0001.jsonl`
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
  const $ = { ...engine.$, plugin: { name: 'orchestra', root: '/plugin' }, session }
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
    const answer = await call(folder, 'open', { work: 'shop', kind: 'build', request: words, way: 'small', wayReason })
    expect(answer.exitCode).toBe(0)
    expect(readWork(folder).sessions).toMatchObject([
      { way: 'small', wayReason: `It is small, says Ada: use ${removed} and ${removed}.` },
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

test('a password in the request that Claude Code finds is not kept', async () => {
  const password = 'Sommer' + '2026!'
  const folder = folderOf({}, (text) => Promise.resolve(text.replace(password, '[REDACTED]')))
  const words = [`The test system takes password: ${password}`]
  const answer = await call(folder, 'open', { work: 'shop', kind: 'build', request: words })
  expect(folder.files.get(`${shop}/request.md`)).toBe(`1. The test system takes password: ${removed}\n`)
  expect(timesIn(answer.text, notKept)).toBe(1)
  expectNowhere(folder, answer, password)
})

test('a word of the request that Claude Code takes for a secret stays', async () => {
  const words = 'Passwords: at least 12 characters.'
  const folder = folderOf({}, (text) => Promise.resolve(text.replace(' at ', ' [REDACTED] ')))
  const { text } = await call(folder, 'open', { work: 'shop', kind: 'build', request: [words] })
  expect(folder.files.get(`${shop}/request.md`)).toBe(`1. ${words}\n`)
  expect(text).not.toContain(notKept)
})

/** A work whose first session has ended and whose second is planned. */
const betweenSessions = (): Given => ({
  files: {
    ...worked(me, { end: '2026-01-02T03:04:05+00:00' }).files,
    [`${shop}/plan.json`]: JSON.stringify({
      format: 1,
      sessions: [{ number: 2, name: 'shop-2', state: 'planned', specification: null, preconditions: [] }],
    }),
  },
})

test('the reason of a planned session is masked as well, also where its log cannot be written', async () => {
  const input = { work: 'shop', session: 'shop-2', way: 'small', wayReason: `Because of ${key}.` }
  for (const isHeld of [false, true]) {
    const folder = folderOf(betweenSessions())
    if (isHeld) folder.holdFile(logPath, 'EPERM', 1000)
    const answer = await call(folder, 'open', input)
    expect(answer.exitCode).toBe(isHeld ? 1 : 0)
    expect(readWork(folder).sessions.at(-1)).toMatchObject({ name: 'shop-2', wayReason: `Because of ${removed}.` })
    expect(timesIn(answer.text, notKept)).toBe(1)
    expectNowhere(folder, answer, key)
  }
})

test('the steps by hand say that no secret is written down', async () => {
  const folder = folderOf()
  const fs = { ...folder.$.fs, write: () => Promise.reject(new Error('no space left')) }
  const $ = { ...folder.$, fs } as unknown as EngineInterface
  const { text, exitCode } = await call({ ...folder, $ }, 'open', { work: 'shop', kind: 'build', request })
  expect(exitCode).toBe(1)
  expect(text).toContain(`Write no key, password or other secret into either file, and put "${removed}" in its place.`)
})

// What was done by hand

const line = (what: string, operation = 'amend'): string =>
  `- 2026-01-02T01:00:00+00:00 · ${operation} · ${what} · request.md`
const withLines = (...lines: readonly string[]): Given => ({
  files: { ...worked(me).files, [byHandPath]: `${lines.join('\n')}\n` },
})
const textsIn = ({ files }: Engine): unknown[] =>
  (files.get(logPath) ?? '')
    .split('\n')
    .filter((one) => one !== '')
    .map((one) => JSON.parse(one) as { kind: string; text?: string })
    .filter(({ kind }) => kind === 'byHand')
    .map(({ text }) => text)

test('a line done by hand is logged and shown without its secret, and leaves the file', async () => {
  const folder = folderOf(withLines(line(`use ${key}`), line(`and ${unknown}`), line('nothing')))
  const answer = await call(folder, 'begin', {})
  const clean = [line(`use ${removed}`), line(`and ${removed}`), line('nothing')].map((one) => one.slice(2))
  expect(textsIn(folder)).toEqual(clean)
  expect(answer.text).toContain(`${workTexts.byHandNoted(byHandPath)}\n${clean.map((one) => `> ${one}`).join('\n')}`)
  expect(folder.files.get(byHandPath)).toBe('')
  expect(timesIn(answer.text, notKept)).toBe(1)
  expectNowhere(folder, answer, key, unknown)
})

test('a line that stays in the file stays there without its secret', async () => {
  const ruling = (secret: string): string => line(`"Use ${secret}"`, 'rule')
  const folder = folderOf(withLines(ruling(key)))
  const answer = await call(folder, 'begin', {})
  expect(answer.text).toContain(`${workTexts.byHandForPerson(byHandPath)}\n> ${ruling(removed).slice(2)}`)
  expect(folder.files.get(byHandPath)).toBe(`${ruling(removed)}\n`)
  expect(timesIn(answer.text, notKept)).toBe(1)
  expectNowhere(folder, answer, key)

  const unlogged = folderOf(withLines(line(`use ${key}`)))
  unlogged.files.set(`${shop}/work.json`, JSON.stringify({ ...recorded, sessions: [] }))
  const second = await call(unlogged, 'begin', {})
  expect(second.text).toContain(workTexts.byHandNotLogged(byHandPath))
  expect(unlogged.files.get(byHandPath)).toBe(`${line(`use ${removed}`)}\n`)
  expectNowhere(unlogged, second, key)
})

test('a private key that runs over several lines of the file goes whole', async () => {
  const edge = (word: string): string => ['-----', word, ' PRIVATE ', 'KEY-----'].join('')
  const body = ['MIIEvQIBADANBgkqhkiG9w0BAQEFAASC', 'Zq7Rw2Lx9Tb4Zq7Rw2Lx9Tb4Zq7Rw2Lx']
  const folder = folderOf(withLines(line([`use ${edge('BEGIN')}`, ...body, edge('END')].join('\n')), line('nothing')))
  const answer = await call(folder, 'begin', {})
  expect(textsIn(folder)).toEqual([line(`use ${removed}`).slice(2), line('nothing').slice(2)])
  expect(folder.files.get(byHandPath)).toBe('')
  expectNowhere(folder, answer, ...body)
})

test('a line that comes into the file meanwhile stays beside one whose secret was taken out', async () => {
  const folder = folderOf(withLines(line(`use ${key}`)))
  const late = `${line('late')}\n`
  const rename = async (from: string, to: string): Promise<void> => {
    await folder.$.fs.rename(from, to)
    if (to === logPath && textsIn(folder).length === 1 && !folder.files.get(byHandPath)?.includes(late))
      folder.files.set(byHandPath, `${line(`use ${key}`)}\n${late}`)
  }
  const $ = { ...folder.$, fs: { ...folder.$.fs, rename } }
  const answer = await call({ ...folder, $ }, 'begin', {})
  expect(folder.files.get(byHandPath)).toBe(late)
  expectNowhere(folder, answer, key)
})

// Where Claude Code's masking breaks

test('a fault of the masking is shown to the person once, whoever called', async () => {
  const fault = 'Orchestra had a fault of its own'
  const input = { work: 'shop', kind: 'build', request, way: 'small', wayReason: 'It is small.' }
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

  const begun = folderOf(withLines(line('nothing')), breakDown)
  expect(timesIn((await call(begun, 'begin', {})).text, fault)).toBe(1)
  expect(begun.files.has(held)).toBe(true)
})
