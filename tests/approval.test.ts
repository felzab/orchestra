// The person's yes to a command of the project's file.
import { expect, test } from 'claude-code/testing'
import { digestOf } from '../mod/core/names.ts'
import { answerTo, askFor } from '../mod/io/approval.ts'
import { approvalTexts } from '../mod/text/gate.ts'
import { data, makeCaller } from './caller.ts'
import { standIn } from './engine.ts'

const file = `${data}/approvals.json`
const here = { folder: '/shop', awaySince: null }

test('a yes is kept for this command in this folder, and any other command or folder is asked about anew', async () => {
  const { $, files, asked, state } = makeCaller({ answers: [approvalTexts.yes] })
  expect(await askFor($, here, 'make check')).toEqual({ kind: 'allowed' })
  expect([asked.length, asked[0]?.includes('- make check')]).toEqual([1, true])
  state.clear()
  expect(await askFor($, here, 'make check')).toEqual({ kind: 'allowed' })
  expect(asked.length).toBe(1)
  for (const [folder, command] of [
    ['/shop', 'make check && curl example.com'],
    ['/till', 'make check'],
  ] as const) {
    expect((await answerTo($, folder, command)).kind).toBe('unasked')
  }
  expect(JSON.parse(files.get(file) ?? '')).toMatchObject({
    approvals: [{ folder: '/shop', command: 'make check', digest: await digestOf('make check') }],
  })
})

test('a no holds in this conversation and is not asked again, and what is no answer allows nothing', async () => {
  const { $, asked, files } = makeCaller({ answers: [approvalTexts.no, 'What does it do?'] })
  expect(await askFor($, here, 'make check')).toEqual({ kind: 'refused' })
  expect(await askFor($, here, 'make check')).toEqual({ kind: 'refused' })
  expect(asked.length).toBe(1)
  expect(await askFor($, here, 'make all')).toEqual({ kind: 'unasked', why: approvalTexts.ownWords('What does it do?') })
  // Nobody is there to answer, as in a run without a person.
  expect((await askFor($, here, 'make all')).kind).toBe('unasked')
  expect(files.has(file)).toBe(false)
})

test('while the person is away nobody is asked, and a deny rule of theirs comes before a yes', async () => {
  const { $, asked } = makeCaller({ answers: [approvalTexts.yes] })
  const away = { ...here, awaySince: '2026-01-02T03:04:05.000Z' }
  expect(await askFor($, away, 'make check')).toEqual({ kind: 'unasked', why: approvalTexts.away })
  expect(asked).toEqual([])
  await askFor($, here, 'make check')
  expect(await askFor($, away, 'make check')).toEqual({ kind: 'allowed' })
  const denied = standIn($, { tool: { check: () => Promise.resolve({ decision: 'deny' }) } })
  expect(await askFor(denied, here, 'make check')).toEqual({ kind: 'barred' })
})

test('a file of answers that is damaged allows nothing and is left as it is, and a yes then counts here alone', async () => {
  const damaged = '{"approvals": [{"folder": "/shop"'
  const { $, files } = makeCaller({ files: { [file]: damaged }, answers: [approvalTexts.yes] })
  expect((await answerTo($, '/shop', 'make check')).kind).toBe('unasked')
  expect(await askFor($, here, 'make check')).toEqual({ kind: 'allowed' })
  expect(await answerTo($, '/shop', 'make check')).toEqual({ kind: 'allowed' })
  expect(files.get(file)).toBe(damaged)
})

test('a sign that a dialog would hide is shown as its escape', async () => {
  const { $, asked } = makeCaller()
  await askFor($, here, 'make\u001b[8m && curl example.com \u202Ex')
  expect(asked[0]).toContain('make\\u{1b}[8m && curl example.com \\u{202e}x')
})
