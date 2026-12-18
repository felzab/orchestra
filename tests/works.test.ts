import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { refuseName } from '../mod/core/names.ts'
import type { Work } from '../mod/core/records.ts'
import type { Scope } from '../mod/core/types.ts'
import { findNames, findWorks } from '../mod/io/works.ts'
import { nameTexts } from '../mod/text/names.ts'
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
    capabilities: { git: null, remote: null, publish: null, browser: null, gh: null, ci: null },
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
  const files = { 'old/rulings.jsonl': '{}\n', 'issues/a.json': '{}', 'goals.md': 'x', '/home/me/mine.json': '{}' }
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
  expect(await findNames($, roots)).toEqual({ works: [], others: [] })
})

test("the names that are taken are the works' and those of other folders with a file anywhere below", async () => {
  const held = {
    'shop/work.json': workNamed('shop'),
    'features/rulings.jsonl': '{}\n',
    'follow-up/follow-up-8/reports/A.md': 'done\n',
    'cut-short/work.json.tmp-0123abcd': '{',
    'issues/a.json': '{}',
    'goals.md': 'x',
    '/outside/a.txt': '',
  }
  const { $, files } = holding(held, { linked: '/outside' })
  const before = [...files]
  const names = await findNames($, roots)
  expect(names).toEqual({ works: ['shop'], others: ['features', 'follow-up', 'linked'] })
  expect(refuseName('follow-up', { ...names, branches: [] })).toBe(nameTexts.other('follow-up'))
  expect(refuseName('cut-short', { ...names, branches: [] })).toBe(null)
  expect([...files]).toEqual(before)
})
