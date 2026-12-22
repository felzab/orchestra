// The person's stop: the operation and its command, the hold it registers, and the two places where a fault refuses while
// it stands.
import type {
  AgentReportInput,
  AgentReportResult,
  AgentSpawnInput,
  AgentSpawnResult,
  EngineInterface,
  On,
  ToolCallInput,
  ToolCallResult,
} from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { renderOrder } from '../mod/core/order.ts'
import { briefFile } from '../mod/core/paths.ts'
import type { PlannedItem, Session, Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCommand } from '../mod/events/command.ts'
import { answerAgentCall, answerSpawn } from '../mod/events/dispatch.ts'
import { answerReport } from '../mod/events/end.ts'
import { noteEnd } from '../mod/io/holder.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry, startSteps, stopWords } from '../mod/ops/registry.ts'
import { stop } from '../mod/ops/stop.ts'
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
  run,
  shownIn,
  worked,
} from './caller.ts'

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
    type: 'orchestra:writer',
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
  const files = { ...agentOf('a1', 'S3-BUILD'), ...agentOf('a2', 'S4-REVIEW-CODE'), ...agentOf('a3', 'S2-BUILD') }
  const folder = folderOf(files, listed)
  const { text, exitCode } = await stopWith(folder)
  expect(exitCode).toBe(0)
  expect(folder.stops).toEqual(['a1', 'a2'])
  expect(text).toBe(
    [
      'Stopped 2 agents: S3-BUILD and S4-REVIEW-CODE.',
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

test('a second stop leaves stoppedAt as it stands, and going on empties it', async () => {
  const folder = folderOf()
  await stopWith(folder)
  const first = stoppedAtIn(folder.files)
  await folder.$.clock.sleep(60_000)
  expect((await stopWith(folder)).exitCode).toBe(0)
  expect(stoppedAtIn(folder.files)).toBe(first)
  expect((await stopWith(folder, { goOn: true })).text).toBe(stopTexts.lifted)
  expect(stoppedAtIn(folder.files)).toBeNull()
  expect(logged(folder)).toEqual(['stopped', 'stopped', 'stopLifted'])
  // Going on where nothing is stopped changes nothing.
  const before = folder.files.get(workPath)
  expect((await stopWith(folder, { goOn: true })).text).toBe(stopTexts.noStop)
  expect(folder.files.get(workPath)).toBe(before)
})

test("an agent of orchestra's type that no index names is stopped too, and one another work's index names is not", async () => {
  const otherWork = JSON.stringify({
    ...JSON.parse(agentOf('c3', 'S9-BUILD')[`${data}/started/c3.json`] ?? '{}'),
    work: 'till',
  })
  const listed = [
    { id: 'b9', status: 'running', type: 'orchestra:writer' },
    { id: 'c3', status: 'running', type: 'orchestra:writer' },
    { id: 'd4', status: 'running', type: 'general-purpose' },
    { id: 'e5', status: 'completed', type: 'orchestra:runner' },
    { id: 'f6', status: 'running', type: 'orchestra:writer' },
  ]
  // This work has an agent of the same name, which runs as `f6`.
  const folder = folderOf({ ...agentOf('f6', 'S9-BUILD'), [`${data}/started/c3.json`]: otherWork }, listed)
  const { text } = await stopWith(folder)
  expect(folder.stops).toEqual(['b9', 'f6'])
  expect(text).toStartWith('Stopped 2 agents: b9 and S9-BUILD.')
})

test('where an agent ran and none was stopped, or a file could not be read, the reply does not say that none ran', async () => {
  const refused = folderOf(agentOf('a1', 'S3-BUILD'), [{ id: 'a1', status: 'running' }], {}, { a1: 'deny' })
  const unread = folderOf({ [`${data}/started/a1.json`]: '{' }, [{ id: 'a1', status: 'running' }])
  for (const folder of [refused, unread]) {
    const { text, exitCode } = await stopWith(folder)
    expect(exitCode).toBe(1)
    expect(text).not.toContain(stopTexts.noneRan)
  }
})

test('where a file of an agent could not be read, the reply says it may still work, and with finish not that none runs', async () => {
  for (const input of [{}, { finish: true }] as JsonObject[]) {
    const folder = folderOf({ [`${data}/started/a1.json`]: '{' }, [{ id: 'a1', status: 'running' }])
    const { text, exitCode } = await stopWith(folder, input)
    expect(exitCode).toBe(1)
    expect(text).toContain(stopTexts.mayWork)
    expect(text).not.toContain(stopTexts.canChange)
  }
  // Where every file was read, neither is said.
  const { text } = await stopWith(folderOf(), { finish: true })
  expect(text).toContain(stopTexts.canChange)
  expect(text).not.toContain(stopTexts.mayWork)
  // The file of one that has ended says nothing of who works.
  const over = folderOf({ [`${data}/started/a1.json`]: '{' }, [{ id: 'a1', status: 'completed' }])
  const ended = await stopWith(over)
  expect(ended.exitCode).toBe(0)
  expect(ended.text).not.toContain(stopTexts.mayWork)
})

test('an agent Claude Code did not stop is said to work on, with what to do, also where no reason was given', async () => {
  const folder = folderOf(agentOf('a1', 'S3-BUILD'), [{ id: 'a1', status: 'running' }], {}, { a1: 'error' })
  const { text } = await stopWith(folder)
  expect(text).toStartWith(
    "S3-BUILD is still working: Claude Code did not stop it. Stop it from Claude Code's list of background tasks.",
  )
})

test('a TaskStop that rejects keeps no other agent from being stopped', async () => {
  const files = { ...agentOf('a1', 'S3-BUILD'), ...agentOf('a2', 'S4-BUILD') }
  const listed = [
    { id: 'a1', status: 'running' },
    { id: 'a2', status: 'running' },
  ]
  const folder = folderOf(files, listed, {}, { a1: 'reject' })
  const { text, exitCode } = await stopWith(folder)
  expect([exitCode, folder.stops]).toEqual([1, ['a1', 'a2']])
  expect(text).toStartWith(
    `${stopTexts.stopped(['S4-BUILD'])}\n\n${stopTexts.unstopped('S3-BUILD', 'the call was cut')}`,
  )
})

test('the reply on one agent says that its work is kept', async () => {
  const folder = folderOf(agentOf('a1', 'S3-BUILD'), [{ id: 'a1', status: 'running' }])
  const { text } = await stopWith(folder)
  expect(text).toBe(
    [
      'Stopped 1 agent: S3-BUILD.',
      'Its work is kept: nothing the agent wrote is deleted, and nothing new starts until you go on.',
      'To go on, type /orchestra:start, or tell Claude to go on.',
      'To stop at once while Claude is working, press the stop button, or Esc in a terminal, first.',
    ].join('\n\n'),
  )
})

test('with finish, no agent is stopped, and the stop stands all the same', async () => {
  const folder = folderOf(agentOf('a1', 'S3-BUILD'), [{ id: 'a1', status: 'running' }])
  const { text, exitCode } = await stopWith(folder, { finish: true })
  expect([exitCode, folder.stops]).toEqual([0, []])
  expect(text).toStartWith(stopTexts.finishing(['S3-BUILD']))
  expect(stoppedAtIn(folder.files)).toBe(timeAt(now))
})

test('finish with goOn is refused as malformed, and changes nothing', async () => {
  const folder = folderOf()
  const before = [...folder.files]
  const { text, exitCode } = await stopWith(folder, { finish: true, goOn: true })
  expect(exitCode).toBe(2)
  expect(text).toContain(stopTexts.finishWithGoOn)
  expect([...folder.files]).toEqual(before)
})

test('the person is shown a lift that Claude made, and nothing where no stop stood or they lifted it themselves', async () => {
  const byClaude = folderOf({}, [], { stoppedAt: timeAt(now) })
  await stopWith(byClaude, { goOn: true })
  expect(shownIn(byClaude)).toEqual([stopTexts.liftedByClaude])
  await stopWith(byClaude, { goOn: true })
  expect(shownIn(byClaude)).toHaveLength(1)
  const byPerson = folderOf({}, [], { stoppedAt: timeAt(now) })
  await answerCall(byPerson.$, makeRegistry(byPerson.$), callOf('stop', 'person', { goOn: true }), run)
  expect([stoppedAtIn(byPerson.files), shownIn(byPerson)]).toEqual([null, []])
})

test('where the stop could not be lifted, the person is shown no lift', async () => {
  const folder = folderOf({}, [], { stoppedAt: timeAt(now) })
  folder.holdFile(workPath, 'EPERM', Infinity)
  const { exitCode } = await stopWith(folder, { goOn: true })
  expect(exitCode).toBe(1)
  expect(stoppedAtIn(folder.files)).toBe(timeAt(now))
  expect(shownIn(folder)).not.toContain(stopTexts.liftedByClaude)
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

test("an agent's call of stop is refused by the caller rule", async () => {
  const folder = folderOf()
  const { text, exitCode } = await stopWith(folder, {}, 'agent')
  expect(exitCode).toBe(1)
  expect(text).toStartWith('Orchestra refused "stop". Only the coordinator and the person may call it.')
  expect(stoppedAtIn(folder.files)).toBeNull()
})

test('beside the conversation that holds the folder a stop changes nothing and names it, and with no session says so', async () => {
  for (const input of [{}, { goOn: true }] as JsonObject[]) {
    const folder = folderOf(agentOf('a1', 'S3-BUILD'), [{ id: 'a1', status: 'running' }])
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
    const folder = folderOf(agentOf('a1', 'S3-BUILD'), [{ id: 'a1', status: 'running' }])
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

test("a word changed in the registry's words of stop changes the reply", async () => {
  const folder = folderOf()
  const words = { ...stopWords(), atOnce: 'Press the big red button.' }
  const registry = { operations: [stop(folder.$, words)], holds: [] }
  const { text } = await answerCall(folder.$, registry, callOf('stop', 'coordinator'), run)
  expect(text).toEndWith('\n\nPress the big red button.')
})

// The change of account

/** What the person typed, as a page of its own. */
const typedPage = ({ $ }: { $: EngineInterface }, command: string, args = '') =>
  answerCommand(
    $,
    { command, args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } },
    run,
  )

const twoRunning = () =>
  folderOf({ ...agentOf('a1', 'S3-BUILD'), ...agentOf('a2', 'S4-REVIEW-CODE') }, [
    { id: 'a1', status: 'running' },
    { id: 'a2', status: 'running' },
  ])

test('/orchestra:switch stops nobody, sets the stop with finish, and gives its words with the two steps', async () => {
  const folder = twoRunning()
  const answer = await typedPage(folder, 'orchestra:switch')
  expect(answer?.exitCode).toBe(0)
  expect(folder.stops).toEqual([])
  expect(answer?.text).toBe(
    [
      'Nothing new starts now. 2 agents still work and each will finish and file its report: S3-BUILD, S4-REVIEW-CODE.',
      'You are told when the last one has ended; keep this conversation open until then. To see who still works, type /orchestra:status. You need not wait if your usage limit comes first: nothing saved is lost. To end them at once, type /orchestra:stop.',
      'Then:\n1. Change the account: in the desktop app, sign out and in from the app menu; in a terminal, type /login.\n2. Type /orchestra:start; in the app, in a new session in this folder.',
      'To go on with this account after all, type /orchestra:start.',
    ].join('\n\n'),
  )
  expect(stoppedAtIn(folder.files)).toBe(timeAt(now))
  expect(recordOf(folder.files).sessions[0]?.isSwitching).toBe(true)
  const [line] = linesOf(folder.files, `${shop}/log/0001.jsonl`)
  expect(line).toMatchObject({ kind: 'stopped', finish: true })
})

test('/orchestra:switch where a file could not be read does not promise to tell', async () => {
  const folder = folderOf({ ...agentOf('a1', 'S3-BUILD'), [`${data}/started/a2.json`]: '{' }, [
    { id: 'a1', status: 'running' },
    { id: 'a2', status: 'running' },
  ])
  const answer = await typedPage(folder, 'orchestra:switch')
  expect(answer?.exitCode).toBe(1)
  expect(answer?.text).toContain(stopTexts.mayWork)
  expect(answer?.text).not.toContain('You are told')
  expect(answer?.text).not.toContain('/orchestra:status')
  expect(answer?.text).toEndWith(`Then:\n${stopTexts.steps}\n\n${stopTexts.goOnAfterAll}`)
})

test('/orchestra:switch where no session is open says so and gives the steps', async () => {
  const empty = folderOf()
  empty.files.delete(held)
  expect(await typedPage(empty, 'orchestra:switch')).toEqual({
    text: `${stopTexts.noSession}\n\n${stopTexts.toChange}\n${stopTexts.steps}`,
    exitCode: 0,
  })
  // A plain stop there gives none.
  expect(await typedPage(empty, 'orchestra:stop')).toEqual({ text: stopTexts.noSession, exitCode: 0 })
})

test('after a switch and going on, a plain stop with no agent at work gives no steps', async () => {
  const folder = folderOf()
  await typedPage(folder, 'orchestra:switch')
  await stopWith(folder, { goOn: true })
  const { text, exitCode } = await stopWith(folder)
  expect(exitCode).toBe(0)
  expect(text).not.toContain(stopTexts.steps)
  expect(text).not.toContain(stopTexts.toChange)
})

test('going on names what waited for a free place beside what waited for the person', async () => {
  const folder = stoppedIn(me)
  const slot = {
    id: 'L-2',
    at: timeAt(now),
    event: 'open',
    kind: 'dispatch',
    text: 'Dispatch S2-BUILD: make the Agent call that brief gave for it again.',
    holder: 'coordinator',
    trigger: 'slot',
    agent: 'S2-BUILD',
  }
  folder.files.set(ledger, `${folder.files.get(ledger) ?? ''}${JSON.stringify(slot)}\n`)
  const { text } = await stopWith(folder, { goOn: true })
  expect(text).toContain('- L-1: Dispatch S1-BUILD: make the Agent call that brief gave for it again.')
  expect(text).toContain('- L-2: Dispatch S2-BUILD: make the Agent call that brief gave for it again.')
})

test('a switch typed while a plain stop stands is a switch, and going on ends it', async () => {
  const folder = folderOf(agentOf('a1', 'S3-BUILD'), [{ id: 'a1', status: 'running' }], {}, { a1: 'deny' })
  await typedPage(folder, 'orchestra:stop')
  expect(recordOf(folder.files).sessions[0]?.isSwitching).toBe(false)
  await typedPage(folder, 'orchestra:switch')
  expect(recordOf(folder.files).sessions[0]).toMatchObject({ stoppedAt: timeAt(now), isSwitching: true })
  // The agent that did not stop then ends, the last one, and its end tells.
  const ended = { agentId: 'a1', subagentType: 'orchestra:writer', status: 'failed', text: 'out of usage' } as const
  const told = await answerReport(
    folder.$,
    { ...ended, provider: { plugin: 'orchestra@inline', tier: 'user' } },
    going((e: AgentReportInput): Promise<AgentReportResult> => Promise.resolve({ text: e.text })),
  )
  expect(told.text).toBe(`${endTexts.failed('S3-BUILD')}\n${endTexts.lastEnded(stopTexts.steps)}`)
  await stopWith(folder, { goOn: true })
  expect(recordOf(folder.files).sessions[0]).toMatchObject({ stoppedAt: null, isSwitching: false })
})

test('/orchestra:switch on one agent speaks of it alone, and on none says the account can change now', async () => {
  const one = folderOf(agentOf('a1', 'S3-BUILD'), [{ id: 'a1', status: 'running' }])
  const { text = '' } = (await typedPage(one, 'orchestra:switch')) ?? {}
  expect(text).toBe(
    [
      'Nothing new starts now. 1 agent still works and will finish and file its report: S3-BUILD.',
      'You are told when it has ended; keep this conversation open until then. To see who still works, type /orchestra:status. You need not wait if your usage limit comes first: nothing saved is lost. To end it at once, type /orchestra:stop.',
      'Then:\n1. Change the account: in the desktop app, sign out and in from the app menu; in a terminal, type /login.\n2. Type /orchestra:start; in the app, in a new session in this folder.',
      'To go on with this account after all, type /orchestra:start.',
    ].join('\n\n'),
  )
  const none = folderOf()
  const answer = await typedPage(none, 'orchestra:switch')
  expect(answer).toEqual({
    text: `${stopTexts.canChange}\n\nThen:\n${stopTexts.steps}\n\n${stopTexts.goOnAfterAll}`,
    exitCode: 0,
  })
  expect(stoppedAtIn(none.files)).toBe(timeAt(now))
})

test('/orchestra:switch typed again names those still at work and keeps the time of the stop', async () => {
  const folder = twoRunning()
  await typedPage(folder, 'orchestra:switch')
  await folder.$.clock.sleep(60_000)
  const again = await typedPage(folder, 'orchestra:switch')
  expect(again?.text).toStartWith(stopTexts.finishing(['S3-BUILD', 'S4-REVIEW-CODE']))
  expect(stoppedAtIn(folder.files)).toBe(timeAt(now))
})

test('/orchestra:stop after a switch stops the rest and gives the steps before its last sentence, and a plain one none', async () => {
  const folder = twoRunning()
  await typedPage(folder, 'orchestra:switch')
  const stopped = await typedPage(folder, 'orchestra:stop')
  expect([stopped?.exitCode, folder.stops]).toEqual([0, ['a1', 'a2']])
  expect(stopped?.text).toEndWith(`\n\n${stopTexts.toChange}\n${stopTexts.steps}\n\n${stopTexts.atOnce}`)
  // That stop ended the switch, so one typed again gives none.
  expect((await typedPage(folder, 'orchestra:stop'))?.text).not.toContain(stopTexts.steps)

  const plain = twoRunning()
  const answer = await typedPage(plain, 'orchestra:stop')
  expect(answer?.text).not.toContain(stopTexts.steps)
  expect(answer?.text).not.toContain(stopTexts.toChange)
})

test('/orchestra:stop after a switch where an agent did not stop gives no steps, and says to switch after that', async () => {
  const folder = folderOf(
    { ...agentOf('a1', 'S3-BUILD'), ...agentOf('a2', 'S4-BUILD') },
    [
      { id: 'a1', status: 'running' },
      { id: 'a2', status: 'running' },
    ],
    {},
    { a2: 'deny' },
  )
  await typedPage(folder, 'orchestra:switch')
  const stopped = await typedPage(folder, 'orchestra:stop')
  expect(stopped?.exitCode).toBe(1)
  expect(stopped?.text).not.toContain(stopTexts.steps)
  expect(stopped?.text).toEndWith(`\n\n${stopTexts.switchAfter}\n\n${stopTexts.atOnce}`)
})

test('/orchestra:switch with goOn, or with words that are no field, does not run and says how to type it', async () => {
  const folder = folderOf()
  const before = [...folder.files]
  const goOn = await typedPage(folder, 'orchestra:switch', 'goOn=true')
  expect(goOn?.exitCode).toBe(2)
  expect(goOn?.text).toContain(stopTexts.finishWithGoOn)
  const words = await typedPage(folder, 'orchestra:switch', 'now please')
  expect(words?.exitCode).toBe(2)
  expect(words?.text).toContain('(character 1 after /orchestra:switch: now please)')
  expect(words?.text).toEndWith(` ${stopTexts.typeSwitchAlone}`)
  expect([...folder.files]).toEqual(before)
})

test("a word changed in the steps of the registry's entry changes the replies of switch and of the stop after it", async () => {
  const folder = twoRunning()
  const words = { ...stopWords(), steps: '1. Ring the bell.' }
  const registry = { operations: [stop(folder.$, words)], holds: [] }
  const switched = await answerCall(folder.$, registry, callOf('stop', 'person', { finish: true }), run)
  expect(switched.text).toEndWith(`Then:\n1. Ring the bell.\n\n${stopTexts.goOnAfterAll}`)
  const stopped = await answerCall(folder.$, registry, callOf('stop', 'person'), run)
  expect(stopped.text).toContain(`${stopTexts.toChange}\n1. Ring the bell.`)
  for (const { text } of [switched, stopped]) expect(text).not.toContain(stopTexts.steps)
})

test('a stop that breaks prints its recipe', async () => {
  const folder = folderOf()
  const $ = { ...folder.$, agent: { list: () => Promise.reject(new Error('planted')) } } as unknown as EngineInterface
  const { text, exitCode } = await stopWith({ $ })
  expect(exitCode).toBe(1)
  expect(text).toContain("It broke at this step: find orchestra's agents that run.")
  expect(text).toContain("1. Stop each of orchestra's agents that runs with Claude Code's own TaskStop")
})

// The hold

const item: PlannedItem = { id: 'S1', title: 'The till', paths: ['src/till.ts'], requirements: [], premises: [] }

/** The files of `shop` with the order of S1-BUILD and the agent `a1` of S2-BUILD, which has ended. */
async function ordered(session: Partial<Session> = {}) {
  const folder = folderOf(agentOf('a1', 'S2-BUILD', 'reported'), [], session)
  const order = {
    name: 'S1-BUILD',
    job: 'build',
    round: 1,
    item,
    session: { ...(recordOf(folder.files).sessions[0] as Session) },
    base: null,
    root: '/plugin',
    isPlanSession: false,
    hasJobPage: false,
    places: [],
    requirements: [],
    workFolder: shop,
    treeSetup: { value: null, source: 'default' },
    earlier: null,
    checklists: [],
    notes: null,
  } as const
  folder.files.set(briefFile(shop, 'S1-BUILD'), await renderOrder(order, []))
  return folder
}

const going = <E, R>(goOn: (e: E) => Promise<R>) => ({
  signal: new AbortController().signal,
  budget: { remainingMs: 40_000 },
  know: () => undefined,
  goOn,
})

/** An `Agent` call of S1-BUILD and a message that starts `a1` again, through the registry's own holds. */
async function startBoth($: EngineInterface) {
  const call = {
    tool: 'Agent',
    tool_use_id: 'u1',
    subagent_type: 'orchestra:writer',
    name: 'S1-BUILD',
    description: 'build of S1',
    prompt: 'Your order.',
  } as unknown as ToolCallInput
  const made: unknown[] = []
  const dispatched = await answerAgentCall(
    $,
    call,
    going((e: ToolCallInput): Promise<ToolCallResult> => {
      made.push(e)
      return Promise.resolve({ result: 'started' })
    }),
    makeRegistry($).dispatchHolds,
    startSteps($),
  )
  const spawn = { ...resumed, resume: { agentId: 'a1' } } as AgentSpawnInput
  const resumedResult = await answerSpawn(
    $,
    spawn,
    going((e: AgentSpawnInput): Promise<AgentSpawnResult> => {
      made.push(e)
      return Promise.resolve({ model: 'claude-opus-5-5', agentId: 'a1' })
    }),
    makeRegistry($).dispatchHolds,
    startSteps($),
  )
  return { dispatched, resumedResult, made }
}

test('the stop of the session holds a message where another conversation holds the folder', async () => {
  const folder = await ordered({ stoppedAt: timeAt(now) })
  folder.files.set(held, JSON.stringify({ conversation: 'other', title: 'shop-1', work: 'shop' }))
  const { resumedResult } = await startBoth(folder.$)
  expect(resumedResult.deny).toContain('S2-BUILD')
  expect(resumedResult).not.toHaveProperty('agentId')
})

test('while the stop stands a dispatch and a message to an ended agent wait in the ledger under go-on, and both go out after', async () => {
  const folder = await ordered()
  await stopWith(folder)
  // A reload of the mod reads the stop again from the record.
  const reloaded = folderOf(Object.fromEntries(folder.files))
  const { dispatched, resumedResult, made } = await startBoth(reloaded.$)
  expect(made).toEqual([])
  expect(dispatched).toEqual({ deny: stopTexts.held('S1-BUILD') })
  expect(resumedResult).toEqual({ deny: stopTexts.held('S2-BUILD') })
  // True of a plain stop and of a switch alike.
  expect(dispatched.deny).toBe(
    'Nothing new starts until the person goes on, so S1-BUILD waits in the ledger; orchestra names it then.',
  )
  const entries = linesOf(reloaded.files, ledger)
  expect(entries.map(({ kind, trigger, agent }) => [kind, trigger, agent])).toEqual([
    ['dispatch', 'go-on', 'S1-BUILD'],
    ['message', 'go-on', 'S2-BUILD'],
  ])

  // Going on names both, and then both go out.
  const { text } = await stopWith(reloaded, { goOn: true })
  expect(text).toContain('- L-1: Dispatch S1-BUILD: make the Agent call that brief gave for it again.')
  expect(text).toContain('- L-2: Send S2-BUILD again the message that')
  expect((await startBoth(reloaded.$)).made).toHaveLength(2)
})

/** The ids of the entries the ledger holds open. */
const openIn = (files: ReadonlyMap<string, string>): unknown[] => {
  const lines = linesOf(files, ledger)
  const closed = new Set(lines.filter(({ event }) => event === 'close').map(({ id }) => id))
  return lines.filter(({ event, id }) => event === 'open' && !closed.has(id)).map(({ id }) => id)
}

test('once the person goes on and each start is made, nothing waits: a dispatch with an order and one without, a message by name and one by id', async () => {
  const folder = await ordered()
  // The message to S2-BUILD stands in its file, as SendMessage records it; the one to `a9`, which no index names, nowhere.
  folder.files.set(
    `${shop}/messages/S2-BUILD.md`,
    `${messageTexts.heading(timeAt(now), 2, 'S2-BUILD', false)}\n\n\`\`\`\nBlue.\n\`\`\`\n`,
  )
  await stopWith(folder)
  const holds = makeRegistry(folder.$).dispatchHolds
  const starts: string[] = []
  const spawnOf = (e: ToolCallInput) =>
    answerSpawn(
      folder.$,
      { ...resumed, tool_use_id: e.tool_use_id, name: 'S1-BUILD', resume: undefined },
      going((): Promise<AgentSpawnResult> => {
        starts.push('S1-BUILD')
        return Promise.resolve({ model: 'claude-opus-5-5', agentId: 'a1b' })
      }),
      holds,
      startSteps(folder.$),
    )
  const call = (name: string, id: string) =>
    answerAgentCall(
      folder.$,
      { tool: 'Agent', tool_use_id: id, subagent_type: 'orchestra:writer', name, description: 'build', prompt: 'Go.' },
      going(async (e: ToolCallInput): Promise<ToolCallResult> => {
        if (name === 'S1-BUILD') await spawnOf(e)
        else starts.push(name)
        return { result: 'started' }
      }),
      holds,
      startSteps(folder.$),
    )
  const message = (agentId: string) =>
    answerSpawn(
      folder.$,
      { ...resumed, resume: { agentId } },
      going((): Promise<AgentSpawnResult> => {
        starts.push(agentId)
        return Promise.resolve({ model: 'claude-opus-5-5', agentId })
      }),
      holds,
      startSteps(folder.$),
    )
  const startAll = async () => {
    await call('S1-BUILD', 'u1')
    folder.state.set('passOnce', 'the person agreed')
    await call('S9-BUILD', 'u3')
    await message('a1')
    await message('a9')
  }
  await startAll()
  expect(starts).toEqual([])
  expect(openIn(folder.files)).toHaveLength(4)
  await stopWith(folder, { goOn: true })
  await startAll()
  expect(starts).toEqual(['S1-BUILD', 'S9-BUILD', 'a1', 'a9'])
  expect(openIn(folder.files)).toEqual([])
})

// Going on by a typed start, which begin uses up where it takes the folder

/** The work `shop` with its stop set and a dispatch that waited for it, held by `holder`. */
function stoppedIn(holder: string) {
  const folder = folderOf({}, [], { stoppedAt: timeAt(now) })
  folder.files.set(held, JSON.stringify({ conversation: holder, title: 'shop-1', work: 'shop' }))
  const entry = {
    id: 'L-1',
    at: timeAt(now),
    event: 'open',
    kind: 'dispatch',
    text: 'Dispatch S1-BUILD: make the Agent call that brief gave for it again.',
    holder: 'coordinator',
    trigger: 'go-on',
    agent: 'S1-BUILD',
  }
  folder.files.set(ledger, `${JSON.stringify(entry)}\n`)
  return folder
}

/** The model's `begin` in the turn of a typed start, as the start page has it call. */
const beginAfterStart = (folder: ReturnType<typeof folderOf>) => {
  folder.state.set('typedStart', { page: 'start', turnId: 'one' })
  return answerCall(folder.$, makeRegistry(folder.$), callOf('begin', 'coordinator'), run)
}

for (const [where, holder] of [
  ['in another conversation', 'other'],
  ['in the conversation that holds the folder', me],
] as const) {
  test(`a typed start lifts the stop ${where} where begin takes the folder, and names what waited`, async () => {
    const folder = stoppedIn(holder)
    const { text, exitCode } = await beginAfterStart(folder)
    expect(exitCode).toBe(0)
    expect(stoppedAtIn(folder.files)).toBeNull()
    expect(text).toContain(stopTexts.lifted)
    expect(text).toContain('- L-1: Dispatch S1-BUILD: make the Agent call that brief gave for it again.')
    expect(logged(folder)).toContain('stopLifted')
  })
}

test('a sweep that breaks leaves the rest of the answer of begin standing, and is told as one fault', async () => {
  const folder = stoppedIn(me)
  // A listing that is none breaks the sweep. A refused call would be no fault of orchestra's.
  const list = (path: string) =>
    path.endsWith('/results') ? Promise.resolve(null as unknown as []) : folder.$.fs.list(path)
  const $ = { ...folder.$, fs: { ...folder.$.fs, list } } as unknown as EngineInterface
  const { text, exitCode } = await beginAfterStart({ ...folder, $ })
  expect(exitCode).toBe(0)
  expect(text).toContain(workTexts.goesOnInSession('shop', 'shop-1', 'full'))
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
  description: 'build of S2',
  subagentType: 'orchestra:writer',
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
async function registered(
  on: On,
  {
    stoppedAt = null as string | null,
    files = {} as Record<string, string>,
    // What a test answers in place of Claude Code, and with `null` leaves unanswered.
    planted = {} as Record<string, (() => unknown) | null>,
  },
  beneath: { agent?: () => ToolCallResult; spawn?: () => void } = {},
) {
  const engine = await ordered({ stoppedAt })
  for (const [path, text] of Object.entries(files)) engine.files.set(path, text)
  const others = ((event: string, ...rest: unknown[]) =>
    Object.hasOwn(planted, event) ? undefined : (on as (...all: unknown[]) => unknown)(event, ...rest)) as On
  answerFrom(engine, others, me)
  for (const [event, handler] of Object.entries(planted)) {
    if (handler !== null) (on as (...all: unknown[]) => unknown)(event, handler)
  }
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now })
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

const callOfS1 = {
  subagent_type: 'orchestra:writer',
  name: 'S1-BUILD',
  description: 'build of S1',
  prompt: 'Your order.',
}

/** Claude Code's look at the folder's branch, which the dispatch asks before its holds, is not answered. */
const settingsBreak = { 'vcs.detect': null }

test('while the stop stands, a dispatch whose handler breaks before it goes on is refused, with one fault', async ($, on) => {
  const { engine, reached } = await registered(on, { stoppedAt: timeAt(now), planted: settingsBreak })
  const { deny } = await $.tool.call({ tool: 'Agent', ...callOfS1 })
  // Read during a switch too, so it says nothing of who stopped what.
  const sentence =
    'Nothing new starts until the person goes on, and orchestra had a fault of its own, so this agent did not start and no ledger entry keeps the call: make it again once the person goes on.'
  expect([deny, reached.agent]).toEqual([sentence, 0])
  expect(faultsIn(engine)).toHaveLength(1)
})

test('without the stop, a dispatch whose handler breaks before it goes on starts, with one fault', async ($, on) => {
  const { engine, reached } = await registered(on, { planted: settingsBreak })
  const { result } = await $.tool.call({ tool: 'Agent', ...callOfS1 })
  expect([result, reached.agent]).toEqual(['started', 1])
  expect(faultsIn(engine)).toHaveLength(1)
})

test('where the stop cannot be read, a dispatch whose handler breaks goes on, with one fault', async ($, on) => {
  const { engine, reached } = await registered(on, { files: { [workPath]: '{' } })
  const { result } = await $.tool.call({ tool: 'Agent', ...callOfS1 })
  expect([result, reached.agent]).toEqual(['started', 1])
  expect(faultsIn(engine)).toHaveLength(1)
})

test("a dispatch whose handler breaks after it went on keeps Claude Code's result, though the stop stands by then", async ($, on) => {
  const holder: { engine?: { files: Map<string, string> } } = {}
  const stopMeanwhile = () => {
    const files = holder.engine?.files
    const work = files === undefined ? null : recordOf(files)
    if (files !== undefined && work !== null) {
      const sessions = work.sessions.map((one) => ({ ...one, stoppedAt: timeAt(now) }))
      files.set(workPath, JSON.stringify({ ...work, sessions }))
    }
  }
  const { engine, reached } = await registered(
    on,
    { planted: Object.fromEntries([['fs.remove', () => ({ deny: 'did not answer within 10000ms' })]]) },
    {
      agent: () => {
        stopMeanwhile()
        return { deny: 'A hook of another plugin said no.' }
      },
    },
  )
  holder.engine = engine
  const { deny } = await $.tool.call({ tool: 'Agent', ...callOfS1 })
  expect([deny, reached.agent]).toEqual(['A hook of another plugin said no.', 1])
  expect(stoppedAtIn(engine.files)).toBe(timeAt(now))
  expect(faultsIn(engine)).toHaveLength(1)
})

/** The index of `a7`, which cannot be read, so that the start by a message breaks before it goes on. */
const brokenIndex = { [`${data}/started/a7.json`]: '{' }

test('while the stop stands, a message whose start breaks before it goes on starts no agent, with one fault', async ($, on) => {
  const { engine, reached } = await registered(on, { stoppedAt: timeAt(now), files: brokenIndex })
  const { deny } = (await $.agent.spawn(resumed)) as { deny?: string }
  const sentence =
    "Nothing new starts until the person goes on, and orchestra had a fault of its own, so this message started no agent and no ledger entry keeps it: once the person goes on, send it again from the agent's file in messages/."
  expect([deny, reached.spawn]).toEqual([sentence, 0])
  expect(faultsIn(engine)).toHaveLength(1)
})

test('while the stop stands, a new agent whose start breaks before it goes on does not start, with one fault', async ($, on) => {
  // The first look for the folder breaks, before any hold is asked.
  let looks = 0
  const { engine, reached } = await registered(on, {
    stoppedAt: timeAt(now),
    planted: Object.fromEntries([
      ['session.root', () => ((looks += 1) === 1 ? { deny: 'did not answer within 10000ms' } : { value: '/shop' })],
    ]),
  })
  const { deny } = (await $.agent.spawn({ ...resumed, resume: undefined })) as { deny?: string }
  expect([deny, reached.spawn]).toEqual([stopTexts.unheldDispatch, 0])
  expect(faultsIn(engine)).toHaveLength(1)
})

test('the stop of the session refuses there too where another conversation holds the folder', async ($, on) => {
  const elsewhere = { [held]: JSON.stringify({ conversation: 'other', title: 'shop-1', work: 'shop' }) }
  const { reached } = await registered(on, { stoppedAt: timeAt(now), files: { ...brokenIndex, ...elsewhere } })
  const { deny } = (await $.agent.spawn(resumed)) as { deny?: string }
  expect([deny, reached.spawn]).toEqual([stopTexts.unheldMessage, 0])
})

test('while the stop stands, a message to an agent of another type whose start breaks starts it, with one fault', async ($, on) => {
  const { engine, reached } = await registered(on, { stoppedAt: timeAt(now), files: brokenIndex })
  const started = await $.agent.spawn({ ...resumed, subagentType: 'general-purpose' })
  expect([started.agentId, reached.spawn]).toEqual(['a7', 1])
  expect(faultsIn(engine)).toHaveLength(1)
})

for (const [what, files] of [
  ['without the stop', brokenIndex],
  ['where the stop cannot be read', { ...brokenIndex, [workPath]: '{' }],
] as const) {
  test(`${what}, a message whose start breaks starts the agent, with one fault`, async ($, on) => {
    const { engine, reached } = await registered(on, { files })
    const started = await $.agent.spawn(resumed)
    expect([started.agentId, reached.spawn]).toEqual(['a7', 1])
    expect(faultsIn(engine)).toHaveLength(1)
  })
}

test("a message whose start breaks after it went on keeps Claude Code's start, though the stop stands by then", async ($, on) => {
  const holder: { engine?: { files: Map<string, string> } } = {}
  const { engine, reached } = await registered(
    on,
    {
      files: {
        [`${data}/started/a7.json`]: agentOf('a7', 'S2-BUILD')[`${data}/started/a7.json`] ?? '',
        [`${shop}/agents/S2-BUILD.json`]: JSON.stringify({
          name: 'S2-BUILD',
          session: 'shop-1',
          state: 'reported',
          report: null,
          agentId: 'a7',
        }),
      },
    },
    {
      spawn: () => {
        const files = holder.engine?.files
        if (files === undefined) return
        const work = recordOf(files)
        files.set(
          workPath,
          JSON.stringify({ ...work, sessions: work.sessions.map((one) => ({ ...one, stoppedAt: timeAt(now) })) }),
        )
      },
    },
  )
  holder.engine = engine
  on('state.set', { plugin: 'orchestra', key: 'startedAgents' }, () => ({ deny: 'did not answer within 10000ms' }))
  const started = await $.agent.spawn(resumed)
  expect([started.agentId, started.model, reached.spawn]).toEqual(['a7', 'claude-opus-5-5', 1])
  expect(stoppedAtIn(engine.files)).toBe(timeAt(now))
  expect(faultsIn(engine)).toHaveLength(1)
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
    { work: 'shop', session: 'shop-1', branch },
    'fatal: invalid reference: shop-1',
  )
  const places = [stopped, workTexts.dispatchLater, stopTexts.lifted, '- L-1: Dispatch S1-BUILD'].map((one) =>
    text.indexOf(one),
  )
  expect(places[0]).toBe(0)
  expect(places).toEqual([...places].sort((one, other) => one - other))
  expect(new Set(places).size).toBe(4)
})
