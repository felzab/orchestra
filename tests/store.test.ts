import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Form, JsonObject, Scope, Written } from '../mod/core/types.ts'
import {
  appendLine,
  changeJson,
  changeText,
  createText,
  findRoots,
  isOwnWrite,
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
  const mac = makeEngine({ platform: 'macos', env: { HOME: '/Users/ada' } })
  expect((await findRoots(mac.$)).data).toBe('/Users/ada/Library/Application Support/orchestra')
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

test("a file stands as orchestra left it until somebody else writes or removes it, and another's file never does", async () => {
  const own = `${data}/shop/work.json`
  const { $, files, changedAt } = makeEngine({ files: { [policy]: 'theirs' } })
  const standing = async (path: string) => {
    const now = await $.fs.stat(path).catch(() => null)
    return isOwnWrite(path, now)
  }
  expect(await standing(policy)).toBe(false)
  await writeText($, makeScope(), own, 'ours')
  expect(await standing(own)).toBe(true)
  // The same size at another time, another size at the same time, and none at all.
  const wrote = changedAt.get(own) ?? 0
  changedAt.set(own, wrote + 1)
  expect(await standing(own)).toBe(false)
  changedAt.set(own, wrote)
  files.set(own, 'theirs')
  expect(await standing(own)).toBe(false)
  files.delete(own)
  expect(await standing(own)).toBe(false)

  await writeText($, makeScope(), own, 'ours')
  await removeFile($, makeScope(), own)
  expect(await standing(own)).toBe(true)
  files.set(own, 'theirs')
  expect(await standing(own)).toBe(false)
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

test('a file that is never freed is named after 12 seconds, and no later write carries the refused change', async () => {
  const engine = makeEngine({ now: start, files: { [policy]: '{"words":"old"}' } })
  const waits: number[] = []
  const $ = timeWaits(holdUntil(engine, policy, start + 12_500), waits)
  const scope = makeScope()
  const refused = await changeJson($, scope, policy, asNote, () => ({ words: 'refused' }))
  expect(refused).toEqual({ kind: 'held', path: policy })
  expect(Math.round(total(waits))).toBe(12_000)
  expect(Math.round(scope.patience.msLeft)).toBe(18_000)
  expect([...engine.files]).toEqual([[policy, '{"words":"old"}']])

  // Free by now.
  await engine.$.clock.sleep(1000)
  const other = `${data}/policies/b.json`
  expect(await changeJson($, scope, policy, asNote, () => ({ after: 1 }))).toEqual({ kind: 'written' })
  expect(await writeText($, scope, other, 'one')).toEqual({ kind: 'written' })
  expect(JSON.parse(engine.files.get(policy) ?? '')).toEqual({ words: 'old', after: 1 })
  expect([...engine.files.keys()].sort()).toEqual([policy, other])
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
})

test('a handler that was given up during a wait writes nothing', async () => {
  const engine = makeEngine({ now: start })
  const given = new AbortController()
  const held = holdUntil(engine, policy, start + 1)
  const sleep = (milliseconds: number): Promise<void> => {
    given.abort()
    return held.clock.sleep(milliseconds)
  }
  const $ = { ...held, clock: { ...held.clock, sleep } }
  const scope = makeScope(() => null, 30_000, given.signal)
  expect(await writeText($, scope, policy, 'new')).toEqual({ kind: 'stopped' })
  expect(engine.files.size).toBe(0)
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

test('of two callers that make one file at once, one makes it under a name of its own and the other finds it taken', async () => {
  const { $, files, steps } = makeEngine()
  const path = `${work}/briefs/S1-BUILD.md`
  const made = await Promise.all(['first', 'second'].map((text) => createText($, makeScope(), path, text)))
  expect(made).toEqual([{ kind: 'written' }, { kind: 'taken' }])
  expect(files.get(path)).toBe('first')
  expect(steps.filter((one) => one.startsWith('rename '))).toHaveLength(1)
  expect([...files.keys()].filter(isUnfinished)).toEqual([])
})

test('a file made in a work is asked for first, and one that is held is tried again', async () => {
  const engine = makeEngine()
  const path = `${work}/briefs/S1-BUILD.md`
  const stopped = makeScope(() => ({ kind: 'stopped' }))
  expect(await createText(engine.$, stopped, path, 'text')).toEqual({ kind: 'stopped' })
  expect(engine.files.has(path)).toBe(false)
  engine.holdFile(path, 'EPERM', 1)
  expect(await createText(engine.$, makeScope(), path, 'text')).toEqual({ kind: 'written' })
  expect(engine.files.get(path)).toBe('text')
})

test('a text a person changed by hand before the write keeps that change', async () => {
  const { $, files } = makeEngine({ files: { [`${data}/names.md`]: 'Ada\n' } })
  const first = await readText($, `${data}/names.md`)
  expect(first).toEqual({ kind: 'found', value: 'Ada\n' })
  files.set(`${data}/names.md`, 'Ada\nGrace\n')
  const written = await changeText($, makeScope(), `${data}/names.md`, (old) => `${old ?? ''}Edsger\n`)
  expect(written).toEqual({ kind: 'written' })
  expect(files.get(`${data}/names.md`)).toBe('Ada\nGrace\nEdsger\n')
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
  const filler = 'x'.repeat(100_000)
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

test('a long result goes once it is a day old, and nothing else does', async () => {
  const now = Date.UTC(2026, 0, 4)
  const day = 24 * 60 * 60 * 1000
  const old = `${cache}/results/status-20260102T000000Z.txt`
  const young = `${cache}/results/status-20260103T000000Z.txt`
  const unfinished = `${work}/work.json.tmp-0a1b2c3d`
  const engine = makeEngine({ now, files: { [old]: 'x', [young]: 'x', [unfinished]: 'x' } })
  for (const path of [old, unfinished]) engine.changedAt.set(path, now - 2 * day)
  engine.changedAt.set(young, now - day + 1)
  await sweepLeftovers(engine.$, makeScope())
  expect([...engine.files.keys()]).toEqual([young, unfinished])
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
  expect(
    await changeJson(
      abort,
      makeScope(() => null, 0, given.signal),
      path,
      asNote,
      change,
    ),
  ).toEqual(stopped)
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

test('a change that throws takes no other with it', async () => {
  const { $, files } = makeEngine({ files: { [policy]: '{"words":""}' } })
  const add = (letter: string) =>
    changeJson($, makeScope(), policy, asNote, (old) => {
      if (letter === 'x') throw new Error('x is no letter')
      return { words: `${old?.words ?? ''}${letter}` }
    })
  const ends = await Promise.allSettled(['a', 'x', 'b'].map(add))
  expect(ends.map(({ status }) => status)).toEqual(['fulfilled', 'rejected', 'fulfilled'])
  expect(JSON.parse(files.get(policy) ?? '')).toEqual({ words: 'ab' })
})

test('a folder this account may not write into is named as a held file is, and is no fault', async () => {
  const { $, files } = makeEngine({ files: { [policy]: 'old' } })
  const write = (path: string): Promise<void> =>
    Promise.reject(new Error(`orchestra: $.fs.write(${path}) failed: EACCES`))
  const barred = { ...$, fs: { ...$.fs, write } } as unknown as EngineInterface
  expect(await writeText(barred, makeScope(), policy, 'new')).toEqual({ kind: 'held', path: policy })
  expect([...files]).toEqual([[policy, 'old']])
})

for (const code of ['ENOSPC', 'EIO']) {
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

test('a segment that holds blank lines alone takes the next line', async () => {
  const folder = `${data}/canal/log`
  const { $, files } = makeEngine({ files: { [`${folder}/0001.jsonl`]: '\n' } })
  expect(await readLines($, folder, asLine)).toEqual({ items: [], unreadable: [] })
  expect(await appendLine($, makeScope(), folder, { n: 1 })).toEqual({ kind: 'written' })
  expect(files.get(`${folder}/0001.jsonl`)).toBe('\n{"n":1}\n')
  expect(await readLines($, folder, asLine)).toEqual({ items: [{ n: 1 }], unreadable: [] })
})
