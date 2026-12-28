// How a large work is cut into pieces, and which places the order for the joints names.
import { expect, test } from 'claude-code/testing'
import { isLockFile } from '../mod/core/file-kinds.ts'
import { cutInPieces, jointsOf, mostInPiece } from '../mod/core/pieces.ts'
import type { PlannedItem } from '../mod/core/records.ts'

const item = (id: string, given: Partial<PlannedItem> = {}): PlannedItem => ({ ...{ id, title: id, paths: [], requirements: [], premises: [] }, ...given })

/** A work whose items changed these files, each with its lines, and files no item brought. */
function workOf(files: Readonly<Record<string, Readonly<Record<string, number>>>>, given: Readonly<Record<string, Partial<PlannedItem>>> = {}) {
  const { outside = {}, ...own } = files
  return {
    items: Object.keys(own).map((id) => item(id, given[id])),
    pathsOf: new Map(Object.entries(own).map(([id, its]) => [id, Object.keys(its)])),
    linesOf: new Map([...Object.values(own), outside].flatMap((its) => Object.entries(its))),
  }
}

/** 52 items of 100 to 1,300 lines in three files each, every fourth with a file of the one before it, and files beside them. */
function drawn() {
  const files: Record<string, Record<string, number>> = {}
  const given: Record<string, Partial<PlannedItem>> = {}
  let seed = 7
  const next = (most: number): number => (seed = (seed * 1103515245 + 12345) % 2147483648) % most
  for (let n = 1; n <= 52; n += 1) {
    const id = `S${String(n)}`
    const shared = n % 4 === 0 ? { [`src/${String(n - 1)}/0.ts`]: files[`S${String(n - 1)}`]?.[`src/${String(n - 1)}/0.ts`] ?? 0 } : {}
    files[id] = { ...Object.fromEntries([0, 1, 2].map((one) => [`src/${String(n)}/${String(one)}.ts`, 30 + next(400)])), ...shared }
    given[id] = { ...(n % 3 === 0 ? {} : { flows: [`F${String(next(9))}`] }), ...(n > 5 ? { after: [`S${String(n - 1 - next(5))}`] } : {}) }
  }
  files['S30'] = { 'src/large.ts': 7200, 'src/large.xlsx': 0 }
  files['outside'] = { 'setup.sh': 40, 'plan.xlsx': 0, 'old-name.ts': 0 }
  return workOf(files, given)
}

test('each changed file of a work of over 30,000 lines stands in one piece, and each place where two meet is named', () => {
  const work = drawn()
  const { items, pathsOf, linesOf } = work
  const pieces = cutInPieces(work)
  const linesIn = (files: readonly string[]): number => files.reduce((sum, path) => sum + (linesOf.get(path) ?? 0), 0)
  expect(linesIn([...linesOf.keys()])).toBeGreaterThan(30_000)
  expect(pieces.flatMap(({ files }) => files).sort()).toEqual([...linesOf.keys()].sort())
  expect(pieces.flatMap((piece) => piece.items).sort()).toEqual(items.map(({ id }) => id).sort())
  // The one larger item has a piece of its own, and no other piece is a small rest.
  const large = pieces.filter(({ files }) => linesIn(files) > mostInPiece)
  expect(large.map((piece) => piece.items)).toEqual([['S30']])
  const sizes = pieces.filter((piece) => !large.includes(piece)).map(({ files }) => linesIn(files))
  expect(Math.min(...sizes)).toBeGreaterThan(3400)
  expect(cutInPieces(drawn())).toEqual(pieces)

  // Worked out here from the plan alone, a pair of items at a time.
  const pieceOf = (id: string): number => pieces.findIndex((piece) => piece.items.includes(id))
  const met = new Set<string>()
  for (const one of items) {
    for (const other of items) {
      if (pieceOf(one.id) === pieceOf(other.id)) continue
      for (const path of pathsOf.get(one.id) ?? []) if (pathsOf.get(other.id)?.includes(path) === true) met.add(`file ${path} ${one.id}`)
      for (const flow of one.flows ?? []) if (other.flows?.includes(flow) === true) met.add(`flow ${flow} ${one.id}`)
      if (one.after?.includes(other.id) === true) met.add(`wait ${one.id} ${other.id}`)
    }
  }
  const joints = jointsOf(pieces, work)
  const named = joints.flatMap(({ kind, name, items: on }) => on.map((id) => `${kind} ${name} ${id}`))
  // A flow or a file names each item on it, also two of one piece.
  expect(named.filter((one) => one.startsWith('wait')).sort()).toEqual([...met].filter((one) => one.startsWith('wait')).sort())
  expect([...met].filter((one) => !named.includes(one))).toEqual([])
  expect(new Set(joints.map(({ kind }) => kind))).toEqual(new Set(['file', 'flow', 'wait']))
})

test('the pieces are few and even, hold one flow together, and there are none where one item alone changed lines', () => {
  const of = (files: Parameters<typeof workOf>[0], given?: Parameters<typeof workOf>[1]) => cutInPieces(workOf(files, given)).map((piece) => piece.items)
  // Filled up one after the other they would leave 1,000 lines to a third.
  const seven = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [`S${String(n)}`, { [String(n)]: 2000 }]))
  expect(of(seven).map(({ length }) => length).sort()).toEqual([2, 2, 3])
  expect(of({ S1: { a: 6000 }, S2: { b: 400 }, S3: { c: 6000 }, S4: { d: 700 } })).toEqual([['S1', 'S2'], ['S3'], ['S4']])
  // A small rest joins the smaller piece beside it, though that goes a little over, and a second one does not bring it further.
  expect(of({ S1: { a: 6400 }, S2: { b: 600 }, S3: { c: 6300 } })).toEqual([['S1'], ['S2', 'S3']])
  expect(of({ S1: { a: 600 }, S2: { b: 6450 }, S3: { c: 600 } })).toEqual([['S1', 'S2'], ['S3']])
  expect(of({ S1: { a: 1 }, S2: { b: 5000 }, S3: { c: 9000 } })).toEqual([['S1', 'S2'], ['S3']])
  expect(of({ S1: { a: 1 }, S2: { b: 9000 } })).toEqual([['S1', 'S2']])
  expect(of({ S1: { a: 3000 }, S2: { b: 3000 }, S3: { c: 3000 }, S4: { d: 3000 } }, { S1: { flows: ['Buy'] }, S4: { flows: ['Buy'] } })).toEqual([['S1', 'S4'], ['S2', 'S3']])
  // A larger item parts none of those beside it.
  expect(of({ S1: { a: 3000 }, S2: { b: 9000 }, S3: { c: 3000 } })).toEqual([['S1', 'S3'], ['S2']])
  // Even the least such work is cut in two, and a workbook makes no piece.
  expect(of({ S1: { a: 3250 }, S2: { b: 3250 }, S3: { 'c.xlsx': 0 } })).toHaveLength(2)
  expect(of({ S1: { a: 9000 }, S2: { 'c.xlsx': 0 }, outside: { d: 0 } })).toEqual([])
})

test('the lines of a file that fixes the versions of packages count for nothing, and those of any other count', () => {
  const locks = ['pnpm-lock.yaml', 'web/package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'Cargo.lock', 'bun.lockb', 'packages.lock.json', 'go.sum', 'gradle.lockfile']
  expect([...locks, 'src/lock.ts', 'package.json', 'src/block.json', 'lock.yaml', 'locks/a.md'].filter(isLockFile)).toEqual(locks)
})
