// Orchestra's own files: how one is read, changed and named where that fails, and whose work a conversation finds.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import {
  addLines,
  changeText,
  changeWork,
  dataFolder,
  findLastWork,
  findOwnWork,
  readLines,
  readText,
  readWorks,
  takeWork,
} from '../mod/io/store.ts'
import { storeTexts } from '../mod/text/store.ts'
import { data, makeCaller, me, recordPath, workRecord } from './caller.ts'
import { type Engine, makeEngine, now, standIn } from './engine.ts'

const file = `${data}/one.txt`

test("orchestra's folder is found by what each system and the person's own variable say", async () => {
  const cases = [
    [{ platform: 'linux', env: { HOME: '/home/ada' } }, data],
    [{ platform: 'macos', env: { HOME: '/Users/ada' } }, '/Users/ada/Library/Application Support/orchestra'],
    [{ platform: 'windows', env: { USERPROFILE: 'C:\\Users\\ada' } }, 'C:/Users/ada/.local/share/orchestra'],
    [{ platform: 'linux', env: { HOME: '/home/ada', XDG_DATA_HOME: '/big/' } }, '/big/orchestra'],
    // A path that is not absolute is passed over, by the XDG Base Directory Specification.
    [{ platform: 'linux', env: { HOME: '/home/ada', XDG_DATA_HOME: 'big' } }, data],
  ] as const
  for (const [given, folder] of cases) expect(await dataFolder(makeEngine(given).$)).toBe(folder)
})

test('a file is written whole beside the old one and then takes its name, and one that would not change is left', async () => {
  const { $, files, steps } = makeEngine({ files: { [file]: 'old' } })
  await changeText($, file, (old) => `${old ?? ''} and new`)
  expect([...files]).toEqual([[file, 'old and new']])
  const [write = '', rename = ''] = steps
  expect([write.startsWith(`write ${file}.tmp-`), rename.endsWith(` ${file}`), steps.length]).toEqual([true, true, 2])
  await changeText($, file, () => null)
  expect(steps.length).toBe(2)
})

test('a read that does not come back is given up after 20 seconds', async () => {
  const { $ } = makeEngine()
  const shut = standIn($, { fs: { read: () => new Promise<never>(() => undefined) } })
  const reading = readText(shut, file)
  await $.clock.sleep(19_999)
  expect(await Promise.race([reading, Promise.resolve('waits')])).toBe('waits')
  await $.clock.sleep(1)
  expect(await reading).toEqual({ kind: 'unreadable', why: `${file}: ${storeTexts.slow}` })
})

/** `$` as it stands while another program holds the file until the clock shows `until`. */
function holdUntil({ $ }: Pick<Engine, '$'>, until: number, meanwhile = () => undefined as unknown): EngineInterface {
  const rename = async (from: string, to: string): Promise<void> => {
    if (to === file && (await $.clock.now()) < until) {
      meanwhile()
      throw new Error(`orchestra: $.fs.rename(${from}) failed: EPERM`)
    }
    await $.fs.rename(from, to)
  }
  return standIn($, { fs: { rename } })
}

test('a file that another program holds is changed once it is free, with what stands in it then', async () => {
  const engine = makeEngine({ files: { [file]: 'old' } })
  const $ = holdUntil(engine, now + 5000, () => engine.files.set(file, 'theirs'))
  await changeText($, file, (old) => `${old ?? ''} and mine`)
  expect([...engine.files]).toEqual([[file, 'theirs and mine']])
})

test('a change waits for a file that another program holds while it is read, too', async () => {
  const { $, files } = makeEngine({ files: { [file]: 'old' } })
  let tries = 0
  const read = (path: string) => {
    tries += 1
    return tries < 3 ? Promise.reject(new Error(`orchestra: $.fs.read(${path}) failed: EBUSY`)) : $.fs.read(path)
  }
  await changeText(standIn($, { fs: { read } }), file, (old) => `${old ?? ''} and new`)
  expect([...files]).toEqual([[file, 'old and new']])
})

test('a file that is never freed is named after 10 seconds, and no later change carries the refused one', async () => {
  const engine = makeEngine({ files: { [file]: 'old' } })
  const $ = holdUntil(engine, now + 11_000)
  await expect(changeText($, file, () => 'refused')).rejects.toThrow(storeTexts.held(file))
  expect(await engine.$.clock.now()).toBeLessThan(now + 11_000)
  await engine.$.clock.sleep(2000)
  await changeText($, file, (old) => `${old ?? ''} and later`)
  expect([...engine.files]).toEqual([[file, 'old and later']])
})

test('changes of one file at the same moment are all kept, also past one that breaks', async () => {
  const { $, files } = makeEngine()
  const add = (letter: string) =>
    changeText($, file, (old) => {
      if (letter === 'x') throw new Error('planted')
      return `${old ?? ''}${letter}`
    })
  const ended = await Promise.allSettled(['a', 'x', 'b', 'c'].map(add))
  expect([ended.map(({ status }) => status), files.get(file)]).toEqual([
    ['fulfilled', 'rejected', 'fulfilled', 'fulfilled'],
    'abc',
  ])
})

test('a file that cannot be read is named and never written over', async () => {
  const { $, files, steps } = makeEngine({ files: { [file]: 'mine' } })
  const shut = standIn($, { fs: { read: () => Promise.reject(new Error(`orchestra: $.fs.read(${file}) failed: EIO`)) } })
  await expect(changeText(shut, file, () => 'new')).rejects.toThrow(file)
  expect([files.get(file), steps]).toEqual(['mine', []])
})

test('an unfinished file that could not be written whole goes', async () => {
  const { $, files } = makeEngine()
  const write = async (path: string): Promise<void> => {
    await $.fs.write(path, 'ha')
    throw new Error(`orchestra: $.fs.write(${path}) failed: ENOSPC`)
  }
  await expect(changeText(standIn($, { fs: { write } }), file, () => 'half')).rejects.toThrow('ENOSPC')
  expect([...files]).toEqual([])
})

test('a file of lines gets several in one write, and a damaged line costs that one alone', async () => {
  const { $, files, steps } = makeEngine({ files: { [file]: '{"at":1}\n{"at":\n' } })
  await addLines($, file, [{ at: 3 }, { at: 4 }])
  expect(steps.length).toBe(2)
  expect(files.get(file)).toBe('{"at":1}\n{"at":\n{"at":3}\n{"at":4}\n')
  expect(await readLines($, file)).toEqual({ lines: [{ at: 1 }, { at: 3 }, { at: 4 }], lost: 1 })
})

test('a conversation finds the work it holds, also once that has ended, and none that another went on with', async () => {
  const names = async (work: Parameters<typeof workRecord>[0]) => {
    const { $ } = makeCaller({ work })
    return [(await findOwnWork($))?.name, (await findLastWork($))?.name]
  }
  expect(await names({})).toEqual(['shop', 'shop'])
  expect(await names({ endedAt: '2026-01-03T00:00:00.000Z' })).toEqual([undefined, 'shop'])
  expect(await names({ conversations: [me, 'another'] })).toEqual([undefined, undefined])
})

test('a plain chat is told that it holds no work without a look at any file', async () => {
  const { $ } = makeCaller()
  const shut = standIn($, { fs: { read: () => Promise.reject(new Error('planted')) } })
  expect(await findOwnWork(shut)).toBe(null)
})

test('a record that another conversation holds by now is not changed, and `takeWork` alone goes on with it', async () => {
  const { $, record, state } = makeCaller({ work: { conversations: [me, 'another'] } })
  expect(await changeWork($, 'shop', () => ({ gateAt: 'c1' }))).toBe(null)
  expect(record()).toEqual(workRecord({ conversations: [me, 'another'] }))
  state.delete('heldWork')
  const taken = await takeWork($, 'shop', (old) => ({ ...(old ?? workRecord()), gateAt: 'c1' }))
  expect([taken, state.get('heldWork')]).toEqual([workRecord({ conversations: ['another', me], gateAt: 'c1' }), 'shop'])
  expect(record()).toEqual(taken)
})

test('a conversation that is opened again knows its work, since the transcript keeps the name', async () => {
  const { $ } = makeCaller()
  const lasting: unknown[] = []
  const set: typeof $.state.set = (ref, value, options) => {
    if (options?.lasts === 'transcript') lasting.push([ref.key, value])
    return $.state.set(ref, value)
  }
  await takeWork(standIn($, { state: { set } }), 'shop', () => workRecord())
  expect(lasting).toEqual([['heldWork', 'shop']])
})

test('a damaged record is named, never written over, and hides no other work', async () => {
  for (const text of ['{"format":2,', '[]', JSON.stringify({ ...workRecord(), format: 3 }), '{"format":2,"name":"shop"}']) {
    const other = `${data}/works/till/work.json`
    const { $, files, steps } = makeCaller({
      files: { [recordPath]: text, [other]: JSON.stringify(workRecord({ name: 'till' })) },
    })
    await expect(takeWork($, 'shop', () => workRecord())).rejects.toThrow(recordPath)
    expect([files.get(recordPath), steps]).toEqual([text, []])
    const { works, unreadable } = await readWorks($)
    expect([works.map(({ name }) => name), unreadable.length, unreadable[0]?.includes(recordPath)]).toEqual([['till'], 1, true])
  }
})

test('a file that the Finder left among the works is no damaged work', async () => {
  const { $ } = makeCaller({ work: {}, files: { [`${data}/works/.DS_Store`]: '' } })
  const read = (path: string) =>
    path.includes('.DS_Store/') ? Promise.reject(new Error(`orchestra: $.fs.read(${path}) failed: ENOTDIR`)) : $.fs.read(path)
  const { works, unreadable } = await readWorks(standIn($, { fs: { read } }))
  expect([works.map(({ name }) => name), unreadable]).toEqual([['shop'], []])
})
