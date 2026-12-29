// Which questions get a page, and what is told of an input that is wrong. The page's file is in page-file.test.ts.
import { expect, test } from 'claude-code/testing'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCall, answerTyped } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { show } from '../mod/ops/show.ts'
import { englishWords } from '../mod/text/page-input.ts'
import { at, callOf, data, faultsIn, makeCaller, me, run, worked } from './caller.ts'
import { type Given, standIn } from './engine.ts'

const png = '\x89PNG\r\n\x1a\n'
const opened = (id: string, holder: string): object => ({ event: 'open', id, at, kind: 'question', text: 'Which?', holder })
const ledger = [
  opened('L-1', 'person'),
  opened('L-2', 'coordinator'),
  opened('L-3', 'person'),
  { event: 'close', id: 'L-3', at, how: 'answered', evidence: '1' },
]

/** What Claude Code says of a picture outside the project, which it asks about without any rule, and of one that a rule denies. */
const verdicts: Readonly<Record<string, 'deny' | 'ask'>> = { '/shop/closed.png': 'deny', '/home/ada/private.png': 'ask' }

/** A folder with a session. */
function shop(given: Given = worked(me)) {
  const engine = makeCaller({
    ...given,
    links: { '/shop/link.png': '/home/ada/private.png' },
    files: {
      '/plugin/pages/decide.html': '<script type="application/json" id="data"></script>',
      '/shop/a.png': `${png}a`,
      '/shop/b.jpg': '\xff\xd8\xff',
      '/shop/c.webp': 'RIFF....WEBPVP8 ',
      '/shop/closed.png': `${png}closed`,
      '/home/ada/private.png': `${png}private`,
      '/shop/empty.png': '',
      '/shop/words.png': 'no picture',
      '/shop/folder/a.txt': '',
      [`${data}/shop/ledger/0001.jsonl`]: ledger.map((line) => `${JSON.stringify(line)}\n`).join(''),
      ...given.files,
    },
  })
  const $ = standIn(engine.$, {
    tool: {
      check: ({ input }: { readonly input: { readonly file_path: string } }) =>
        Promise.resolve({ decision: verdicts[input.file_path] ?? 'allow' }),
    },
  })
  const ask = (input: JsonObject) =>
    answerCall($, { operations: [show($)] }, callOf('show', 'coordinator', input), run)
  const override = (reason: string) => answerCall($, makeRegistry($), callOf('override', 'coordinator', { reason }), run)
  const pages = () => [...engine.files.keys()].filter((path) => /\/pages\/(?!decide)/.test(path))
  return { ...engine, $, ask, override, pages }
}

const options = (count: number): JsonObject[] =>
  Array.from({ length: count }, (_, index) => ({ name: `Way ${String(index)}`, line: 'It differs.' }))
const choice: JsonObject = { kind: 'choose', question: 'Which way?', options: options(3) }
const approval: JsonObject = { kind: 'approve', question: 'Does it fit?', line: 'The new header.' }
const picture = (file: string): JsonObject => ({ file, text: 'The header.' })
const page = (...items: readonly JsonObject[]): JsonObject => ({ title: 'The header', items })
const several = (count: number): JsonObject => page(...Array.from({ length: count }, () => choice))

const noPage = 'These need no page; ask them in the dialog, at most four at a time.'

test('only questions the dialog cannot put get a page', async () => {
  const beforeAndAfter = [
    { ...picture('/shop/a.png'), caption: 'Before' },
    { ...picture('/shop/b.jpg'), caption: 'After' },
  ]
  for (const [name, input, hasPage] of [
    ['three in words', several(3), false],
    ['eight in words', several(8), false],
    ['a drafted text on an option', page({ ...choice, options: options(2).map((one) => ({ ...one, exhibits: [{ text: 'Hi' }] })) }), false],
    ['nine in words', several(9), true],
    ['a before and an after', page({ ...approval, exhibits: beforeAndAfter }), true],
    ['a drafted text to edit', page({ ...approval, exhibits: [{ text: 'Hi' }] }), true],
    ['two drafted texts to compare', page({ ...approval, exhibits: [{ text: 'Hi' }, { text: 'Ho' }] }), true],
    ['a picture on an option', page({ ...choice, options: options(2).map((one, index) => (index === 0 ? one : { ...one, exhibits: [picture('/shop/c.webp')] })) }), true],
    ['five options', page({ ...choice, options: options(5) }), true],
  ] as const) {
    const folder = shop()
    const { exitCode, text } = await folder.ask(input)
    expect([name, exitCode, folder.pages().length]).toEqual([name, hasPage ? 0 : 1, hasPage ? 1 : 0])
    expect([name, text.includes(noPage)]).toEqual([name, !hasPage])
    // Behind the path stands what `publishWay` gives.
    if (hasPage) expect(text).toContain(`: ${folder.pages()[0] ?? ''}\n\nWhat is to be done with it: file.`)
    expect(faultsIn(folder)).toEqual([])
  }
})

test("the person's word gets the page all the same, and a call that is wrong does not use it up", async () => {
  const folder = shop()
  await folder.override('show me that')
  expect((await folder.ask(page({ ...choice, options: options(1) }))).exitCode).toBe(2)
  expect((await folder.ask(page({ ...choice, entry: 'L-9' }))).exitCode).toBe(1)
  expect((await folder.ask(several(3))).exitCode).toBe(0)
  expect(folder.pages()).toHaveLength(1)
  const log = [...folder.files].filter(([path]) => path.includes('/log/')).map(([, text]) => text)
  expect(log.join('')).toContain('"reason":"show me that"')
  // It passed one refusal alone.
  expect((await folder.ask(several(3))).text).toContain(noPage)
})

test('a conversation without a session gets no page', async () => {
  for (const given of [worked(me, { end: at }), {}]) {
    const folder = shop(given)
    const before = new Map(folder.files)
    for (const input of [several(9), { page: 'k3f9', link: 'https://claude.ai/x' }]) {
      const { exitCode, text } = await folder.ask(input)
      expect([exitCode, text.includes('No session of a work is open in this conversation, so nothing was built or kept')]).toEqual([1, true])
    }
    expect(folder.files).toEqual(before)
  }
})

/** An input in which every field is given, but `page` and `link`. */
const whole: JsonObject = {
  title: 'The header',
  language: 'de-AT',
  words: { send: 'Senden' },
  items: [
    {
      ...choice,
      // The longest one that is taken.
      short: 'x'.repeat(30),
      heading: 'The top',
      recommended: 'C',
      reason: 'It is the shortest.',
      entry: 'L-1',
      line: 'What it rests on.',
      problem: 'Nobody finds the search.\nSo they call.',
      example: 'A guest looks for the fee and gives up.',
      options: options(3).map((one, index): JsonObject =>
        index > 0 ? { name: `Way ${String(index)}`, meaning: 'On the left.', language: 'en' } : { ...one, exhibits: [{ ...picture('/shop/a.png'), caption: 'Phone', scale: 2 }] },
      ),
    },
    { ...approval, recommended: 'fits', reason: 'It reads well.', exhibits: [{ text: 'Post:\r\nHallo', where: 'The inbox', meaning: '\nHi', language: 'nl' }] },
  ],
}

test('each fault of one kind is named with its place in one answer, and nothing is written', async () => {
  const folder = shop()
  expect((await folder.ask(whole)).exitCode).toBe(0)
  expect(folder.files.get(folder.pages()[0] ?? '')).toContain('"send":"Senden"')
  // Well formed, though this session has no page of that name.
  expect((await folder.ask({ page: 'k3f9', link: 'https://claude.ai/x' })).exitCode).not.toBe(2)

  expect(faultsIn(folder)).toEqual([])

  const before = new Map(folder.files)
  const shown = (...exhibits: readonly JsonObject[]): JsonObject => page({ ...approval, exhibits })
  const inputs: readonly (readonly [JsonObject, 1 | 2, readonly string[]])[] = [
    // What a field shows by itself.
    [{ ...whole, title: '' }, 2, ['"title" takes']],
    [{ ...whole, language: 'German, please' }, 2, ['"language" takes']],
    [{ ...whole, words: { sned: 'Senden' } }, 2, ['there is no field "words.sned"']],
    [{ ...whole, items: [] }, 2, ['"items" takes']],
    [{ page: 'K3', link: 'claude.ai/x' }, 2, ['"page" takes', '"link" takes']],
    [
      page({ kind: 'vote', short: 'x'.repeat(31), heading: '', recommended: 'a', reason: '', entry: '7', line: '', problem: '', example: '' }, { ...choice, short: 'The\nfee', options: [{ line: 'Hi\nHo', meaning: 'Hi\nHo', language: 'Dutch, please' }] }),
      2,
      [
        '"items[0].question" is missing',
        ...['kind', 'short', 'heading', 'recommended', 'reason', 'entry', 'line', 'problem', 'example'].map((field) => `"items[0].${field}" takes`),
        '"items[1].short" takes',
        '"items[1].options[0].name" is missing',
        '"items[1].options[0].line" takes',
        '"items[1].options[0].meaning" takes',
        '"items[1].options[0].language" takes',
      ],
    ],
    [
      shown({ file: 'a.png', caption: '', scale: 3 }, { text: 'Hi', where: '' }),
      2,
      [
        '"items[0].exhibits[0].text" is missing',
        ...['file', 'caption', 'scale'].map((field) => `"items[0].exhibits[0].${field}" takes`),
        '"items[0].exhibits[1].where" takes',
      ],
    ],
    // What lies between the fields.
    [{ page: 'k3f9' }, 2, ['give "page" and "link" together']],
    [{ ...whole, link: 'https://claude.ai/x' }, 2, ['give "page" and "link" together']],
    [{ ...whole, page: 'k3f9', link: 'https://claude.ai/x' }, 2, ['give "page" and "link" together']],
    [{}, 2, ['a page needs "title" and "items"']],
    [
      { items: [{ ...choice, recommended: 'D', reason: 'It is short.' }] },
      2,
      ['a page needs "title" and "items"', '"items[0].recommended" takes A, B, C'],
    ],
    [
      page({ ...choice, recommended: 'D', reason: 'It is short.' }, { ...choice, recommended: 'fits', reason: 'It is short.' }),
      2,
      ['"items[0].recommended" takes A, B, C', '"items[1].recommended" takes A, B, C'],
    ],
    [
      page({ ...choice, recommended: 'A' }, { ...approval, reason: 'It reads well.' }),
      2,
      ['"items[0]" needs "recommended" and "reason"', '"items[1]" needs "recommended" and "reason"'],
    ],
    [page({ ...choice, options: options(1) }, { ...choice, options: options(27) }), 2, ['"items[0].options" takes', '"items[1].options" takes']],
    [
      page({ ...choice, exhibits: [] }, { kind: 'approve', question: 'Fine?', problem: 'It is long.', example: 'A guest scrolls.', options: [] }),
      2,
      ['"items[0].exhibits" is no field', '"items[1].options" is no field', '"items[1]" needs "line", "exhibits"'],
    ],
    [
      shown({ text: 'Hi', scale: 2 }, { ...picture('/shop/a.png'), where: 'The top' }),
      2,
      ['"items[0].exhibits[0].scale" does not fit', '"items[0].exhibits[1].where" does not fit'],
    ],
    [
      page(
        { ...choice, options: options(2).map((one) => ({ ...one, meaning: 'A way', exhibits: [{ text: 'Hallo\nBis bald', meaning: 'Hi', language: 'de' }] })) },
        { ...approval, exhibits: [{ ...picture('/shop/a.png'), meaning: 'The top', language: 'de' }, { text: 'Hallo', meaning: 'Hi\n' }] },
      ),
      2,
      [
        '"items[0].options[0].exhibits[0].meaning" needs as many lines as its "text", 2 and not 1',
        '"items[0].options[1].exhibits[0].meaning" needs as many lines',
        ...['items[0].options[0]', 'items[0].options[1]', 'items[1].exhibits[1]'].map((place) => `"${place}" needs "language" beside "meaning"`),
        ...['meaning', 'language'].map((field) => `"items[1].exhibits[0].${field}" does not fit`),
        '"items[1].exhibits[1].meaning" needs as many lines as its "text", 1 and not 2',
      ],
    ],
    // What the files and the ledger show.
    [
      page(
        { ...approval, exhibits: ['/shop/closed.png', '/home/ada/private.png', '/shop/link.png', '/shop/empty.png', '/shop/words.png', '/shop/none.png', '/shop/folder'].map(picture) },
        { ...choice, entry: 'L-2', options: options(2).map((one) => ({ ...one, exhibits: [picture('/shop/none.png')] })) },
        { ...choice, entry: 'L-1' },
        { ...choice, entry: 'L-1' },
        { ...choice, entry: 'L-3' },
        { ...choice, entry: 'L-9' },
      ),
      1,
      [
        `"items[0].exhibits[0].file": a permission rule of the person's keeps Claude from reading /shop/closed.png`,
        '"items[0].exhibits[1].file": Claude Code asks the person before Claude reads /home/ada/private.png, and a page cannot ask',
        '"items[0].exhibits[2].file": Claude Code asks the person before Claude reads /shop/link.png, and a page cannot ask',
        '"items[0].exhibits[3].file": /shop/empty.png is no PNG',
        '"items[0].exhibits[4].file": /shop/words.png is no PNG',
        '"items[0].exhibits[5].file": there is no file /shop/none.png',
        '"items[0].exhibits[6].file": ',
        '"items[1].options[0].exhibits[0].file": there is no file',
        '"items[1].options[1].exhibits[0].file": there is no file',
        '"items[1].entry": L-2 is no open question',
        '"items[3].entry": an item before it names L-1',
        '"items[4].entry": L-3 is no open question',
        '"items[5].entry": L-9 is no open question',
      ],
    ],
  ]
  for (const [input, exitCode, faults] of inputs) {
    const answer = await folder.ask(input)
    expect([answer.exitCode, faults.filter((fault) => !answer.text.includes(fault)), answer.text]).toEqual([
      exitCode,
      [],
      answer.text,
    ])
  }
  expect(folder.files).toEqual(before)
})

test('a page speaks one language in all its fixed words, or the call is told which are missing', async () => {
  const most = Object.keys(englishWords).filter((key) => key !== 'rest' && key !== 'none')
  const french = Object.fromEntries(most.map((key) => [key, `${key} en français`]))
  // `english` counts the words that stand there as in English.
  for (const [language, words, shown, english] of [
    [undefined, undefined, { send: 'Send', none: 'None of these' }, 28],
    ['en-GB', { none: 'Neither' }, { send: 'Send', none: 'Neither' }, 27],
    ['de', undefined, { send: 'Senden', none: 'Keine davon' }, 0],
    ['de-AT', { send: 'Abschicken' }, { send: 'Abschicken', none: 'Keine davon' }, 0],
    ['fr', { ...french, rest: 'Sinon', none: 'Aucune' }, { send: 'send en français', none: 'Aucune' }, 0],
  ] as const) {
    const folder = shop()
    await folder.ask({ ...several(9), ...(language && { language }), ...(words && { words }) })
    const page = folder.files.get(folder.pages()[0] ?? '') ?? ''
    const { words: given } = JSON.parse(/{.*}/.exec(page)?.[0] ?? '{}') as { readonly words: Record<string, string> }
    expect([language, given]).toMatchObject([language, shown])
    expect([language, Object.entries(englishWords).filter(([key, word]) => given[key] === word).length]).toEqual([language, english])
  }
  const folder = shop()
  const { exitCode, text } = await folder.ask({ ...several(9), language: 'fr', words: french })
  expect(text).toContain('a page in "fr" needs each of its fixed words in "words", and these are missing: rest, none')
  expect([exitCode, folder.pages()]).toEqual([2, []])
})

test('the list of the fields names those inside an item too', async () => {
  const { $ } = shop()
  const { text } = await answerTyped($, makeRegistry($), 'show ?', 'composer', run)
  const inside = 'kind question short heading recommended reason entry options name line problem example exhibits file text caption scale where meaning'
  for (const field of ['title', 'language', 'words', 'items', 'page', 'link', ...inside.split(' ')]) {
    expect([field, new RegExp(`\\b${field}\\b`).test(text)]).toEqual([field, true])
  }
})
