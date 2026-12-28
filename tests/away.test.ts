// Being away: how a person leaves, what is held for them, and what they hear as they are back. A refused permission prompt
// has its cases in tests/held-prompt.test.ts, and a typed command in tests/command.test.ts.
import type { AgentInfo, EngineInterface, PromptOrigin, SessionRateLimit, ToolCallInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Away, LedgerEntry, Session, Work } from '../mod/core/records.ts'
import { asLedgerLine, openEntries } from '../mod/core/records.ts'
import { parseLines } from '../mod/core/segments.ts'
import type { Caller, JsonObject } from '../mod/core/types.ts'
import { answerAsk } from '../mod/events/questions.ts'
import { noteTurnEnd } from '../mod/events/turn-end.ts'
import { takePrompt } from '../mod/events/turn.ts'
import { away } from '../mod/ops/away.ts'
import { begin } from '../mod/ops/begin.ts'
import { answerCall } from '../mod/ops/do.ts'
import { awayTexts } from '../mod/text/away.ts'
import { callOf, data, faultsIn, held, logged, makeCaller, me, recorded, run, worked } from './caller.ts'

const shop = `${data}/shop`
const workPath = `${shop}/work.json`
const ledger = `${shop}/ledger/0001.jsonl`
const log = `${shop}/log/0001.jsonl`
const at = recorded.createdAt
const isAway: Away = { since: at }

interface Setting {
  readonly away?: Away | null
  readonly session?: Partial<Session>
  readonly work?: Partial<Work>
  readonly holder?: string
  readonly files?: Readonly<Record<string, string>>
  readonly agents?: readonly Partial<AgentInfo>[]
  readonly surfaces?: readonly string[]
  readonly rateLimits?: readonly SessionRateLimit[]
}

/** The work `shop`, which this conversation holds with the person away, unless the case says otherwise. */
function shopWith(setting: Setting = {}) {
  const { away: absence = isAway, session, work = {}, holder = me, files = {}, agents = [], surfaces = [], rateLimits = [] } = setting
  const mine = { conversations: [{ id: me, title: null, since: at }], ...session }
  const { files: made = {} } = worked(holder, mine)
  const record = { ...(JSON.parse(made[workPath] ?? '') as object), ...work, ...(absence === null ? {} : { away: absence }) }
  const engine = makeCaller({ files: { ...made, [workPath]: JSON.stringify(record), ...files } })
  engine.state.set('heldWork', 'shop')
  engine.state.set('hearsClassic', true)
  const sent: unknown[] = []
  const submitted: string[] = []
  const push = (given: { readonly message: string }) => (sent.push(given.message), Promise.resolve({ output: 'Sent.' }))
  const $ = {
    ...engine.$,
    // As a turn's end looks at the context once nothing is due.
    session: {
      ...engine.$.session,
      turns: () => Promise.resolve(1),
      surfaces: () => Promise.resolve(surfaces),
      usage: () => Promise.resolve({ context: {}, rateLimits }),
    },
    agent: { list: () => Promise.resolve(agents) },
    tool: { ...engine.$.tool, call: push },
    prompt: { submit: ({ text }: { readonly text: string }) => (submitted.push(text), Promise.resolve({ text })) },
  } as unknown as EngineInterface
  return {
    ...engine,
    $,
    sent,
    submitted,
    record: () => JSON.parse(engine.files.get(workPath) ?? '{}') as Work,
    open: (): readonly LedgerEntry[] =>
      openEntries(parseLines(ledger, engine.files.get(ledger) ?? '', asLedgerLine, Infinity).items),
    call: (input: JsonObject, caller: Caller = 'coordinator', operation = away) =>
      answerCall($, { operations: [operation($)] }, callOf(operation.name, caller, input), run),
    type: (text: string, origin: PromptOrigin = { kind: 'composer' }, command?: { name: string; args: string }) =>
      takePrompt($, { text, wait: false, origin, ...(command === undefined ? {} : { command }) }, run),
  }
}

const lines = (...all: readonly object[]): string => all.map((line) => `${JSON.stringify(line)}\n`).join('')
const inLog = (kind: string, fields: object, when = at) => ({
  at: when,
  kind,
  session: 'shop-1',
  conversation: me,
  ...fields,
})

// Going away

test("only the person's words make them away, and orchestra keeps none of them", async () => {
  const left = shopWith({ away: null })
  expect((await left.call({ state: 'on', words: 'Off to the doctor' })).exitCode).toBe(0)
  expect([left.record().away, logged(left)]).toEqual([{ since: expect.any(String) }, ['away']])
  expect([...left.files.values()].join('\n')).not.toContain('doctor')
  for (const input of [{ state: 'on' }, { state: 'on', words: ' ' }] as readonly JsonObject[]) {
    const folder = shopWith({ away: null })
    const before = new Map(folder.files)
    const { exitCode, text } = await folder.call(input)
    expect([exitCode, text]).toEqual([2, expect.stringContaining(awayTexts.noWords)])
    expect(folder.files).toEqual(before)
  }
})

test('the reply says what goes on and what is held, and more where it is the first or the mode asks', async () => {
  const folder = shopWith({ away: null, session: { branch: 'shop-1' } })
  const plain = [awayTexts.tell, awayTexts.goesOn, awayTexts.held, awayTexts.endsBy]
  const words = { state: 'on', words: 'Good night' }
  const reply = async (one = folder) => (await one.call(words)).text.split('\n\n')
  expect(await reply()).toEqual([...plain, awayTexts.phone.either, awayTexts.stillHere])
  await folder.type('How far are you?')
  expect(await reply()).toEqual([...plain, awayTexts.stillHere])
  // In accept-edits mode an agent changes files, and each command without an allow rule still asks.
  for (const [mode, says] of [
    ['default', 'change no file and run almost no command'],
    ['plan', 'change no file and run almost no command'],
    ['acceptEdits', 'a command you have not allowed'],
    ['auto', null],
  ] as const) {
    folder.state.set('mode', mode)
    const more = says === null ? [] : [expect.stringMatching(new RegExp(`${says}.* Switch to auto mode`))]
    expect([mode, await reply()]).toEqual([mode, [...plain, ...more, awayTexts.stillHere]])
  }
  // Where Claude Code brings no permission prompt here, such a prompt waits.
  folder.state.delete('hearsClassic')
  expect(await reply()).toContain(awayTexts.heldQuestions)
  // A command that is typed raises no prompt, so before the first one it cannot tell, and after it it can.
  const typed = shopWith({ away: null })
  typed.state.delete('hearsClassic')
  expect((await typed.call(words, 'person')).text).toContain(awayTexts.held)
  await typed.type('How far are you?')
  expect((await typed.call(words, 'person')).text).toContain(awayTexts.heldQuestions)
  typed.state.set('hearsClassic', true)
  expect((await typed.call(words, 'person')).text).toContain(awayTexts.held)
  // A session that plans or researches has no Git branch.
  expect(await reply(shopWith({ away: null }))).toContain(awayTexts.goesOnKept)
  // "Stop everything, good night": nothing goes on then.
  const stopped = await reply(shopWith({ away: null, session: { stoppedAt: at } }))
  expect(stopped).toContain(awayTexts.goesOnStopped)
  expect(stopped).not.toContain(awayTexts.goesOn)
  const between = shopWith({ away: null, session: { end: at } })
  between.state.set('mode', 'default')
  expect(await reply(between)).toEqual([
    awayTexts.tell,
    awayTexts.goesOnBetween,
    awayTexts.held,
    awayTexts.endsBy,
    awayTexts.stillHere,
  ])
})

test('the first reply names the switch for the phone where the person can reach it', async () => {
  const config = 'in a terminal, type `/config` and switch on "Push when Claude decides"'
  // A message of theirs ends being away, so this one says that they stay.
  const ask = 'say to Claude: "Let Claude send messages to my phone. I stay away."'
  for (const [surfaces, isTerminal, isApp] of [
    [['desktop', 'mobile'], false, true],
    [['terminal'], true, false],
    [[], true, true],
  ] as const) {
    const { text } = await shopWith({ away: null, surfaces }).call({ state: 'on', words: 'Bye' })
    expect([surfaces, text.includes(config), text.includes(ask)]).toEqual([surfaces, isTerminal, isApp])
  }
})

test('being away is ended by hand, is not begun where nothing runs, and goes on from its beginning', async () => {
  const folder = shopWith()
  expect(await folder.call({ state: 'off' })).toEqual({
    exitCode: 0,
    text: `${awayTexts.tell}\n\nYou count as back.`,
  })
  expect(folder.record()).not.toHaveProperty('away')
  expect(await folder.call({ state: 'off' })).toEqual({ exitCode: 0, text: awayTexts.notAway })

  // A person who typed the call is answered themselves, and no turn of Claude's follows.
  const typed = shopWith()
  expect((await typed.call({ state: 'on', words: 'Bye' }, 'person')).text).not.toMatch(/For you, Claude:|Tell the person/)
  expect((await typed.call({ state: 'off' }, 'person')).text).toMatch(/^You count as back, so .*\/orchestra:away\.$/)

  const none = shopWith({ away: null })
  none.files.delete(held)
  const over = shopWith({ away: null, session: { end: at }, work: { end: { at, how: 'done' } as unknown as Work['end'] } })
  for (const one of [none, over]) {
    // "Yes, go ahead, good night": the work they leave is opened only behind this call.
    expect(await one.call({ state: 'on', words: 'Bye' })).toEqual({
      exitCode: 1,
      text: `${awayTexts.noWork}\n\n${awayTexts.onceOpen}`,
    })
    expect(await one.call({ state: 'on', words: 'Bye' }, 'person')).toEqual({ exitCode: 1, text: awayTexts.noWork })
    expect(await one.call({ state: 'off' })).toEqual({ exitCode: 0, text: awayTexts.notAway })
  }

  const told = shopWith({ away: { ...isAway, told: ['waits'] } })
  await told.call({ state: 'on', words: 'Until tomorrow' })
  expect(told.record().away).toEqual({ since: at, told: ['waits'] })
})

// While away: dialogs

const asks = (...questions: readonly string[]): ToolCallInput =>
  ({
    tool: 'AskUserQuestion',
    tool_use_id: 'u1',
    questions: questions.map((question) => ({
      question,
      header: 'Choice',
      multiSelect: false,
      options: [
        { label: 'Red (Recommended)', description: 'The first' },
        { label: 'Blue', description: 'The second', preview: '+--+' },
      ],
    })),
  })

/** The answer to a call of the ask tool: its refusal, or `opened` where the dialog came up. */
async function dialog({ $ }: { readonly $: EngineInterface }, e: ToolCallInput, plugin = 'engine'): Promise<string> {
  const goOn = () => Promise.resolve({ result: 'opened' })
  const { deny, result } = await answerAsk($, e, { ...run, goOn }, { plugin })
  return deny ?? String(result)
}

test('while the person is away no dialog opens, and what Claude asks is kept once for them', async () => {
  const folder = shopWith()
  const both = asks('Which colour?', 'Which size?')
  const kept = `${awayTexts.noDialog} ${awayTexts.kept(['L-1', 'L-2'])}`
  for (let round = 0; round < 2; round += 1) expect(await dialog(folder, both)).toBe(kept)
  expect(folder.open()).toEqual(
    ['Which colour?', 'Which size?'].map((text) => ({
      id: expect.any(String),
      at: expect.any(String),
      kind: 'question',
      text,
      holder: 'person',
      options: ['Red (Recommended)', 'Blue'],
      recommended: 'Red (Recommended)',
      note: 'Red (Recommended): The first\nBlue: The second\n+--+',
    })),
  )
  // One of orchestra's own is refused and is no open question: what asked it says what waits.
  expect(await dialog(folder, asks('May "npm test" run?'), 'orchestra@inline')).toBe(awayTexts.noDialog)
  expect(folder.open()).toHaveLength(2)
})

test('a question that cannot be written down opens no dialog either', async () => {
  const shut = shopWith({ files: { [ledger]: '{\n' } })
  const full = shopWith()
  const write = () => Promise.reject(new Error('ENOSPC: no space left on device: ENOSPC'))
  const $ = { ...full.$, fs: { ...full.$.fs, write } } as unknown as EngineInterface
  for (const folder of [shut, { $ }]) {
    expect(await dialog(folder, asks('Which colour?'))).toBe(
      `${awayTexts.noDialog} ${awayTexts.notKept(['Which colour?'])}`,
    )
  }
})

test('a dialog opens for who is there, for a chat beside the work, and where Claude Code refuses the form itself', async () => {
  const beside = shopWith({ holder: 'other' })
  beside.state.delete('heldWork')
  const misshapen = { tool: 'AskUserQuestion', questions: '[{"question":"Which colour?"}]' } as unknown as ToolCallInput
  for (const [folder, e] of [
    [shopWith({ away: null }), asks('Which colour?')],
    [beside, asks('Which colour?')],
    [shopWith(), misshapen],
  ] as const) {
    // What comes of an open dialog is recorded for a question of Claude's alone (tests/dialog.test.ts).
    expect([await dialog(folder, e, 'another@inline'), folder.open()]).toEqual(['opened', []])
  }
})

// Coming back

test('a message of the person ends being away and leaves their stop, and nobody else does', async () => {
  const kinds: readonly (readonly [PromptOrigin['kind'], boolean])[] = [
    ['composer', true],
    ['bridge', true],
    ['sdk', false],
    ['task-notification', false],
    ['peer', false],
    ['plugin', false],
  ]
  for (const [kind, ends] of kinds) {
    const folder = shopWith({ session: { stoppedAt: at } })
    const changed = await folder.type('How far are you?', { kind } as PromptOrigin)
    const { away: left, sessions } = folder.record()
    expect([kind, changed, left, sessions[0]?.stoppedAt, logged(folder)]).toEqual([
      kind,
      ends ? { context: [awayTexts.forClaude('You count as back.')] } : null,
      ends ? undefined : isAway,
      at,
      ends ? ['away'] : [],
    ])
  }
  const leaving = shopWith()
  expect(await leaving.type('', { kind: 'composer' }, { name: 'orchestra:away', args: '' })).toBeNull()
  expect(leaving.record().away).toEqual(isAway)
})

const question = (id: string, holder: string) => ({
  id,
  at,
  event: 'open',
  kind: 'question',
  text: `Question ${id}?`,
  holder,
})
const landing = (item: string | null) => ({ agent: null, commit: '0a1b2c3', item, paths: [], steps: [] })
const prompt = (about: string) => ({ tool: 'Bash', about, agent: null })

test('the person hears what waits, what was refused and what landed while they were away', async () => {
  const since = '2026-01-02T05:00:00+00:00'
  const before = '2026-01-02T04:59:59+00:00'
  const plan = {
    format: 1,
    sessions: [],
    items: [
      { id: 'S1', title: 'The price list', paths: ['a.txt'], requirements: [], premises: [], landed: '0a1b2c3' },
      // Its landing was taken back.
      { id: 'S2', title: 'The till', paths: ['b.txt'], requirements: [], premises: [] },
    ],
  }
  const folder = shopWith({
    away: { since },
    files: {
      [ledger]: lines(question('L-1', 'person'), question('L-2', 'person'), question('L-3', 'coordinator')),
      [`${shop}/plan.json`]: JSON.stringify(plan),
      [log]: lines(
        inLog('heldPrompt', prompt('git tag old'), before),
        inLog('landed', landing('S9'), before),
        inLog('heldPrompt', prompt('git tag\nnew'), since),
        inLog('landed', landing('S1'), since),
        inLog('landed', landing('S2'), since),
        inLog('landed', landing(null), since),
      ),
    },
  })
  expect(await folder.type('How far are you?')).toEqual({
    context: [
      awayTexts.forClaude(
        'You count as back. 2 questions wait for you. These needed your permission and were not run: Bash (git tag new). ' +
          "Tell Claude which of them may run. Finished meanwhile: The price list (S1).",
      ),
    ],
  })
})

test('of many refused prompts ten are named, each once with how often it came', async () => {
  const commands = [...Array.from({ length: 12 }, (_, index) => `git tag v${String(index)}`), 'git tag v11', 'git tag v11']
  const folder = shopWith({ files: { [log]: lines(...commands.map((one) => inLog('heldPrompt', prompt(one)))) } })
  const [said = ''] = (await folder.type('Hello'))?.context ?? []
  const names = commands.slice(0, 9).map((one) => `Bash (${one})`)
  expect(said).toEndWith(
    `were not run: Bash (git tag v11), 3 times; ${names.join('; ')}; and 2 others. Tell Claude which of them may run.`,
  )
})

test('of two refused edits in one agent\'s copy each keeps the name of its file', async () => {
  const copy = 'C:/Users/ada/projects/shop/.claude/worktrees/agent-a0123456789abcdef/src'
  const paths = [`${copy}/payments/refund.ts`, `${copy}/payments/receipt.ts`]
  const folder = shopWith({ files: { [log]: lines(...paths.map((one) => inLog('heldPrompt', prompt(one)))) } })
  const [said = ''] = (await folder.type('Hello'))?.context ?? []
  for (const name of ['payments/refund.ts)', 'payments/receipt.ts)']) expect(said).toContain(name)
})

test('where what waited or the record cannot be read, the person hears of it', async () => {
  const cut = awayTexts.forClaude(
    'You count as back. Part of what waited could not be read; /orchestra:status full names the file.',
  )
  for (const file of [ledger, log]) {
    const folder = shopWith({ files: { [file]: '{\n' } })
    expect([file, await folder.type('Hello')]).toEqual([file, { context: [cut] }])
    expect(folder.record()).not.toHaveProperty('away')
  }
  // Nobody knows then whether they were away, so it is a fault and no silence.
  const folder = shopWith()
  const { read } = folder.$.fs
  const shut = (path: string) => (path === workPath ? Promise.reject(new Error('EPERM: open: EPERM')) : read(path))
  const $ = { ...folder.$, fs: { ...folder.$.fs, read: shut } } as unknown as EngineInterface
  expect(await takePrompt($, { text: 'Hello', wait: false, origin: { kind: 'composer' } }, run)).toBeNull()
  expect([faultsIn(folder).length, folder.record().away]).toEqual([1, isAway])
})

test('a start the person types in a second conversation ends being away, and its answer opens with that', async () => {
  const folder = shopWith({ holder: 'other', session: { stoppedAt: at } })
  folder.state.delete('heldWork')
  expect((await folder.call({}, 'person', begin)).text).toStartWith('You count as back.')
  expect(folder.record()).not.toHaveProperty('away')
})

// On the phone

test('a person who is away is told that nothing goes on without them once Claude was woken to go on, and once alone', async () => {
  const end = { answer: 'done', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' } as const
  const waiting = { [ledger]: lines(question('L-1', 'person')) }
  const running = { id: 'a1', type: 'orchestra:writer', status: 'running' } as const
  const explores = { id: 'a2', type: 'Explore', status: 'running' } as const
  const idle = { id: 'a1', type: 'orchestra:writer', status: 'idle' } as const
  const cases: readonly (readonly [string, Setting, readonly string[]])[] = [
    ['a question waits', { files: waiting }, [awayTexts.waits('shop', 1)]],
    ['nothing is left, and an agent has ended', { agents: [idle] }, [awayTexts.waits('shop', 0)]],
    ['an agent of another type at work', { files: waiting, agents: [explores] }, []],
    ["a wave's end, with an agent still at work", { files: waiting, agents: [running] }, []],
  ]
  for (const [what, setting, sent] of cases) {
    const folder = shopWith(setting)
    await noteTurnEnd(folder.$, end, run)
    expect([what, folder.sent]).toEqual([what, []])
    await noteTurnEnd(folder.$, end, run)
    await noteTurnEnd(folder.$, end, run)
    expect([what, folder.sent, folder.submitted.length, faultsIn(folder)]).toEqual([what, sent, what.startsWith("a wave's") ? 0 : 1, []])
  }
})

test('a person who is away is told once that nothing goes on where turns break, and again once the limit is over', async () => {
  const end = { answer: '', durationMs: 1, isAborted: false, turnId: 't1' } as const
  const resetsAt = '2026-01-02T15:45:00+00:00'
  const fiveHours = (percentUsed: number) => ({ kind: 'five_hour', percentUsed })
  const waits = awayTexts.waits('shop', 0)
  // At the limit Claude Code may go on by itself, and the work may stop for good after that.
  const cases: readonly (readonly [Setting, string, readonly string[]])[] = [
    [{ rateLimits: [{ ...fiveHours(99), resetsAt }] }, waits, []],
    [{ rateLimits: [{ ...fiveHours(100), resetsAt }] }, awayTexts.atLimit('shop', resetsAt), [waits]],
    [{ rateLimits: [fiveHours(100)] }, awayTexts.atLimit('shop', null), [waits]],
  ]
  for (const [setting, sentence, later] of cases) {
    const folder = shopWith(setting)
    await noteTurnEnd(folder.$, { ...end, reason: 'answer' }, run)
    // Who stopped a turn by hand is there.
    await noteTurnEnd(folder.$, { ...end, isAborted: true, reason: 'aborted' }, run)
    expect([folder.sent, folder.submitted.length]).toEqual([[], 1])
    for (let round = 0; round < 2; round += 1) await noteTurnEnd(folder.$, { ...end, reason: 'error' }, run)
    // A text of its own would begin the next turn that fails.
    expect([folder.sent, folder.submitted.length, faultsIn(folder)]).toEqual([[sentence], 1, []])
    const after = { ...folder.$, session: { ...folder.$.session, usage: () => Promise.resolve({ context: {}, rateLimits: [] }) } }
    await noteTurnEnd(after as unknown as EngineInterface, { ...end, reason: 'answer' }, run)
    expect(folder.sent).toEqual([sentence, ...later])
  }
})
