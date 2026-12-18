import { expect, test } from 'claude-code/testing'
import { answerCommand } from '../mod/events/command.ts'
import { beginTurn, takePrompt } from '../mod/events/turn.ts'
import { makeCaller, run } from './caller.ts'

test('a page of setting out counts from the turn it begins, where the person typed it', async () => {
  const typed = (page: 'start' | 'setup', kind: 'composer' | 'sdk') => ({
    command: `orchestra:${page}`,
    args: '',
    origin: { kind },
    presentation: { isFullscreen: false, columns: 80 },
  })
  for (const page of ['start', 'setup'] as const) {
    const engine = makeCaller()
    expect(await answerCommand(engine.$, typed(page, 'composer'), run)).toBeNull()
    await beginTurn(engine.$, { text: '', turnId: 'an-agent', agentId: 'a0000000000000001' }, run)
    expect(engine.state.get('typedStart')).toEqual({ page, turnId: null })
    await beginTurn(engine.$, { text: '', turnId: 'the-first' }, run)
    expect(engine.state.get('typedStart')).toEqual({ page, turnId: 'the-first' })

    const script = makeCaller()
    await answerCommand(script.$, typed(page, 'sdk'), run)
    expect([script.state.get('offered'), script.state.get('typedStart')]).toEqual([true, undefined])
  }
})

test('a typed setup counts in a prompt typed into its turn, and no more at the prompt after it', async () => {
  const engine = makeCaller()
  const prompt = { text: 'go on', wait: false, origin: { kind: 'composer' } } as const
  const setup = { page: 'setup', turnId: 'the-first' }
  engine.state.set('typedStart', setup)
  await takePrompt(engine.$, { ...prompt, turnId: 'the-first' }, run)
  expect(engine.state.get('typedStart')).toEqual(setup)
  await takePrompt(engine.$, prompt, run)
  expect(engine.state.get('typedStart')).toBeNull()
})
