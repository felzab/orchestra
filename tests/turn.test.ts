import { expect, test } from 'claude-code/testing'
import { answerCommand } from '../mod/events/command.ts'
import { beginTurn } from '../mod/events/turn.ts'
import { makeCaller, run } from './caller.ts'

test('a page of setting out counts from the turn it begins, where the person typed it', async () => {
  const start = (kind: 'composer' | 'sdk') => ({
    command: 'orchestra:start',
    args: '',
    origin: { kind },
    presentation: { isFullscreen: false, columns: 80 },
  })
  const engine = makeCaller()
  expect(await answerCommand(engine.$, start('composer'), run)).toBeNull()
  await beginTurn(engine.$, { text: '', turnId: 'an-agent', agentId: 'a0000000000000001' }, run)
  expect(engine.state.get('typedStart')).toMatchObject({ page: 'start', turnId: null })
  await beginTurn(engine.$, { text: '', turnId: 'the-first' }, run)
  expect(engine.state.get('typedStart')).toMatchObject({ page: 'start', turnId: 'the-first' })

  const script = makeCaller()
  await answerCommand(script.$, start('sdk'), run)
  expect([script.state.get('offered'), script.state.get('typedStart')]).toEqual([true, undefined])
})
