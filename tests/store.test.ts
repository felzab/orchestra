import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Form, JsonObject, Scope, Written } from '../mod/core/types.ts'
import {
  appendLine,
  changeJson,
  changeText,
  findRoots,
  forget,
  readEntries,
  readJson,
  readLines,
  readText,
  removeFile,
  sweepLeftovers,
  writeText,
} from '../mod/io/store.ts'
import { storeTexts } from '../mod/text/store.ts'
import { makeEngine } from './engine.ts'
import type { Engine } from './engine.ts'

const data = '/home/ada/.local/share/orchestra'
const cache = '/home/ada/.cache/orchestra'

/** What a handler hands down. `bars` gives what stops a write into a work, asked anew each time. */
function makeScope(
  bars: () => Written | null = () => null,
  msLeft = 30_000,
  signal = new AbortController().signal,
): Scope {
  const roots = { data, cache, passedOver: [] }
  const place = { conversation: 'this-conversation', workspace: '/shop', workspaceKey: '0123456789abcdef', roots }
  return { place, signal, patience: { msLeft }, whatBars: () => Promise.resolve(bars()) }
}

interface Note extends JsonObject {
  readonly words: string
}
const asNote: Form<Note> = (value) =>
  typeof value === 'object' && value !== null && 'words' in value && typeof value.words === 'string'
    ? { kind: 'fits', value: value as Note }
    : { kind: 'misfit', cause: 'broken', reason: '"words" is missing' }

const policy = `${data}/policies/a.json`

test('the two roots are found from what Claude Code says of the computer', async () => {
  const { $ } = makeEngine({ platform: 'windows', env: { USERPROFILE: 'C:\\Users\\ada', XDG_CACHE_HOME: 'D:\\cache' } })
  expect(await findRoots($)).toEqual({
    data: 'C:/Users/ada/.local/share/orchestra',
    cache: 'D:/cache/orchestra',
    passedOver: [],
  })
})

test('a file is written whole under a temporary name beside it and then renamed over the old one', async () => {
  const { $, files, steps } = makeEngine({ files: { [policy]: 'old' } })
  expect(await writeText($, makeScope(), policy, 'new')).toEqual({ kind: 'written' })
  expect([...files]).toEqual([[policy, 'new']])
  const unfinished = /^write (.*)$/.exec(steps[0] ?? '')?.[1] ?? ''
  expect(unfinished.slice(0, policy.length)).toBe(policy)
  expect(unfinished.slice(policy.length)).toMatch(/^\.tmp-[0-9a-f]{8}$/)
  expect(steps).toEqual([`write ${unfinished}`, `rename ${unfinished} ${policy}`])
})

test('a change replaces the fields it names, takes out one that is undefined, and keeps one the form does not know', async () => {
  const { $, files } = makeEngine({ files: { [policy]: '{"words":"old","later":1,"gone":2}' } })
  const written = await changeJson($, makeScope(), policy, asNote, () => ({ words: 'new', gone: undefined }))
  expect(written).toEqual({ kind: 'written' })
  expect(files.get(policy)).toBe('{\n  "words": "new",\n  "later": 1\n}\n')
})

test('a file that is missing is missing, and an empty or broken one is named and never written over', async () => {
  const { $, files, steps } = makeEngine({ files: { [policy]: '', [`${data}/policies/b.json`]: '{"words": "cut' } })
  expect(await readJson($, `${data}/policies/c.json`, asNote)).toEqual({ kind: 'missing' })
  const file = { path: policy, line: null, cause: 'broken', reason: storeTexts.empty }
  expect(await readJson($, policy, asNote)).toEqual({ kind: 'unreadable', file })
  const written = await changeJson($, makeScope(), policy, asNote, () => ({ words: 'new' }))
  expect(written).toEqual({ kind: 'unreadable', file })
  const other = await changeJson($, makeScope(), `${data}/policies/b.json`, asNote, () => ({ words: 'new' }))
  expect(other.kind).toBe('unreadable')
  expect(files.get(policy)).toBe('')
  expect(steps).toEqual([])
})

test('a folder of entries gives those that can be read, names the others and takes no other name', async () => {
  const folder = `${data}/policies`
  const { $ } = makeEngine({
    files: {
      [`${folder}/b.json`]: '{"words":"two"}',
      [`${folder}/a.json`]: '{"words":"one"}',
      [`${folder}/c.json`]: '{"words":"thr',
      [`${folder}/d.json.tmp-0a1b2c3d`]: '{"wor',
    },
  })
  const { items, unreadable } = await readEntries($, folder, asNote)
  expect(items).toEqual([
    { id: 'a', value: { words: 'one' } },
    { id: 'b', value: { words: 'two' } },
  ])
  expect(unreadable.map(({ path, cause }) => [path, cause])).toEqual([[`${folder}/c.json`, 'broken']])
  expect(await readEntries($, `${data}/issues`, asNote)).toEqual({ items: [], unreadable: [] })
})

test('a read that does not come back is given up after 20 seconds', async () => {
  const { $ } = makeEngine()
  const shut = { ...$, fs: { ...$.fs, read: () => new Promise<never>(() => undefined) } }
  const reading = readText(shut, policy)
  await $.clock.sleep(19_999)
  expect(await Promise.race([reading, Promise.resolve('waits')])).toBe('waits')
  await $.clock.sleep(1)
  expect(await reading).toEqual({
    kind: 'unreadable',
    file: { path: policy, line: null, cause: 'slow', reason: storeTexts.slow },
  })
})

/** `$` as it stands while another program holds a file until the clock shows `until`. */
function holdUntil({ $ }: Engine, path: string, until: number): EngineInterface {
  const rename = async (from: string, to: string): Promise<void> => {
    if (to === path && (await $.clock.now()) < until) throw new Error(`orchestra: $.fs.rename(${from}) failed: EPERM`)
    await $.fs.rename(from, to)
  }
  return { ...$, fs: { ...$.fs, rename } }
}

/** `$` with the length of each wait written down. */
function timeWaits($: EngineInterface, waits: number[]): EngineInterface {
  const sleep = (milliseconds: number): Promise<void> => {
    waits.push(milliseconds)
    return $.clock.sleep(milliseconds)
  }
  return { ...$, clock: { ...$.clock, sleep } }
}

const total = (waits: readonly number[]): number => waits.reduce((sum, wait) => sum + wait, 0)
const start = Date.UTC(2026, 0, 2)
const isUnfinished = (path: string): boolean => path.includes('.tmp-')

test('a file freed after 5 seconds is written then, after waits of 50 to 500 milliseconds', async () => {
  const engine = makeEngine({ now: start, files: { [policy]: 'old' } })
  const waits: number[] = []
  const $ = timeWaits(holdUntil(engine, policy, start + 5000), waits)
  expect(await writeText($, makeScope(), policy, 'new')).toEqual({ kind: 'written' })
  expect([...engine.files]).toEqual([[policy, 'new']])
  expect(total(waits)).toBeGreaterThanOrEqual(5000)
  expect(total(waits)).toBeLessThan(5500)
  expect(waits.filter((wait) => wait < 50 || wait > 500)).toEqual([])
  expect(new Set(waits).size).toBeGreaterThan(1)
})

for (const code of ['EPERM', 'EBUSY', 'EACCES'] as const) {
  test(`a rename refused with ${code} is tried again`, async () => {
    const engine = makeEngine()
    engine.holdFile(policy, code, 2)
    expect(await writeText(engine.$, makeScope(), policy, 'new')).toEqual({ kind: 'written' })
    expect([...engine.files]).toEqual([[policy, 'new']])
  })
}

test('a file that is never freed is named after 12 seconds, and its content goes out with the next write', async () => {
  const engine = makeEngine({ now: start, files: { [policy]: 'old' } })
  const waits: number[] = []
  const $ = timeWaits(holdUntil(engine, policy, start + 30_000), waits)
  const scope = makeScope()
  expect(await writeText($, scope, policy, 'new')).toEqual({ kind: 'held', path: policy })
  expect(Math.round(total(waits))).toBe(12_000)
  expect(Math.round(scope.patience.msLeft)).toBe(18_000)
  expect([...engine.files]).toEqual([[policy, 'old']])

  // Still held at the next write, which does not wait for it, and free at the one after.
  const other = `${data}/policies/b.json`
  expect(await writeText($, makeScope(), other, 'one')).toEqual({ kind: 'written' })
  expect(Math.round(total(waits))).toBe(12_000)
  expect(engine.files.get(policy)).toBe('old')
  await engine.$.clock.sleep(18_001)
  expect(await writeText($, makeScope(), other, 'two')).toEqual({ kind: 'written' })
  expect([...engine.files]).toEqual([
    [policy, 'new'],
    [other, 'two'],
  ])
})

test('the waits of one handler share its time, and with none left each step is tried once', async () => {
  const engine = makeEngine({ now: start })
  const waits: number[] = []
  const $ = timeWaits(holdUntil(engine, policy, Infinity), waits)
  const scope = makeScope(() => null, 700)
  expect((await writeText($, scope, policy, 'one')).kind).toBe('held')
  expect(Math.round(total(waits))).toBe(700)
  expect(scope.patience.msLeft).toBeLessThanOrEqual(0)
  waits.length = 0
  engine.steps.length = 0
  expect((await writeText($, scope, policy, 'two')).kind).toBe('held')
  expect(waits).toEqual([])
  expect(engine.steps.filter((step) => step.startsWith('write')).length).toBe(1)
  await removeFile(engine.$, makeScope(), policy)
})

test('the time the tries themselves take counts as time waited', async () => {
  const engine = makeEngine({ now: start })
  const held = holdUntil(engine, policy, Infinity)
  const rename = async (from: string, to: string): Promise<void> => {
    await engine.$.clock.sleep(400)
    await held.fs.rename(from, to)
  }
  const scope = makeScope()
  const slow = { ...held, fs: { ...held.fs, rename } }
  expect((await writeText(slow, scope, policy, 'new')).kind).toBe('held')
  const spent = (await engine.$.clock.now()) - start
  expect(spent).toBeGreaterThanOrEqual(12_000)
  // The last try begins once the time is over.
  expect(spent).toBeLessThan(13_000)
  expect(Math.round(scope.patience.msLeft)).toBeLessThanOrEqual(18_000)
  await removeFile(engine.$, makeScope(), policy)
})

test('a handler that was given up during a wait writes nothing, then or later', async () => {
  const engine = makeEngine({ now: start })
  const given = new AbortController()
  const held = holdUntil(engine, policy, start + 1)
  const sleep = (milliseconds: number): Promise<void> => {
    given.abort()
    return held.clock.sleep(milliseconds)
  }
  const $ = { ...held, clock: { ...held.clock, sleep } }
  expect(
    await writeText(
      $,
      makeScope(() => null, 30_000, given.signal),
      policy,
      'new',
    ),
  ).toEqual({ kind: 'stopped' })
  await writeText(engine.$, makeScope(), `${data}/policies/b.json`, 'other')
  expect([...engine.files.keys()]).toEqual([`${data}/policies/b.json`])
})

test('what another conversation changed while the file was held is kept', async () => {
  const engine = makeEngine({ now: start, files: { [policy]: '{"words":"old"}' } })
  const held = holdUntil(engine, policy, start + 1000)
  const sleep = (milliseconds: number): Promise<void> => {
    engine.files.set(policy, '{"words":"old","theirs":1}')
    return held.clock.sleep(milliseconds)
  }
  const $ = { ...held, clock: { ...held.clock, sleep } }
  expect(await changeJson($, makeScope(), policy, asNote, () => ({ words: 'new' }))).toEqual({ kind: 'written' })
  expect(JSON.parse(engine.files.get(policy) ?? '')).toEqual({ words: 'new', theirs: 1 })
})

test('a file that cannot even be read while it is held is changed once it is free', async () => {
  const { $, files } = makeEngine({ now: start, files: { [policy]: '{"words":"old"}' } })
  const read = async (path: string): Promise<string> => {
    if ((await $.clock.now()) < start + 1000) throw new Error(`orchestra: $.fs.read(${path}) failed: EBUSY`)
    return $.fs.read(path)
  }
  const shut = { ...$, fs: { ...$.fs, read } } as EngineInterface
  expect(await changeJson(shut, makeScope(), policy, asNote, () => ({ words: 'new' }))).toEqual({ kind: 'written' })
  expect(JSON.parse(files.get(policy) ?? '')).toEqual({ words: 'new' })
})

test('an earlier change that is not saved yet is under a later one of the same file', async () => {
  const engine = makeEngine({ now: start, files: { [policy]: '{"words":"old"}' } })
  const first = await changeJson(
    holdUntil(engine, policy, Infinity),
    makeScope(() => null, 0),
    policy,
    asNote,
    () => ({
      words: 'new',
    }),
  )
  expect(first.kind).toBe('held')
  const second = await changeJson(engine.$, makeScope(), policy, asNote, (old) => ({ after: old?.words ?? '' }))
  expect(second.kind).toBe('written')
  expect(JSON.parse(engine.files.get(policy) ?? '')).toEqual({ words: 'new', after: 'new' })
})

test('changes of one file at the same moment are all kept', async () => {
  const { $, files } = makeEngine({ files: { [policy]: '{"words":""}' } })
  const add = (letter: string) =>
    changeJson($, makeScope(), policy, asNote, (old) => ({ words: `${old?.words ?? ''}${letter}` }))
  await Promise.all(['a', 'b', 'c', 'd'].map(add))
  expect(JSON.parse(files.get(policy) ?? '')).toEqual({ words: 'abcd' })
})

test('a failure that is no refusal is thrown, and leaves the old file and no other', async () => {
  const { $, files } = makeEngine({ files: { [policy]: 'old' } })
  const full = { ...$, fs: { ...$.fs, rename: () => Promise.reject(new Error('$.fs.rename(x) failed: ENOSPC')) } }
  await expect(writeText(full, makeScope(), policy, 'new')).rejects.toThrow('ENOSPC')
  await writeText($, makeScope(), `${data}/policies/b.json`, 'other')
  expect(files.get(policy)).toBe('old')
  expect([...files.keys()].filter(isUnfinished)).toEqual([])
})

const work = `${data}/booking-page`

test('a write into a work and each new try of one is asked for first, and no other write', async () => {
  const engine = makeEngine()
  let asked = 0
  const scope = makeScope(() => {
    asked += 1
    return null
  })
  await writeText(engine.$, scope, policy, 'new')
  expect(asked).toBe(0)
  engine.holdFile(`${work}/work.json`, 'EPERM', 2)
  expect(await writeText(engine.$, scope, `${work}/work.json`, '{}')).toEqual({ kind: 'written' })
  expect(asked).toBe(3)
})

test('what is not saved yet is dropped once another conversation has the folder', async () => {
  const engine = makeEngine({ files: { [`${work}/work.json`]: 'theirs' } })
  const held = holdUntil(engine, `${work}/work.json`, Infinity)
  let isOurs = true
  const scope = makeScope(() => (isOurs ? null : { kind: 'stopped' }), 0)
  expect((await writeText(held, scope, `${work}/work.json`, 'ours')).kind).toBe('held')
  isOurs = false
  expect(await writeText(engine.$, scope, `${work}/now.md`, 'ours')).toEqual({ kind: 'stopped' })
  isOurs = true
  await writeText(engine.$, scope, policy, 'new')
  expect(engine.files.get(`${work}/work.json`)).toBe('theirs')
  expect(engine.files.has(`${work}/now.md`)).toBe(false)
})

test('a text a person changed by hand before the write keeps that change', async () => {
  const { $, files } = makeEngine({ files: { [`${data}/private.txt`]: 'Ada\n' } })
  const first = await readText($, `${data}/private.txt`)
  expect(first).toEqual({ kind: 'found', value: 'Ada\n' })
  files.set(`${data}/private.txt`, 'Ada\nGrace\n')
  const written = await changeText($, makeScope(), `${data}/private.txt`, (old) => `${old ?? ''}Edsger\n`)
  expect(written).toEqual({ kind: 'written' })
  expect(files.get(`${data}/private.txt`)).toBe('Ada\nGrace\nEdsger\n')
})

test('a change that answers with nothing writes nothing', async () => {
  const { $, steps } = makeEngine({ files: { [policy]: '{"words":"old"}' } })
  expect(await changeJson($, makeScope(), policy, asNote, () => null)).toEqual({ kind: 'written' })
  expect(await changeText($, makeScope(), policy, () => null)).toEqual({ kind: 'written' })
  expect(steps).toEqual([])
})

test('a file is removed, one that is gone counts as removed, and one that is held is named', async () => {
  const { $, files } = makeEngine({ files: { [policy]: 'old' } })
  const shut = { ...$, fs: { ...$.fs, remove: () => Promise.reject(new Error('$.fs.remove(x) failed: EBUSY')) } }
  expect(
    await removeFile(
      shut,
      makeScope(() => null, 0),
      policy,
    ),
  ).toEqual({ kind: 'held', path: policy })
  expect(await removeFile($, makeScope(), policy)).toEqual({ kind: 'written' })
  expect(await removeFile($, makeScope(), policy)).toEqual({ kind: 'written' })
  expect(files.size).toBe(0)
})

const asLine: Form<JsonObject> = (value) => ({ kind: 'fits', value: value as JsonObject })
const numbersOf = (lines: readonly JsonObject[]): unknown[] => lines.map((line) => line.n)

test('lines past 1 MiB stand in two segments, all there and in order', async () => {
  const { $, files } = makeEngine()
  const filler = 'ü'.repeat(50_000)
  const numbers = Array.from({ length: 15 }, (_, n) => n)
  // Half of them one after the other, and half at the same moment.
  for (const n of numbers.slice(0, 7)) await appendLine($, makeScope(), `${work}/log`, { n, filler })
  await Promise.all(numbers.slice(7).map((n) => appendLine($, makeScope(), `${work}/log`, { n, filler })))
  expect([...files.keys()]).toEqual([`${work}/log/0001.jsonl`, `${work}/log/0002.jsonl`])
  const lines = [...files.values()].map((text) => text.trimEnd().split('\n').length)
  expect(lines).toEqual([11, 4])
  const { items, unreadable } = await readLines($, `${work}/log`, asLine)
  expect([numbersOf(items), unreadable]).toEqual([numbers, []])
  expect(numbersOf((await readLines($, `${work}/log`, asLine, 5)).items)).toEqual([10, 11, 12, 13, 14])
})

test('the open segment is read once, and again after another conversation wrote there', async () => {
  const path = `${data}/atlas/log/0001.jsonl`
  const { $, files } = makeEngine({ files: { [path]: '{"n":1}\n' } })
  let reads = 0
  const read = (file: string): Promise<string> => {
    reads += 1
    return $.fs.read(file)
  }
  const counted = { ...$, fs: { ...$.fs, read } } as EngineInterface
  for (const n of [2, 3]) await appendLine(counted, makeScope(), `${data}/atlas/log`, { n })
  expect(reads).toBe(1)
  files.set(path, `${files.get(path) ?? ''}{"n":4}\n`)
  forget(`${data}/atlas`)
  await appendLine(counted, makeScope(), `${data}/atlas/log`, { n: 5 })
  expect(numbersOf((await readLines($, `${data}/atlas/log`, asLine)).items)).toEqual([1, 2, 3, 4, 5])
})

test('a line whose segment is held goes out with the next write, and is dropped with the folder', async () => {
  const folder = `${data}/harbour/log`
  const engine = makeEngine()
  const held = holdUntil(engine, `${folder}/0001.jsonl`, Infinity)
  const once = makeScope(() => null, 0)
  expect((await appendLine(held, once, folder, { n: 1 })).kind).toBe('held')
  await writeText(engine.$, once, policy, 'new')
  expect(engine.files.get(`${folder}/0001.jsonl`)).toBe('{"n":1}\n')
  expect((await appendLine(held, once, folder, { n: 2 })).kind).toBe('held')
  forget(`${data}/harbour`)
  await appendLine(engine.$, once, folder, { n: 3 })
  expect(engine.files.get(`${folder}/0001.jsonl`)).toBe('{"n":1}\n{"n":3}\n')
})

test('a single file of lines gets its line, and an empty one is named and left', async () => {
  const path = `${work}/rulings.jsonl`
  const { $, files } = makeEngine()
  for (const n of [1, 2]) await appendLine($, makeScope(), path, { n })
  expect(files.get(path)).toBe('{"n":1}\n{"n":2}\n')
  files.set(path, '')
  expect((await appendLine($, makeScope(), path, { n: 3 })).kind).toBe('unreadable')
  expect(files.get(path)).toBe('')
  expect((await readLines($, `${work}/none.jsonl`, asLine)).items).toEqual([])
})

test('temporary files and results go once they are a day old, and only from folders of orchestra', async () => {
  const left = '.tmp-0a1b2c3d'
  const old = [
    `${data}/my-settings.json${left}`,
    `${data}/policies/a.json${left}`,
    `${data}/waiting/0123456789abcdef/booking-page-1.json${left}`,
    `${data}/booking-page/work.json${left}`,
    `${data}/booking-page/log/0001.jsonl${left}`,
    `${cache}/results/status-20260101T000000Z.txt`,
    `${cache}/doctor/a.json${left}`,
  ]
  const kept = [
    `${data}/booking-page/work.json`,
    `${data}/booking-page/log/0001.jsonl`,
    `${data}/policies/a.json`,
    `${data}/policies/b.json.tmp-mine`,
    `${data}/holiday/photo.jpg${left}`,
    `${cache}/booking-page/one/pages/a.html${left}`,
  ]
  const young = [`${data}/policies/c.json${left}`, `${cache}/results/status-20260103T000000Z.txt`]
  const now = Date.UTC(2026, 0, 4)
  const day = 24 * 60 * 60 * 1000
  const files = Object.fromEntries([...old, ...kept, ...young].map((path) => [path, 'x']))
  const engine = makeEngine({ now, files })
  for (const path of [...old, ...kept]) engine.changedAt.set(path, now - 2 * day)
  for (const path of young) engine.changedAt.set(path, now - day + 1)
  await sweepLeftovers(engine.$, makeScope())
  expect([...engine.files.keys()].sort()).toEqual([...kept, ...young].sort())
})

test('the sweep leaves a work alone once another conversation has the folder', async () => {
  const path = `${work}/work.json.tmp-0a1b2c3d`
  const engine = makeEngine({ now: start, files: { [`${work}/work.json`]: '{}', [path]: 'x' } })
  await sweepLeftovers(
    engine.$,
    makeScope(() => ({ kind: 'stopped' })),
  )
  expect(engine.files.has(path)).toBe(true)
})

const otherFile = `${data}/policies/other.json`
const none = (): null => null

/** The scope of a conversation that went on in the same process, as after a `/clear`. */
function asConversation(scope: Scope, conversation: string): Scope {
  return { ...scope, place: { ...scope.place, conversation } }
}

test('a claim on a folder that was refused never lands later, over a newer one or over none', async () => {
  const claim = `${data}/held/0123456789abcdef.json`
  const engine = makeEngine({ files: { [claim]: 'old' } })
  const held = holdUntil(engine, claim, Infinity)
  expect(await writeText(held, makeScope(none, 0), claim, 'mine')).toEqual({ kind: 'held', path: claim })
  engine.files.set(claim, 'theirs')
  await writeText(engine.$, makeScope(), otherFile, 'x')
  expect(engine.files.get(claim)).toBe('theirs')

  const remove = () => Promise.reject(new Error('$.fs.remove(x) failed: EBUSY'))
  const shut = { ...engine.$, fs: { ...engine.$.fs, remove } }
  expect(await removeFile(shut, makeScope(none, 0), claim)).toEqual({ kind: 'held', path: claim })
  await writeText(engine.$, makeScope(), otherFile, 'y')
  expect(engine.files.get(claim)).toBe('theirs')
})

test('a change that waits goes on waiting while its file is empty', async () => {
  const engine = makeEngine({ files: { [policy]: '{"words":"old"}' } })
  const change = () => ({ words: 'new' })
  const told = await changeJson(holdUntil(engine, policy, Infinity), makeScope(none, 0), policy, asNote, change)
  expect(told.kind).toBe('held')
  engine.files.set(policy, '')
  await writeText(engine.$, makeScope(), otherFile, 'x')
  expect(engine.files.get(policy)).toBe('')
  engine.files.set(policy, '{"words":"old","theirs":1}')
  await writeText(engine.$, makeScope(), otherFile, 'y')
  expect(JSON.parse(engine.files.get(policy) ?? '')).toEqual({ words: 'new', theirs: 1 })
})

test('a file that cannot be read for another reason is named at once, without a wait', async () => {
  const { $ } = makeEngine({ files: { [policy]: '{"words":"old"}' } })
  const waits: number[] = []
  for (const end of ['failed: EISDIR', 'refused: over 4194304 bytes']) {
    const read = () => Promise.reject(new Error(`orchestra: $.fs.read(x) ${end}`))
    const odd = timeWaits({ ...$, fs: { ...$.fs, read } }, waits)
    expect((await changeJson(odd, makeScope(), policy, asNote, () => ({ words: 'new' }))).kind).toBe('unreadable')
  }
  expect(waits).toEqual([])
})

test('a handler given up, or a folder taken, while the file is read writes nothing', async () => {
  const path = `${data}/meadow/work.json`
  const { $, files } = makeEngine({ files: { [path]: '{"words":"old"}' } })
  const given = new AbortController()
  let isTaken = false
  const during = (act: () => void): EngineInterface => {
    const read = (file: string): Promise<string> => {
      act()
      return $.fs.read(file)
    }
    return { ...$, fs: { ...$.fs, read } } as EngineInterface
  }
  const change = () => ({ words: 'new' })
  const abort = during(() => {
    given.abort()
  })
  const stopped = { kind: 'stopped' } as const
  expect(await changeJson(abort, makeScope(none, 0, given.signal), path, asNote, change)).toEqual(stopped)
  const take = during(() => {
    isTaken = true
  })
  expect(
    await changeJson(
      take,
      makeScope(() => (isTaken ? stopped : null)),
      path,
      asNote,
      change,
    ),
  ).toEqual(stopped)
  expect(files.get(path)).toBe('{"words":"old"}')
})

test('a change that throws takes no other with it, at its first try or at a later one', async () => {
  const engine = makeEngine({ files: { [policy]: '{"words":""}' } })
  const add = (letter: string) =>
    changeJson(engine.$, makeScope(), policy, asNote, (old) => {
      if (letter === 'x') throw new Error('x is no letter')
      return { words: `${old?.words ?? ''}${letter}` }
    })
  const ends = await Promise.allSettled(['a', 'x', 'b'].map(add))
  expect(ends.map(({ status }) => status)).toEqual(['fulfilled', 'rejected', 'fulfilled'])
  expect(JSON.parse(engine.files.get(policy) ?? '')).toEqual({ words: 'ab' })

  let isGone = false
  const told = await changeJson(holdUntil(engine, policy, Infinity), makeScope(none, 0), policy, asNote, () => {
    if (isGone) throw new Error('there is nothing to change')
    return { words: 'kept' }
  })
  expect(told.kind).toBe('held')
  isGone = true
  await writeText(engine.$, makeScope(), otherFile, 'x')
  expect(await add('c')).toEqual({ kind: 'written' })
  expect(JSON.parse(engine.files.get(policy) ?? '')).toEqual({ words: 'abc' })
})

for (const code of ['ENOSPC', 'EACCES']) {
  test(`an unfinished file that could not be written whole goes, and its ${code} is thrown`, async () => {
    const { $, files } = makeEngine({ files: { [policy]: 'old' } })
    const write = async (path: string, text: string): Promise<void> => {
      await $.fs.write(path, text.slice(0, 1))
      throw new Error(`orchestra: $.fs.write(${path}) failed: ${code}`)
    }
    const full = { ...$, fs: { ...$.fs, write } } as EngineInterface
    await expect(writeText(full, makeScope(), policy, 'new')).rejects.toThrow(code)
    expect([...files]).toEqual([[policy, 'old']])
  })
}

test('lines somebody else wrote into the open segment stay, though nobody said so', async () => {
  const folder = `${data}/quarry/log`
  const path = `${folder}/0001.jsonl`
  const { $, files, changedAt } = makeEngine()
  await appendLine($, makeScope(), folder, { n: 1 })
  files.set(path, `${files.get(path) ?? ''}{"n":2}\n`)
  await appendLine($, makeScope(), folder, { n: 3 })
  expect(files.get(path)).toBe('{"n":1}\n{"n":2}\n{"n":3}\n')
  // A line mended by hand can be as long as before, and then the time alone tells.
  files.set(path, '{"n":1}\n{"n":2}\n{"n":9}\n')
  changedAt.set(path, 1)
  await appendLine($, makeScope(), folder, { n: 4 })
  expect(files.get(path)).toBe('{"n":1}\n{"n":2}\n{"n":9}\n{"n":4}\n')
})

test('a line not saved yet goes on waiting while nobody can say who has the folder', async () => {
  const path = `${data}/weir/log/0001.jsonl`
  const engine = makeEngine()
  const file = { path: `${data}/held/a.json`, line: null, cause: 'held', reason: 'x' } as const
  let bar: Written | null = null
  const maker = makeScope(() => bar, 0)
  await appendLine(holdUntil(engine, path, Infinity), maker, `${data}/weir/log`, { n: 1 })
  bar = { kind: 'unreadable', file }
  await writeText(engine.$, makeScope(), otherFile, 'x')
  expect([engine.files.has(path), engine.logged]).toEqual([false, []])
  bar = null
  await writeText(engine.$, makeScope(), otherFile, 'y')
  expect(engine.files.get(path)).toBe('{"n":1}\n')
})

test('lines that are not saved yet are read behind those of the disk', async () => {
  const folder = `${data}/orchard/ledger`
  const single = `${data}/orchard/rulings.jsonl`
  const engine = makeEngine({ files: { [single]: '{"n":1}\n' } })
  const once = makeScope(none, 0)
  const held = holdUntil({ ...engine, $: holdUntil(engine, `${folder}/0001.jsonl`, Infinity) }, single, Infinity)
  for (const path of [folder, single]) {
    expect((await appendLine(held, once, path, { n: 2 })).kind).toBe('held')
    expect((await appendLine(held, once, path, { n: 3 })).kind).toBe('held')
  }
  expect(numbersOf((await readLines(engine.$, folder, asLine)).items)).toEqual([2, 3])
  expect(numbersOf((await readLines(engine.$, folder, asLine, 1)).items)).toEqual([3])
  expect(numbersOf((await readLines(engine.$, single, asLine)).items)).toEqual([1, 2, 3])
  await writeText(engine.$, once, otherFile, 'x')
  expect(engine.files.get(single)).toBe('{"n":1}\n{"n":2}\n{"n":3}\n')
  expect(numbersOf((await readLines(engine.$, folder, asLine)).items)).toEqual([2, 3])
})

test('a segment that holds blank lines alone takes the next line', async () => {
  const folder = `${data}/canal/log`
  const { $, files } = makeEngine({ files: { [`${folder}/0001.jsonl`]: '\n' } })
  expect(await readLines($, folder, asLine)).toEqual({ items: [], unreadable: [] })
  expect(await appendLine($, makeScope(), folder, { n: 1 })).toEqual({ kind: 'written' })
  expect(files.get(`${folder}/0001.jsonl`)).toBe('\n{"n":1}\n')
  expect(await readLines($, folder, asLine)).toEqual({ items: [{ n: 1 }], unreadable: [] })
})

for (const [who, conversation, isTaken] of [
  ['the same conversation', 'this-conversation', false],
  ['a conversation that went on after a clear', 'the-next-conversation', false],
  ['the record of a fault, which nothing bars,', 'this-conversation', true],
] as const) {
  const lands = conversation === 'this-conversation' && !isTaken
  test(`a line not saved yet is ${lands ? 'written' : 'dropped'} where ${who} writes next${isTaken ? ' and the folder was taken' : ''}`, async () => {
    const folder = `${data}/mill-${String(isTaken)}-${conversation}/log`
    const path = `${folder}/0001.jsonl`
    const engine = makeEngine({ files: { [path]: '{"n":1}\n' } })
    let hasFolder = true
    const maker = makeScope(() => (hasFolder ? null : { kind: 'stopped' }), 0)
    expect((await appendLine(holdUntil(engine, path, Infinity), maker, folder, { n: 2 })).kind).toBe('held')
    hasFolder = !isTaken
    const writer = asConversation(makeScope(none, 0), conversation)
    for (const text of ['x', 'y']) await writeText(engine.$, writer, otherFile, text)
    expect(engine.files.get(path)).toBe(lands ? '{"n":1}\n{"n":2}\n' : '{"n":1}\n')
    expect(engine.logged).toEqual(lands ? [] : [{ text: storeTexts.dropped(path), to: 'debug' }])
  })
}
