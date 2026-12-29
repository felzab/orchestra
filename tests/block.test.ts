// How a block of answers is found in a message and read. tests/blocks.ts holds the block the page itself writes, so a form
// that one side changes goes red here or in scripts/page-test.ts.
import { expect, test } from 'claude-code/testing'
import { type AskedItem, findBlock, judgeBlock } from '../mod/core/block.ts'
import { block, blockCases } from './blocks.ts'

const names = ['Round', 'Square', 'Plain']
const items = blockCases.map(({ kind, recommended }, index) => ({
  kind,
  recommended,
  number: index + 1,
  question: `Question ${String(index + 1)}?`,
  ...(kind === 'choose' ? { options: names.map((name) => ({ name, line: 'It differs.' })) } : {}),
})) as readonly AskedItem[]

/** What each item of the page's block says, from what the person marked there. */
const wanted = blockCases.map(({ mark = {} }) => {
  const words = { A: 'Round', B: 'Square', none: 'none of these' }[mark.pick ?? '']
  return { answer: mark.text ?? words ?? mark.pick ?? null, note: mark.note ?? null }
})

/** A comment as Claude Code hands it on, recorded with 2.1.352 and cut short. */
const commented = (comment: string): string =>
  [
    '[Artifact comment sent to Claude]',
    'Artifact: https://claude.ai/code/artifact/00000000-0000-4000-8000-000000000001',
    '',
    '=== BEGIN ARTIFACT COMMENT 0123456789abcdef ===',
    ...comment.split('\n').map((line) => (line === '' ? '>' : `> ${line}`)),
    '=== END ARTIFACT COMMENT 0123456789abcdef ===',
    '',
    'First read the artifact.',
  ].join('\n')

/** A paste as a terminal hands it on, recorded with Claude Code 2.1.354. */
const pasted = (text: string, id = '0001'): string =>
  `\n\n<pasted_content id="${id}">\n${text}\n</pasted_content id="${id}">\n`

test("the page's own block gives back each pick, wording and note, however it arrives", () => {
  for (const [name, message] of [
    ['typed', block],
    ['with the line ends of Windows', block.replaceAll('\n', '\r\n')],
    ['with those of a terminal', block.replaceAll('\n', '\r')],
    ['with empty lines and spaces about', `\n  \n${block.replaceAll('\n', '  \n\n')}\n`],
    ['pasted', pasted(block)],
  ] as const) {
    const found = findBlock(message)
    expect([name, found?.page, found?.round, found?.words]).toEqual([name, 'k3f2', 2, ''])
    const { given, faults } = found === null ? { given: new Map(), faults: [] } : judgeBlock(found, items)
    expect([name, faults]).toEqual([name, []])
    expect([name, items.map(({ number }) => given.get(number) as unknown)]).toEqual([name, wanted])
  }
})

test("a comment names the page alone, and what else stands in it is nobody's answer", () => {
  for (const message of [commented('\norchestra answers k3f2 round 2'), commented(block), pasted(commented(block))]) {
    expect(findBlock(message)).toMatchObject({ page: 'k3f2', round: 2, lines: [], words: '' })
  }
})

test("what stands around a block is the person's own, and a message without one is none", () => {
  const own = 'orchestra answers k3f2 round 2\n1 B'
  const end = '=== END ARTIFACT COMMENT 0123456789abcdef ==='
  for (const [message, words] of [
    [`${own}\nand please be quick`, 'and please be quick'],
    // Words that begin with a number are no answer.
    [`${own}\n\n2 more things:\n- be quick`, '2 more things:\n- be quick'],
    [`here you go ${pasted(own)}\n and please be quick`, 'here you go\n\nand please be quick'],
    [`${pasted('a log\nof two lines')}${pasted(own, '0002')}`, pasted('a log\nof two lines').trim()],
    [`here you go\n\n${own}`, 'here you go'],
    // Typed in front of a short paste, which has no frame.
    [`Here you are: ${own}`, 'Here you are:'],
    [`Good morning\nhere you are: ${own}`, 'Good morning\nhere you are:'],
    [`It began with orchestra answers k3f2 round 1\n\n${own}`, 'It began with orchestra answers k3f2 round 1'],
    // On the last line of a short paste, which has no frame.
    ['orchestra answers k3f2 round 2\n1 to 18 as recommended and please be quick', 'and please be quick'],
    // Quoted, and not sent.
    [`I got this:\n${own}\nWhat is it?`, null],
    ['I got this:\norchestra answers k3f2 round 2', null],
    [`I got this:\n${own}\n3 or so\n2 fits`, null],
    [`I got this: ${own}\nWhat is it?`, null],
    ['What is orchestra answers k3f2 round 2', null],
    [pasted('make the title bigger'), null],
    [commented('make the title bigger'), null],
    // The frame of a paste that ends in another one's line, and one of a comment that has no end.
    [`<pasted_content id="1">\n${own}\n</pasted_content id="2">`, null],
    [commented(own).replace(end, ''), null],
  ] as const) {
    expect([message, findBlock(message)?.words ?? null]).toEqual([message, words])
  }
  // The END line within a comment stands behind the sign of a quotation, as each line of it does.
  expect(findBlock(commented(`${own}: ${end}\n${end}`))?.page).toBe('k3f2')
  // Words behind a run belong to nobody but on the last line, and a line separator within a text ends no line.
  expect(findBlock(`orchestra answers k3f2 round 2\n1 as recommended or so\n2 fits`)?.lines[0]).toBeNull()
  expect(findBlock('orchestra answers k3f2 round 2\n1 text: a\u2028b\n2 B: a\u2029b')?.lines).toMatchObject([
    { wording: 'a\u2028b' },
    { note: 'a\u2029b' },
  ])
})
