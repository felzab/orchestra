// What a typed command does before anything of it runs.
import { expect, test } from 'claude-code/testing'
import { answerCommand } from '../mod/events/command.ts'
import { awayTexts } from '../mod/text/away.ts'
import { data, makeCaller } from './caller.ts'
import { settle } from './engine.ts'

const typed = (command: string, args: string, $ = makeCaller().$) =>
  answerCommand($, {
    command: `orchestra:${command}`,
    args,
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })

test('a stop with a word it does not take does nothing and says so, and a page goes to Claude with its words', async () => {
  const answer = await typed('stop', 'now')
  expect([answer?.exitCode, answer?.text.includes('nothing was done')]).toEqual([2, true])
  for (const [command, args] of [
    ['stop', ' finish '],
    ['status', 'full'],
  ] as const) {
    expect((await typed(command, args))?.exitCode).not.toBe(2)
  }
  expect(await typed('start', 'a till')).toBe(null)
})

test('what the person types behind away and back is kept as their words and sets Claude going', async () => {
  const { $, files, submitted, record } = makeCaller({ work: {} })
  for (const [command, words] of [
    ['away', 'Take blue.'],
    ['back', 'Take red after all.'],
  ] as const) {
    expect((await typed(command, ` ${words} `, $))?.exitCode).toBe(0)
    await settle($)
    expect([record().awaySince !== null, submitted.at(-1)?.endsWith(awayTexts.typed(words))]).toEqual([command === 'away', true])
  }
  const kept = (files.get(`${data}/works/shop/answers.jsonl`) ?? '').trim().split('\n').map((line) => JSON.parse(line) as object)
  expect(kept).toMatchObject([{ by: 'prompt', words: 'Take blue.' }, { by: 'prompt', words: 'Take red after all.' }])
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
