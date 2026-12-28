// The person's stop: the operation and its command, the hold it registers, and the two places where a fault refuses while
// it stands.
import type {
  AgentReportInput,
  AgentReportResult,
  AgentSpawnResult,
  EngineInterface,
  On,
  ToolCallInput,
  ToolCallResult,
} from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Session, Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCommand } from '../mod/events/command.ts'
import { answerAgentCall, answerSpawn } from '../mod/events/dispatch.ts'
import { answerReport } from '../mod/events/end.ts'
import { noteEnd } from '../mod/io/holder.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry, startSteps, stopWords } from '../mod/ops/registry.ts'
import { stop } from '../mod/ops/stop.ts'
import { holdTexts } from '../mod/text/dispatch.ts'
import { faultTexts } from '../mod/text/faults.ts'
import { ownChangesTexts } from '../mod/text/own-changes.ts'
import { endTexts } from '../mod/text/report.ts'
import { messageTexts } from '../mod/text/messages.ts'
import { stopTexts } from '../mod/text/stop.ts'
import { workTexts } from '../mod/text/work.ts'
import {
  answerFrom,
  callOf,
  data,
  faultsIn,
  held,
  inProject,
  logged,
  makeCaller,
  me,
  recorded,
  run,
  shownIn,
  worked,
} from './caller.ts'
import { loadLimit } from './engine.ts'

const shop = `${data}/shop`
const workPath = `${shop}/work.json`
const ledger = `${shop}/ledger/0001.jsonl`
const now = Date.UTC(2026, 0, 2, 3, 4, 5)

/** An agent of orchestra's of the work `shop`, by its id and name, with its index and its record. */
const agentOf = (agentId: string, name: string, state = 'running'): Record<string, string> => ({
  [`${data}/started/${agentId}.json`]: JSON.stringify({
    agentId,
    workspace: '/shop',
    work: 'shop',
    name,
    type: 'general-purpose',
    session: 'shop-1',
    conversation: me,
    dispatchedAt: timeAt(now),
  }),
  [`${shop}/agents/${name}.json`]: JSON.stringify({ name, session: 'shop-1', state, report: null, agentId }),
})

/**
 * The work `shop`, held by this conversation, with the files given, where Claude Code lists the agents given and answers
 * `TaskStop` for each, but that it refuses or rejects the ids `refusing` names. `stops` holds each id it was asked to stop.
 */
function folderOf(
  files: Readonly<Record<string, string>> = {},
  listed: readonly { id: string; status: string; type?: string }[] = [],
  session: Partial<Session> = {},
  refusing: Readonly<Record<string, 'deny' | 'reject' | 'error'>> = {},
) {
  const engine = makeCaller({ files: { ...worked(me, session).files, ...files } })
  const stops: string[] = []
  const $ = {
    ...engine.$,
    plugin: { root: '/plugin' },
    agent: { list: () => Promise.resolve(listed) },
    tool: {
      ...engine.$.tool,
      call: (input: { tool: string; task_id: string }) => {
        stops.push(input.task_id)
        if (refusing[input.task_id] === 'deny') return Promise.resolve({ deny: 'No task of that id.' })
        if (refusing[input.task_id] === 'reject') return Promise.reject(new Error('the call was cut'))
        // An error answered with no text of its own.
        if (refusing[input.task_id] === 'error') return Promise.resolve({ result: null, isError: true })
        return Promise.resolve({ result: 'Successfully stopped task', text: 'Successfully stopped task' })
      },
    },
  } as unknown as EngineInterface
  return { ...engine, $, stops }
}

const stopWith = (
  { $ }: { $: EngineInterface },
  input: JsonObject = {},
  caller: 'coordinator' | 'agent' = 'coordinator',
) => answerCall($, makeRegistry($), callOf('stop', caller, input), run)

const recordOf = (files: ReadonlyMap<string, string>): Work => JSON.parse(files.get(workPath) ?? '') as Work
const stoppedAtIn = (files: ReadonlyMap<string, string>) => recordOf(files).sessions[0]?.stoppedAt

const linesOf = (files: ReadonlyMap<string, string>, path: string): Record<string, unknown>[] =>
  (files.get(path) ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as Record<string, unknown>)

// The operation

test('a stop stops each agent of the work that runs, keeps the rest, and stands in the session as stoppedAt', async () => {
  const listed = [
    { id: 'a1', status: 'running' },
    { id: 'a2', status: 'waiting' },
    { id: 'a3', status: 'idle' },
    // An agent that is not orchestra's.
    { id: 'x9', status: 'running' },
  ]
  const files = { ...agentOf('a1', 'CHECK'), ...agentOf('a2', 'CHECK-2'), ...agentOf('a3', 'CHECK-3') }
  const folder = folderOf(files, listed)
  const { text, exitCode } = await stopWith(folder)
  expect(exitCode).toBe(0)
  expect(folder.stops).toEqual(['a1', 'a2'])
  expect(text).toBe(
    [
      'Stopped 2 agents: CHECK and CHECK-2.',
      'Their work is kept: nothing an agent wrote is deleted, and nothing new starts until you go on.',
      'To go on, type /orchestra:start, or tell Claude to go on.',
      'To stop at once while Claude is working, press the stop button, or Esc in a terminal, first.',
    ].join('\n\n'),
  )
  expect(stoppedAtIn(folder.files)).toBe(timeAt(now))
  expect(recordOf(folder.files).sessions[0]?.isSwitching).toBe(false)
  const [line] = linesOf(folder.files, `${shop}/log/0001.jsonl`)
  expect(line).toMatchObject({ kind: 'stopped', finish: false })
})

test('going on lifts the stop, where nothing is stopped it changes nothing, and the person is shown a lift that Claude made alone', async () => {
  const folder = folderOf()
  await stopWith(folder)
  expect((await stopWith(folder, { goOn: true })).text).toBe(stopTexts.lifted)
  expect(stoppedAtIn(folder.files)).toBeNull()
  expect(logged(folder)).toEqual(['stopped', 'stopLifted'])
  const before = folder.files.get(workPath)
  expect((await stopWith(folder, { goOn: true })).text).toBe(stopTexts.noStop)
  expect(folder.files.get(workPath)).toBe(before)
  expect(shownIn(folder)).toEqual([stopTexts.liftedByClaude])

  const byPerson = folderOf({}, [], { stoppedAt: timeAt(now) })
  await answerCall(byPerson.$, makeRegistry(byPerson.$), callOf('stop', 'person', { goOn: true }), run)
  expect([stoppedAtIn(byPerson.files), shownIn(byPerson)]).toEqual([null, []])

  const unwritten = folderOf({}, [], { stoppedAt: timeAt(now) })
  unwritten.holdFile(workPath, 'EPERM', Infinity)
  expect((await stopWith(unwritten, { goOn: true })).exitCode).toBe(1)
  expect(stoppedAtIn(unwritten.files)).toBe(timeAt(now))
  expect(shownIn(unwritten)).not.toContain(stopTexts.liftedByClaude)
})

test("an agent that orchestra did not start and one that another work's index names are not stopped", async () => {
  const otherWork = JSON.stringify({
    ...JSON.parse(agentOf('c3', 'CHECK-6')[`${data}/started/c3.json`] ?? '{}'),
    work: 'till',
  })
  // This work has an agent of the same name, which runs as `f6`.
  const listed = ['b9', 'c3', 'f6'].map((id) => ({ id, status: 'running', type: 'general-purpose' }))
  const folder = folderOf({ ...agentOf('f6', 'CHECK-6'), [`${data}/started/c3.json`]: otherWork }, listed)
  const { text } = await stopWith(folder)
  expect(folder.stops).toEqual(['f6'])
  expect(text).toStartWith('Stopped 1 agent: CHECK-6.')
})

test('where an agent was not stopped, or its file could not be read, the reply never says that none runs', async () => {
  const running = [{ id: 'a1', status: 'running' }]
  const refused = await stopWith(folderOf(agentOf('a1', 'CHECK'), running, {}, { a1: 'deny' }))
  expect(refused.exitCode).toBe(1)
  expect(refused.text).not.toContain(stopTexts.noneRan)
  const unread = { [`${data}/started/a1.json`]: '{' }
  for (const input of [{}, { finish: true }] as JsonObject[]) {
    const { text, exitCode } = await stopWith(folderOf(unread, running), input)
    expect(exitCode).toBe(1)
    expect(text).toContain(stopTexts.mayWork)
    for (const none of [stopTexts.noneRan, stopTexts.canChange]) expect(text).not.toContain(none)
  }
  // The file of one that has ended says nothing of who works.
  const ended = await stopWith(folderOf(unread, [{ id: 'a1', status: 'completed' }]))
  expect(ended.exitCode).toBe(0)
  expect(ended.text).toContain(stopTexts.noneRan)
  expect(ended.text).not.toContain(stopTexts.mayWork)
})

test('an agent Claude Code did not stop is said to work on, with what to do, and keeps no other from being stopped', async () => {
  const names = { a1: 'CHECK-5', a2: 'CHECK-3', a3: 'CHECK', a4: 'CHECK-7' }
  const files = Object.assign({}, ...Object.entries(names).map(([id, name]) => agentOf(id, name))) as object
  const listed = Object.keys(names).map((id) => ({ id, status: 'running' }))
  const folder = folderOf({ ...files }, listed, {}, { a1: 'deny', a2: 'reject', a3: 'error' })
  const { text, exitCode } = await stopWith(folder)
  expect([exitCode, folder.stops]).toEqual([1, ['a1', 'a2', 'a3', 'a4']])
  const itself = "Stop it from Claude Code's list of background tasks."
  expect(text).toStartWith(
    [
      'Stopped 1 agent: CHECK-7.',
      `CHECK-5 is still working: Claude Code did not stop it (No task of that id.). ${itself}`,
      `CHECK-3 is still working: Claude Code did not stop it (the call was cut). ${itself}`,
      `CHECK is still working: Claude Code did not stop it. ${itself}`,
      'Its work is kept: nothing the agent wrote is deleted, and nothing new starts until you go on.',
    ].join('\n\n'),
  )
})

test('a script may stop, and may not lift the stop', async () => {
  const folder = folderOf()
  const script = (input: JsonObject) => ({ ...callOf('stop', 'person', input), origin: 'sdk' })
  expect((await answerCall(folder.$, makeRegistry(folder.$), script({}), run)).exitCode).toBe(0)
  const lifted = await answerCall(folder.$, makeRegistry(folder.$), script({ goOn: true }), run)
  expect(lifted.exitCode).toBe(1)
  expect(lifted.text).toContain(stopTexts.notByScript)
  expect(stoppedAtIn(folder.files)).toBe(timeAt(now))
})

test('beside the conversation that holds the folder a stop changes nothing and names it, and with no session says so', async () => {
  for (const input of [{}, { goOn: true }] as JsonObject[]) {
    const folder = folderOf(agentOf('a1', 'CHECK'), [{ id: 'a1', status: 'running' }])
    folder.files.set(held, JSON.stringify({ conversation: 'other', title: 'Booking 2', work: 'shop' }))
    const before = [...folder.files]
    const { text, exitCode } = await stopWith(folder, input)
    expect([exitCode, text]).toEqual([1, stopTexts.elsewhere('shop', 'Booking 2')])
    expect([[...folder.files], folder.stops]).toEqual([before, []])
  }
  const empty = folderOf()
  empty.files.delete(held)
  expect(await stopWith(empty)).toEqual({ text: stopTexts.noSession, exitCode: 0 })
  const ended = folderOf({}, [], { end: timeAt(now) })
  expect(await stopWith(ended)).toEqual({ text: stopTexts.noSession, exitCode: 0 })
})

test('after a clear, a stop and going on take the folder from the conversation cleared, and act', async () => {
  const cleared = () => {
    const folder = folderOf(agentOf('a1', 'CHECK'), [{ id: 'a1', status: 'running' }])
    folder.files.set(held, JSON.stringify({ conversation: 'before-the-clear', title: 'shop-1', work: 'shop' }))
    return folder
  }
  noteEnd('before-the-clear', 'clear')
  try {
    const stopped = cleared()
    const typed = await answerCall(stopped.$, makeRegistry(stopped.$), callOf('stop', 'person'), run)
    expect([typed.exitCode, stopped.stops]).toEqual([0, ['a1']])
    expect(stoppedAtIn(stopped.files)).toBe(timeAt(now))
    expect(stopped.files.get(held)).toContain(me)

    const lifted = cleared()
    lifted.files.set(
      workPath,
      JSON.stringify({
        ...recordOf(lifted.files),
        sessions: [{ ...recordOf(lifted.files).sessions[0], stoppedAt: timeAt(now) }],
      }),
    )
    expect((await stopWith(lifted, { goOn: true })).exitCode).toBe(0)
    expect(stoppedAtIn(lifted.files)).toBeNull()
  } finally {
    noteEnd('before-the-clear', 'other')
  }
})

test("a word changed in the registry's entry changes the reply of stop and of switch", async () => {
  const words = {
    ...stopWords(),
    kept: (count: number) => `All is kept, ${String(count)} times.`,
    noneStarts: 'Silence.',
    howToGoOn: 'Whistle.',
    atOnce: 'Press the big red button.',
    steps: '1. Ring the bell.',
  }
  const busy = folderOf(agentOf('a1', 'CHECK'), [{ id: 'a1', status: 'running' }])
  const ofOne = await answerCall(busy.$, { operations: [stop(busy.$, words)] }, callOf('stop', 'coordinator'), run)
  expect(ofOne.text).toEndWith('\n\nAll is kept, 1 times.\n\nWhistle.\n\nPress the big red button.')
  const folder = folderOf()
  const registry = { operations: [stop(folder.$, words)] }
  const stopped = await answerCall(folder.$, registry, callOf('stop', 'coordinator'), run)
  expect(stopped.text).toEndWith('\n\nSilence.\n\nWhistle.\n\nPress the big red button.')
  const switched = await answerCall(folder.$, registry, callOf('stop', 'person', { finish: true }), run)
  expect(switched.text).toEndWith(`Then:\n1. Ring the bell.\n\n${stopTexts.goOnAfterAll}`)
})

// The change of account

/** What the person typed, as a page of its own. */
const typedPage = ({ $ }: { $: EngineInterface }, command: string, args = '') =>
  answerCommand(
    $,
    { command, args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } },
    run,
  )

test('/orchestra:stop finish stops nobody, sets the stop with finish, and speaks of the agents that run, with the two steps', async () => {
  const several = { ...agentOf('a1', 'CHECK'), ...agentOf('a2', 'CHECK-2') }
  const wait = 'You need not wait if your usage limit comes first: nothing saved is lost.'
  for (const [files, ids, said] of [
    [
      several,
      ['a1', 'a2'],
      [
        'Nothing new starts now. 2 agents still work, and each will finish by itself: CHECK, CHECK-2.',
        `You are told when the last one has ended; keep this conversation open until then. To see who still works, type /orchestra:status. ${wait} To end them at once, type /orchestra:stop.`,
      ],
    ],
    [
      agentOf('a1', 'CHECK'),
      ['a1'],
      [
        'Nothing new starts now. 1 agent still works and will finish by itself: CHECK.',
        `You are told when it has ended; keep this conversation open until then. To see who still works, type /orchestra:status. ${wait} To end it at once, type /orchestra:stop.`,
      ],
    ],
    [{}, [], [stopTexts.canChange]],
  ] as const) {
    const folder = folderOf(
      files,
      ids.map((id) => ({ id, status: 'running' })),
    )
    const text = [...said, `Then:\n${stopTexts.steps}`, stopTexts.goOnAfterAll].join('\n\n')
    expect(await typedPage(folder, 'orchestra:stop', 'finish')).toEqual({ text, exitCode: 0 })
    expect(folder.stops).toEqual([])
    expect(recordOf(folder.files).sessions[0]).toMatchObject({ stoppedAt: timeAt(now), isSwitching: true })
    const [line] = linesOf(folder.files, `${shop}/log/0001.jsonl`)
    expect(line).toMatchObject({ kind: 'stopped', finish: true })
  }
})

test('of a stop with finish and a plain one typed one after the other the last counts, and going on ends it', async () => {
  const folder = folderOf(agentOf('a1', 'CHECK'), [{ id: 'a1', status: 'running' }], {}, { a1: 'deny' })
  await typedPage(folder, 'orchestra:stop', 'finish')
  await typedPage(folder, 'orchestra:stop')
  expect(recordOf(folder.files).sessions[0]?.isSwitching).toBe(false)
  await typedPage(folder, 'orchestra:stop', 'finish')
  expect(recordOf(folder.files).sessions[0]).toMatchObject({ stoppedAt: timeAt(now), isSwitching: true })
  // The agent that did not stop then ends, the last one, and its end tells.
  const ended = { agentId: 'a1', subagentType: 'general-purpose', status: 'failed', text: 'out of usage' } as const
  const told = await answerReport(
    folder.$,
    { ...ended, provider: { plugin: 'orchestra@inline', tier: 'user' } },
    going((e: AgentReportInput): Promise<AgentReportResult> => Promise.resolve({ text: e.text })),
  )
  expect(told.text).toBe(`${endTexts.failed('CHECK')}\n${endTexts.lastEnded(stopTexts.steps)}`)
  await stopWith(folder, { goOn: true })
  expect(recordOf(folder.files).sessions[0]).toMatchObject({ stoppedAt: null, isSwitching: false })
})

// The hold

/** The files of `shop` with what the person asked for, and the agent `a1` of CHECK-3, which has ended, with a message to it. */
function ordered(session: Partial<Session> = {}) {
  const folder = folderOf(agentOf('a1', 'CHECK-3', 'reported'), [], session)
  folder.files.set(`${shop}/request.md`, 'A till that adds up tea.\n')
  folder.state.set('heldWork', 'shop')
  // The message to CHECK-3 stands in its file, as SendMessage records it.
  folder.files.set(
    `${shop}/messages/CHECK-3.md`,
    `${messageTexts.heading(timeAt(now), 2, 'CHECK-3', false)}\n\n\`\`\`\nBlue.\n\`\`\`\n`,
  )
  return folder
}

const going = <E, R>(goOn: (e: E) => Promise<R>) => ({
  signal: new AbortController().signal,
  budget: { remainingMs: 40_000 },
  know: () => undefined,
  goOn,
})

/** A message that starts the ended agent of this id again, through the registry's own holds. */
const resume = ($: EngineInterface, agentId: string, started: () => void = () => undefined) =>
  answerSpawn(
    $,
    { ...resumed, resume: { agentId } },
    going((): Promise<AgentSpawnResult> => {
      started()
      return Promise.resolve({ model: 'claude-opus-5-5', agentId })
    }),
    makeRegistry($).dispatchHolds,
    startSteps($),
  )

test('the stop of the session holds a message where another conversation holds the folder', async () => {
  const folder = ordered({ stoppedAt: timeAt(now) })
  folder.state.delete('heldWork')
  folder.files.set(held, JSON.stringify({ conversation: 'other', title: 'shop-1', work: 'shop' }))
  const result = await resume(folder.$, 'a1')
  expect(result.deny).toContain('CHECK-3')
  expect(result).not.toHaveProperty('agentId')
})

/** The ids of the entries the ledger holds open. */
const openIn = (files: ReadonlyMap<string, string>): unknown[] => {
  const lines = linesOf(files, ledger)
  const closed = new Set(lines.filter(({ event }) => event === 'close').map(({ id }) => id))
  return lines.filter(({ event, id }) => event === 'open' && !closed.has(id)).map(({ id }) => id)
}

test('while the stop stands a check and a message wait in the ledger, and once the person goes on each goes out and nothing waits', async () => {
  const first = ordered()
  await stopWith(first)
  // A reload of the mod reads the stop again from the record.
  const folder = folderOf(Object.fromEntries(first.files))
  folder.state.set('heldWork', 'shop')
  const holds = makeRegistry(folder.$).dispatchHolds
  const starts: string[] = []
  const spawnOf = (e: ToolCallInput) =>
    answerSpawn(
      folder.$,
      { ...resumed, tool_use_id: e.tool_use_id, name: 'CHECK-5', resume: undefined },
      going((): Promise<AgentSpawnResult> => {
        starts.push('CHECK-5')
        return Promise.resolve({ model: 'claude-opus-5-5', agentId: 'a1b' })
      }),
      holds,
      startSteps(folder.$),
    )
  const call = () =>
    answerAgentCall(
      folder.$,
      { tool: 'Agent', tool_use_id: 'u1', ...callOfCheck },
      going(async (e: ToolCallInput): Promise<ToolCallResult> => {
        await spawnOf(e)
        return { result: 'started' }
      }),
      holds,
      startSteps(folder.$),
    )
  const startAll = async () => {
    return [(await call()).deny, (await resume(folder.$, 'a1', () => starts.push('a1'))).deny]
  }
  // True of a plain stop and of a switch alike.
  const sentence = (name: string): string =>
    `Nothing new starts until the person goes on, so ${name} waits in the ledger; orchestra names it then. ` +
    'Where they have told you to go on, call `stop` with "goOn" at true, which lifts the stop, and then make the same call again.'
  expect(await startAll()).toEqual(['CHECK-5', 'CHECK-3'].map(sentence))
  expect(starts).toEqual([])
  expect(linesOf(folder.files, ledger).map(({ kind, trigger, agent }) => [kind, trigger, agent])).toEqual([
    ['dispatch', 'go-on', 'CHECK-5'],
    ['message', 'go-on', 'CHECK-3'],
  ])

  // Going on names each, which waits on until its start closes it.
  const { text } = await stopWith(folder, { goOn: true })
  expect(text).toContain('- L-1: Dispatch CHECK-5: make the same Agent call again.')
  expect(text).toContain('- L-2: Send CHECK-3 again the message of')
  expect(openIn(folder.files)).toEqual(['L-1', 'L-2'])
  await startAll()
  expect(starts).toEqual(['CHECK-5', 'a1'])
  expect(openIn(folder.files)).toEqual([])
})

// Going on by a typed start, which begin uses up where it takes the folder

/** The work `shop` with its stop set, a dispatch and an action that waited for it and a dispatch for a free place, held by `holder`. */
function stoppedIn(holder: string) {
  const folder = folderOf({}, [], { stoppedAt: timeAt(now) })
  folder.files.set(held, JSON.stringify({ conversation: holder, title: 'shop-1', work: 'shop' }))
  const entry = (id: string, agent: string, trigger: string) => ({
    id,
    at: timeAt(now),
    event: 'open',
    kind: 'dispatch',
    text: holdTexts.dispatch(agent),
    holder: 'coordinator',
    trigger,
    agent,
  })
  const queued = { ...entry('L-3', '', 'go-on'), kind: 'action', text: 'Tag the release.', agent: undefined }
  const lines = [entry('L-1', 'CHECK-5', 'go-on'), entry('L-2', 'CHECK-3', 'slot'), queued]
  folder.files.set(ledger, lines.map((line) => `${JSON.stringify(line)}\n`).join(''))
  return folder
}

/** The model's `begin` in the turn of a typed start, as the start page has it call. */
const beginAfterStart = (folder: ReturnType<typeof folderOf>) => {
  folder.state.set('typedStart', { page: 'start', turnId: 'one' })
  return answerCall(folder.$, makeRegistry(folder.$), callOf('begin', 'coordinator'), run)
}

test('a typed start lifts the stop where begin takes the folder, from another conversation too, and names what waited', async () => {
  for (const holder of ['other', me]) {
    const folder = stoppedIn(holder)
    const { text, exitCode } = await beginAfterStart(folder)
    expect([holder, exitCode, stoppedAtIn(folder.files)]).toEqual([holder, 0, null])
    expect(text).toContain(stopTexts.lifted)
    // What waited for a free place was named at no end while the stop stood.
    expect(text).toContain('- L-1: Dispatch CHECK-5: make the same Agent call again.')
    expect(text).toContain('- L-2: Dispatch CHECK-3: make the same Agent call again.')
    expect(text).toContain('- L-3: Tag the release.')
    expect(openIn(folder.files)).toEqual(['L-1', 'L-2', 'L-3'])
    expect(logged(folder)).toContain('stopLifted')
  }
})

test('what waited for a free place or for the week is named as the stop is lifted only where the week lets it start', async () => {
  for (const [percentUsed, named] of [
    [12, ['L-1', 'L-2', 'L-3', 'L-4']],
    // Made again now, a start would be held once more and stand in the ledger twice.
    [96, ['L-3']],
  ] as const) {
    const folder = stoppedIn(me)
    const reset = { id: 'L-4', at: timeAt(now), event: 'open', kind: 'dispatch', text: 'Make it.', holder: 'coordinator', trigger: 'reset', agent: 'CHECK-7' }
    folder.files.set(ledger, `${folder.files.get(ledger) ?? ''}${JSON.stringify(reset)}\n`)
    const usage = () => Promise.resolve({ rateLimits: [{ kind: 'seven_day', percentUsed }] })
    const $ = { ...folder.$, session: { ...folder.$.session, usage } } as unknown as EngineInterface
    const { text } = await stopWith({ $ }, { goOn: true })
    expect([percentUsed, [...text.matchAll(/^- (L-\d):/gm)].map(([, id]) => id)]).toEqual([percentUsed, named])
    expect([percentUsed, text.includes(stopTexts.lifted)]).toEqual([percentUsed, percentUsed < 95])
  }
})

test('a sweep that breaks leaves the rest of the answer of begin standing, and is told as one fault', async () => {
  const folder = stoppedIn(me)
  const ended = recorded.sessions.map((one) => ({ ...one, name: 'till-1', end: '2020-01-02T03:04:05+00:00' }))
  const till = { ...recorded, name: 'till', workspace: '/till', sessions: ended }
  folder.files.set(`${data}/till/work.json`, JSON.stringify(till))
  const swept = '/home/ada/.cache/orchestra/till/till-1'
  folder.files.set(`${swept}/a.txt`, '')
  // A listing that is none breaks the sweep. A refused call would be no fault of orchestra's.
  const list = (path: string) => (path === swept ? Promise.resolve(null as unknown as []) : folder.$.fs.list(path))
  const $ = { ...folder.$, fs: { ...folder.$.fs, list } } as unknown as EngineInterface
  const { text, exitCode } = await beginAfterStart({ ...folder, $ })
  expect(exitCode).toBe(0)
  expect(text).toContain(workTexts.goesOnInSession('shop', 'shop-1', 'thorough'))
  expect(text).toContain(stopTexts.lifted)
  const [fault = '', ...others] = faultsIn(folder)
  expect(others).toEqual([])
  const signature = fault.slice(fault.lastIndexOf('/') + 1, -'.json'.length)
  expect(text).toContain(faultTexts.recorded('begin', signature))
})

test('a begin that nobody typed a start for leaves the stop standing, and so does one after a script typed it', async () => {
  const unasked = stoppedIn(me)
  expect((await answerCall(unasked.$, makeRegistry(unasked.$), callOf('begin', 'coordinator'), run)).exitCode).toBe(0)
  expect(stoppedAtIn(unasked.files)).toBe(timeAt(now))

  // `claude -p '/orchestra:start'` comes from `sdk`, which counts as typed by nobody.
  const scripted = stoppedIn(me)
  const page = { command: 'orchestra:start', args: '', presentation: { isFullscreen: false, columns: 80 } }
  await answerCommand(scripted.$, { ...page, origin: { kind: 'sdk' } }, run)
  expect((await answerCall(scripted.$, makeRegistry(scripted.$), callOf('begin', 'coordinator'), run)).exitCode).toBe(0)
  expect(stoppedAtIn(scripted.files)).toBe(timeAt(now))
})

test('a stop after a typed start stands through the begin of that start', async () => {
  const folder = folderOf()
  folder.state.set('typedStart', { page: 'start', turnId: 'one' })
  await stopWith(folder, {}, 'coordinator')
  expect((await answerCall(folder.$, makeRegistry(folder.$), callOf('begin', 'coordinator'), run)).exitCode).toBe(0)
  expect(stoppedAtIn(folder.files)).toBe(timeAt(now))
})

/** A message that starts an ended agent of orchestra's again. */
const resumed = {
  tool_use_id: 'u2',
  prompt: 'Blue.',
  description: 'check of shop-1',
  subagentType: 'general-purpose',
  provider: { plugin: 'orchestra@inline', tier: 'user' },
  parentModel: 'claude-opus-5-5',
  background: true,
  fork: false,
  resume: { agentId: 'a7' },
} as const

// A fault while the stop stands

/**
 * The registered mod over the work `shop`, with its stop set or not, and over Claude Code's own `Agent` call and spawn,
 * which count how often each was reached and may do what `beneath` says first.
 */
function registered(
  on: On,
  {
    stoppedAt = null as string | null,
    files = {} as Record<string, string>,
    // What a test answers in place of Claude Code.
    planted = {} as Record<string, () => unknown>,
  },
  beneath: { agent?: () => ToolCallResult; spawn?: () => void } = {},
) {
  const engine = ordered({ stoppedAt })
  for (const [path, text] of Object.entries(files)) engine.files.set(path, text)
  const others = ((event: string, ...rest: unknown[]) =>
    Object.hasOwn(planted, event) ? undefined : (on as (...all: unknown[]) => unknown)(event, ...rest)) as On
  answerFrom(engine, others, me)
  for (const [event, handler] of Object.entries(planted)) (on as (...all: unknown[]) => unknown)(event, handler)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
  on('state.get', { plugin: 'orchestra', key: 'heldWork' }, () => ({ value: { value: 'shop', version: 1 } }))
  on('agent.list', () => ({ value: [] }))
  const reached = { agent: 0, spawn: 0 }
  on('tool.call', { tool: 'Agent' }, () => {
    reached.agent += 1
    return beneath.agent?.() ?? { result: 'started' }
  })
  on('agent.spawn', () => {
    reached.spawn += 1
    beneath.spawn?.()
    return { model: 'claude-opus-5-5', agentId: 'a7' }
  })
  return { engine, reached }
}

const callOfCheck = {
  subagent_type: 'general-purpose',
  name: 'CHECK-5',
  description: 'check of shop-1',
  prompt: 'The till stands in src/till.ts.',
}

/** How many faults were recorded. Those of one place share a file, which counts them. */
const faultCount = (engine: { readonly files: Map<string, string> }): number =>
  faultsIn(engine).reduce((sum, path) => sum + (JSON.parse(engine.files.get(path) ?? '') as { count: number }).count, 0)

/** The index of `a7`, which cannot be read, so that the start by a message breaks before it goes on. */
const brokenIndex = { [`${data}/started/a7.json`]: '{' }

test("while the stop stands, a start of orchestra's whose handler breaks before it goes on is refused, with one fault, and any other agent's goes on", { timeoutMs: loadLimit }, async ($, on) => {
  const root = { isOut: false }
  const { engine, reached } = registered(on, {
    stoppedAt: timeAt(now),
    files: brokenIndex,
    planted: Object.fromEntries([
      // The first look for the folder, before any hold is asked, is not answered once.
      [
        'session.root',
        () => (root.isOut ? ((root.isOut = false), { deny: 'did not answer within 10000ms' }) : { value: '/shop' }),
      ],
    ]),
  })
  // Read during a switch too, so they say nothing of who stopped what.
  const fault = 'Nothing new starts until the person goes on, and orchestra had a fault of its own, so'
  const noDispatch = `${fault} this agent did not start and no ledger entry keeps the call: make it again once the person goes on.`
  const noMessage = `${fault} this message started no agent and no ledger entry keeps it: once the person goes on, send it again from the agent's file in messages/.`
  root.isOut = true
  expect((await $.tool.call({ tool: 'Agent', ...callOfCheck })).deny).toBe(noDispatch)
  expect(faultCount(engine)).toBe(1)
  expect(await $.agent.spawn(resumed)).toEqual({ deny: noMessage })
  expect(faultCount(engine)).toBe(2)
  expect(reached).toEqual({ agent: 0, spawn: 0 })

  expect((await $.agent.spawn({ ...resumed, subagentType: 'Explore' })).agentId).toBe('a7')
  expect([reached.spawn, faultCount(engine)]).toEqual([1, 3])
})

test('without the stop, and where it cannot be read, a start whose handler breaks goes on once, with one fault', { timeoutMs: loadLimit }, async ($, on) => {
  const { engine, reached } = registered(on, { files: brokenIndex })
  expect((await $.agent.spawn(resumed)).agentId).toBe('a7')
  expect([reached.spawn, faultCount(engine)]).toEqual([1, 1])
  engine.files.set(workPath, '{')
  expect((await $.agent.spawn(resumed)).agentId).toBe('a7')
  expect([reached.spawn, faultCount(engine)]).toEqual([2, 2])
  expect((await $.tool.call({ tool: 'Agent', ...callOfCheck })).result).toBe('started')
  expect([reached.agent, faultCount(engine)]).toEqual([1, 3])
})

test("a start whose handler breaks after it went on keeps Claude Code's answer, though the stop stands by then", { timeoutMs: loadLimit }, async ($, on) => {
  const holder: { files?: Map<string, string> } = {}
  const setStop = (stoppedAt: string | null): void => {
    const { files } = holder
    if (files === undefined) return
    const work = recordOf(files)
    files.set(workPath, JSON.stringify({ ...work, sessions: work.sessions.map((one) => ({ ...one, stoppedAt })) }))
  }
  const { engine, reached } = registered(
    on,
    {
      files: agentOf('a7', 'CHECK-8', 'reported'),
      planted: Object.fromEntries([['fs.remove', () => ({ deny: 'did not answer within 10000ms' })]]),
    },
    {
      agent: () => {
        setStop(timeAt(now))
        return { deny: 'A hook of another plugin said no.' }
      },
      spawn: () => {
        setStop(timeAt(now))
      },
    },
  )
  holder.files = engine.files
  on('state.set', { plugin: 'orchestra', key: 'lastEventAt' }, () => ({ deny: 'did not answer within 10000ms' }))
  // The record of the start that did not happen cannot go.
  const { deny } = await $.tool.call({ tool: 'Agent', ...callOfCheck })
  expect([deny, reached.agent, stoppedAtIn(engine.files)]).toEqual([
    'A hook of another plugin said no.',
    1,
    timeAt(now),
  ])
  expect(faultCount(engine)).toBe(1)

  setStop(null)
  const started = await $.agent.spawn(resumed)
  expect([started.agentId, started.model, reached.spawn]).toEqual(['a7', 'claude-opus-5-5', 1])
  expect([stoppedAtIn(engine.files), faultCount(engine)]).toEqual([timeAt(now), 2])
})

test('a typed start lifts the stop though begin stops at the branch, and what waited is held back until the branch is right', async () => {
  const folder = inProject(stoppedIn(me))
  const work = recordOf(folder.files)
  const branch = 'shop-1'
  folder.files.set(workPath, JSON.stringify({ ...work, sessions: work.sessions.map((one) => ({ ...one, branch })) }))
  const { text, exitCode } = await beginAfterStart(folder)
  expect(exitCode).toBe(1)
  // The next `begin` no longer counts as typed, so what is not lifted here stands.
  expect(stoppedAtIn(folder.files)).toBeNull()
  const stopped = ownChangesTexts.notThere(
    { work: 'shop', branch },
    'fatal: invalid reference: shop-1',
  )
  const places = [stopped, workTexts.dispatchLater, stopTexts.lifted, '- L-1: Dispatch CHECK-5'].map((one) =>
    text.indexOf(one),
  )
  expect(places[0]).toBe(0)
  expect(places).toEqual([...places].sort((one, other) => one - other))
  expect(new Set(places).size).toBe(4)
})
