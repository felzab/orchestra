// What an agent leaves hanging: the notice about one that gives no sign, what `status` says of one that waits, and the end
// of a command of its own that Claude Code moved to the background. The dear mistake of the first is a word on sound work,
// and of the last a stop of a command that was started in the background on purpose or by somebody else.
import type { AgentReportInput, AgentSpawnInput, EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { StartSteps } from '../mod/core/types.ts'
import { answerSpawn } from '../mod/events/dispatch.ts'
import { answerReport } from '../mod/events/end.ts'
import { answerShellCall } from '../mod/events/shell.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { opening } from '../mod/text/due.ts'
import { watchTexts } from '../mod/text/watch.ts'
import { agentFiles, callOf, data, faultsIn, makeCaller, me, run, worked } from './caller.ts'

const minute = 60_000
const began = Date.UTC(2026, 0, 2, 3, 4, 5)

interface Listed {
  readonly id: string
  readonly type?: string
  status: string
  parentId?: string
  startTime: number
  lastRequest?: { at: number }
}

const steps: StartSteps = {
  mayRun: () => Promise.resolve('refused'),
  treeOf: () => Promise.reject(new Error('no tree')),
  takeClaims: () => Promise.resolve(),
  setUpNote: () => Promise.resolve(null),
  noteListing: () => Promise.resolve(),
}

/** The work `shop` with the writers S1-BUILD, `a1`, and S2-BUILD, `a2`. A command in `tasks` runs until it is stopped. */
function folderOf() {
  const engine = makeCaller({
    now: began,
    files: { ...worked(me).files, ...agentFiles('a1', 'S1-BUILD'), ...agentFiles('a2', 'S2-BUILD') },
  })
  engine.state.set('heldWork', 'shop')
  const listed: Listed[] = []
  const submitted: { text: string; wait?: boolean }[] = []
  const tasks = new Set<string>()
  const claude = { drop: undefined as string | undefined, looks: 0 }
  const $ = {
    ...engine.$,
    agent: { list: () => ((claude.looks += 1), Promise.resolve(listed.map((one) => ({ ...one })))) },
    prompt: {
      submit: (given: { text: string }) => {
        submitted.push(given)
        return Promise.resolve(claude.drop === undefined ? { text: given.text } : { drop: claude.drop })
      },
    },
    tool: {
      ...engine.$.tool,
      call: ({ task_id: id = '' }: { task_id?: string }) =>
        Promise.resolve(tasks.delete(id) ? { result: {} } : { isError: true, text: `No task found with ID: ${id}` }),
    },
  } as unknown as EngineInterface
  const add = (id: string, change: Partial<Listed> = {}): Listed => {
    const one = { id, type: 'orchestra:writer', status: 'running', startTime: began, lastRequest: { at: began }, ...change }
    listed.push(one)
    return one
  }
  return { ...engine, $, listed, submitted, tasks, claude, add }
}
type Folder = ReturnType<typeof folderOf>

const going = <E, R>(goOn: (e: E) => Promise<R>) => ({ ...run, goOn })

/** A message starts the agent again, which is a sign of it. */
const resume = ({ $ }: Folder, agentId: string) =>
  answerSpawn(
    $,
    {
      tool_use_id: 'u1',
      prompt: 'Go on.',
      subagentType: 'orchestra:writer',
      resume: { agentId },
    } as unknown as AgentSpawnInput,
    going(() => Promise.resolve({ model: 'opus', agentId })),
    [],
    steps,
  )

/** Moves the clock, and lets what the timer began come to its end. */
async function pass({ $ }: Folder, minutes: number): Promise<void> {
  await $.clock.sleep(minutes * minute)
  // What it does waits for a digest too, which no number of settled promises lets through.
  for (let round = 0; round < 10; round += 1) {
    await keyOf('/shop')
    for (let turns = 0; turns < 100; turns += 1) await Promise.resolve()
  }
}

/** The minutes, in steps of five, at which something was said while the clock went on, each with what was said. */
async function watch(folder: Folder, minutes: number): Promise<readonly (readonly [number, string])[]> {
  const said: [number, string][] = []
  for (let at = 5; at <= minutes; at += 5) {
    const before = folder.submitted.length
    await pass(folder, 5)
    for (const { text } of folder.submitted.slice(before)) said.push([at, text])
  }
  return said
}

/** Runs the test with S1-BUILD just started again, and lets the timer end, which the tests of this file share. */
async function watched(work: (folder: Folder) => Promise<void>): Promise<void> {
  const folder = folderOf()
  try {
    await resume(folder, 'a1')
    await work(folder)
    expect(faultsIn(folder)).toEqual([])
  } finally {
    folder.listed.length = 0
    await pass(folder, 5)
  }
}

const said = (...sentences: readonly string[]): string => [opening, ...sentences].join(' ')

test('an agent at work is named once at 20 minutes without a request and not at 19, and again in its next silence', () =>
  watched(async (folder) => {
    const agent = folder.add('a1')
    folder.add('a2', { lastRequest: { at: began + minute } })
    const first = said(watchTexts.silent('S1-BUILD', 20, false))
    const second = said(watchTexts.silent('S2-BUILD', 24, false))
    expect(await watch(folder, 60)).toEqual([
      [20, first],
      [25, second],
    ])
    // A coordinator in a long turn reads it there.
    expect(folder.submitted.map(({ wait }) => wait)).toEqual([false, false])
    agent.lastRequest = { at: began + 60 * minute }
    expect(await watch(folder, 60)).toEqual([[20, first]])
  }))

test('an agent that waits for a command of its own is named at 90 minutes and not at 89, and one that waits for another agent never', () =>
  watched(async (folder) => {
    const waiting = { status: 'waiting' }
    folder.add('a1', waiting)
    const other = folder.add('a2', { ...waiting, lastRequest: { at: began + minute } })
    expect(await watch(folder, 120)).toEqual([
      [90, said(watchTexts.silent('S1-BUILD', 90, true))],
      [95, said(watchTexts.silent('S2-BUILD', 94, true))],
    ])
    other.lastRequest = { at: began + 120 * minute }
    folder.add('a3', { type: 'general-purpose', parentId: 'a2', lastRequest: { at: began + 300 * minute } })
    expect(await watch(folder, 120)).toEqual([])
  }))

test('the hours in which the computer slept count for no silence', () =>
  watched(async (folder) => {
    folder.add('a1')
    folder.add('a2', { status: 'waiting' })
    await pass(folder, 5)
    await pass(folder, 8 * 60)
    expect(folder.submitted).toEqual([])
    expect(await watch(folder, 5)).toEqual([[5, said(watchTexts.silent('S1-BUILD', 20, false))]])
    // The other had waited 15 minutes by the look after the sleep.
    expect(await watch(folder, 80)).toEqual([[70, said(watchTexts.silent('S2-BUILD', 90, true))]])
  }))

test('two found by one look stand in one text, and one that could not be sent is said at the next look', () =>
  watched(async (folder) => {
    folder.add('a1')
    folder.add('a2')
    folder.claude.drop = 'The person pressed Stop.'
    const both = said(...['S1-BUILD', 'S2-BUILD'].map((name) => watchTexts.silent(name, 20, false)))
    expect(await watch(folder, 20)).toEqual([[20, both]])
    folder.claude.drop = undefined
    expect(await watch(folder, 30)).toEqual([[5, both.replaceAll('20 minutes', '25 minutes')]])
  }))

test('nothing is said of an agent that is not of the work this conversation holds, and after a clear until it holds it again', () =>
  watched(async (folder) => {
    folder.add('a1')
    folder.add('a9', { type: 'general-purpose' })
    folder.state.set('heldWork', null)
    expect(await watch(folder, 40)).toEqual([])
    folder.state.set('heldWork', 'shop')
    expect(await watch(folder, 40)).toEqual([[5, said(watchTexts.silent('S1-BUILD', 45, false))]])
  }))

test('the timer ends with the last agent and begins with the next', async () => {
  await watched(async (folder) => {
    const agent = folder.add('a1')
    folder.add('a9', { type: 'general-purpose' })
    await pass(folder, 5)
    agent.status = 'idle'
    await pass(folder, 5)
    const { looks } = folder.claude
    await pass(folder, 60)
    expect(folder.claude.looks).toBe(looks)
    await resume(folder, 'a1')
    Object.assign(agent, { status: 'running', lastRequest: { at: began + 70 * minute } })
    expect(await watch(folder, 25)).toEqual([[20, said(watchTexts.silent('S1-BUILD', 20, false))]])
  })
})

// What `status` says

test('an agent at work, one that waits for a command of its own and one that waits for another agent are told apart', async () => {
  const folder = folderOf()
  for (const [path, text] of Object.entries(agentFiles('a3', 'S3-BUILD'))) folder.files.set(path, text)
  folder.add('a1')
  folder.add('a2', { status: 'waiting' })
  folder.add('a3', { status: 'waiting' })
  folder.add('a4', { type: 'Explore', parentId: 'a3' })
  // The agent this one had sent out has ended, so it waits for something else.
  folder.add('a5', { type: 'Explore', parentId: 'a2', status: 'completed' })
  const { text } = await answerCall(folder.$, makeRegistry(folder.$), callOf('status', 'coordinator'), run)
  const lines = text.split('\n').filter((line) => /^- S\d-BUILD/.test(line))
  expect(lines.map((line) => line.replace(/; last heard.*/, ''))).toEqual([
    '- S1-BUILD (build), at work',
    '- S2-BUILD (build), waits for a command of its own',
    '- S3-BUILD (build), waits for another agent',
  ])
})

// A command left running

const moved = (id: string): ToolCallResult => ({ result: { stdout: '', timedOutAfterMs: 5000, backgroundTaskId: id } })

/** A call of Bash by this agent, or by the coordinator, that comes to `result`. */
const shell = ({ $, tasks }: Folder, agentId: string | undefined, id: string, result = moved(id)) => {
  tasks.add(id)
  const e = { tool: 'Bash', tool_use_id: 'u1', command: 'pnpm test', agentId } as unknown as ToolCallInput
  return answerShellCall($, e, going(() => Promise.resolve(result)))
}

const report = async ({ $ }: Folder): Promise<string> => {
  const input = {
    ...{ status: 'done', summary: 'It is done.', done: [], requirements: [], findings: [], questions: [], notVerified: [] },
    ...{ wrongInBrief: [], besides: [], notTested: [], riskiestLine: 'none', checks: [{ check: 'pnpm test', exitCode: 0 }] },
  }
  const answer = await answerCall($, makeRegistry($), { ...callOf('report', 'agent', input), agentId: 'a1' }, run)
  expect([answer.exitCode, answer.text]).toEqual([0, answer.text])
  return answer.text
}

const end = async ({ $ }: Folder, status: AgentReportInput['status']): Promise<string> => {
  const e = { agentId: 'a1', subagentType: 'orchestra:writer', status, text: 'Ended.' } as unknown as AgentReportInput
  const goOn = ({ text }: AgentReportInput) => Promise.resolve({ text, review: 'off' as const })
  return (await answerReport($, e, going(goOn))).text ?? ''
}

test("what Claude Code moved to the background of an agent's commands ends with its report, and no other command", () =>
  watched(async (folder) => {
    folder.add('a1')
    folder.add('a2')
    folder.add('a9', { type: 'general-purpose' })
    await shell(folder, 'a1', 'hangs')
    await shell(folder, 'a1', 'ended')
    folder.tasks.delete('ended')
    await shell(folder, 'a1', 'on purpose', { result: { stdout: '', backgroundTaskId: 'on purpose' } })
    await shell(folder, 'a2', "the other agent's")
    await shell(folder, 'a9', "another plugin's")
    await shell(folder, undefined, "the coordinator's")
    const others = ['on purpose', "the other agent's", "another plugin's", "the coordinator's"]
    expect([...folder.tasks]).toEqual(['hangs', ...others])
    expect(await report(folder)).toContain(watchTexts.stopped(1))
    expect([...folder.tasks]).toEqual(others)
    // A report filed again in the round stops what came since.
    expect(await report(folder)).not.toContain('orchestra stopped')
    await shell(folder, 'a1', 'later')
    expect(await report(folder)).toContain(watchTexts.stopped(1))
    // The coordinator hears of the whole round, and of the next one what came in it.
    expect(await end(folder, 'completed')).toContain(watchTexts.stopped(2))
    await resume(folder, 'a1')
    expect(await report(folder)).not.toContain('orchestra stopped')
    expect(await end(folder, 'completed')).not.toContain('orchestra stopped')
    expect([...folder.tasks]).toEqual(others)
  }))

test('an agent that ends without a report leaves no such command either, and the coordinator reads it', async () => {
  for (const status of ['failed', 'stopped'] as const) {
    await watched(async (folder) => {
      folder.add('a1')
      await shell(folder, 'a1', 'hangs')
      expect([status, (await end(folder, status)).split('\n')[1]]).toEqual([status, watchTexts.stopped(1)])
      expect([...folder.tasks]).toEqual([])
    })
  }
})

test('a conversation that holds no work is left its commands', async () => {
  const folder = folderOf()
  folder.state.set('heldWork', null)
  const given = moved('plain')
  expect(await shell(folder, undefined, 'plain', given)).toBe(given)
  expect([...folder.tasks]).toEqual(['plain'])
  expect([...folder.files.keys()].filter((path) => path.startsWith(`${data}/shop/log`))).toEqual([])
})
