import type { CommandRunInput, SessionMeasureInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { answerCommand } from '../mod/events/command.ts'
import { commandStrings } from '../mod/text/commands.ts'
import { makeCaller, run } from './caller.ts'

/** What a script's typed command carries beside its name and words: checks/payloads/windows/command.run.page.json. */
const typed = (command: string, args = ''): CommandRunInput => ({
  command,
  args,
  origin: { kind: 'sdk' },
  presentation: { isFullscreen: false, columns: 80 },
})

/** Who provides a tool or an agent, in the form of checks/payloads/windows/tool.offer.list.mod-tool.json. */
const provider = { plugin: 'orchestra@inline', tier: 'user' } as const
const tool = { tool: 'mcp__orchestra__status', provider, for: 'list' } as const
const agent = { agent: 'orchestra:writer', description: 'Writes', source: 'plugin', provider }

/** checks/payloads/windows/session.measure.with-rate-limits.json */
const measured: SessionMeasureInput = {
  context: { tokens: 35465, window: 1_000_000, percent: 4 },
  rateLimits: [{ kind: 'seven_day', percentUsed: 50, resetsAt: '2030-01-01T00:00:00.000Z' }],
  cost: { usd: 0.007249300000000001 },
  changed: ['rateLimits'],
}

test('/orchestra:do without an operation lists them and ends with 0', async ($) => {
  const { text, exitCode } = await $.command.run(typed('orchestra:do', ' '))
  expect(text).toContain('- status: ')
  expect(exitCode).toBe(0)
})

test('/orchestra:do with an unknown operation says so without the typed word, and ends with 2', async ($) => {
  const answer = await $.command.run(typed('orchestra:do', 'no-such-operation name=value'))
  expect(answer).toEqual({ text: commandStrings.unknownOperation, exitCode: 2 })
})

test('/orchestra:status is the operation status, whose fields it takes', async ($) => {
  expect((await $.command.run(typed('orchestra:status', 'no-such-field=1'))).exitCode).toBe(2)
})

for (const [page, field] of [
  ['undo', 'landing'],
  ['remove', 'work'],
] as const) {
  test(`/orchestra:${page} is the operation ${page}, whose fields it takes`, async ($) => {
    const byPerson = (args: string) => ({ ...typed(`orchestra:${page}`, args), origin: { kind: 'composer' } as const })
    const { text, exitCode } = await $.command.run(byPerson('?'))
    expect([exitCode, text?.includes(`- ${field}: `)]).toEqual([0, true])
  })
}

test('a tool and an agent of another plugin are left as they are', async ($, on) => {
  on('tool.offer', () => ({ isOffered: true }))
  on('agent.offer', () => ({ isOffered: true }))
  const other = { plugin: 'orchestra-helper@inline', tier: 'user' } as const
  expect((await $.tool.offer({ ...tool, provider: other })).isOffered).toBe(true)
  expect((await $.agent.offer({ ...agent, provider: other })).isOffered).toBe(true)
})

/** No release sends a command without one: it stands for whatever breaks or runs out of its time past the dispatch. */
const noOrigin = undefined as unknown as CommandRunInput['origin']

// No test here gives the mod a disk, a clock or a process, so each of its handlers breaks at its first call.

test('a broken command ends with 1 and prints how its work is done by hand', async ($) => {
  const { text, exitCode } = await $.command.run(typed('orchestra:status'))
  expect(exitCode).toBe(1)
  expect(text).toContain('1. Read the state files that docs/state.md names')
})

test('a fault outside an operation ends a command with 1 too, and not as if it had run', async ($) => {
  const broken = (args: string) => $.command.run({ ...typed('orchestra:do', args), origin: noOrigin })
  const listing = await broken('')
  expect(listing.exitCode).toBe(1)
  expect(listing.text).toContain('could not answer this command')
  const { text, exitCode } = await broken('status')
  expect(exitCode).toBe(1)
  expect(text).toStartWith('"status" did not finish.')
  expect(text).toContain('1. Read the state files that docs/state.md names')
  // What was typed may be anything, so a word that is no operation is not said of a fault.
  expect((await broken('a-secret')).text).not.toContain('a-secret')
})

for (const [command, args, times] of [
  ['orchestra:do', '', 0],
  // A page that goes on to a model holds no word of the fault, so there it is shown.
  ['orchestra:start', '', 1],
] as const) {
  test(`a fault behind "${command} ${args}" is shown ${String(times)} times beside the answer`, async ($, on) => {
    const shown: string[] = []
    on('ui.log', (_$, e) => {
      if (e.to !== 'debug') shown.push(e.text)
      return { value: undefined }
    })
    on('command.run', () => ({ text: 'the page' }))
    const { text } = await $.command.run({ ...typed(command, args), origin: noOrigin })
    expect([text?.includes('Orchestra had a fault of its own'), shown.length]).toEqual([times === 0, times])
  })
}

test('a tool that bears the prefix and is none of the operations goes on', async ($, on) => {
  on('tool.call', () => ({ result: 'from a server of that name' }))
  const answer = await $.tool.call({ tool: 'mcp__orchestra__no-such-operation' })
  expect(answer.result).toBe('from a server of that name')
})

test('what a broken handler stands in front of goes on', async ($, on) => {
  on('state.get', () => ({ deny: 'broken' }))
  on('state.set', () => ({ deny: 'broken' }))
  on('tool.offer', () => ({ isOffered: true }))
  on('agent.offer', () => ({ isOffered: true }))
  on('command.run', () => ({ text: 'the page' }))
  on('session.start', () => ({ cwd: 'beneath' }))
  on('turn.start', () => ({ turnId: 'beneath' }))
  on('session.end', () => ({ sessionId: 'beneath' }))
  on('session.measure', () => ({ changed: ['cost'] }))
  expect((await $.tool.offer(tool)).isOffered).toBe(true)
  expect((await $.agent.offer(agent)).isOffered).toBe(true)
  expect((await $.command.run(typed('orchestra:start'))).text).toBe('the page')
  expect((await $.session.start({ cwd: '/shop', surface: null, isInteractive: false })).cwd).toBe('beneath')
  expect((await $.turn.start({ text: '', turnId: 't1' })).turnId).toBe('beneath')
  const ended = await $.session.end({ reason: 'other', sessionId: 's1', resume: { id: 's1' } })
  expect(ended.sessionId).toBe('beneath')
  expect((await $.session.measure(measured)).changed).toEqual(['cost'])
  expect((await $.tool.call({ tool: 'mcp__orchestra__status' })).deny).toContain('1. Read the state files')
})

test('a page of its own counts the place of a mistake in its own words', async () => {
  const { $ } = makeCaller()
  const typed = { command: 'orchestra:status', origin: { kind: 'composer' as const } }
  const presentation = { isFullscreen: false, columns: 80 }
  const answer = await answerCommand($, { ...typed, presentation, args: 'shop' }, run)
  expect(answer?.text).toContain('(character 1 after /orchestra:status: shop)')
})

test('words typed after /orchestra:stop that are no field end with saying to type it alone', async () => {
  const { $ } = makeCaller()
  const typed = { command: 'orchestra:stop', origin: { kind: 'composer' as const } }
  const presentation = { isFullscreen: false, columns: 80 }
  const answer = await answerCommand($, { ...typed, presentation, args: 'all agents now' }, run)
  expect(answer?.exitCode).toBe(2)
  expect(answer?.text).toContain('(character 1 after /orchestra:stop: all agents now)')
  expect(answer?.text).toEndWith(' Type /orchestra:stop alone to stop the agents.')
  // A page of a call that takes fields keeps its answer.
  const status = await answerCommand($, { ...typed, command: 'orchestra:status', presentation, args: 'shop' }, run)
  expect(status?.text).not.toContain('alone')
})
