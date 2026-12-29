import type { CommandRunInput, SessionMeasureInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { answerCommand } from '../mod/events/command.ts'
import { awayTexts } from '../mod/text/away.ts'
import { commandStrings } from '../mod/text/commands.ts'
import { dueTexts, opening } from '../mod/text/due.ts'
import { at, data, faultsIn, makeCaller, me, run, worked } from './caller.ts'
import { loadLimit, standIn } from './engine.ts'

/** What a script's typed command carries beside its name and words, as recorded with Claude Code 2.1.352. */
const typed = (command: string, args = ''): CommandRunInput => ({
  command,
  args,
  origin: { kind: 'sdk' },
  presentation: { isFullscreen: false, columns: 80 },
})

/** Who provides a tool or an agent, as recorded with Claude Code 2.1.352. */
const provider = { plugin: 'orchestra@inline', tier: 'user' } as const
const tool = { tool: 'mcp__orchestra__status', provider, for: 'list' } as const
const agent = { agent: 'general-purpose', description: 'Writes', source: 'plugin', provider }

/** A measure of the session, as recorded with Claude Code 2.1.352. */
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

test('a broken command ends with 1 and says that Claude can do its work by hand', { timeoutMs: loadLimit }, async ($) => {
  const { text, exitCode } = await $.command.run(typed('orchestra:status'))
  expect(exitCode).toBe(1)
  expect(text).toStartWith('"status" did not finish.')
  expect(text).toContain(commandStrings.withoutOrchestra)
})

test('a fault outside an operation ends a command with 1 too, and not as if it had run', { timeoutMs: loadLimit }, async ($) => {
  const broken = (args: string) => $.command.run({ ...typed('orchestra:do', args), origin: noOrigin })
  const listing = await broken('')
  expect(listing.exitCode).toBe(1)
  expect(listing.text).toContain('could not answer this command')
  const { text, exitCode } = await broken('status')
  expect(exitCode).toBe(1)
  expect(text).toStartWith('"status" did not finish.')
  expect(text).toContain(commandStrings.withoutOrchestra)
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
  expect((await $.tool.call({ tool: 'mcp__orchestra__status' })).deny).toContain(commandStrings.withoutOrchestra)
})

test('words typed after /orchestra:stop that are no field end with saying how to type it', async () => {
  const { $ } = makeCaller()
  const typed = { command: 'orchestra:stop', origin: { kind: 'composer' as const } }
  const presentation = { isFullscreen: false, columns: 80 }
  const answer = await answerCommand($, { ...typed, presentation, args: 'all agents now' }, run)
  expect(answer?.exitCode).toBe(2)
  expect(answer?.text).toContain('(character 1 after /orchestra:stop: all agents now)')
  expect(answer?.text).toEndWith(
    ' Type /orchestra:stop alone to stop the agents, or /orchestra:stop finish to let them finish before you change the account.',
  )
  // A page of a call that takes fields keeps its answer.
  const status = await answerCommand($, { ...typed, command: 'orchestra:status', presentation, args: 'shop' }, run)
  expect(status?.text).not.toContain('alone')
  expect(status?.text).toMatch(/^\S/)
  // Of `status` one word stands for a field, and only where nothing else is typed.
  const short = 'All details: `/orchestra:status full`'
  const said = async (args: string) =>
    (await answerCommand(makeCaller(worked(me)).$, { ...typed, command: 'orchestra:status', presentation, args }, run))?.text
  expect((await said(''))?.endsWith(short)).toBe(true)
  const full = await said(' full ')
  expect([full?.includes('The work in this folder:'), full?.includes(short)]).toEqual([true, false])
  expect(await said('full stop')).toContain('did not run')
})

test('no command but `back` ends being away, and the answer to each other one the person types says so', async () => {
  const path = `${data}/shop/work.json`
  const { files = {} } = worked(me)
  const waiting = { at, event: 'open', kind: 'question', text: 'Which day?', holder: 'person' }
  const type = async (command: string, args: string, kind: 'composer' | 'sdk') => {
    const engine = makeCaller({
      files: {
        ...files,
        [path]: JSON.stringify({ ...(JSON.parse(files[path] ?? '') as object), away: { since: at } }),
        [`${data}/shop/ledger/0001.jsonl`]: `${JSON.stringify({ id: 'L-1', ...waiting })}\n`,
      },
    })
    engine.state.set('heldWork', 'shop')
    const submitted: string[] = []
    const $ = standIn(engine.$, {
      session: { append: () => Promise.resolve({}) },
      prompt: { submit: ({ text }: { readonly text: string }) => (submitted.push(text), Promise.resolve({ text })) },
    })
    const answer = await answerCommand($, { ...typed(command, args), origin: { kind } }, run)
    // Claude Code takes a prompt only once the command is answered.
    expect(submitted).toEqual([])
    await $.clock.sleep(1)
    const isAway = 'away' in (JSON.parse(engine.files.get(path) ?? '{}') as object)
    return { text: answer?.text ?? '', exitCode: answer?.exitCode, isAway, submitted, faults: faultsIn(engine) }
  }
  const still = awayTexts.stillAway(at)
  for (const [command, args, kind, says] of [
    ['orchestra:status', '', 'composer', true],
    ['orchestra:remove', '', 'composer', true],
    ['orchestra:do', 'config', 'composer', true],
    // A script is nobody's return, and a page for a model leaves it to its prompt.
    ['orchestra:status', '', 'sdk', false],
    ['orchestra:start', '', 'composer', false],
    ['orchestra:back', '', 'sdk', false],
  ] as const) {
    const { text, isAway, submitted, faults } = await type(command, args, kind)
    expect([command, kind, isAway, text.endsWith(`\n\n${still}`), submitted, faults]).toEqual([command, kind, true, says, [], []])
  }

  // No turn of Claude's follows either of the two, so what is due goes in behind the answer.
  const back = await type('orchestra:back', '', 'composer')
  expect([back.isAway, back.text.startsWith('You count as back'), back.submitted]).toEqual([false, true, [`${opening} ${dueTexts.opening} ${dueTexts.unasked(1)}`]])
  const again = await type('orchestra:away', '', 'composer')
  expect([again.isAway, again.text.startsWith('You count as away now.'), again.submitted]).toEqual([true, true, [`${opening} ${dueTexts.opening} ${dueTexts.alone}`]])
  // Words behind one of them are read by nobody, so it says that nothing happened.
  const words = await type('orchestra:back', 'and make the title shorter', 'composer')
  expect([words.exitCode, words.isAway, words.submitted]).toEqual([2, true, []])
  expect(words.text).toEndWith(awayTexts.howToType('back'))
})
