import type { PromptOrigin, PromptSubmitInput, TurnCompleteInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { answerCommand } from '../mod/events/command.ts'
import { noteTurnEnd, sendDue } from '../mod/events/turn-end.ts'
import { beginTurn, takePrompt } from '../mod/events/turn.ts'
import { awayTexts } from '../mod/text/away.ts'
import { dueTexts, opening } from '../mod/text/due.ts'
import { answerFrom, at, broken, data, faultsIn, makeCaller, me, run, started, worked } from './caller.ts'
import { loadLimit, standIn } from './engine.ts'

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

test("the main conversation's next turn ends the set-up, and an agent's does not", async () => {
  const { $, state } = makeCaller()
  state.set('setUpOpen', true)
  await beginTurn($, { text: '', turnId: 'an-agent', agentId: 'a0000000000000001' }, run)
  expect(state.get('setUpOpen')).toBe(true)
  await beginTurn($, { text: '', turnId: 'the-next' }, run)
  expect(state.get('setUpOpen')).toBe(false)
})

test("the person's own prompt alone lets new work go out again, also where no work is held", async () => {
  const origins: readonly (readonly [PromptOrigin, number | null])[] = [
    [{ kind: 'composer' }, null],
    [{ kind: 'sdk' }, 85],
  ]
  for (const [origin, waits] of origins) {
    const { $, state } = makeCaller()
    state.set('waitsForPerson', 85)
    const changed = await takePrompt($, { text: 'go on', wait: false, origin }, run)
    expect([origin.kind, state.get('waitsForPerson'), changed]).toEqual([origin.kind, waits, null])
  }
})

test('one message of a person who is away answers a page, and Claude reads that they still count as away', { timeoutMs: loadLimit }, async ($, on) => {
  const engine = makeCaller(worked(me))
  const { files } = engine
  const work = `${data}/shop/work.json`
  files.set(work, JSON.stringify({ ...(JSON.parse(files.get(work) ?? '') as object), away: { since: at } }))
  const asked = ['L-1', 'L-2'].map((id) => ({ id, at, event: 'open', kind: 'question', text: `${id}?`, holder: 'person' }))
  files.set(`${data}/shop/ledger/0001.jsonl`, asked.map((line) => `${JSON.stringify(line)}\n`).join(''))
  const items = [{ number: 1, kind: 'approve', question: 'L-1?', line: 'The mail.', entry: 'L-1' }]
  const page = { format: 1, page: 'k3f2', session: 'shop-1', link: null, rounds: [{ round: 1, at, state: 'waiting', items }] }
  files.set(`${data}/shop/asked/k3f2.json`, JSON.stringify(page))
  const e = { text: 'orchestra answers k3f2 round 1\n1 fits', wait: false, origin: { kind: 'composer' } } as const
  // Through the mod, since what Claude reads is what arrives beneath it.
  answerFrom(engine, on, ['prompt.submit'])
  const arrived: PromptSubmitInput[] = []
  on('prompt.submit', (_$, given) => (arrived.push(given), { text: given.text }))
  await $.session.start(started)
  await $.prompt.submit(e)
  expect(arrived[0]?.context).toEqual([awayTexts.forClaude(at)])
  expect(arrived[0]?.text).toContain('1. "L-1?" (ruling 1): "fits", marked.')
})

test("where the look at the folder breaks, the person's prompt still lets new work go out, and it is one fault", async () => {
  const { $: whole, state, files } = makeCaller(worked(me))
  state.set('heldWork', 'shop')
  state.set('waitsForPerson', 85)
  const $ = standIn(whole, { session: { root: broken } })
  const typed = { text: 'go on', wait: false, origin: { kind: 'composer' } } as const
  // Where Claude Code has given up on the handler, its calls reject for that alone.
  await expect(takePrompt($, typed, { ...run, signal: AbortSignal.abort() })).rejects.toThrow('find the folder')
  expect([state.get('waitsForPerson'), faultsIn({ files })]).toEqual([85, []])
  expect(await takePrompt($, typed, run)).toBeNull()
  expect([state.get('waitsForPerson'), faultsIn({ files }).length]).toEqual([null, 1])
})

test("a turn's end looks at the work of a live session alone, and begins no turn where nothing is due", async () => {
  const ended = { answer: 'done', durationMs: 1, isAborted: false, turnId: 'one', reason: 'answer' } as const
  const ends: readonly (readonly [string, TurnCompleteInput, Readonly<Record<string, unknown>>, boolean])[] = [
    ['the main turn', ended, { heldWork: 'shop' }, true],
    ["an agent's turn", { ...ended, agentId: 'a0000000000000001' }, { heldWork: 'shop' }, false],
    ['a plain chat', ended, {}, false],
    ['a replaced conversation', ended, { heldWork: 'shop', isReplaced: true }, false],
  ]
  for (const [what, e, state, looks] of ends) {
    const engine = makeCaller(worked(me))
    for (const [key, value] of Object.entries(state)) engine.state.set(key, value)
    let reads = 0
    const submitted: string[] = []
    const $ = standIn(engine.$, {
      fs: { read: (path: string) => ((reads += 1), engine.$.fs.read(path)) },
      prompt: { submit: ({ text }: { text: string }) => (submitted.push(text), Promise.resolve({ text })) },
    })
    await noteTurnEnd($, e, run)
    expect([what, reads > 0, submitted]).toEqual([what, looks, []])
  }
})

test('what is due is submitted after an answer alone, waits for no answer of its own, and is named again where it was dropped', async () => {
  const { $: whole, state, files } = makeCaller(worked(me, { way: 'simple' }))
  state.set('heldWork', 'shop')
  const asked = { id: 'L-1', at, event: 'open', kind: 'question', text: 'Which?' }
  files.set(`${data}/shop/ledger/0001.jsonl`, `${JSON.stringify({ ...asked, holder: 'coordinator', agent: 'CHECK' })}\n`)
  const submitted: string[] = []
  const answers: ((answer: { text: string; drop?: string }) => void)[] = []
  const submit = ({ text }: { text: string }) => {
    submitted.push(text)
    return new Promise((resolve) => answers.push(resolve))
  }
  const $ = standIn(whole, {
    prompt: { submit },
    // The context is small, so nothing is compacted.
    session: {
      turns: () => Promise.resolve(1),
      usage: () => Promise.resolve({ context: {}, rateLimits: [] }),
    },
  })
  const end = (reason: 'answer' | 'aborted' | 'error'): Promise<void> =>
    noteTurnEnd($, { answer: '', durationMs: 1, isAborted: reason === 'aborted', turnId: 'one', reason }, run)
  const text = `${opening} ${dueTexts.opening} ${dueTexts.question('L-1', 'CHECK')}`

  await end('aborted')
  await end('error')
  expect(submitted).toEqual([])
  // Each end returns though Claude Code has not answered yet.
  await end('answer')
  await end('answer')
  expect(submitted).toEqual([text])
  answers[0]?.({ text, drop: 'the person stopped the turn' })
  for (let turns = 0; turns < 100; turns += 1) await Promise.resolve()
  await end('answer')
  expect(submitted).toEqual([text, text])
  // What went in is named no more.
  answers[1]?.({ text })
  for (let turns = 0; turns < 100; turns += 1) await Promise.resolve()
  await end('answer')
  expect(submitted).toEqual([text, text])
  expect(faultsIn({ files })).toEqual([])
})

test("what a press sends in names the press, without which Claude Code drops it behind the person's own stop of a turn", async () => {
  for (const pressed of [awayTexts.button.away, undefined]) {
    const engine = makeCaller(worked(me))
    const work = `${data}/shop/work.json`
    engine.files.set(work, JSON.stringify({ ...(JSON.parse(engine.files.get(work) ?? '') as object), away: { since: at } }))
    engine.state.set('heldWork', 'shop')
    const sent: unknown[] = []
    const $ = standIn(engine.$, { prompt: { submit: (given: { text: string }) => (sent.push(given), Promise.resolve(given)) } })
    await sendDue($, run, pressed)
    await $.clock.sleep(1)
    expect(sent).toEqual([{ text: `${opening} ${dueTexts.opening} ${dueTexts.alone}`, ...(pressed === undefined ? {} : { consent: pressed }) }])
  }
})
