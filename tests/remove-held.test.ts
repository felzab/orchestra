// The files that name a removed work's folder.
import { expect, test } from 'claude-code/testing'
import type { Phase } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { takeHeld } from '../mod/io/remove-held.ts'
import { data, makeCaller, run } from './caller.ts'

const fileOf = (name: string): string => `${data}/held/${name}.json`
const naming = (work: string): string => JSON.stringify({ conversation: 'other', title: null, work })

interface Holding {
  readonly answer: Phase
  /** The files that stand afterwards, as each stood before. */
  readonly left: readonly string[]
}

/** Takes what names this work from `held/` with these files, of which others hold some open, to be read or replaced. */
async function take(
  files: Readonly<Record<string, string>>,
  work: string | null,
  { unread, kept }: { readonly unread?: string; readonly kept?: string } = {},
): Promise<Holding> {
  const engine = makeCaller({ files })
  const refuse = (path: string) => Promise.reject(new Error(`EBUSY: resource busy failed: EBUSY ${path}`))
  const { fs } = engine.$
  const $ = {
    ...engine.$,
    fs: {
      ...fs,
      read: (path: string) => (path === unread ? refuse(path) : fs.read(path)),
      remove: (path: string) => (path === kept ? refuse(path) : fs.remove(path)),
    },
  } as typeof engine.$
  const answer = await takeHeld($, await makeScope($, run), work)
  return { answer, left: Object.keys(files).filter((path) => engine.files.get(path) === files[path]) }
}

const [shop, till, broken] = [fileOf('0a'), fileOf('0b'), fileOf('0c')]
const both = { [shop]: naming('shop'), [till]: naming('till') }

test('the file that names the removed work goes, by what it says, and every other one stays as it was', async () => {
  const damaged = { ...both, [broken]: '{"conversation": "other", "work": "sh' }
  const cases: readonly (readonly [string, Readonly<Record<string, string>>, string | null, readonly string[]])[] = [
    ['one of two', both, 'shop', [till]],
    ['the folder works on another one by now', { [shop]: naming('till') }, 'shop', [shop]],
    ['no folder of such files', {}, 'shop', []],
    ['beside a damaged one', damaged, 'shop', [till, broken]],
    ['everything', damaged, null, []],
  ]
  for (const [name, files, work, stays] of cases) {
    const { answer, left } = await take(files, work)
    expect([name, answer.kind, left]).toEqual([name, 'goes', stays])
    const said = answer.kind === 'goes' ? answer.said.join() : ''
    expect([name, said.includes(broken)]).toEqual([name, stays.includes(broken)])
  }
})

test('where one that names the work, or may, cannot go, the removal stops and names it', async () => {
  for (const held of [{ kept: shop }, { unread: shop }]) {
    const { answer, left } = await take(both, 'shop', held)
    expect([answer.kind, left]).toEqual(['stops', [shop, till]])
    expect(answer.kind === 'stops' && answer.text).toContain(shop)
  }
})
