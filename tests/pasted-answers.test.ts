// A page's answers in a prompt: which prompts are recorded without a call, and the text that goes on in the block's place.
// The events are as Claude Code gave them in recorded runs.
import type { PromptOrigin, PromptSubmitInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Ruling } from '../mod/core/records.ts'
import { takePrompt } from '../mod/events/turn.ts'
import { answersTexts } from '../mod/text/answers.ts'
import { blockTexts } from '../mod/text/block.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { data, faultsIn, makeCaller, me, run, worked } from './caller.ts'
import { type Given, standIn } from './engine.ts'

const at = '2026-01-01T03:04:05+00:00'
const rulings = `${data}/shop/rulings.jsonl`
// Made up and put together as the test runs, so that no scanner takes this file for a leak.
const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
const wording = 'Your order is on its way. Grüße, “quoted” & <plain>'

/** The page k3f2, whose round 2 has 18 items: the first four and the last thirteen to choose or approve, the fifth a text. */
const page = JSON.stringify({
  format: 1,
  page: 'k3f2',
  session: 'shop-1',
  link: null,
  rounds: [
    {
      round: 2,
      at,
      state: 'waiting',
      items: Array.from({ length: 18 }, (_, index) => ({
        number: index + 1,
        question: `Question ${String(index + 1)}?`,
        ...([0, 3].includes(index)
          ? { kind: 'choose', options: ['Round', 'Square'].map((name) => ({ name, line: 'It differs.' })), recommended: 'A' }
          : { kind: 'approve', line: 'The mail.', recommended: 'fits' }),
      })),
    },
  ],
})

/** The comment of prompt.submit.artifact-comment. */
const block = [
  'orchestra answers k3f2 round 2',
  '1 B',
  '2 fits',
  '3 change: make the button larger',
  '4 none: show me two more examples first',
  `5 text: ${wording}`,
  '6 to 18 as recommended',
].join('\n')

let threads = 1
const threadOf = (number: number): string => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`

/** The message of prompt.submit.artifact-comment around another comment, with its orders cut short, in a thread of its own. */
const commented = (comment: string, thread = threadOf((threads += 1))): string => `[Artifact comment sent to Claude]
Artifact: https://claude.ai/code/artifact/00000000-0000-4000-8000-000000000001
Comment thread: ${thread}
Sent to Claude at: 2026-01-01T12:00:00Z

I sent you this comment from the artifact's comment thread. It is quoted below with ">" on every line.

<artifact-content-authored-by-others/>

=== BEGIN ARTIFACT COMMENT 0123456789abcdef ===
${comment.replace(/^/gm, '> ')}
=== END ARTIFACT COMMENT 0123456789abcdef ===

First read the artifact. Then act on the comment yourself, and post a reply in this comment's thread, not here.`

/** The frame of prompt.submit.composer-pasted, and with words of prompt.submit.composer-pasted-words-behind. */
const pasted = (text: string, behind = ''): string =>
  `\n\n<pasted_content id="0001">\n${text}\n</pasted_content id="0001">\n${behind}`

/** A prompt in a conversation that holds the work, or as `state` and `given` say. */
async function submit(
  text: string,
  change: Partial<PromptSubmitInput> = {},
  state: Readonly<Record<string, unknown>> = { heldWork: 'shop' },
  given: Given = worked(me),
  asked: string | null = page,
) {
  const engine = makeCaller({ files: { ...given.files, ...(asked === null ? {} : { [`${data}/shop/asked/k3f2.json`]: asked }) } })
  for (const [name, value] of Object.entries(state)) engine.state.set(name, value)
  const shown: unknown[] = []
  let touches = 0
  const fs = Object.fromEntries(
    Object.entries(engine.$.fs).map(([name, ask]) => [
      name,
      (...args: unknown[]) => ((touches += 1), (ask as (...given: unknown[]) => unknown)(...args)),
    ]),
  )
  const append = (one: unknown) => Promise.resolve(void shown.push(one))
  const $ = standIn(engine.$, {
    fs,
    session: { append },
  })
  const before = new Map(engine.files)
  const e: PromptSubmitInput = { text, wait: false, origin: { kind: 'composer' }, ...change }
  const changed = await takePrompt($, e, run)
  const stored = (engine.files.get(rulings) ?? '')
    .split('\n')
    .slice(0, -1)
    .map((line) => JSON.parse(line) as Ruling)
  const isSame = JSON.stringify([...before]) === JSON.stringify([...engine.files])
  return { changed, text: changed?.text ?? null, stored, isSame, touches, faults: faultsIn(engine) }
}

test("the person's block is recorded however it comes, and one text without Claude Code's orders goes on for it", async () => {
  const first = await submit(block)
  expect(first.stored).toHaveLength(18)
  expect(first.stored[4]).toMatchObject({ item: 5, answer: wording, marked: true })
  expect(first.text).toStartWith(`${answersTexts.opening('k3f2', 2)}\n\n1. `)
  const last = answersTexts.item({ number: 18, question: 'Question 18?', ruling: 18 }, answersTexts.answered('fits', false), null, false)
  expect(first.text).toEndWith(`\n${last}\n\n${answersTexts.reach}\n\n${answersTexts.ending}`)

  // The work has ended, so there is none to go on with, and no ruling of it that can be widened.
  const record = `${data}/shop/work.json`
  const { files = {} } = worked(me)
  const over = (files[record] ?? '').replace('"end":null', `"end":{"at":"${at}","how":"done"}`)
  const late = await submit(block, {}, { heldWork: 'shop' }, { files: { ...files, [record]: over } })
  const said = first.text?.replace(`\n\n${answersTexts.reach}`, '').replace(answersTexts.ending, answersTexts.endingOver)
  expect([late.text, late.stored.length, late.faults]).toEqual([said, 18, []])

  const quick = 'and please be quick'
  const turnId = '00000000-0000-4000-8000-000000000045'
  for (const [name, text, change, behind, end = null] of [
    ['the button', commented(block), {}, ''],
    ['the phone', block, { origin: { kind: 'bridge' } }, ''],
    ['a paste', pasted(block), {}, ''],
    ['a paste with words behind', pasted(block, `\n ${quick}`), {}, `\n\n${quick}`],
    ['words typed in front of a short paste', `${quick} ${block}`, {}, `\n\n${quick}`],
    ['words typed on behind a short paste', `${block} ${quick}`, {}, `\n\n${quick}`],
    ['words typed below, while a turn runs', `${block}\n${quick}`, { turnId }, `\n\n${quick}`],
    // The session has ended, and the conversation still holds the folder.
    ['after the end', block, {}, '', at],
  ] as const satisfies readonly (readonly [string, string, Partial<PromptSubmitInput>, string, string?])[]) {
    const { stored, changed, faults } = await submit(text, change, { heldWork: 'shop' }, worked(me, { end }))
    // Nothing but the text is named, so pictures and the rest of the event go on as they came.
    expect([name, changed, faults]).toEqual([name, { text: `${first.text ?? ''}${behind}` }, []])
    expect([name, stored.map(({ answer }) => answer)]).toEqual([name, first.stored.map(({ answer }) => answer)])
  }
})

test("a message of nobody's or without a block goes on as it came, and nothing is recorded", async () => {
  const others: readonly PromptOrigin['kind'][] = ['peer', 'task-notification', 'sdk']
  for (const [name, text, kind] of [
    ...others.map((other) => [other, block, other] as const),
    ['another comment', commented('make the title bigger'), 'composer'],
  ] as const) {
    const { changed, isSame } = await submit(text, { origin: { kind } as PromptOrigin })
    expect([name, changed, isSame]).toEqual([name, null, true])
  }
})

test('a conversation without the work records nothing, and the text says where the answers can go', async () => {
  const never = await submit(pasted(block, 'and please be quick'), {}, {})
  expect(never.text).toBe([answersTexts.opening('k3f2', 2), answersTexts.noWork, answersTexts.asSent(block), 'and please be quick'].join('\n\n'))
  expect(never.text).toContain('/orchestra:start')
  expect([never.isSame, never.touches]).toEqual([true, 0])

  // The button reaches a conversation beside the one that gave the page out, which has the answers too.
  for (const [name, state, others] of [
    ['without a work', {}, page],
    ['with another work', { heldWork: 'shop' }, null],
  ] as const) {
    const beside = await submit(commented(block), {}, state, worked(me), others)
    expect([name, beside.text, beside.isSame, beside.faults]).toEqual([name, `${answersTexts.opening('k3f2', 2)}\n\n${answersTexts.elsewhere}`, true, []])
  }

  // The first prompt after another conversation took the folder, and a later one.
  for (const isReplaced of [false, true]) {
    const lost = await submit(commented(block), {}, { heldWork: 'shop', isReplaced }, worked('another'))
    expect(lost.text).toBe(
      [
        answersTexts.opening('k3f2', 2),
        answersTexts.takenOver('shop-1'),
        answersTexts.asSent(block),
      ].join('\n\n'),
    )
    expect([lost.isSame, lost.faults]).toEqual([true, []])
  }
})

test('one press of the button counts once, and its second message says so in one line', async () => {
  const pressed = commented(block)
  expect((await submit(pressed)).stored).toHaveLength(18)
  const second = await submit(pressed)
  expect([second.text, second.stored, second.isSame]).toEqual([`${answersTexts.opening('k3f2', 2)}\n\n${answersTexts.again}`, [], true])
})

test('what was not recorded stands behind the text without its secrets, with the reason and what to do', async () => {
  const refused = await submit(pasted(block.replace('1 B', `1 C: ${key}`)))
  expect(refused.text).toContain(blockTexts.notAnAnswer(1, 'C', ['A', 'B', 'none']))
  expect([refused.text?.includes(key), refused.isSame]).toEqual([false, true])
  // Nothing else holds what the person wrote.
  const shown = answersTexts.asSent(block.replace('1 B', `1 C: ${secretStrings.removed}`))
  expect(refused.text).toEndWith(`${answersTexts.ending}\n\n${secretStrings.notKept}\n\n${shown}`)

  const path = `${data}/shop/ledger/0001.jsonl`
  const damaged = await submit(block, {}, { heldWork: 'shop' }, { files: { ...worked(me).files, [path]: '' } })
  expect(damaged.text).toContain(`"answers" with these same answers.\n\n${answersTexts.ending}\n\n${answersTexts.asSent(block)}`)
  expect([damaged.text?.includes(path), damaged.stored]).toEqual([true, []])
})

test("where recording breaks on something unforeseen, the answers go on without Claude Code's orders, and it is one fault", async () => {
  const open = { id: 'L-1', at, event: 'open', kind: 'question', text: 'Which?', holder: 'person' }
  const files = { ...worked(me).files, [`${data}/shop/ledger/0001.jsonl`]: `${JSON.stringify(open)}\n` }
  // An item without its question, as by a change made by hand: no form of the file says what an item holds.
  const broken = page.replace('"question":"Question 1?",', '')
  const { text, stored, faults } = await submit(commented(block), {}, { heldWork: 'shop' }, { files }, broken)
  expect(text).toBe(
    [answersTexts.opening('k3f2', 2), answersTexts.broke, answersTexts.ending, answersTexts.asSent(block)].join('\n\n'),
  )
  expect([stored, faults.length]).toEqual([[], 1])
})
