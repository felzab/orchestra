// The files that name a removed work's folder.
import { expect, test } from 'claude-code/testing'
import { takeHeld } from '../mod/io/remove-held.ts'
import { makeScope } from '../mod/io/scope.ts'
import { data, makeCaller, run } from './caller.ts'
import { standIn } from './engine.ts'

const fileOf = (name: string): string => `${data}/held/${name}.json`
const naming = (work: string): string => JSON.stringify({ conversation: 'other', title: null, work })

interface Holding {
  /** Why the removal stops, or `null`. */
  readonly why: string | null
  /** The files that stand afterwards, as each stood before. */
  readonly left: readonly string[]
}

/** Takes what names this work from `held/` with these files, of which others hold some open, to be read or replaced. */
async function take(
  files: Readonly<Record<string, string>>,
  work: string,
  { unread, kept }: { readonly unread?: string; readonly kept?: string } = {},
): Promise<Holding> {
  const engine = makeCaller({ files })
  const refuse = (path: string) => Promise.reject(new Error(`EBUSY: resource busy failed: EBUSY ${path}`))
  const { fs } = engine.$
  const $ = standIn(engine.$, {
    fs: {
      read: (path: string) => (path === unread ? refuse(path) : fs.read(path)),
      remove: (path: string) => (path === kept ? refuse(path) : fs.remove(path)),
    },
  })
  const why = await takeHeld($, await makeScope($, run), work)
  return { why, left: Object.keys(files).filter((path) => engine.files.get(path) === files[path]) }
}

const [shop, till, broken] = [fileOf('0a'), fileOf('0b'), fileOf('0c')]
const both = { [shop]: naming('shop'), [till]: naming('till') }

test('the file that names the removed work goes, by what it says, and every other one stays as it was', async () => {
  const damaged = { ...both, [broken]: '{"conversation": "other", "work": "sh' }
  const cases: readonly (readonly [string, Readonly<Record<string, string>>, string, readonly string[]])[] = [
    ['one of two', both, 'shop', [till]],
    ['the folder works on another one by now', { [shop]: naming('till') }, 'shop', [shop]],
    ['no folder of such files', {}, 'shop', []],
    ['beside a damaged one', damaged, 'shop', [till, broken]],
  ]
  for (const [name, files, work, stays] of cases) {
    expect([name, await take(files, work)]).toEqual([name, { why: null, left: stays }])
  }
})

test('where one that names the work, or may, cannot go, the removal stops and names it', async () => {
  for (const held of [{ kept: shop }, { unread: shop }]) {
    const { why, left } = await take(both, 'shop', held)
    expect(left).toEqual([shop, till])
    expect(why).toContain(shop)
  }
})
