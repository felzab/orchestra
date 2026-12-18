import { expect, test } from 'claude-code/testing'
import { strings } from '../mod/text/strings.ts'

/** What a script's typed command carries beside its name and words: checks/payloads/windows/command.run.page.json. */
const typed = { origin: { kind: 'sdk' }, presentation: { isFullscreen: false, columns: 80 } } as const

test('/orchestra:status answers and ends with 0', async ($) => {
  const answer = await $.command.run({ command: 'orchestra:status', args: '', ...typed })
  expect(answer).toEqual({ text: strings.nothingToReport, exitCode: 0 })
})

test('/orchestra:do without an operation answers and ends with 0', async ($) => {
  const answer = await $.command.run({ command: 'orchestra:do', args: ' ', ...typed })
  expect(answer).toEqual({ text: strings.noOperations, exitCode: 0 })
})

test('/orchestra:do with an unknown operation names it and ends with 2', async ($) => {
  const answer = await $.command.run({ command: 'orchestra:do', args: 'no-such-operation name=value', ...typed })
  expect(answer).toEqual({ text: strings.unknownOperation('no-such-operation'), exitCode: 2 })
})
