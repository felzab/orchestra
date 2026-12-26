import type { EngineInterface, PromptOrigin, PromptSubmitInput, TurnCompleteInput } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { answerCommand } from '../mod/events/command.ts'
import { noteTurnEnd } from '../mod/events/turn-end.ts'
import { beginTurn, takePrompt } from '../mod/events/turn.ts'
import { awayTexts } from '../mod/text/away.ts'
import { dueTexts, opening } from '../mod/text/due.ts'
import { wasteTexts } from '../mod/text/savings.ts'
import { answerFrom, broken, data, faultsIn, makeCaller, me, run, worked } from './caller.ts'
import { loadLimit } from './engine.ts'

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

test('the person has read a reply once a turn after the start was answered, whether a work is held or not', async () => {
  const ended = { answer: 'done', durationMs: 1, isAborted: false, turnId: 'one' } as const
  const { $, state } = makeCaller()
  const typed = { command: 'orchestra:start', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } } as const
  await answerCommand($, typed, run)
  const seen: unknown[] = [state.get('hasReplied')]
  const ends = [{ ...ended, reason: 'answer', agentId: 'a0000000000000001' }, { ...ended, reason: 'aborted' }, { ...ended, reason: 'answer' }] as const
  for (const e of ends) {
    await noteTurnEnd($, e, run)
    seen.push(state.get('hasReplied'))
  }
  await answerCommand($, typed, run)
  expect([...seen, state.get('hasReplied')]).toEqual([false, false, false, true, false])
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

test('one message answers a page and ends being away, and what it answered counts as waiting no more', { timeoutMs: loadLimit }, async ($, on) => {
  const at = '2026-01-02T03:04:05+00:00'
  const engine = makeCaller(worked(me, { conversations: [{ id: me, title: null, since: at }] }))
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
  answerFrom(engine, on, me, ['prompt.submit'])
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now: Date.parse(at) })
  on('agent.list', () => ({ value: [] }))
  on('tool.register', () => ({ deny: 'it is only listed' }))
  on('session.redact', (_$, given) => ({ value: given.text }))
  const arrived: PromptSubmitInput[] = []
  on('prompt.submit', (_$, given) => (arrived.push(given), { text: given.text }))
  await $.session.start({ cwd: '/shop', surface: null, isInteractive: true })
  await $.prompt.submit(e)
  const back = { questions: 1, asksLater: false, prompts: [], morePrompts: 0, landed: [], isCut: false }
  expect(arrived[0]?.context).toEqual([awayTexts.forClaude(awayTexts.back(back))])
  expect(arrived[0]?.text).toContain('1. "L-1?" (ruling 1): "fits", marked.')
})

test("where the look at the folder breaks, the person's prompt still lets new work go out, and it is one fault", async () => {
  const { $: whole, state, files } = makeCaller(worked(me))
  state.set('heldWork', 'shop')
  state.set('waitsForPerson', 85)
  const $ = { ...whole, session: { ...whole.session, root: broken } } as unknown as EngineInterface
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
    const $ = {
      ...engine.$,
      fs: { ...engine.$.fs, read: (path: string) => ((reads += 1), engine.$.fs.read(path)) },
      prompt: { submit: ({ text }: { text: string }) => (submitted.push(text), Promise.resolve({ text })) },
    } as unknown as EngineInterface
    await noteTurnEnd($, e, run)
    expect([what, reads > 0, submitted]).toEqual([what, looks, []])
  }
})

test('what is due is submitted after an answer alone, waits for no answer of its own, and is named again where it was dropped', async () => {
  const { $: whole, state, files } = makeCaller(worked(me, { way: 'simple' }))
  state.set('heldWork', 'shop')
  const asked = { id: 'L-1', at: '2026-01-02T03:04:05+00:00', event: 'open', kind: 'question', text: 'Which?' }
  files.set(`${data}/shop/ledger/0001.jsonl`, `${JSON.stringify({ ...asked, holder: 'coordinator', agent: 'S1-BUILD' })}\n`)
  // The plan has grown from one part to two, of which each waits for the other.
  const requirement = { id: 'REQ-1', statement: 'It adds up.', source: 'derived: the till', proof: 'pnpm test', kind: 'test' }
  const part = (id: string, after: string) => ({ id, title: id, paths: ['a.ts'], requirements: ['REQ-1'], premises: [], after: [after] })
  const plan = { format: 1, sessions: [], requirements: [requirement], items: [part('S1', 'S2'), part('S2', 'S1')] }
  files.set(`${data}/shop/plan.json`, JSON.stringify(plan))
  const logOf = (): string => files.get(`${data}/shop/log/0001.jsonl`) ?? ''
  const looked = { at: asked.at, kind: 'waste', session: 'shop-1', conversation: me, sign: 'firstLook', job: null, parts: 1 }
  files.set(`${data}/shop/log/0001.jsonl`, `${JSON.stringify(looked)}\n`)
  const submitted: string[] = []
  const answers: ((answer: { text: string; drop?: string }) => void)[] = []
  const submit = ({ text }: { text: string }) => {
    submitted.push(text)
    return new Promise((resolve) => answers.push(resolve))
  }
  const $ = {
    ...whole,
    plugin: { root: '/plugin' },
    agent: { list: () => Promise.resolve([]) },
    prompt: { submit },
    // The context is small, so nothing is compacted.
    session: {
      ...whole.session,
      turns: () => Promise.resolve(1),
      usage: () => Promise.resolve({ context: {}, rateLimits: [] }),
    },
  } as unknown as EngineInterface
  const end = (reason: 'answer' | 'aborted' | 'error'): Promise<void> =>
    noteTurnEnd($, { answer: '', durationMs: 1, isAborted: reason === 'aborted', turnId: 'one', reason }, run)
  const text = `${opening} ${dueTexts.opening} ${dueTexts.question('L-1', 'S1-BUILD')} ${wasteTexts.grown(1, 2, ['S1', 'S2'])}`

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
  // Only what went in is noted, and is then named no more.
  expect(logOf()).not.toContain('"grown"')
  answers[1]?.({ text })
  for (let turns = 0; turns < 100; turns += 1) await Promise.resolve()
  expect(logOf().split('"grown"')).toHaveLength(2)
  expect(faultsIn({ files })).toEqual([])
})
