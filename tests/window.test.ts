import type { ContextWindowSource, EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { EndFacts } from '../mod/core/types.ts'
import { noteOwnWindow } from '../mod/events/own-window.ts'
import { makeScope } from '../mod/events/session.ts'
import { setWindow } from '../mod/io/window.ts'
import { stepsBehindEnd } from '../mod/ops/end-parts.ts'
import { faultsIn, makeCaller, run } from './caller.ts'

const name = 'CLAUDE_CODE_AUTO_COMPACT_WINDOW'
const own = '500000'
type Size = readonly [ContextWindowSource, number]
const usual: Size = ['experiment', 400_000]

/** A conversation whose variable holds `variable`, with the size Claude Code gives where nothing is set. */
function windowOf(variable: string | undefined, [source, rawMaxTokens]: Size = usual, answer = () => Promise.resolve({})) {
  const engine = makeCaller()
  const env = new Map<string, string | undefined>([[name, variable]])
  const breakdown = { autocompactSource: source, rawMaxTokens }
  const $ = {
    ...engine.$,
    env: {
      get: (one: string) => (one === name ? Promise.resolve(env.get(name)) : engine.$.env.get(one)),
      set: async (one: string, value: string | undefined) => {
        const said = await answer()
        if (!('deny' in said)) env.set(one, value)
        return said
      },
    },
    session: { ...engine.$.session, usage: () => Promise.resolve({ context: { breakdown } }) },
  } as unknown as EngineInterface
  return { ...engine, $, variable: () => env.get(name) }
}

test("a conversation that takes a work gets orchestra's window where nobody chose one and Claude Code's is smaller", async () => {
  const refused = () => Promise.reject(new Error('orchestra: $.env.set: held by the organization'))
  const rows: readonly (readonly [string, ReturnType<typeof windowOf>, string | undefined])[] = [
    ['by experiment', windowOf(undefined), own],
    ['by the model', windowOf(undefined, ['model-default', 200_000]), own],
    ['for an unknown model', windowOf(undefined, ['unknown-model', 200_000]), own],
    ['just as large', windowOf(undefined, ['auto', 500_000]), undefined],
    ['larger', windowOf(undefined, ['model-default', 1_000_000]), undefined],
    ['in the settings', windowOf(undefined, ['settings', 200_000]), undefined],
    ['of the account', windowOf(undefined, ['clientdata', 200_000]), undefined],
    ['by the variable', windowOf('300000', ['env', 300_000]), '300000'],
    ['set before', windowOf(own, ['env', 500_000]), own],
    ['denied', windowOf(undefined, usual, () => Promise.resolve({ deny: 'not here' })), undefined],
    ['refused', windowOf(undefined, usual, refused), undefined],
  ]
  for (const [what, engine, after] of rows) {
    await setWindow(engine.$, await makeScope(engine.$, run))
    expect([what, engine.variable(), faultsIn(engine)]).toEqual([what, after, []])
  }
})

// The state is empty here, as after a clear, so what the variable holds decides alone.
test("the end of a session takes orchestra's window back and leaves any other", async () => {
  for (const [before, after] of [
    [own, undefined],
    ['300000', '300000'],
    [undefined, undefined],
  ]) {
    const { $, variable } = windowOf(before)
    const unset = stepsBehindEnd($).find((step) => step.name === 'unset the window')
    expect([before, await unset?.run({} as EndFacts), variable()]).toEqual([before, null, after])
  }
})

test('a size the person types wins over the one that is set, and none is set after it', async () => {
  const rows: readonly (readonly [string, string | undefined, string | undefined, string | undefined])[] = [
    // What was typed, and the variable before, after it, and once the conversation takes a work again.
    ['300k', own, undefined, undefined],
    ['auto', own, undefined, undefined],
    [' ', own, own, own],
    ['300k', undefined, undefined, undefined],
    ['300k', '200000', '200000', '200000'],
  ]
  for (const [args, before, after, later] of rows) {
    const { $, variable } = windowOf(before)
    // A plain chat: it reads no file.
    await noteOwnWindow({ ...$, fs: {} } as unknown as EngineInterface, args, run)
    const typed = variable()
    await setWindow($, await makeScope($, run))
    expect([args, before, typed, variable()]).toEqual([args, before, after, later])
  }
})

test("the variable is gone by the time Claude Code reads the size the person types", async ($, on) => {
  const variables = new Map([
    ['HOME', '/home/ada'],
    [name, own],
  ])
  on('env.get', (_$, e) => ({ value: variables.get(e.name) }))
  on('env.set', (_$, e) => {
    if (e.value === undefined) variables.delete(e.name)
    return { value: {} }
  })
  const read: (string | undefined)[] = []
  on('command.run', { command: 'autocompact' }, () => {
    read.push(variables.get(name))
    return { text: 'set' }
  })
  const typed = { origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } } as const
  await $.command.run({ ...typed, command: 'autocompact', args: '300k' })
  expect(read).toEqual([undefined])
})
