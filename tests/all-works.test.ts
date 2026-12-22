// Every work of the data root, whichever folder it is of and whether or not it has ended.
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/records.ts'
import { findAllWorks } from '../mod/io/works.ts'
import { data, recorded } from './caller.ts'
import { makeEngine } from './engine.ts'

const record = (name: string, change: Partial<Work> = {}) => JSON.stringify({ ...recorded, name, ...change })

test('an ended work and one of another folder are found, and what is no work to delete is named', async () => {
  const files = {
    [`${data}/shop/work.json`]: record('shop'),
    [`${data}/ended/work.json`]: record('ended', { end: { at: recorded.createdAt, how: 'done' } }),
    [`${data}/till/work.json`]: record('till', { workspace: '/till' }),
    [`${data}/till-old/work.json`]: record('till', { workspace: '/till' }),
    [`${data}/torn/work.json`]: '{"format": 1, "na',
    [`${data}/started/a1.json`]: '{}',
    '/mine/work.json': record('linked'),
  }
  const { $ } = makeEngine({ files, links: { [`${data}/linked`]: '/mine' } })
  const { items, unreadable } = await findAllWorks($, { data, cache: '/cache/orchestra', passedOver: [] })
  expect(items.map(({ name }) => name).sort()).toEqual(['ended', 'shop', 'till'])
  expect(unreadable.map(({ path }) => path.slice(data.length)).sort()).toEqual([
    '/linked',
    '/till-old/work.json',
    '/torn/work.json',
  ])
})
