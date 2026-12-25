// What an agent leaves running: what `status` says of one that waits for it, and the end of a command of its own that
// Claude Code moved to the background.
import type { AgentReportInput, AgentSpawnInput, EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { StartSteps } from '../mod/core/types.ts'
import { answerSpawn } from '../mod/events/dispatch.ts'
import { answerReport } from '../mod/events/end.ts'
import { answerShellCall } from '../mod/events/shell.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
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
