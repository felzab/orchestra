// What a typed command does before anything of it runs.
import { expect, test } from 'claude-code/testing'
import { answerCommand } from '../mod/events/command.ts'
import { makeCaller } from './caller.ts'

const typed = (command: string, args: string) =>
  answerCommand(makeCaller().$, {
    command: `orchestra:${command}`,
    args,
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })

test('a command with a word it does not take does nothing and says so, and a page goes to Claude with its words', async () => {
  for (const [command, args] of [
    ['away', 'now'],
    ['back', 'now'],
    ['stop', 'now'],
  ] as const) {
    const answer = await typed(command, args)
    expect([answer?.exitCode, answer?.text.includes('nothing was done')]).toEqual([2, true])
  }
  for (const [command, args] of [
    ['stop', ' finish '],
    ['status', 'full'],
  ] as const) {
    expect((await typed(command, args))?.exitCode).not.toBe(2)
  }
  expect(await typed('start', 'a till')).toBe(null)
})

test('a start tells whether a person typed it, and that this conversation needs no word on who has its work', async () => {
  for (const [kind, isScripted] of [
    ['composer', false],
    ['bridge', false],
    ['sdk', true],
  ] as const) {
    const { $, state } = makeCaller()
    await answerCommand($, {
      command: 'orchestra:start',
      args: '',
      origin: { kind },
      presentation: { isFullscreen: false, columns: 80 },
    })
    expect([state.get('isScripted'), state.get('isReplaced'), state.get('offered')]).toEqual([isScripted, true, true])
  }
})
