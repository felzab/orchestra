import { expect, test } from 'claude-code/testing'
import type { Caller, Operation, Outcome } from '../mod/core/types.ts'
import { changesOf, exitCodes, hasTool, makeRegistry, mayCall } from '../mod/ops/registry.ts'
import { answering, call, callers, callOf, makeCaller, ran } from './caller.ts'

/** What is wrong with a list of operations: a name that is no kebab-case or stands twice, and an empty field. */
function faultsOf(operations: readonly Operation[]): string[] {
  const names = operations.map(({ name }) => name)
  return operations.flatMap((operation, index) => [
    ...(/^[a-z]+(-[a-z]+)*$/.test(operation.name) ? [] : [`"${operation.name}" is no name`]),
    ...(names.indexOf(operation.name) === index ? [] : [`"${operation.name}" stands twice`]),
    ...(['summary', 'changes'] as const)
      .filter((field) => operation[field] === '')
      .map((field) => `"${operation.name}" has no ${field}`),
    ...(operation.callers.length === 0 ? [`"${operation.name}" has no callers`] : []),
    ...(operation.byHand.length === 0 || operation.byHand.includes('') ? [`"${operation.name}" has no byHand`] : []),
  ])
}

test('each operation stands once in the registry, with every field', () => {
  const { operations } = makeRegistry(makeCaller().$)
  expect(operations.length).toBeGreaterThan(0)
  expect(faultsOf(operations)).toEqual([])
  const status = operations.filter(({ name }) => name === 'status')
  expect(faultsOf([...operations, ...status])).toEqual(['"status" stands twice'])
  expect(faultsOf([{ ...ran, byHand: [] }])).toEqual(['"planted" has no byHand'])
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
    ['unchecked', 'the work', ['person'], false],
    ['plan', 'the work', ['coordinator'], true],
    ['brief', 'the work', ['coordinator'], true],
    ['report', 'outside the work', ['agent'], true],
    ['stop', 'outside the work', ['coordinator'], true],
    ['land', 'the work', ['coordinator'], true],
    ['gate', 'the work', ['coordinator'], true],
    ['discard', 'the work', ['coordinator'], true],
    ['undo', 'the work', ['coordinator'], true],
    ['end', 'the work', ['coordinator'], true],
    ['remove', 'the work', ['person'], false],
  ])
  // One named work is deleted without taking the folder of another.
  const remove = operations.filter(({ name }) => name === 'remove')
  expect(remove.map((one) => changesOf(one, { work: 'till' }))).toEqual(['outside the work'])
})

test('the person may call what the coordinator may, and not what an agent may', () => {
  const may = (...allowed: Caller[]) =>
    callers.filter((caller) => mayCall({ ...ran, callers: allowed }, caller, callOf('planted', caller).origin))
  expect(may('coordinator')).toEqual(['coordinator', 'person'])
  expect(may('person')).toEqual(['person'])
  expect(may('agent')).toEqual(['agent'])
})

test('each outcome has its exit code', async () => {
  const refusal = { reason: 'No', instead: null, isPassable: false } as const
  const outcomes: Outcome[] = [
    { kind: 'ran', text: 'yes' },
    { kind: 'failed', text: 'no' },
    { kind: 'refused', refusal },
  ]
  const operations = [...outcomes.map(answering), { ...ran, findMisfit: () => 'the two exclude each other' }]
  const answers = await Promise.all(operations.map((operation) => call(makeCaller(), operation)))
  expect(answers.map(({ exitCode }) => exitCode)).toEqual([0, 1, 1, 2])
  expect(answers[3]?.text).toBe('"planted" did not run, and nothing was changed: the two exclude each other.')
  expect(exitCodes).toEqual({ ran: 0, failed: 1, refused: 1, malformed: 2 })
})
