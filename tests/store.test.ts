import { expect, test } from 'claude-code/testing'
import type { Form, JsonObject, Scope, Written } from '../mod/core/types.ts'
import { changeJson, findRoots, readEntries, readJson, readText, writeText } from '../mod/io/store.ts'
import { storeTexts } from '../mod/text/store.ts'
import { makeEngine } from './engine.ts'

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
