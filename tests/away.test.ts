// The person leaves and comes back, and what the program does by itself meanwhile.
import type { PromptSubmitInput, ToolCallInput, TurnCompleteInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/work.ts'
import { takeDialog } from '../mod/events/answers.ts'
import { refusePermission, tellNothingRuns } from '../mod/events/away.ts'
import { takePrompt } from '../mod/events/prompt.ts'
import { titleOf } from '../mod/events/title.ts'
import { comeBack, leave, type Press } from '../mod/ops/away.ts'
import { open } from '../mod/ops/open.ts'
import { awayTexts } from '../mod/text/away.ts'
import { opening, weekTexts } from '../mod/text/week.ts'
import { data, inProject, makeCaller, pageThatWaits, recordPath, shownIn, workRecord } from './caller.ts'
import { now, settle, standIn } from './engine.ts'

const since = workRecord().wishAt
const refusedPath = `${data}/works/shop/refused.jsonl`
const alone = `${opening} ${awayTexts.hasLeft} ${awayTexts.alone}`
const inHours = (hours: number): string => new Date(now + hours * 3_600_000).toISOString()

interface Given {
  readonly work?: Partial<Work>
  readonly settings?: object
  /** The share of the week, and of the window of five hours. */
  readonly week?: number
  readonly fiveHours?: number
  readonly mode?: string
  readonly surfaces?: readonly string[]
  /** What a notice on the phone answers. */
  readonly push?: object
}

function sit({ work, settings = {}, week = 10, fiveHours = 10, mode = 'auto', surfaces = [], push = { result: { pushSent: true } } }: Given = {}) {
  const files = { [`${data}/my-settings.json`]: JSON.stringify({ usageStopPercent: 80, ...settings }) }
  const engine = inProject(makeCaller({ files, ...(work === undefined ? {} : { work }) }))
  engine.state.set('mode', mode)
  const notices: string[] = []
  const consents: unknown[] = []
  const rateLimits = [
    { kind: 'seven_day', percentUsed: week, resetsAt: inHours(5) },
    { kind: 'five_hour', percentUsed: fiveHours, resetsAt: inHours(1) },
  ]
  const { submit } = engine.$.prompt
  const $ = standIn(engine.$, {
    session: { usage: () => Promise.resolve({ rateLimits }), surfaces: () => Promise.resolve(surfaces) },
    tool: {
      call: ({ tool, message }: { readonly tool: string; readonly message: string }) => {
        notices.push(`${tool}: ${message}`)
        return Promise.resolve(push)
      },
    },
    prompt: { submit: (args: Parameters<typeof submit>[0]) => (consents.push(args.consent), submit(args)) },
  })
  return { ...engine, $, notices, consents, push }
}

const ended: TurnCompleteInput = { answer: 'done', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' }
const pressed = (isWorking: boolean): Press => ({ label: awayTexts.button.leave, isWorking })
const ask = {
  tool: 'AskUserQuestion',
  tool_use_id: 'u1',
  questions: [{ question: 'Which colour?', header: 'Colour', multiSelect: false, options: [{ label: 'Red', description: 'As the door' }, { label: 'Blue' }] }],
} as unknown as ToolCallInput
const neverOpens = () => Promise.reject(new Error('the dialog opened'))

test('nobody leaves or comes back where this conversation holds no work, and an absence goes on from its beginning', async () => {
  for (const { $ } of [sit(), sit({ work: { conversations: ['another'] } }), sit({ work: { endedAt: since } })]) {
    expect(await leave($)).toEqual({ isDone: false, text: awayTexts.noWork })
  }
  expect(await comeBack(sit().$)).toEqual({ isDone: false, text: awayTexts.noWork })
  expect(await comeBack(sit({ work: {} }).$)).toEqual({ isDone: true, text: awayTexts.notAway })
  const { $, record } = sit({ work: { awaySince: '2026-01-01T00:00:00.000Z' } })
  await leave($)
  expect(record().awaySince).toBe('2026-01-01T00:00:00.000Z')
})

test('the answer says what goes on and what is held, and the way to hear of it once in a work', async () => {
  const { goesOn, held, endsBy, phone, modes } = awayTexts
  for (const [mode, hint] of [
    ['auto', undefined],
    ['bypassPermissions', undefined],
    ['dontAsk', undefined],
    ['acceptEdits', modes.acceptEdits],
    ['default', modes.default],
    ['plan', modes.plan],
  ] as const) {
    const { $ } = sit({ work: {}, mode })
    const { text } = await leave($)
    expect([mode, text.split('\n\n')]).toEqual([mode, [goesOn, held, endsBy, ...(hint === undefined ? [] : [hint]), phone.either]])
    await comeBack($)
    expect((await leave($)).text).not.toContain(phone.either)
  }
  for (const [surface, words] of [
    ['desktop', phone.app],
    ['terminal', phone.terminal],
  ] as const) {
    expect((await leave(sit({ work: {}, surfaces: [surface] }).$)).text).toContain(words)
  }
})

test('where Claude Code brings no permission prompt to orchestra the answer says that one still waits', async () => {
  const { $ } = sit({ work: {} })
  const typed: PromptSubmitInput = { text: 'Go on.', wait: false, origin: { kind: 'composer' } }
  await takePrompt($, typed)
  expect((await leave($)).text).toContain(awayTexts.heldQuestions)
  await titleOf($, {})
  await takePrompt($, typed)
  expect((await leave($)).text).toContain(awayTexts.held)
})

test('whoever leaves while nothing runs sets the work going, and else Claude reads of it', async () => {
  const typed = sit({ work: {} })
  // Claude Code refuses a prompt while the handler of a command still runs, so nothing is asked of it behind the timer.
  const calls: string[] = []
  const noted = standIn(typed.$, {
    clock: {
      after: (...args: Parameters<typeof typed.$.clock.after>) => {
        calls.push('timer')
        return typed.$.clock.after(...args)
      },
    },
    session: {
      surfaces: () => {
        calls.push('surfaces')
        return Promise.resolve([])
      },
    },
    state: {
      get: (ref: Parameters<typeof typed.$.state.get>[0]) => {
        calls.push('state')
        return typed.$.state.get(ref)
      },
    },
  })
  await leave(noted)
  expect([calls.at(-1), calls.includes('surfaces'), typed.submitted]).toEqual(['timer', true, []])
  await settle(typed.$)
  expect([typed.submitted, typed.consents, typed.appended]).toEqual([[alone], [undefined], []])

  const button = sit({ work: {} })
  await leave(button.$, pressed(false))
  await settle(button.$)
  expect([button.submitted, button.consents]).toEqual([[alone], [awayTexts.button.leave]])

  const busy = sit({ work: {} })
  busy.agents.push({ id: 'a1', type: 'Explore', status: 'running' })
  const working = sit({ work: {} })
  const stopped = sit({ work: { stoppedAt: since } })
  await leave(busy.$)
  await leave(working.$, pressed(true))
  expect((await leave(stopped.$)).text).toContain(awayTexts.goesOnStopped)
  for (const one of [busy, working, stopped]) {
    await settle(one.$)
    expect([one.submitted, one.appended]).toEqual([[], [{ text: awayTexts.hasLeft }]])
  }
})

test('whoever leaves while the week holds the work reads what it waits for, and in a new week leaving is their word', async () => {
  const waits = sit({ work: {}, week: 81 })
  const text = awayTexts.goesOnHeld(inHours(5), false)
  expect((await leave(waits.$)).text).toContain(text)
  await settle(waits.$)
  expect(waits.submitted).toEqual([])
  const byItself = sit({ work: {}, week: 81, settings: { continueAfterReset: true } })
  expect((await leave(byItself.$)).text).toContain(awayTexts.goesOnHeld(inHours(5), true))

  const anew = sit({ work: {}, week: 1 })
  anew.state.set('waitsForPerson', 81)
  expect((await leave(anew.$)).text).toContain(awayTexts.goesOn)
  await settle(anew.$)
  expect([anew.state.get('waitsForPerson'), anew.submitted]).toEqual([null, [alone]])
})

test('while they are away no dialog opens, and what Claude asks is put to them as they are back', async () => {
  const { $, files, submitted, record } = sit({ work: { awaySince: since } })
  for (const [path, page] of Object.entries(pageThatWaits)) files.set(path, page)
  expect(await takeDialog($, ask, neverOpens, 'engine')).toEqual({ deny: `${awayTexts.noDialog} ${awayTexts.kept}` })
  await takeDialog($, ask, neverOpens, 'engine')
  // Orchestra's own dialog is no question of Claude's.
  expect(await takeDialog($, ask, neverOpens, 'orchestra@inline')).toEqual({ deny: awayTexts.noDialog })
  const { text } = await comeBack($)
  const page = awayTexts.page('The shop', 1, 'https://claude.ai/artifact/k3f2')
  expect(text).toBe([awayTexts.back, awayTexts.questions(1), page].join('\n\n'))
  await settle($)
  expect(submitted).toEqual([`${opening} ${awayTexts.asksAgain([{ question: 'Which colour?', options: ['Red: As the door', 'Blue'] }])}`])
  expect(record().awaySince).toBe(null)
  const opened = { result: { answers: { 'Which colour?': 'Red' } } } as unknown as Awaited<ReturnType<typeof takeDialog>>
  expect(await takeDialog($, ask, () => Promise.resolve(opened), 'engine')).toEqual(opened)
  await leave($)
  expect((await comeBack($)).text).toBe([awayTexts.back, page, awayTexts.nothingRuns].join('\n\n'))
})

test('whoever is back while nothing goes on without a message of theirs reads that', async () => {
  const stand = { share: 81, stop: 80, resetsAt: inHours(5), continueAfterReset: false, untilReset: 5 * 3_600_000 }
  const cases: readonly (readonly [string, Given, string | null])[] = [
    ['nothing runs', {}, awayTexts.nothingRuns],
    ['the week holds it', { week: 81 }, weekTexts.phone('shop', stand)],
    ['the five hours', { fiveHours: 100 }, awayTexts.atLimit('shop', undefined)],
    ['it has ended', { work: { endedAt: since } }, null],
    ['they stopped it', { work: { stoppedAt: since } }, null],
  ]
  for (const [what, { work, ...given }, line] of cases) {
    const { $ } = sit({ ...given, work: { awaySince: since, ...work } })
    expect([what, (await comeBack($)).text]).toEqual([what, [awayTexts.back, ...(line === null ? [] : [line])].join('\n\n')])
  }
  const busy = sit({ work: { awaySince: since } })
  busy.agents.push({ id: 'a1', type: 'Explore', status: 'running' })
  expect((await comeBack(busy.$)).text).toBe(awayTexts.back)
  expect((await comeBack(sit({ work: { awaySince: since } }).$, pressed(true))).text).toBe(awayTexts.back)
})

test('what they type behind the command begins a turn as their own words, whatever else holds the work', async () => {
  const words = 'Take blue.'
  const told = awayTexts.typed(words)
  const sent = async (given: Given, run: typeof leave, change: (engine: ReturnType<typeof sit>) => void = () => undefined) => {
    const engine = sit(given)
    change(engine)
    const { text } = await run(engine.$, undefined, words)
    await settle(engine.$)
    return { text, submitted: engine.submitted, held: engine.state.get('waitsForPerson') }
  }
  expect((await sent({ work: {} }, leave)).submitted).toEqual([`${opening} ${awayTexts.hasLeft} ${awayTexts.alone} ${told}`])
  const isBusy = ({ agents }: ReturnType<typeof sit>) => void agents.push({ id: 'a1', type: 'Explore', status: 'running' })
  for (const [given, change] of [[{ work: {} }, isBusy], [{ work: { stoppedAt: since } }, undefined], [{ work: {}, week: 81 }, undefined]] as const) {
    expect((await sent(given, leave, change)).submitted).toEqual([`${opening} ${awayTexts.hasLeft} ${told}`])
  }
  const back = await sent({ work: { awaySince: since } }, comeBack, ({ state }) => void state.set('waitsForPerson', 81))
  expect(back).toEqual({ text: awayTexts.back, submitted: [`${opening} ${awayTexts.isBack}\n${told}`], held: null })
  expect(await sent({ work: {} }, comeBack)).toMatchObject({ text: awayTexts.notAway, submitted: [`${opening} ${told}`] })
  // Behind the questions that waited, and without a work nobody takes the words for read.
  const asked = sit({ work: { awaySince: since } })
  await takeDialog(asked.$, ask, neverOpens, 'engine')
  await comeBack(asked.$, undefined, words)
  await settle(asked.$)
  expect([asked.submitted.length, asked.submitted[0]?.includes('Which colour?'), asked.submitted[0]?.endsWith(told)]).toEqual([1, true, true])
  for (const run of [leave, comeBack]) {
    expect(await sent({}, run)).toMatchObject({ text: `${awayTexts.noWork} ${awayTexts.unread}`, submitted: [] })
  }
})

test('a dialog whose questions cannot be written down does not open either', async () => {
  const { $ } = sit({ work: { awaySince: since } })
  const write = () => Promise.reject(new Error('planted'))
  const { deny } = await takeDialog(standIn($, { fs: { write } }), ask, neverOpens, 'engine')
  expect(deny).toBe(`${awayTexts.noDialog} ${awayTexts.notKept}`)
})

test('a permission prompt is refused while they are away alone, and named as they are back, without a key and once for alike', async () => {
  const push = { tool_name: 'Bash', tool_input: { command: 'git push' } }
  for (const engine of [sit(), sit({ work: {} })]) {
    expect([await refusePermission(engine.$, push), engine.files.has(refusedPath)]).toEqual([null, false])
  }
  // Made up, and put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const { $, files } = sit({ work: { awaySince: since } })
  files.set(refusedPath, `${JSON.stringify({ at: '2025-01-01T00:00:00.000Z', tool: 'Bash', about: 'of an earlier absence' })}\n`)
  expect(await refusePermission($, push)).toBe(awayTexts.noPrompt(true))
  await $.clock.sleep(1000)
  await refusePermission($, { ...push, agent_id: 'a1' })
  await refusePermission($, { tool_name: 'mcp__mail__send', tool_input: { to: 'Ada', text: `${key} ${'x'.repeat(9000)}` } })
  await refusePermission($, { tool_name: 'Edit', tool_input: { file_path: '/shop/a.txt', new_string: 'b' } })
  expect([files.get(refusedPath)?.includes(key), (files.get(refusedPath)?.length ?? 0) < 2000]).toEqual([false, true])
  const { text } = await comeBack($)
  expect(text).toContain('Bash (git push), 2 times; mcp__mail__send ({"to":"Ada"')
  expect(text).toContain('Edit (/shop/a.txt). Tell Claude')
  expect(text).not.toContain('earlier absence')
})

test('one that cannot be listed is refused all the same and says so, and of many the first ten are named', async () => {
  const broken = sit({ work: { awaySince: since } })
  const write = () => Promise.reject(new Error('planted'))
  const push = { tool_name: 'Bash', tool_input: { command: 'git push' } }
  expect(await refusePermission(standIn(broken.$, { fs: { write } }), push)).toBe(awayTexts.noPrompt(false))
  const prompts = Array.from({ length: 12 }, (_, index) => ({ tool: 'Bash', about: `make ${String(index)}`, count: 1 }))
  expect(awayTexts.refused(prompts)).toContain('Bash (make 9); and 2 others.')
})

test('the absence outlasts the end of the work, and a file that cannot be read keeps nobody away', async () => {
  const over = sit({ work: { awaySince: since, endedAt: since } })
  expect(await takeDialog(over.$, ask, neverOpens, 'engine')).toEqual({ deny: `${awayTexts.noDialog} ${awayTexts.kept}` })
  expect((await comeBack(over.$)).text).toBe(`${awayTexts.back}\n\n${awayTexts.questions(1)}`)
  expect(over.record().awaySince).toBe(null)

  const broken = sit({ work: { awaySince: since } })
  const { read } = broken.$.fs
  const $ = standIn(broken.$, {
    fs: { read: (path: string) => (path === refusedPath ? Promise.reject(new Error('failed: EACCES')) : read(path)) },
  })
  expect((await comeBack($)).text).toBe(`${awayTexts.back}\n\n${awayTexts.nothingRuns}`)
  expect([broken.record().awaySince, shownIn(broken).length]).toEqual([null, 1])
})

test('at the end of a turn a work that lies still is taken up once, and then their phone says once that it waits', async () => {
  const engine = sit({ work: { awaySince: since } })
  const { $, submitted, notices } = engine
  for (let turn = 0; turn < 3; turn += 1) await tellNothingRuns($, ended)
  await settle($)
  expect([submitted, notices]).toEqual([[`${opening} ${awayTexts.alone}`], [`PushNotification: ${awayTexts.waits('shop', 0)}`]])
  // Left once more, it is taken up once more.
  await comeBack($)
  await leave($, pressed(true))
  await tellNothingRuns($, ended)
  await settle($)
  expect(submitted.length).toBe(2)
})

test('where Claude Code drops the prompt that goes on for them, their phone says that the work waits', async () => {
  const dropped = { prompt: { submit: () => Promise.resolve({ drop: 'the session was stopped' }) } }
  const turn = sit({ work: { awaySince: since } })
  await tellNothingRuns(standIn(turn.$, dropped), ended)
  await settle(turn.$)
  const typed = sit({ work: {} })
  await leave(standIn(typed.$, dropped))
  await settle(typed.$)
  for (const { notices } of [turn, typed]) expect(notices).toEqual([`PushNotification: ${awayTexts.waits('shop', 0)}`])
})

test('their phone says why nothing goes on', async () => {
  const over = { awaySince: since, told: ['alone'] }
  const stand = { share: 81, stop: 80, resetsAt: inHours(5), continueAfterReset: false, untilReset: 5 * 3_600_000 }
  const cases: readonly (readonly [string, Given, Partial<TurnCompleteInput>, string | null])[] = [
    ['the week', { week: 81, work: { awaySince: since } }, {}, weekTexts.phone('shop', stand)],
    ['the limit itself', { week: 100, work: over }, { reason: 'error' }, weekTexts.phone('shop', { ...stand, share: 100 })],
    ['the five hours', { fiveHours: 100, work: over }, { reason: 'error' }, awayTexts.atLimit('shop', inHours(1))],
    ['an error', { work: { awaySince: since } }, { reason: 'error' }, awayTexts.waits('shop', 0)],
    ['the end', { work: { ...over, endedAt: since } }, {}, awayTexts.ended('shop')],
    ['nobody away', { work: {} }, {}, null],
    ['their stop', { work: { ...over, stoppedAt: since } }, {}, null],
    ['a turn they stopped', { work: over }, { reason: 'aborted' }, null],
    ["an agent's turn", { work: over }, { agentId: 'a1' }, null],
  ]
  for (const [what, given, change, notice] of cases) {
    const { $, notices, submitted } = sit(given)
    await tellNothingRuns($, { ...ended, ...change } as TurnCompleteInput)
    await tellNothingRuns($, { ...ended, ...change } as TurnCompleteInput)
    expect([what, notices, submitted]).toEqual([what, notice === null ? [] : [`PushNotification: ${notice}`], []])
  }
  const busy = sit({ work: over })
  busy.agents.push({ id: 'a1', type: 'Explore', status: 'waiting' })
  await tellNothingRuns(busy.$, ended)
  expect(busy.notices).toEqual([])
})

test('a notice that did not reach the phone is tried again at the next quiet end', async () => {
  for (const push of [{ result: { pushSent: false } }, { deny: 'no' }]) {
    const { $, notices } = sit({ work: { awaySince: since, told: ['alone'] }, push })
    await tellNothingRuns($, ended)
    await tellNothingRuns($, ended)
    expect(notices.length).toBe(2)
  }
})

test('whoever comes back is back in each work of this conversation, and stays away in that of another one', async () => {
  const { $, files, record } = sit({ work: { awaySince: since } })
  const path = (name: string): string => `${data}/works/${name}/work.json`
  files.set(path('till'), JSON.stringify(workRecord({ name: 'till', awaySince: since })))
  files.set(path('letters'), JSON.stringify(workRecord({ name: 'letters', awaySince: since, conversations: ['another'] })))
  await comeBack($)
  expect(['shop', 'till', 'letters'].map((name) => record(name).awaySince)).toEqual([null, null, since])
})

test('a stage that begins while they are away finds them away', async () => {
  const { $, files, record } = sit({ work: { awaySince: since, endedAt: since } })
  await open($, { work: 'shop' })
  expect([files.has(recordPath), record().awaySince, record().endedAt]).toEqual([true, since, null])
  expect(await takeDialog($, ask, neverOpens, 'engine')).toEqual({ deny: `${awayTexts.noDialog} ${awayTexts.kept}` })
})
