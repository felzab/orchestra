import { expect, test } from 'claude-code/testing'
import type { Operation } from '../mod/core/types.ts'
import { changesOf, hasTool, makeRegistry, mayCall } from '../mod/ops/registry.ts'
import { callers, callOf, makeCaller, ran } from './caller.ts'

test('each operation says what it does', () => {
  for (const { name, summary } of makeRegistry(makeCaller().$).operations) {
    expect([name, summary === '']).toEqual([name, false])
  }
})

// Claude Code reads each form by JSON Schema and leaves out a tool whose form it cannot read, with no word to anybody.
test('no form of an operation names a type twice', () => {
  const twice = (value: unknown, at: string): readonly string[] => {
    if (typeof value !== 'object' || value === null) return []
    const inside = Object.entries(value).flatMap(([name, one]) => twice(one, `${at}.${name}`))
    const { type } = value as { readonly type?: unknown }
    return Array.isArray(type) && new Set(type).size < type.length ? [at, ...inside] : inside
  }
  const { operations } = makeRegistry(makeCaller().$)
  expect(operations.flatMap(({ name, input }) => twice(input, name))).toEqual([])
})

test('each operation touches and is called by what the design says', () => {
  const { operations } = makeRegistry(makeCaller().$)
  const table = operations.map((one) => [one.name, changesOf(one, {}), one.callers, hasTool(one)])
  expect(table).toEqual([
    ['begin', 'outside the work', ['coordinator'], true],
    ['open', 'the work', ['coordinator'], true],
    ['status', 'nothing', ['coordinator'], true],
    ['doctor', 'nothing', ['coordinator'], true],
    ['config', 'nothing', ['coordinator'], true],
    ['override', 'the work', ['coordinator'], true],
    ['estimate', 'nothing', ['coordinator'], true],
    ['settle', 'the work', ['coordinator'], true],
    ['rule', 'the work', ['coordinator'], true],
    ['show', 'the work', ['coordinator'], true],
    ['answers', 'the work', ['coordinator'], true],
    ['away', 'outside the work', ['person'], false],
    ['back', 'outside the work', ['person'], false],
    ['stop', 'outside the work', ['coordinator'], true],
    ['gate', 'the work', ['coordinator'], true],
    ['end', 'the work', ['coordinator'], true],
    ['remove', 'outside the work', ['person'], false],
    ['render', 'nothing', ['coordinator'], true],
    ['issue', 'nothing', ['coordinator'], true],
  ])
})

test('the person may call what the coordinator may, and an agent nothing', () => {
  const may = (...allowed: Operation['callers']) =>
    callers.filter((caller) => mayCall({ ...ran, callers: allowed }, caller, callOf('planted', caller).origin))
  expect(may('coordinator')).toEqual(['coordinator', 'person'])
  expect(may('person')).toEqual(['person'])
  // A model can start a script with `claude -p`, which types what it likes.
  expect((['person', 'coordinator'] as const).map((allowed) => mayCall({ ...ran, callers: [allowed] }, 'person', 'sdk'))).toEqual([false, true])
})
