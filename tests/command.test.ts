import type { CommandRunInput, EngineInterface, SessionMeasureInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { answerCommand } from '../mod/events/command.ts'
import { awayTexts } from '../mod/text/away.ts'
import { broken as breaks, data, faultsIn, makeCaller, me, recorded, run, worked } from './caller.ts'
import { loadLimit } from './engine.ts'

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

test('/orchestra:remove is the operation of this name, whose field it takes', { timeoutMs: loadLimit }, async ($) => {
  const { text, exitCode } = await $.command.run(typed('orchestra:remove', '?'))
  expect([exitCode, text?.includes('- work: ')]).toEqual([0, true])
})

test('a tool and an agent of another plugin are left as they are', { timeoutMs: loadLimit }, async ($, on) => {
  on('tool.offer', () => ({ isOffered: true }))
  on('agent.offer', () => ({ isOffered: true }))
  const other = { plugin: 'orchestra-helper@inline', tier: 'user' } as const
  expect((await $.tool.offer({ ...tool, provider: other })).isOffered).toBe(true)
  expect((await $.agent.offer({ ...agent, provider: other })).isOffered).toBe(true)
})

/** No release sends a command without one: it stands for whatever breaks or runs out of its time past the dispatch. */
const noOrigin = undefined as unknown as CommandRunInput['origin']

// No test here gives the mod a disk, a clock or a process, so each of its handlers breaks at its first call.

test('a broken command ends with 1 and prints how its work is done by hand', { timeoutMs: loadLimit }, async ($) => {
  const { text, exitCode } = await $.command.run(typed('orchestra:status'))
  expect(exitCode).toBe(1)
  expect(text).toStartWith('"status" did not finish.')
  expect(text).toContain('1. Read the state files that docs/state.md names')
})

test('a fault outside an operation ends a command with 1 too, and not as if it had run', { timeoutMs: loadLimit }, async ($) => {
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

test('a fault behind a page that goes on to a model, which holds no word of it, is shown beside the page', { timeoutMs: loadLimit }, async ($, on) => {
  const shown: string[] = []
  on('ui.log', (_$, e) => {
    if (e.to !== 'debug') shown.push(e.text)
    return { value: undefined }
  })
  on('command.run', () => ({ text: 'the page' }))
  const { text } = await $.command.run({ ...typed('orchestra:start'), origin: noOrigin })
  expect([text, shown]).toEqual(['the page', [expect.stringContaining('Orchestra had a fault of its own')]])
})

test('a tool that bears the prefix and is none of the operations goes on', { timeoutMs: loadLimit }, async ($, on) => {
  on('tool.call', () => ({ result: 'from a server of that name' }))
  const answer = await $.tool.call({ tool: 'mcp__orchestra__no-such-operation' })
  expect(answer.result).toBe('from a server of that name')
})

test('what a broken handler stands in front of goes on', { timeoutMs: loadLimit }, async ($, on) => {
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

test('words typed after /orchestra:stop that are no field end with saying to type it alone, and an answer that opens with a heading gets a line of its own', async () => {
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
  expect(status?.text).toMatch(/^\S/)
  // Of `status` one word stands for a field, and only where nothing else is typed.
  const short = 'This is the short version. For everything in detail, type `/orchestra:status full`.'
  const said = async (args: string) =>
    (await answerCommand(makeCaller(worked(me)).$, { ...typed, command: 'orchestra:status', presentation, args }, run))?.text
  expect((await said(''))?.endsWith(short)).toBe(true)
  expect(await said(' full ')).toStartWith('No question')
  expect(await said('full')).not.toContain('short version')
  expect(await said('full stop')).toContain('did not run')
  const { files } = worked(me, { end: recorded.createdAt })
  const ended = makeCaller({ files: { ...files, [`${data}/shop/request.md`]: '', [`${data}/shop/plan.json`]: '{"format":1,"sessions":[]}' } })
  Object.assign(ended.$, { agent: { list: () => Promise.resolve([]) } })
  const again = await answerCommand(ended.$, { ...typed, command: 'orchestra:do', presentation, args: 'end' }, run)
  expect(again?.text).toStartWith('\n\n## ')
})

test('a command the person types and the program answers ends being away first, and its answer says so', async () => {
  const path = `${data}/shop/work.json`
  const { files = {} } = worked(me)
  const away = { since: recorded.createdAt }
  const waiting = { at: recorded.createdAt, event: 'open', kind: 'question', text: 'Which day?', holder: 'person' }
  const type = async (command: string, args: string, kind: 'composer' | 'sdk', isShut = false) => {
    const engine = makeCaller({
      files: {
        ...files,
        [path]: JSON.stringify({ ...(JSON.parse(files[path] ?? '') as object), away }),
        [`${data}/shop/ledger/0001.jsonl`]: `${JSON.stringify({ id: 'L-1', ...waiting })}\n`,
      },
    })
    engine.state.set('heldWork', 'shop')
    if (isShut) engine.holdFile(path, 'EPERM', 1000)
    /** Whether the person still counted as away at each dialog. */
    const asked: boolean[] = []
    const isAway = (): boolean => 'away' in (JSON.parse(engine.files.get(path) ?? '{}') as object)
    const ask = () => (asked.push(isAway()), breaks())
    const $ = { ...engine.$, ui: { ...engine.$.ui, ask } } as unknown as EngineInterface
    const answer = await answerCommand($, { ...typed(command, args), origin: { kind } }, run)
    return { answer, asked, isAway: isAway(), faults: faultsIn(engine).length }
  }
  const back = awayTexts.back({ questions: 1, asksLater: true, prompts: [], morePrompts: 0, landed: [], isCut: false })
  const status = await type('orchestra:status', '', 'composer')
  expect([status.isAway, status.answer?.text.startsWith(`${back}\n\n`)]).toEqual([false, true])
  const removed = await type('orchestra:remove', '', 'composer')
  expect([removed.asked, removed.answer?.text.startsWith(`${back}\n\n`)]).toEqual([[false], true])

  // A script is nobody's return, `away` itself is asked as it is, and a page for a model leaves it to its prompt.
  for (const [command, args, kind] of [
    ['orchestra:status', '', 'sdk'],
    ['orchestra:do', 'away ?', 'composer'],
    ['orchestra:start', '', 'composer'],
  ] as const) {
    const { answer, isAway } = await type(command, args, kind)
    expect([command, isAway, answer?.text.includes('count as back') ?? false]).toEqual([command, true, false])
  }

  const shut = await type('orchestra:status', '', 'composer', true)
  expect([shut.isAway, shut.faults, shut.answer?.exitCode, shut.answer?.text.startsWith(back)]).toEqual([true, 1, 0, false])
})
