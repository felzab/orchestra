import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { refuseTaken } from '../mod/core/names.ts'
import type { Work } from '../mod/core/records.ts'
import type { Scope } from '../mod/core/types.ts'
import { findNames, findWorks } from '../mod/io/works.ts'
import { nameTexts } from '../mod/text/names.ts'
import { storeTexts } from '../mod/text/store.ts'
import { makeEngine } from './engine.ts'

const roots = { data: '/data/orchestra', cache: '/cache/orchestra', passedOver: [] }

function scopeOf(workspace: string): Scope {
  return {
    place: { conversation: 'this-conversation', workspace, workspaceKey: '0123456789abcdef', roots },
    signal: new AbortController().signal,
    patience: { msLeft: 0 },
    whatBars: () => Promise.resolve(null),
  }
}

function workNamed(name: string, fields: Partial<Work> = {}): string {
  const work: Work = {
    format: 1,
    name,
    kind: 'build',
    workspace: '/home/me/shop',
    remote: null,
    capabilities: { git: null, remote: null, publish: null, browser: null, gh: null },
    pluginVersion: '1.0.0',
    createdAt: '2026-01-02T03:04:05+00:00',
    confirmed: null,
    copiedFrom: null,
    sentOn: null,
    end: null,
    sessions: [],
    ...fields,
  }
  return JSON.stringify(work)
}

/** The files under the data root by their path there, and the links there with where each leads, `null` for nowhere. */
function holding(files: Readonly<Record<string, string>>, links: Readonly<Record<string, string | null>> = {}) {
  const placed = Object.entries(files).map(([path, text]) => [
    path.startsWith('/') ? path : `${roots.data}/${path}`,
    text,
  ])
  const engine = makeEngine({ files: Object.fromEntries(placed) as Record<string, string> })
  const { $ } = engine
  const stat = async (path: string) => {
    const link = links[path.slice(roots.data.length + 1)]
    if (link === null) return { kind: 'other', size: 0, mtimeMs: 0, isLink: true }
    return { ...(await $.fs.stat(link ?? path)), isLink: link !== undefined }
  }
  const list = async (path: string) => {
    const entries = await $.fs.list(path)
    const more = Object.keys(links).map((name) => ({ name, kind: 'other', size: 0, mtimeMs: 0, isLink: true }))
    return path === roots.data ? [...entries, ...more] : entries
  }
  return { $: { ...$, fs: { ...$.fs, stat, list } } as unknown as EngineInterface, files: engine.files }
}

const namesOf = (works: readonly Work[]) => works.map((work) => work.name).sort()

test('the works of this folder that have not ended are found, an older one and a newer one', async () => {
  const { $ } = holding({
    'older/work.json': workNamed('older'),
    'newer/work.json': workNamed('newer', { createdAt: '2026-05-06T07:08:09+00:00' }),
    'ended/work.json': workNamed('ended', { end: { at: '2026-01-03T03:04:05+00:00', how: 'done' } }),
    'elsewhere/work.json': workNamed('elsewhere', { workspace: '/home/me/Shop' }),
  })
  const found = await findWorks($, scopeOf('/home/me/shop'))
  expect(namesOf(found.items)).toEqual(['newer', 'older'])
  expect(found.unreadable).toEqual([])
})

test('a work that was copied away from this folder is found with the folder it goes on in', async () => {
  const copied = { workspace: '/home/me/copy', copiedFrom: '/home/me/shop' }
  const { $ } = holding({ 'moved/work.json': workNamed('moved', copied) })
  const { items } = await findWorks($, scopeOf('/home/me/shop'))
  expect(items.map((work) => work.workspace)).toEqual(['/home/me/copy'])
})

test('a folder that is a link to a place outside is passed over and named', async () => {
  const files = { 'shop/work.json': workNamed('shop'), '/outside/work.json': workNamed('foreign') }
  const { $ } = holding(files, { foreign: '/outside', gone: null })
  const found = await findWorks($, scopeOf('/home/me/shop'))
  expect(namesOf(found.items)).toEqual(['shop'])
  expect(found.unreadable.map((file) => file.path)).toEqual([`${roots.data}/foreign`, `${roots.data}/gone`])
  const reasons = found.unreadable.map((file) => file.reason)
  expect(reasons).toEqual([nameTexts.linkOutside('/outside'), nameTexts.linkNowhere])
})

test("an old programme's folder, orchestra's own and a link to a file are no works and not named", async () => {
  const files = {
    'old/rulings.jsonl': '{}\n',
    'issues/a.json': '{}',
    'my-settings.json': '{}',
    '/home/me/mine.json': '{}',
  }
  const { $ } = holding(files, { 'my-settings.json': '/home/me/mine.json' })
  expect(await findWorks($, scopeOf('/home/me/shop'))).toEqual({ items: [], unreadable: [] })
})

test('a work whose file does not parse is named and hides no other', async () => {
  const { $ } = holding({ 'torn/work.json': '{"format": 1, "na', 'shop/work.json': workNamed('shop') })
  const found = await findWorks($, scopeOf('/home/me/shop'))
  expect(namesOf(found.items)).toEqual(['shop'])
  expect(found.unreadable.map((file) => file.path)).toEqual([`${roots.data}/torn/work.json`])
})

test('a copy of a work is named and does not stand beside the work', async () => {
  const copies = { 'shop/work.json': workNamed('shop'), 'shop-old/work.json': workNamed('shop') }
  const { $ } = holding({ ...copies, 'till-old/work.json': workNamed('till', { workspace: '/home/me/till' }) })
  const found = await findWorks($, scopeOf('/home/me/shop'))
  expect(namesOf(found.items)).toEqual(['shop'])
  const path = `${roots.data}/shop-old/work.json`
  expect(found.unreadable).toEqual([{ path, line: null, cause: 'broken', reason: nameTexts.copy('shop') }])
})

test('where there is no data root yet there are no works and no names', async () => {
  const { $ } = holding({})
  expect(await findWorks($, scopeOf('/home/me/shop'))).toEqual({ items: [], unreadable: [] })
  expect(await findNames($, roots, 'shop')).toEqual({ items: [], unreadable: [] })
})

test('a name is taken by a work, and by another folder of it with a file anywhere below, in any case', async () => {
  const held = {
    'shop/work.json': workNamed('shop'),
    'garden/rulings.jsonl': '{}\n',
    'old-shop/old-shop-2/reports/A.md': 'done\n',
    'cut-short/work.json.tmp-0123abcd': '{',
    'Till/a.txt': '',
    'my-settings.json': '{}',
    '/outside/a.txt': '',
  }
  const { $, files } = holding(held, { linked: '/outside' })
  const before = [...files]
  const cases = {
    shop: { name: 'shop', value: 'work' },
    garden: { name: 'garden', value: 'other' },
    'old-shop': { name: 'old-shop', value: 'other' },
    till: { name: 'Till', value: 'other' },
    linked: { name: 'linked', value: 'other' },
    'cut-short': null,
    shed: null,
  } as const
  for (const [name, folder] of Object.entries(cases)) {
    expect(await findNames($, roots, name)).toEqual({ items: folder === null ? [] : [folder], unreadable: [] })
  }
  const { items } = await findNames($, roots, 'old-shop')
  expect(refuseTaken('old-shop', items, [])).toBe(nameTexts.other('old-shop'))
  expect([...files]).toEqual(before)
})

/** What is answered once 20 seconds of the clock are over, where a call that reads one of these paths never comes back. */
async function after20Seconds<T>(
  files: Readonly<Record<string, string>>,
  lost: readonly string[],
  ask: ($: EngineInterface) => Promise<T>,
): Promise<T | 'waits'> {
  const { $ } = holding(files, { linked: '/outside' })
  const unlessLost =
    <A extends readonly unknown[], R>(read: (path: string, ...rest: A) => Promise<R>) =>
    (path: string, ...rest: A): Promise<R> =>
      lost.includes(path) ? new Promise<R>(() => undefined) : read(path, ...rest)
  const fs = {
    ...$.fs,
    list: unlessLost((path: string) => $.fs.list(path)),
    stat: unlessLost((path: string) => $.fs.stat(path)),
    exists: unlessLost((path: string) => $.fs.exists(path)),
  }
  let answer: T | 'waits' = 'waits'
  void ask({ ...$, fs } as unknown as EngineInterface).then((value) => {
    answer = value
  })
  // Everything that comes back has done so by then, and the rest is waited for once.
  for (let turn = 0; turn < 500; turn += 1) await Promise.resolve()
  await $.clock.sleep(20_000)
  for (let turn = 0; turn < 500; turn += 1) await Promise.resolve()
  return answer
}

const slowAt = (path: string) => ({ path, line: null, cause: 'slow', reason: storeTexts.slow })

test('a folder that does not come back is named after 20 seconds and hides no work', async () => {
  const files = { 'shop/work.json': workNamed('shop'), 'deep/below/a.txt': '', '/outside/a.txt': '' }
  const [deep, linked] = [`${roots.data}/deep`, `${roots.data}/linked`]

  const works = await after20Seconds(files, [linked], ($) => findWorks($, scopeOf('/home/me/shop')))
  if (works === 'waits') throw new Error('the works are still waited for')
  expect(namesOf(works.items)).toEqual(['shop'])
  expect(works.unreadable).toEqual([slowAt(linked)])

  const below = `${deep}/below`
  const names = await after20Seconds(files, [below], ($) => findNames($, roots, 'deep'))
  expect(names).toEqual({ items: [], unreadable: [slowAt(below)] })
})

test('a look for one name waits for no folder of another name', async () => {
  const { $ } = holding({ 'old/a.txt': '', 'garden/a.txt': '' })
  const lost = `${roots.data}/old`
  const unlessLost =
    <T>(read: (path: string) => Promise<T>) =>
    (path: string): Promise<T> =>
      path.startsWith(lost) ? new Promise<T>(() => undefined) : read(path)
  const fs = { ...$.fs, list: unlessLost($.fs.list), exists: unlessLost($.fs.exists) }
  const names = await findNames({ ...$, fs } as unknown as EngineInterface, roots, 'garden')
  expect(names).toEqual({ items: [{ name: 'garden', value: 'other' }], unreadable: [] })
})

test('a data root that does not come back is named, and not taken for an empty one', async () => {
  const files = { 'shop/work.json': workNamed('shop') }
  const unreadable = [slowAt(roots.data)]
  const works = await after20Seconds(files, [roots.data], ($) => findWorks($, scopeOf('/home/me/shop')))
  expect(works).toEqual({ items: [], unreadable })
  const names = await after20Seconds(files, [roots.data], ($) => findNames($, roots, 'shop'))
  expect(names).toEqual({ items: [], unreadable })
})
