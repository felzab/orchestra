import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { maskValue, maskWords } from '../mod/io/words.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { faultsIn, makeCaller } from './caller.ts'
import type { JsonValue } from '../mod/core/types.ts'
import { type Engine, standIn } from './engine.ts'

// Both values are made up and put together as the test runs, so that no scanner takes this file for a leak.
const known = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
/** No shape of orchestra's finds this one, so only Claude Code can. */
const unknown = `plum.${'orchard'.repeat(4)}`

/** The made-up `$` with a `redact` that takes no text over the limit, as Claude Code's, and notes what it was handed. */
function withRedact(redact: (text: string) => string): {
  readonly engine: Engine
  readonly $: EngineInterface
  readonly handed: string[]
} {
  const engine = makeCaller()
  const handed: string[] = []
  const take = (text: string) =>
    Promise.resolve().then(() => {
      handed.push(text)
      if (text.length > 100_000) throw new Error('takes a text of at most 100000 characters')
      return redact(text)
    })
  return { engine, $: standIn(engine.$, { session: { redact: take } }), handed }
}
const maskUnknown = (text: string): string => text.replaceAll(unknown, '[REDACTED]')

test('what Claude Code alone takes for a secret is replaced', async () => {
  const { $ } = withRedact(maskUnknown)
  expect(await maskWords($, `Use ${unknown} for it, and again ${unknown}.`)).toEqual({
    text: `Use ${secretStrings.removed} for it, and again ${secretStrings.removed}.`,
    isMasked: true,
  })
})

test('what Claude Code alone finds counts from 8 signs on, and not where it is a word', async () => {
  const hide = (word: string) => withRedact((text) => text.replace(word, '[REDACTED]')).$
  const text = 'Passwords: at least 12 characters, as plumtree or plum3tree.'
  const german = 'Passwort: benötigt, Überprüfung folgt'
  for (const word of ['benötigt', 'Überprüfung'])
    // An accent can be a sign of its own, as in text out of some PDF files.
    for (const form of ['NFC', 'NFD'])
      expect((await maskWords(hide(word.normalize(form)), german.normalize(form))).text).toBe(
        german.normalize(form),
      )
  for (const word of ['at', 'least 1', 'plumtree', 'Passwords'])
    expect(await maskWords(hide(word), text)).toEqual({ text, isMasked: false })
  expect((await maskWords(hide('plum3tree'), text)).text).toBe(
    `Passwords: at least 12 characters, as plumtree or ${secretStrings.removed}.`,
  )
})

test('a secret across a cut of a long text is replaced, and every other word stays', async () => {
  const before = 'word '.repeat(19_997)
  const after = ' word'.repeat(30_000)
  const { $, handed } = withRedact(maskUnknown)
  expect(before.length < 100_000 && before.length + unknown.length > 100_000).toBe(true)
  const { text, isMasked } = await maskWords($, before + unknown + after)
  expect(isMasked).toBe(true)
  expect(text === before + secretStrings.removed + after).toBe(true)
  expect(handed.length).toBe(3)
})

test('where Claude Code cannot look, the shapes decide alone, and the fault holds none of the words', async () => {
  const { $, engine } = withRedact((given) => {
    throw new Error(`could not be masked: ${given}`)
  })
  const words = 'plain words '.repeat(10_000)
  const { text, isMasked } = await maskWords($, `${words}Use ${known} for it.`)
  expect([isMasked, text === `${words}Use ${secretStrings.removed} for it.`]).toEqual([true, true])
  expect(faultsIn(engine).length).toBe(1)
  for (const written of engine.files.values()) {
    expect(written.includes(known)).toBe(false)
    expect(written.includes('plain words')).toBe(false)
  }
})

test('each text within a value is masked, and named by its place', async () => {
  const { $ } = withRedact((text) => text)
  const value: JsonValue = { title: 'Till', items: [{ title: known }, { count: 3, isOpen: null }] }
  expect(await maskValue($, value)).toEqual({
    value: { title: 'Till', items: [{ title: secretStrings.removed }, { count: 3, isOpen: null }] },
    fields: ['items[0].title'],
  })
})
