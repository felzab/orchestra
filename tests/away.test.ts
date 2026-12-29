// Being away: how a person leaves, what is held for them, and what they hear as they are back. A refused permission prompt
// has its cases in tests/held-prompt.test.ts, a typed command in tests/command.test.ts, and the button in
// tests/away-button.test.ts.
import type { AgentInfo, EngineInterface, PromptOrigin, SessionRateLimit, ToolCallInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Away, LedgerEntry, Session, Work } from '../mod/core/records.ts'
import { asLedgerLine, openEntries } from '../mod/core/records.ts'
import { parseLines } from '../mod/core/segments.ts'
import type { Caller } from '../mod/core/types.ts'
import { answerAsk } from '../mod/events/questions.ts'
import { noteTurnEnd } from '../mod/events/turn-end.ts'
import { takePrompt } from '../mod/events/turn.ts'
import { away, back } from '../mod/ops/away.ts'
import { begin } from '../mod/ops/begin.ts'
import { answerCall } from '../mod/ops/do.ts'
import { awayTexts } from '../mod/text/away.ts'
import { agentFiles, at, callOf, data, faultsIn, held, logged, makeCaller, me, run, sessionRecord, worked, workRecord } from './caller.ts'
import { standIn } from './engine.ts'

const shop = `${data}/shop`
const workPath = `${shop}/work.json`
const ledger = `${shop}/ledger/0001.jsonl`
const log = `${shop}/log/0001.jsonl`
const isAway: Away = { since: at }
const isBack = 'You count as back, and questions and permission prompts open for you again.'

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
  const record = workRecord({ sessions: [sessionRecord(session)], ...work, ...(absence === null ? {} : { away: absence }) })
  const engine = makeCaller({ files: { ...worked(holder).files, [workPath]: JSON.stringify(record), ...files } })
  engine.state.set('heldWork', 'shop')
  engine.state.set('hearsClassic', true)
  const sent: unknown[] = []
  const submitted: string[] = []
  const toModel: string[] = []
  const redrawn: string[] = []
  const push = (given: { readonly message: string }) => (sent.push(given.message), Promise.resolve({ output: 'Sent.' }))
  const append = ({ message }: { readonly message: { readonly content: readonly { readonly text: string }[] } }) => {
    toModel.push(...message.content.map(({ text }) => text))
    return Promise.resolve({})
  }
  const $ = standIn(engine.$, {
    // As a turn's end looks at the context once nothing is due.
    session: {
      append,
      turns: () => Promise.resolve(1),
      surfaces: () => Promise.resolve(surfaces),
      usage: () => Promise.resolve({ context: {}, rateLimits }),
    },
    agent: { list: () => Promise.resolve(agents) },
    ui: { invalidate: (event: string) => redrawn.push(event) },
    tool: { call: push },
    prompt: { submit: ({ text }: { readonly text: string }) => (submitted.push(text), Promise.resolve({ text })) },
  })
  return {
    ...engine,
    $,
    sent,
    submitted,
    toModel,
    redrawn,
    record: () => JSON.parse(engine.files.get(workPath) ?? '{}') as Work,
    open: (): readonly LedgerEntry[] =>
      openEntries(parseLines(ledger, engine.files.get(ledger) ?? '', asLedgerLine, Infinity).items),
    call: (operation: typeof away, caller: Caller = 'person') =>
      answerCall($, { operations: [operation($)] }, callOf(operation.name, caller), run),
    type: (text: string, origin: PromptOrigin = { kind: 'composer' }) => takePrompt($, { text, wait: false, origin }, run),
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

test('the person alone makes themselves away and back, and each time Claude is told and the button drawn anew', async () => {
  const folder = shopWith({ away: null })
  for (const operation of [away, back]) expect((await folder.call(operation, 'coordinator')).exitCode).toBe(1)
  expect([folder.record().away, folder.toModel, folder.redrawn]).toEqual([undefined, [], []])
  expect((await folder.call(away)).exitCode).toBe(0)
  expect(folder.record().away).toEqual({ since: expect.any(String) })
  expect(await folder.call(back)).toEqual({ exitCode: 0, text: isBack })
  expect(folder.record()).not.toHaveProperty('away')
  expect([folder.toModel, folder.redrawn]).toEqual([[awayTexts.hasLeft, awayTexts.isBack], ['ui.render', 'ui.render']])
  expect(logged(folder)).toEqual(['away', 'away'])
})

test('the reply says what goes on and what is held, and more where it is the first or the mode asks', async () => {
  const folder = shopWith({ away: null, session: { branch: 'shop-1' } })
  const plain = [awayTexts.goesOn, awayTexts.held, awayTexts.endsBy]
  const reply = async (one = folder) => (await one.call(away)).text.split('\n\n')
  expect(await reply()).toEqual([...plain, awayTexts.phone.either])
  expect(await reply()).toEqual(plain)
  // In accept-edits mode an agent changes files, and each command without an allow rule still asks.
  for (const [mode, says] of [
    ['default', 'change no file until you are back'],
    ['plan', 'change no file until you are back'],
    ['acceptEdits', 'a command you have not allowed'],
    ['auto', null],
  ] as const) {
    folder.state.set('mode', mode)
    const more = says === null ? [] : [expect.stringMatching(new RegExp(`${says}.* Switch to auto mode`))]
    expect([mode, await reply()]).toEqual([mode, [...plain, ...more]])
  }
  // Where Claude Code brings no permission prompt here, such a prompt waits. Neither the button nor a command raises a prompt
  // of the person's, so before the first one it cannot tell, and after it it can.
  const early = shopWith({ away: null })
  early.state.delete('hearsClassic')
  expect(await reply(early)).toContain(awayTexts.held)
  await early.type('How far are you?')
  expect(await reply(early)).toContain(awayTexts.heldQuestions)
  early.state.set('hearsClassic', true)
  expect(await reply(early)).toContain(awayTexts.held)
  // A session that only reads has no Git branch.
  expect(await reply(shopWith({ away: null }))).toContain(awayTexts.goesOnKept)
  const stopped = await reply(shopWith({ away: null, session: { stoppedAt: at } }))
  expect(stopped).toContain(awayTexts.goesOnStopped)
  expect(stopped).not.toContain(awayTexts.goesOn)
  const between = shopWith({ away: null, session: { end: at } })
  between.state.set('mode', 'default')
  expect(await reply(between)).toEqual([awayTexts.goesOnBetween, awayTexts.held, awayTexts.endsBy])
})

test('the first reply names the switch for the phone where the person can reach it', async () => {
  const config = 'in a terminal, type /config and switch on "Push when Claude decides"'
  const ask = 'say to Claude: "Let Claude send messages to my phone."'
  for (const [surfaces, isTerminal, isApp] of [
    [['desktop', 'mobile'], false, true],
    [['terminal'], true, false],
    [[], true, true],
  ] as const) {
    const { text } = await shopWith({ away: null, surfaces }).call(away)
    expect([surfaces, text.includes(config), text.includes(ask)]).toEqual([surfaces, isTerminal, isApp])
  }
})

test('nobody leaves where no open work of this conversation is, and an absence goes on from its beginning', async () => {
  const none = shopWith({ away: null })
  none.files.delete(held)
  const ended: Partial<Work> = { end: { at, how: 'done' } as unknown as Work['end'] }
  const over = shopWith({ away: null, session: { end: at }, work: ended })
  const beside = shopWith({ away: null, holder: 'other' })
  for (const [folder, text] of [
    [none, awayTexts.noWork],
    [over, awayTexts.noWork],
    [beside, awayTexts.elsewhere('shop', 'shop-1')],
  ] as const) {
    const before = new Map(folder.files)
    expect(await folder.call(away)).toEqual({ exitCode: 1, text })
    expect([folder.files, folder.toModel]).toEqual([before, []])
  }
  expect(await shopWith({ away: null }).call(back)).toEqual({ exitCode: 0, text: awayTexts.notAway })
  // What follows the work's end may still ask, so an absence outlasts it.
  expect(await shopWith({ session: { end: at }, work: ended }).call(back)).toEqual({ exitCode: 0, text: isBack })

  const told = shopWith({ away: { ...isAway, told: ['waits'] } })
  await told.call(away)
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
  const $ = standIn(full.$, { fs: { write } })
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

test('no message ends being away, and with each of the person\'s Claude reads that they still count as away', async () => {
  for (const [kind, isTold] of [
    ['composer', true],
    ['bridge', true],
    ['sdk', false],
    ['task-notification', false],
    ['peer', false],
    ['plugin', false],
  ] as const) {
    const folder = shopWith()
    const changed = await folder.type("I'm back", { kind } as PromptOrigin)
    const told = isTold ? { context: [awayTexts.forClaude(at)] } : null
    expect([kind, changed, folder.record().away, logged(folder)]).toEqual([kind, told, isAway, []])
    // So the dialog that Claude opens next is held as before.
    expect(await dialog(folder, asks('Which colour?'))).toContain(awayTexts.noDialog)
  }
  expect(await shopWith({ away: null }).type('How far are you?')).toBeNull()
})

const question = (id: string, holder: string) => ({
  id,
  at,
  event: 'open',
  kind: 'question',
  text: `Question ${id}?`,
  holder,
})
const prompt = (about: string) => ({ tool: 'Bash', about, agent: null })

test('the person hears what waits, and what was refused while they were away', async () => {
  const since = '2026-01-02T05:00:00+00:00'
  const before = '2026-01-02T04:59:59+00:00'
  const folder = shopWith({
    away: { since },
    files: {
      [ledger]: lines(question('L-1', 'person'), question('L-2', 'person'), question('L-3', 'coordinator')),
      [log]: lines(
        inLog('heldPrompt', prompt('git tag old'), before),
        inLog('heldPrompt', prompt('git tag\nnew'), since),
      ),
    },
  })
  expect((await folder.call(back)).text).toBe(
    `${isBack} 2 questions wait for you; /orchestra:status names them. These needed your permission and were not run: ` +
      'Bash (git tag new). Tell Claude which of them may run.',
  )
})

test('of many refused prompts ten are named, each once with how often it came', async () => {
  const commands = [...Array.from({ length: 12 }, (_, index) => `git tag v${String(index)}`), 'git tag v11', 'git tag v11']
  const folder = shopWith({ files: { [log]: lines(...commands.map((one) => inLog('heldPrompt', prompt(one)))) } })
  const said = (await folder.call(back)).text
  const names = commands.slice(0, 9).map((one) => `Bash (${one})`)
  expect(said).toEndWith(
    `were not run: Bash (git tag v11), 3 times; ${names.join('; ')}; and 2 others. Tell Claude which of them may run.`,
  )
})

test('of two refused edits in one agent\'s copy each keeps the name of its file', async () => {
  const copy = 'C:/Users/ada/projects/shop/.claude/worktrees/agent-a0123456789abcdef/src'
  const paths = [`${copy}/payments/refund.ts`, `${copy}/payments/receipt.ts`]
  const folder = shopWith({ files: { [log]: lines(...paths.map((one) => inLog('heldPrompt', prompt(one)))) } })
  const said = (await folder.call(back)).text
  for (const name of ['payments/refund.ts)', 'payments/receipt.ts)']) expect(said).toContain(name)
})

test('where what waited or the record cannot be read, the person hears of it', async () => {
  const cut = `${isBack} Part of what waited could not be read; /orchestra:status full names the file.`
  for (const file of [ledger, log]) {
    const folder = shopWith({ files: { [file]: '{\n' } })
    expect([file, (await folder.call(back)).text]).toEqual([file, cut])
    expect(folder.record()).not.toHaveProperty('away')
  }
  const folder = shopWith()
  folder.holdFile(workPath, 'EPERM', 1000)
  expect([(await folder.call(back)).exitCode, folder.record().away]).toEqual([1, isAway])
})

test('a start in a second conversation leaves the person away, as the answer to the one who called it says once', async () => {
  for (const [caller, notes] of [
    ['coordinator', [awayTexts.forClaude(at)]],
    ['person', []],
  ] as const) {
    const folder = shopWith({ holder: 'other', session: { stoppedAt: at } })
    folder.state.delete('heldWork')
    folder.state.set('typedStart', { page: 'start', turnId: null })
    const { text } = await folder.call(begin, caller)
    expect([caller, text.split('\n\n').filter((part) => part === awayTexts.forClaude(at)), folder.record().away]).toEqual([caller, notes, isAway])
  }
})

// On the phone

test('a person who is away is told that nothing goes on without them once Claude was woken to go on, and once alone', async () => {
  const end = { answer: 'done', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' } as const
  const waiting = { [ledger]: lines(question('L-1', 'person')) }
  const sentOut = agentFiles('a1', 'CHECK')
  const running = { id: 'a1', type: 'general-purpose', status: 'running' } as const
  const explores = { id: 'a2', type: 'Explore', status: 'running' } as const
  const idle = { id: 'a1', type: 'general-purpose', status: 'idle' } as const
  const cases: readonly (readonly [string, Setting, readonly string[]])[] = [
    ['a question waits', { files: waiting }, [awayTexts.waits('shop', 1)]],
    ['nothing is left, and an agent has ended', { files: sentOut, agents: [idle] }, [awayTexts.waits('shop', 0)]],
    ['an agent of another type at work', { files: waiting, agents: [explores] }, []],
    ['an agent still at work', { files: { ...waiting, ...sentOut }, agents: [running] }, []],
  ]
  for (const [what, setting, sent] of cases) {
    const folder = shopWith(setting)
    await noteTurnEnd(folder.$, end, run)
    expect([what, folder.sent]).toEqual([what, []])
    await noteTurnEnd(folder.$, end, run)
    await noteTurnEnd(folder.$, end, run)
    expect([what, folder.sent, folder.submitted.length, faultsIn(folder)]).toEqual([what, sent, what === 'an agent still at work' ? 0 : 1, []])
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
    const after = standIn(folder.$, { session: { usage: () => Promise.resolve({ context: {}, rateLimits: [] }) } })
    await noteTurnEnd(after, { ...end, reason: 'answer' }, run)
    expect(folder.sent).toEqual([sentence, ...later])
  }
})
