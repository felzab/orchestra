// The person's stop for the week: when it holds new agents, what is said of it, and what goes on after the reset. The
// ledger's part of a hold stands in tests/holds.test.ts, and the yes to usage credits in tests/extra-usage.test.ts.
import type { EngineInterface, SessionUsage } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Helper, Session, Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Call, Caller, JsonObject } from '../mod/core/types.ts'
import { isHeld, type WeekFacts } from '../mod/core/week-stop.ts'
import { noteTurnEnd } from '../mod/events/turn-end.ts'
import { takePrompt } from '../mod/events/turn.ts'
import { stopBuilding, weekLine } from '../mod/events/week-stop.ts'
import { findLiveSession } from '../mod/io/at-hand.ts'
import { makeScope } from '../mod/io/scope.ts'
import { holdsWorkBack } from '../mod/io/week-held.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { startParts } from '../mod/ops/start-parts.ts'
import { awayTexts } from '../mod/text/away.ts'
import { holdTexts } from '../mod/text/dispatch.ts'
import { dueTexts } from '../mod/text/due.ts'
import { onToLimit, weekStopTexts } from '../mod/text/week-stop.ts'
import { answerFrom, callOf, data, faultsIn, held, inProject, makeCaller, me, run, sessionRecord, started, worked, workRecord } from './caller.ts'
import { loadLimit, standIn } from './engine.ts'

const now = Date.UTC(2026, 0, 2, 3, 4, 45)
const hour = 60 * 60_000
/** The reset so many hours from now, as Claude Code gives it. */
const inHours = (hours: number): string => new Date(now + hours * hour).toISOString()
/** The day and the time of that reset as a person reads it, by another way than the program's. */
const said = (hours: number, between = ' at '): string => {
  const at = new Date(Math.round((now + hours * hour) / 60_000) * 60_000)
  const [day, time] = [{ weekday: 'long' }, { hour: '2-digit', minute: '2-digit', hour12: false }].map((form) =>
    at.toLocaleString('en-GB', form as Intl.DateTimeFormatOptions),
  )
  return `${day ?? ''}${between}${time ?? ''}`
}

const shop = `${data}/shop`
const settingsFile = `${data}/my-settings.json`
const helper = (name: string, given: Partial<Helper> = {}): Helper => ({
  ...{ name, session: 'shop-1', state: 'running', report: null, rounds: 1 },
  ...{ agentId: `a-${name}` },
  ...given,
})
const waits = (id: string, agent: string, trigger = 'reset'): JsonObject => ({
  ...{ id, at: timeAt(now), event: 'open', kind: 'dispatch', holder: 'coordinator', trigger, agent },
  text: holdTexts.dispatch(agent),
})
const linesOf = (lines: readonly object[]): string => lines.map((line) => `${JSON.stringify(line)}\n`).join('')

interface Given {
  /** `none` is an account without a weekly window, and `unread` the time before the first reply. */
  readonly week?: number | 'none' | 'unread'
  /** `null` for a window that names no reset. */
  readonly resetsAt?: string | null
  readonly settings?: JsonObject
  readonly session?: Partial<Session>
  readonly work?: Partial<Work>
  readonly helpers?: readonly Helper[]
  readonly entries?: readonly JsonObject[]
  readonly files?: Readonly<Record<string, string>>
}

/** The work `shop`, held by this conversation in a project with git, with a stop of 95. */
function folderOf(given: Given = {}) {
  const { settings = {}, helpers = [], entries = [], session = {} } = given
  const work = workRecord({ ...given.work, sessions: [sessionRecord({ way: 'simple', ...session })] })
  const engine = inProject(
    makeCaller({
      now,
      files: {
        [held]: JSON.stringify({ conversation: me, title: null, work: 'shop' }),
        [`${shop}/work.json`]: JSON.stringify(work),
        ...(entries.length === 0 ? {} : { [`${shop}/ledger/0001.jsonl`]: linesOf(entries) }),
        [settingsFile]: JSON.stringify({ usageStopPercent: 95, ...settings }),
        ...Object.fromEntries(
          helpers.flatMap((one) => [
            [`${shop}/agents/${one.name}.json`, JSON.stringify(one)],
            [
              `${data}/started/a-${one.name}.json`,
              JSON.stringify({
                ...{ agentId: `a-${one.name}`, workspace: '/shop', work: 'shop', name: one.name, conversation: me },
                ...{ session: 'shop-1', dispatchedAt: timeAt(now) },
              }),
            ],
          ]),
        ),
        ...given.files,
      },
    }),
  )
  engine.state.set('heldWork', 'shop')
  /** What Claude Code says, which a test changes as the session goes on. */
  const claude = { week: given.week ?? 96, resetsAt: given.resetsAt === undefined ? inHours(23) : given.resetsAt, id: me, runs: true }
  const submitted: string[] = []
  const pushed: string[] = []
  const appended: string[] = []
  const $ = standIn(engine.$, {
    agent: {
      list: () =>
        Promise.resolve(
          helpers.filter(({ state }) => claude.runs && state === 'running').map(({ name }) => ({ id: `a-${name}`, status: 'running' })),
        ),
    },
    session: {
      id: () => Promise.resolve(claude.id),
      turns: () => Promise.resolve(1),
      append: ({ message }: { message: { content: readonly { text: string }[] } }) => (
        appended.push(...message.content.map(({ text }) => text)), Promise.resolve({ message, uuid: 'one' })
      ),
      usage: () => {
        const { week, resetsAt } = claude
        const window = { kind: 'seven_day', percentUsed: week, ...(resetsAt === null ? {} : { resetsAt }) }
        return Promise.resolve({
          context: {},
          rateLimits: typeof week === 'number' ? [window] : [],
          ...(week === 'unread' ? {} : { promptCache: {} }),
        })
      },
    },
    prompt: { submit: ({ text }: { text: string }) => (submitted.push(text), Promise.resolve({ text })) },
    tool: {
      call: ({ message }: { message: string }) => (pushed.push(message), Promise.resolve({ result: null })),
    },
  })
  const folder = { ...engine, $, claude, submitted, pushed, appended }
  return {
    ...folder,
    /** Changes a JSON file of the folder. */
    change: (path: string, fields: JsonObject) =>
      folder.files.set(path, JSON.stringify({ ...(JSON.parse(folder.files.get(path) ?? '{}') as object), ...fields })),
    /** The first of the registry's holds that keeps this agent back, asked in their order as the dispatch does. */
    ask: async (agent = 'CHECK') => {
      const scope = await makeScope($, run)
      for (const hold of makeRegistry($).dispatchHolds) {
        const answer = await hold.ask(scope, agent)
        if (answer !== null) return answer
      }
      return null
    },
    /** What the text on the week is after a turn that ended so. */
    turn: async (isAnswered = true) => {
      const scope = await makeScope($, run)
      const live = await findLiveSession($, scope)
      return live === null ? null : weekLine($, scope, live, isAnswered)
    },
    /** What the conversation is told in the middle of its turn, once the week's share has moved to this. */
    moves: async (week: number) => {
      claude.week = week
      appended.length = 0
      await stopBuilding($, await makeScope($, run))
      return [...appended]
    },
    holdsBack: async () => holdsWorkBack($, await makeScope($, run)),
    /** Moves the clock, and lets what a timer began come to its end. */
    pass: async (hours: number) => {
      await engine.$.clock.sleep(hours * hour)
      // What it does waits for a digest too, which no number of settled promises lets through.
      for (let round = 0; round < 20; round += 1) {
        await keyOf('/shop')
        for (let turns = 0; turns < 200; turns += 1) await Promise.resolve()
      }
    },
  }
}

const ended = { answer: 'done', durationMs: 1, isAborted: false, turnId: 'one', reason: 'answer' } as const

/** The person writes a message. */
const write = ({ $ }: { readonly $: EngineInterface }) =>
  takePrompt($, { text: 'go on', wait: false, origin: { kind: 'composer' } }, run)

/** A check that waits for the week. */
const ready = { entries: [waits('L-1', 'CHECK')] }

// The hold

test('from the stop on new agents are held, and below it only where the week has begun anew since and waits for the person', () => {
  const facts: WeekFacts = { share: 98, stop: 98, mayUseCredits: false, continueAfterReset: false, waitsForPerson: null }
  const cases: readonly (readonly [Partial<WeekFacts>, boolean])[] = [
    [{ share: 97.9 }, false],
    [{}, true],
    // Their yes to usage credits is one for going on beyond the limit itself.
    [{ mayUseCredits: true }, true],
    [{ share: 99.9, stop: 100 }, false],
    [{ share: 100, stop: 100 }, true],
    [{ share: 100, stop: 100, mayUseCredits: true }, false],
    // Once the week has begun anew.
    [{ share: 3, waitsForPerson: 98 }, true],
    [{ share: 3, waitsForPerson: 98, continueAfterReset: true }, false],
    [{ share: 96, stop: 100, waitsForPerson: 96 }, false],
  ]
  for (const [given, answer] of cases) expect([given, isHeld({ ...facts, ...given })]).toEqual([given, answer])
})

test('a dispatch is held from the stop in force on, by the figure Claude Code gives the session and nothing else', async () => {
  const ruling = {
    ...{ number: 1, at: timeAt(now), session: 'shop-1', question: null, options: [], recommended: null, note: null },
    ...{ answer: 'to the limit', source: 'chat', reach: 'session', withdraws: null, replaces: null },
    sets: { usageStopPercent: 100 },
  }
  const toTheLimit = { files: { [`${shop}/rulings.jsonl`]: linesOf([ruling]) } }
  const cases: readonly (readonly [Given, string | null])[] = [
    [{ week: 94.9 }, null],
    [{ week: 95 }, 'reset'],
    // Nobody can say which plan the account has, so 80 holds.
    [{ week: 79, settings: { usageStopPercent: null } }, null],
    [{ week: 80, settings: { usageStopPercent: null } }, 'reset'],
    [{ week: 99.9, ...toTheLimit }, null],
    [{ week: 100, ...toTheLimit }, 'reset'],
    [{ week: 100, ...toTheLimit, session: { mayUseCredits: true } }, null],
    [{ week: 'unread' }, null],
    [{ week: 'none' }, null],
    // The person's stop is asked first and answers alone.
    [{ week: 96, session: { stoppedAt: timeAt(now) } }, 'go-on'],
  ]
  for (const [given, trigger] of cases) {
    const folder = folderOf(given)
    expect([given, (await folder.ask())?.trigger ?? null, faultsIn(folder)]).toEqual([given, trigger, []])
  }
  const [first] = [await folderOf({ week: 95.5 }).ask()]
  expect(first?.sentence).toContain("95.5 % of the week is used and the person's stop is 95 %, so CHECK waits")
  expect(first?.sentence).toContain(`lets new agents start again; it begins anew on ${said(23)}.`)
  // Nothing can go on past the limit itself.
  const atLimit = await folderOf({ week: 100, ...ready }).turn()
  expect(atLimit).not.toContain('run to the limit')
  expect(atLimit).toEndWith(bySession('that you should go on by yourself then', true))
})

// Once the week has begun anew

test('what the week held waits below the stop until the person writes, and what it never held waits for nobody', async () => {
  const folder = folderOf()
  expect((await folder.ask())?.trigger).toBe('reset')
  // Between the reset and the next reply Claude Code gives no window at all.
  for (const week of ['none', 3] as const) {
    folder.claude.week = week
    const answer = await folder.ask()
    expect([week, answer?.trigger, answer?.sentence]).toEqual([
      week,
      'reset',
      'The week has begun anew, and new agents go out once the person has written a message, so CHECK waits in the ledger; orchestra names it then.',
    ])
  }
  await write(folder)
  // It counts for every later turn, whoever begins it.
  for (const time of [1, 2]) expect([time, await folder.ask()]).toEqual([time, null])

  // A stop they raise ends the wait too, without another message.
  const raised = folderOf()
  await write(raised)
  expect((await raised.ask())?.trigger).toBe('reset')
  raised.change(settingsFile, { usageStopPercent: 100 })
  expect(await raised.ask()).toBeNull()

  const on = folderOf({ settings: { continueAfterReset: true } })
  await on.ask()
  on.claude.week = 3
  expect(await on.ask()).toBeNull()

  // Seen by the turn's end alone, also of a turn the person broke off, with nobody trying to start one.
  const seen = folderOf()
  await seen.turn(false)
  seen.claude.week = 3
  expect((await seen.ask())?.trigger).toBe('reset')

})

test('one that was held is named once the week lets it start, by the figure and not by the time of the reset', async () => {
  // In a second conversation, three days before the reset it waited for.
  const other = folderOf({ week: 12, resetsAt: inHours(72), ...ready })
  await noteTurnEnd(other.$, ended, run)
  expect(other.submitted).toEqual([expect.stringContaining('L-1 waits no longer')])

})

// What is said of the stop

const passOn = (message: string): string => `Tell the person, in these words: "${message}"`
/** What Claude does where the person says these words of the way on after the reset. */
const bySession = (words: string, isOn: boolean): string =>
  ` Where the person says ${words}, first call \`rule\` with their words, \`reach\` at "session" and \`sets\` at {"continueAfterReset": ${String(isOn)}}, and never \`config\`.`
const stopped =
  '96 % of your weekly limit is used, and orchestra stops at 95 %. So no new agent starts, and the rest of the work waits.'

test('the message on the stop says what happens at the reset, once for each reset, and only where something is left to start', async () => {
  const goOn = 'To go on now all the same, say "run to the limit".'
  const start = 'Once the week has begun anew'
  const closed = ' If this conversation is closed by then, type `/orchestra:start` in a new one.'
  const off = `${start}, on ${said(23)}, write me a message here and I go on, or say now that I should go on by myself then, for which this computer has to stay on and this conversation open.${closed}`
  const on = { settings: { continueAfterReset: true } }
  const cases: readonly (readonly [string, Given, string | null, string?])[] = [
    ['off, in 23 hours', ready, off, bySession('that you should go on by yourself then', true)],
    [
      'on, in 23 hours',
      { ...ready, ...on },
      `I go on by myself once the week has begun anew, on ${said(23)}, if this computer is on and this conversation still open then. If not, write me a message here, or type \`/orchestra:start\` in a new conversation. Say "wait for me" if you do not want that.`,
      bySession('"wait for me"', false),
    ],
    ['on, in 25 hours', { ...ready, ...on, resetsAt: inHours(25) }, `${start}, on ${said(25)}, write me a message here and I go on. That is more than a day away, so I do not go on by myself.${closed}`],
    ['off, in 25 hours', { ...ready, resetsAt: inHours(25) }, `${start}, on ${said(25)}, write me a message here and I go on.${closed}`],
    ['no time', { ...ready, ...on, resetsAt: null }, `${start}, write me a message here and I go on.${closed}`],
    ['nothing left', {}, null],
    ['an agent runs', { ...ready, helpers: [helper('CHECK-3')] }, null],
    [
      "the person's stop",
      { ...ready, session: { stoppedAt: timeAt(now) } },
      null,
    ],
    ['below the stop', { ...ready, week: 94 }, null],
  ]
  for (const [what, given, follows, replies = ''] of cases) {
    const folder = folderOf(given)
    expect([what, await folder.turn(false)]).toEqual([what, null])
    expect([what, await folder.turn()]).toEqual([what, follows === null ? null : `${passOn(`${stopped} ${goOn} ${follows}`)} ${onToLimit}${replies}`])
    expect([what, await folder.turn(), faultsIn(folder)]).toEqual([what, null, []])
    if (what !== 'off, in 23 hours') continue
    // The next week's stop is another one.
    folder.claude.resetsAt = inHours(23 + 168)
    expect(await folder.turn()).toContain(stopped)
    // So is one the person raised.
    folder.change(settingsFile, { usageStopPercent: 96 })
    expect(await folder.turn()).toContain('orchestra stops at 96 %')
    expect(await folder.turn()).toBeNull()
  }
})

test('wherever the person is offered to run to the limit, Claude is told what lifts the stop for this session alone', async () => {
  const lifts = 'call `rule` with their words, `reach` at "session" and `sets` at {"usageStopPercent": 100}, and never `config`.'
  const begins = async ({ $ }: { readonly $: EngineInterface }): Promise<string> => {
    const view = { states: [], ended: [], goesOn: true, isUntyped: false, unreadable: [] }
    const part = startParts($, view).find(({ name }) => name === 'the week')
    return ((await part?.lines((await makeScope($, run)) as Call)) ?? []).join('\n')
  }
  const says = (operation: string, caller: Caller, input: JsonObject = {}) => async ({ $ }: { readonly $: EngineInterface }) =>
    (await answerCall($, makeRegistry($), callOf(operation, caller, input), run)).text
  const isStopped = { ...ready, session: { stoppedAt: timeAt(now) } }
  const cases: readonly (readonly [string, Given, (folder: ReturnType<typeof folderOf>) => Promise<string | null | undefined>])[] = [
    ['the end of a turn', ready, (folder) => folder.turn()],
    ['the middle of a turn', ready, async (folder) => (await folder.moves(96)).join('\n')],
    ['a start that is held', ready, async (folder) => (await folder.ask())?.sentence],
    ['the start of a conversation', ready, begins],
    ['status', ready, says('status', 'coordinator')],
    ['estimate', ready, says('estimate', 'coordinator')],
    ['the stop is lifted', isStopped, says('stop', 'coordinator', { goOn: true })],
  ]
  for (const [what, given, ask] of cases) {
    const said = (await ask(folderOf(given))) ?? ''
    expect([what, said.includes('run to the limit'), said.split(lifts).length]).toEqual([what, true, 2])
  }
  // Behind a command that the person typed it reaches Claude alone.
  for (const [operation, given] of [['status', ready], ['estimate', ready], ['stop', isStopped]] as const) {
    const folder = folderOf(given)
    const said = await says(operation, 'person', operation === 'stop' ? { goOn: true } : {})(folder)
    expect([operation, said.includes('run to the limit'), said.includes('`rule`'), folder.appended]).toEqual([operation, true, false, [onToLimit]])
  }
})

test('a start refused at the stop leaves the news to the message at the end of that turn, and names a way on only where that came before', async () => {
  const folder = folderOf(ready)
  const begun = `96 % of the week is used and the person's stop is 95 %, so CHECK waits in the ledger; orchestra names it once the week lets new agents start again; it begins anew on ${said(23)}. `
  const leaves =
    'Do not tell the person of this in your reply, nor name them a way on: as this turn ends, orchestra gives you the message for them, which says both. ' +
    'While another agent still runs, let it finish: the message then comes once none runs, and until then you say only that CHECK waits. ' +
    'Where you gave them that message before, it does not come again: say in this reply that the week still holds new agents, and until when'
  const refused = `${begun}${leaves}, and that "run to the limit" lets them start now all the same. ${onToLimit}`
  expect([(await folder.ask())?.sentence, await folder.turn()]).toEqual([refused, expect.stringContaining(`${stopped} To go on now all the same, say "run to the limit".`)])
  expect([(await folder.ask())?.sentence, await folder.turn()]).toEqual([refused, null])
  // Nothing can go on past the limit itself.
  expect((await folderOf({ week: 100 }).ask())?.sentence).toEndWith('and until when.')
})

test('where the week begins anew before the message on the stop came, the person hears once that the work waits for them', async () => {
  const waiting = 'The week has begun anew, and what is left waits for you: write a message and I go on.'
  const given = { ...ready, helpers: [helper('CHECK-3')] }
  const away = { since: timeAt(now) }
  const folder = folderOf({ ...given, work: { away } })
  expect(await folder.turn()).toBeNull()
  folder.claude.week = 'none'
  expect(await folder.turn()).toBeNull()
  folder.claude.runs = false
  expect([await folder.turn(false), await folder.turn(), folder.pushed]).toEqual([null, passOn(waiting), [waiting]])
  folder.claude.week = 3
  expect(await folder.turn()).toBeNull()

  // The message on the stop has said it already.
  const told = folderOf(given)
  told.claude.runs = false
  expect(await told.turn()).toContain(stopped)
  told.claude.week = 3
  expect(await told.turn()).toBeNull()
  // That of an earlier week says nothing of this one.
  for (const week of [1, 2]) {
    await write(told)
    Object.assign(told.claude, { week: 96, resetsAt: inHours(23 + week * 168), runs: true })
    expect([week, await told.turn()]).toEqual([week, null])
    Object.assign(told.claude, { week: 3, resetsAt: inHours(23 + (week + 1) * 168), runs: false })
    expect([week, await told.turn()]).toEqual([week, passOn(waiting)])
  }
})

test('a person who is away is told once that the week holds the work back', async () => {
  const away = { since: timeAt(now) }
  const folder = folderOf({ ...ready, work: { away } })
  // At the second end nothing is left to say, and the week is why nothing runs.
  for (const time of [1, 2]) {
    await noteTurnEnd(folder.$, ended, run)
    expect([time, folder.submitted.length, folder.pushed]).toEqual([
      time,
      1,
      // The whole message would be cut off on a phone before what they can do.
      ['Nothing new starts in "shop": your weekly stop of 95 % is reached. Open the conversation to say how it goes on.'],
    ])
  }
  // Where it goes on by itself nobody has to open anything.
  const byItself = folderOf({ ...ready, work: { away }, settings: { continueAfterReset: true } })
  await noteTurnEnd(byItself.$, ended, run)
  expect(byItself.pushed).toEqual([
    `Nothing new starts in "shop": your weekly stop of 95 % is reached. It goes on by itself on ${said(23)}, if this computer is on and the conversation open.`,
  ])
  expect([await folder.holdsBack(), await folderOf().holdsBack()]).toEqual([true, false])
  // An agent the person's own stop holds waits for them and not for the week, until they lift it.
  for (const stoppedAt of [null, timeAt(now)]) {
    const one = folderOf({ entries: [waits('L-1', 'CHECK', 'go-on')], session: { stoppedAt } })
    expect([stoppedAt, await one.holdsBack()]).toEqual([stoppedAt, stoppedAt === null])
  }
})

test('at the limit itself, where the turns fail, a person who is away hears of it, and the message waits for an answer', async () => {
  const given = { ...ready, work: { away: { since: timeAt(now) } } }
  const folder = folderOf({ ...given, week: 100, settings: { usageStopPercent: 100 } })
  const failed = { ...ended, reason: 'error' } as const
  for (const time of [1, 2]) {
    await noteTurnEnd(folder.$, failed, run)
    expect([time, folder.submitted, folder.pushed]).toEqual([
      time,
      [],
      [`Nothing new starts in "shop": your weekly limit is reached. Once the week has begun anew, on ${said(23)}, a message of yours lets it go on.`],
    ])
  }
  expect(await folder.turn()).toContain('orchestra stops at 100 %')
  // They hear it once, whether the share moved during a turn before or not.
  for (const isMoved of [false, true]) {
    const own = folderOf({ ...given, week: 99, settings: { usageStopPercent: 100 } })
    if (isMoved) await own.moves(100)
    own.claude.week = 100
    await noteTurnEnd(own.$, failed, run)
    expect([isMoved, own.pushed]).toEqual([isMoved, folder.pushed])
  }
  // Below it the next turn that is answered says so, and what runs may still go on.
  const below = folderOf({ ...given, week: 99 })
  await noteTurnEnd(below.$, failed, run)
  expect(below.pushed).toEqual([])
})

test('whoever leaves while the week holds the work back reads what it waits for', async () => {
  const holds = 'You count as away now. Agents at work now finish, and your weekly stop holds the rest back.'
  const once = 'once the week has begun anew'
  const on = { settings: { continueAfterReset: true } }
  const cases: readonly (readonly [string, Given, string])[] = [
    ['off', {}, `${holds} It waits for a message of yours ${once}, on ${said(23)}.`],
    [
      'on, in 23 hours',
      on,
      `${holds} It goes on by itself ${once}, on ${said(23)}, if this computer is on and this conversation still open then.`,
    ],
    ['on, in 25 hours', { ...on, resetsAt: inHours(25) }, `${holds} It waits for a message of yours ${once}, on ${said(25)}.`],
    ['no time', { resetsAt: null }, `${holds} It waits for a message of yours ${once}.`],
    ['below the stop', { week: 94 }, awayTexts.goesOnKept],
  ]
  for (const [what, given, says] of cases) {
    const folder = folderOf(given)
    folder.state.set('mode', 'default')
    const { text } = await answerCall(folder.$, makeRegistry(folder.$), callOf('away', 'person', { state: 'on', words: 'Bye' }), run)
    // What runs now needs the mode, whatever the week does with new agents.
    expect([what, text.split('\n\n')[0], text.includes('Switch to auto mode')]).toEqual([what, says, true])
  }
})

test('where the session was to go on by itself and cannot, or can after all, the message comes once more with that', async () => {
  const folder = folderOf({ ...ready, resetsAt: inHours(25) })
  expect(await folder.turn()).toContain(stopped)
  folder.change(settingsFile, { continueAfterReset: true })
  expect(await folder.turn()).toContain('That is more than a day away, so I do not go on by myself.')
  expect(await folder.turn()).toBeNull()
  await folder.pass(2)
  expect(await folder.turn()).toContain('I go on by myself once the week has begun anew')
  expect(await folder.turn()).toBeNull()
})

// A conversation that builds by itself

const endsNow = 'Unless the person has just said "run to the limit" or the week has begun anew since, commit what stands, end this turn, and tell them, in these words: "'

test('at the stop a conversation that builds by itself is told to end its turn as soon as Claude Code names the new share', { timeoutMs: loadLimit }, async ($, on) => {
  const engine = makeCaller(worked(me))
  const usage: SessionUsage = { startedAt: 0, context: { window: 1_000_000 }, rateLimits: [{ kind: 'seven_day', percentUsed: 81, resetsAt: inHours(23) }] }
  answerFrom({ $: standIn(engine.$, { session: { usage: () => Promise.resolve(usage) } }) }, on)
  const told: string[] = []
  on('session.append', (_$, e, next) => {
    told.push(JSON.stringify(e.message))
    return next(e)
  })
  await $.session.start(started)
  for (const time of [1, 2]) {
    await $.session.measure({ ...usage, changed: ['rateLimits'] })
    expect([time, told, faultsIn(engine)]).toEqual([time, [expect.stringContaining('commit what stands, end this turn')], []])
  }
})

test('it hears the message on the stop once for each week and stop, and the end of that turn does not say it again', async () => {
  const folder = folderOf()
  expect(await folder.moves(94)).toEqual([])
  expect(await folder.moves(95)).toEqual([
    `${endsNow}95 % of your weekly limit is used, and orchestra stops at 95 %. So no new agent starts, and the rest of the work waits. ` +
      `To go on now all the same, say "run to the limit". Once the week has begun anew, on ${said(23)}, write me a message here and I go on, ` +
      'or say now that I should go on by myself then, for which this computer has to stay on and this conversation open. ' +
      'If this conversation is closed by then, type `/orchestra:start` in a new one." ' +
      `${onToLimit}${bySession('that you should go on by yourself then', true)}`,
  ])
  expect([await folder.moves(96), await folder.turn(), faultsIn(folder)]).toEqual([[], null, []])
  // A stop they raise is another one, and to the limit nothing is said below it.
  folder.change(settingsFile, { usageStopPercent: 97 })
  expect(await folder.moves(97)).toEqual([expect.stringContaining('orchestra stops at 97 %')])
  folder.change(settingsFile, { usageStopPercent: 100 })
  expect(await folder.moves(99)).toEqual([])
  // So is that of the next week.
  folder.change(settingsFile, { usageStopPercent: 97 })
  folder.claude.resetsAt = inHours(23 + 168)
  expect(await folder.moves(98)).toEqual([expect.stringContaining('orchestra stops at 97 %')])

  // Whoever is away hears of it on the phone.
  const away = folderOf({ work: { away: { since: timeAt(now) } } })
  await away.moves(96)
  // The end of that turn, at which nothing else is due, does not say something else of the same standstill.
  for (let round = 0; round < 2; round += 1) await noteTurnEnd(away.$, ended, run)
  expect(away.pushed).toEqual(['Nothing new starts in "shop": your weekly stop of 95 % is reached. Open the conversation to say how it goes on.'])
})

test('a work that is stopped or over and a chat beside one hear nothing in the middle of a turn', async () => {
  const cases: readonly (readonly [string, ReturnType<typeof folderOf>])[] = [
    ["the person's stop", folderOf({ session: { stoppedAt: timeAt(now) } })],
    ['between two sessions', folderOf({ session: { end: timeAt(now) } })],
  ]
  for (const [what, folder] of cases) expect([what, await folder.moves(96), faultsIn(folder)]).toEqual([what, [], []])
  const chat = folderOf()
  chat.files.delete(held)
  chat.state.delete('heldWork')
  expect([await chat.moves(96), faultsIn(chat)]).toEqual([[], []])
})

test('what it left at the stop goes on after the reset where the message said so, with nobody away', async () => {
  for (const [what, continueAfterReset, hours, goesOn] of [
    ['on, in 23 hours', true, 23, 1],
    ['off', false, 23, 0],
    ['on, but told that the reset lies too far ahead', true, 25, 0],
  ] as const) {
    const folder = folderOf({ settings: { continueAfterReset }, resetsAt: inHours(hours) })
    const [message] = await folder.moves(96)
    expect([what, message?.includes('I go on by myself once the week has begun anew')]).toEqual([what, goesOn === 1])
    // By the end of a later turn the reset may have come near.
    await folder.pass(2)
    await folder.turn()
    folder.claude.week = 1
    await folder.pass(24)
    expect([what, folder.submitted.length, folder.submitted.join().includes(weekStopTexts.goOn), faultsIn(folder)]).toEqual([what, goesOn, goesOn === 1, []])
  }
  // One that heard of no stop waits for the person as at any other time.
  const unheard = folderOf({ settings: { continueAfterReset: true } })
  await unheard.turn()
  unheard.claude.week = 1
  await unheard.pass(24)
  expect(unheard.submitted).toEqual([])
})

// The timer

test('after the reset the session goes on by itself where the person lets it and something is left, and else not', async () => {
  const on = { continueAfterReset: true }
  const left: Given = {
    settings: on,
    entries: [waits('L-1', 'CHECK'), waits('L-2', 'CHECK-12')],
  }
  type Folder = ReturnType<typeof folderOf>
  const cases: readonly (readonly [string, Given, (folder: Folder) => unknown, boolean])[] = [
    ['on, in 23 hours', left, () => null, true],
    ['on, in 25 hours', { ...left, resetsAt: inHours(25) }, () => null, false],
    ['a reset gone by', { ...left, resetsAt: inHours(-1) }, () => null, false],
    ['never turned on', { ...left, settings: {} }, () => null, false],
    ['turned on later', { ...left, settings: {} }, (one) => one.change(settingsFile, on), true],
    ['turned off since', left, (one) => one.change(settingsFile, { continueAfterReset: false }), false],
    ["the person's stop", left, (one) => one.change(`${shop}/work.json`, { sessions: [sessionRecord({ stoppedAt: timeAt(now) })] as unknown as JsonObject[] }), false],
    ['nothing left', { settings: on }, () => null, false],
    ['a clear', left, (one) => ((one.claude.id = 'after-the-clear'), one.change(held, { conversation: 'after-the-clear' })), false],
    ['another conversation', left, (one) => one.change(held, { conversation: 'other' }), false],
    ['the stop raised, and a turn since', left, (one) => (one.change(settingsFile, { usageStopPercent: 99 }), one.turn()), false],
    ['a second turn at the stop', left, (one) => one.turn(), true],
  ]
  for (const [what, given, then, goesOn] of cases) {
    const folder = folderOf(given)
    await folder.turn(false)
    await then(folder)
    await folder.pass(23)
    expect([what, folder.submitted]).toEqual([what, []])
    folder.claude.week = 'none'
    await folder.pass(3)
    expect([what, folder.submitted.length, faultsIn(folder)]).toEqual([what, goesOn ? 1 : 0, []])
    if (!goesOn) continue
    const [text] = folder.submitted
    for (const [id, agent] of [['L-1', 'CHECK'], ['L-2', 'CHECK-12']] as const) expect(text).toContain(`- ${id}: ${holdTexts.dispatch(agent)}`)
  }
})

test('a work that the person leaves at the stop goes on by itself after the reset, as the reply says', async () => {
  for (const [continueAfterReset, goesOn] of [[true, 1], [false, 0]] as const) {
    const folder = folderOf({ settings: { continueAfterReset } })
    await answerCall(folder.$, makeRegistry(folder.$), callOf('away', 'person', { state: 'on', words: 'Bye' }), run)
    await noteTurnEnd(folder.$, ended, run)
    folder.claude.week = 1
    await folder.pass(24)
    expect([continueAfterReset, folder.submitted.length, folder.submitted.join().includes(dueTexts.alone)]).toEqual([continueAfterReset, goesOn, goesOn === 1])
  }
})

// The start

test('a start names the stop from 10 points below it on, says above it when new agents start again, and where no limit can be read', async () => {
  const change = 'To change that, type `/orchestra:setup`."'
  const near = (week: number): string =>
    `Say in the question "Shall I build this?": "No new work begins once 90 % of your weekly limit is used; ${String(week)} % is used now. ${change}`
  const above = (week: number, follows: string): string =>
    `Say in the question "Shall I build this?": "${String(week)} % of your weekly limit is used, and no new work begins from 90 % on, ${follows} ${change}`
  const cases: readonly (readonly [Given, unknown])[] = [
    [{ week: 84 }, near(84)],
    [{ week: 80 }, near(80)],
    [{ week: 79.9 }, null],
    [{ week: 91 }, above(91, `so no new agent starts before ${said(23)}.`)],
    [{ week: 91, resetsAt: null }, above(91, 'so no new agent starts before the week begins anew.')],
    [{ week: 'none' }, expect.stringContaining('"Shall I build this?": "No usage limit is read on this account, so nothing stops by itself; a spending limit is set with your provider." Give there how many agents you expect and their model too.')],
    [{ week: 'unread' }, null],
    // With their yes to usage credits everything goes on, so nothing is said of a stop.
    [{ week: 100, settings: { usageStopPercent: 100 }, session: { mayUseCredits: true } }, null],
  ]
  for (const [given, line] of cases) {
    const { $ } = folderOf({ settings: { usageStopPercent: 90 }, ...given })
    const view = { states: [], ended: [], goesOn: true, isUntyped: false, unreadable: [] }
    const part = startParts($, view).find(({ name }) => name === 'the week')
    const lines = await part?.lines((await makeScope($, run)) as Call)
    expect([given, lines]).toEqual([given, line === null ? [] : [line]])
  }
})

test('a start at the stop gives the message on it for the reply, and the end of that turn does not say it again', async () => {
  const left = ready
  const reached = 'so no new agent starts before'
  const cases: readonly (readonly [string, Given, string])[] = [
    ['work is left', left, `Tell the person in the reply that ends this turn, in these words: "${stopped} To go on now all the same, say "run to the limit".`],
    ['an agent runs', { ...left, helpers: [helper('CHECK-3')] }, reached],
    ["the person's stop", { ...left, session: { stoppedAt: timeAt(now) } }, reached],
    ['between two sessions', { ...left, session: { end: timeAt(now) } }, reached],
  ]
  for (const [what, given, says] of cases) {
    const folder = folderOf(given)
    const view = { states: [], ended: [], goesOn: true, isUntyped: false, unreadable: [] }
    const part = startParts(folder.$, view).find(({ name }) => name === 'the week')
    const [line, ...more] = (await part?.lines((await makeScope(folder.$, run)) as Call)) ?? []
    expect([what, line, more]).toEqual([what, expect.stringContaining(says), []])
    expect([what, await folder.turn()]).toEqual([what, null])
  }
})
