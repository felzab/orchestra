import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Scope } from '../mod/core/types.ts'
import { maskWords } from '../mod/io/words.ts'
import { faultTexts } from '../mod/text/faults.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { makeEngine, type Engine } from './engine.ts'

const scope: Scope = {
  place: {
    conversation: 'this-conversation',
    workspace: '/shop',
    workspaceKey: '0123456789abcdef',
    roots: { data: '/data/orchestra', cache: '/cache/orchestra', passedOver: [] },
  },
  signal: new AbortController().signal,
  patience: { msLeft: 0 },
  whatBars: () => Promise.resolve(null),
}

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
  const engine = makeEngine()
  const handed: string[] = []
  const session = {
    ...engine.$.session,
    redact: (text: string) =>
      Promise.resolve().then(() => {
        handed.push(text)
        if (text.length > 100_000) throw new Error('takes a text of at most 100000 characters')
        return redact(text)
      }),
  }
  return { engine, $: { ...engine.$, session }, handed }
}
const maskUnknown = (text: string): string => text.replaceAll(unknown, '[REDACTED]')
const findNothing = (text: string): string => text

test('what Claude Code alone takes for a secret is replaced', async () => {
  const { $ } = withRedact(maskUnknown)
  expect(await maskWords($, scope, `Use ${unknown} for it, and again ${unknown}.`)).toEqual({
    text: `Use ${secretStrings.removed} for it, and again ${secretStrings.removed}.`,
    isMasked: true,
    fault: null,
  })
})

test('what Claude Code passes over is replaced by its shape', async () => {
  const { $, handed } = withRedact(findNothing)
  const text = `Use ${known} for it.`
  expect(await maskWords($, scope, text)).toEqual({
    text: `Use ${secretStrings.removed} for it.`,
    isMasked: true,
    fault: null,
  })
  expect(handed).toEqual([text])
})

test('a secret both find is replaced once', async () => {
  const { $ } = withRedact((text) => text.replace(`Bearer ${known}`, '[REDACTED]'))
  expect(await maskWords($, scope, `Authorization: Bearer ${known}`)).toEqual({
    text: `Authorization: ${secretStrings.removed}`,
    isMasked: true,
    fault: null,
  })
})

test('words without a secret stay as they were written', async () => {
  const { $ } = withRedact(maskUnknown)
  for (const text of ['', 'Der Schlüssel zum Café 🙂\r\n\tist "grün".', 'It prints [REDACTED] where a name should be.'])
    expect(await maskWords($, scope, text)).toEqual({ text, isMasked: false, fault: null })
})

test('what Claude Code alone finds counts from 8 signs on, and not where it is a word', async () => {
  const hide = (word: string) => withRedact((text) => text.replace(word, '[REDACTED]')).$
  const text = 'Passwords: at least 12 characters, as plumtree or plum3tree.'
  const german = 'Passwort: benötigt, Überprüfung folgt'
  for (const word of ['benötigt', 'Überprüfung'])
    // An accent can be a sign of its own, as in text out of some PDF files.
    for (const form of ['NFC', 'NFD'])
      expect((await maskWords(hide(word.normalize(form)), scope, german.normalize(form))).text).toBe(
        german.normalize(form),
      )
  for (const word of ['at', 'least 1', 'plumtree', 'Passwords'])
    expect(await maskWords(hide(word), scope, text)).toEqual({ text, isMasked: false, fault: null })
  expect((await maskWords(hide('plum3tree'), scope, text)).text).toBe(
    `Passwords: at least 12 characters, as plumtree or ${secretStrings.removed}.`,
  )
})

test('a secret across a cut of a long text is replaced, and every other word stays', async () => {
  const before = 'word '.repeat(19_997)
  const after = ' word'.repeat(30_000)
  const { $, handed } = withRedact(maskUnknown)
  expect(before.length < 100_000 && before.length + unknown.length > 100_000).toBe(true)
  const { text, isMasked } = await maskWords($, scope, before + unknown + after)
  expect(isMasked).toBe(true)
  expect(text === before + secretStrings.removed + after).toBe(true)
  expect(handed.length).toBe(3)
})

test('where Claude Code cannot look, the shapes decide alone and the fault is written once without the words', async () => {
  const { $, engine } = withRedact((given) => {
    throw new Error(`could not be masked: ${given}`)
  })
  const words = 'plain words '.repeat(10_000)
  const { text, isMasked, fault } = await maskWords($, scope, `${words}Use ${known} for it.`)
  expect(isMasked).toBe(true)
  expect(text === `${words}Use ${secretStrings.removed} for it.`).toBe(true)
  const issues = [...engine.files].filter(([path]) => path.startsWith('/data/orchestra/issues/'))
  expect(issues.length).toBe(1)
  const issue = JSON.parse(issues[0]?.[1] ?? '{}') as { signature: string; count: number }
  expect(issue.count).toBe(1)
  expect(fault).toBe(faultTexts.recorded(null, issue.signature))
  for (const [, written] of engine.files) {
    expect(written.includes(known)).toBe(false)
    expect(written.includes('plain words')).toBe(false)
  }
})

test('where a rule keeps Claude Code from looking, the person is told, with a secret in the words or without', async () => {
  const { $, engine } = withRedact(() => {
    throw new Error('orchestra: $.session.redact: your organization does not allow it')
  })
  const fault = faultTexts.refused('$.session.redact')
  expect(await maskWords($, scope, 'plain words')).toEqual({ text: 'plain words', isMasked: false, fault })
  expect(await maskWords($, scope, known)).toEqual({ text: secretStrings.removed, isMasked: true, fault })
  expect(engine.files.size).toBe(0)
})
