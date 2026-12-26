import { expect, test } from 'claude-code/testing'
import { fixMessage, fixReadingOf } from '../mod/core/review-message.ts'
import { newestFixReading, undeliveredLine } from '../mod/io/messages.ts'

const reading = {
  commit: '4d5e6f7',
  tree: 'C:/cache/shop/shop-1/review/slice-2/tree',
  diff: 'C:/cache/shop/shop-1/review/slice-2/fix-1.diff',
  entries: ['L-3', 'L-12'],
}

test('what a reader is asked to read of a fix is read back from the message, and from no other', () => {
  const message = fixMessage(reading)
  expect(fixReadingOf(message)).toEqual(reading)
  expect(fixReadingOf(`One word first.\n${message}`)).toEqual(reading)
  const more = { ...reading, requirements: ['REQ-5', 'REQ-6'] }
  expect(fixReadingOf(`${fixMessage(more)}\nOne word more.`)).toEqual(more)
  // For what came later alone it names no finding, and one that names neither asks for nothing.
  const later = { ...reading, entries: [], requirements: ['REQ-5'] }
  expect(fixReadingOf(`${fixMessage(later)}\nOne word more.`)).toEqual(later)
  const [heading = '', commit = '', ...rest] = message.split('\n')
  const others = [
    '',
    'Please read the fix.',
    [heading, 'Commit: ', ...rest].join('\n'),
    [heading, ...rest].join('\n'),
    [heading, commit].join('\n'),
    fixMessage({ ...reading, entries: [] }),
  ]
  expect(others.map(fixReadingOf)).toEqual(others.map(() => null))
})

test('the fix that counts is the newest that reached the reader since its last report, whatever was sent behind it', () => {
  const day = (hour: number): string => `2026-10-01T0${String(hour)}:00:00+02:00`
  const entry = (hour: number, text: string): string => `## ${day(hour)} · round 1\n\n\`\`\`\n${text}\n\`\`\`\n`
  const later = { ...reading, commit: '8e9f0a1' }
  const first = [entry(1, fixMessage(reading)), entry(3, fixMessage(later))]
  const cases = [
    [[...first, entry(4, 'Go on.')], null, later],
    [[...first, undeliveredLine(day(3), 'It has ended.')], null, reading],
    [first, day(2), later],
    [first, day(3), null],
    [[entry(1, 'Go on.')], null, null],
  ] as const
  for (const [entries, since, found] of cases) expect(newestFixReading(entries.join('\n'), since)).toEqual(found)
})
