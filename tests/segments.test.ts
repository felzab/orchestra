import { expect, test } from 'claude-code/testing'
import { addLine, nextSegment, parseAs, parseLines, segmentsOf } from '../mod/core/segments.ts'
import type { Form } from '../mod/core/types.ts'
import { storeTexts } from '../mod/text/store.ts'

const asNumber: Form<number> = (value) =>
  typeof value === 'number' ? { kind: 'fits', value } : { kind: 'misfit', cause: 'broken', reason: 'no number' }

test('segments are ordered by their number, and no other file is one', () => {
  const names = ['10000.jsonl', '0002.jsonl', '9999.jsonl', '0001.jsonl.tmp-0a1b2c3d', 'note.md', '0001.jsonl']
  expect(segmentsOf(names)).toEqual(['0001.jsonl', '0002.jsonl', '9999.jsonl', '10000.jsonl'])
})

test('a line goes into the last segment until that has reached 1 MiB, and behind an empty one into the next', () => {
  const first = { name: '0001.jsonl', size: 900 }
  const next = (size: number, name = '0002.jsonl'): string => nextSegment([{ name, size }, first])
  expect(nextSegment([])).toBe('0001.jsonl')
  expect([next(1_048_575), next(1_048_576), next(0)]).toEqual(['0002.jsonl', '0003.jsonl', '0003.jsonl'])
  expect(next(1_048_576, '9999.jsonl')).toBe('10000.jsonl')
})

test('a line that was cut short stays, and the next one begins a line of its own', () => {
  expect(addLine(null, '1')).toBe('1\n')
  expect(addLine('1\n', '2')).toBe('1\n2\n')
  expect(addLine('1\n{"cu', '2')).toBe('1\n{"cu\n2\n')
})

test('a line that cannot be read is named with its number, and the others are read', () => {
  const read = parseLines('log/0001.jsonl', '1\r\n\n{"cu\n"two"\n5\n', asNumber, Infinity)
  expect(read.items).toEqual([1, 5])
  expect(read.unreadable.map(({ path, line, cause }) => [path, line, cause])).toEqual([
    ['log/0001.jsonl', 3, 'broken'],
    ['log/0001.jsonl', 4, 'broken'],
  ])
  // The reason stands behind the path and the line, whose neighbours are whole.
  expect(read.unreadable.filter(({ reason }) => reason.includes('file'))).toEqual([])
})

test('the last lines alone are read, and what is broken before them is not named', () => {
  expect(parseLines('a.jsonl', 'x\n1\n2\n3\n', asNumber, 2)).toEqual({ items: [2, 3], unreadable: [] })
  const cut = parseLines('a.jsonl', '1\n2\n{"cu', asNumber, 1)
  expect([cut.items, cut.unreadable.map(({ line }) => line)]).toEqual([[2], [3]])
})

test('an empty file of lines is named as a whole', () => {
  const file = { path: 'a.jsonl', line: null, cause: 'broken', reason: storeTexts.empty }
  expect(parseLines('a.jsonl', '', asNumber, Infinity)).toEqual({ items: [], unreadable: [file] })
})

test('what is no valid JSON is named with its place, a line of a log with its character alone', () => {
  const reason = (text: string): string => {
    const read = parseAs(text, asNumber)
    return read.kind === 'misfit' ? read.reason : ''
  }
  expect(reason('{\n  "a": 1\n  "b": 2\n}\n')).toBe('this is not valid JSON (line 3, character 3)')
  expect(reason('\uFEFF{"a": 1')).toBe('this is not valid JSON (character 8)')
  const { unreadable } = parseLines('a.jsonl', '1\n{"a" 1}\n', asNumber, Infinity)
  expect(unreadable).toMatchObject([{ line: 2, reason: 'this is not valid JSON (character 6)' }])
})

test('a file that a Windows program saved with a byte order mark is read', () => {
  expect(parseAs('\uFEFF5\r\n', asNumber)).toEqual({ kind: 'fits', value: 5 })
})
