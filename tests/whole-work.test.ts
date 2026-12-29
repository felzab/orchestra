// A whole work, from `open` over whoever checks it to `end`, through the handlers that Claude Code calls.
import type { AgentReportResult, AgentSpawnInput, AgentSpawnResult, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { fewestInPart, mostLines } from '../mod/core/check.ts'
import type { Work } from '../mod/core/records.ts'
import type { DispatchHold, JsonObject } from '../mod/core/types.ts'
import { answerAgentCall, answerSpawn } from '../mod/events/dispatch.ts'
import { answerReport } from '../mod/events/end.ts'
import { answerMessage } from '../mod/events/messages.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { dispatchRefusals, dispatchTexts, holdTexts } from '../mod/text/dispatch.ts'
import { endTexts as closeTexts } from '../mod/text/end.ts'
import { endWaitingTexts } from '../mod/text/end-waiting.ts'
import { gateTexts } from '../mod/text/gate.ts'
import { endTexts } from '../mod/text/report.ts'
import { moment } from '../mod/text/holder.ts'
import { ruleTexts } from '../mod/text/rule.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { sessionCutTexts } from '../mod/text/session-cut.ts'
import { freshCheckTexts } from '../mod/text/fresh-check.ts'
import { storeTexts } from '../mod/text/store.ts'
import { checkOrderTexts, checkTexts as texts, howMadeLine, wishTexts } from '../mod/text/check.ts'
import { messageTexts } from '../mod/text/messages.ts'
import { workTexts } from '../mod/text/work.ts'
import { at, callOf, data, inProject, makeCaller, me, run } from './caller.ts'
import { loadLimit, standIn } from './engine.ts'

const shop = `${data}/shop`
const wish = { work: 'shop', kind: 'build', request: ['A till that adds up tea.'] }
const lines = (count: number): string => Array.from({ length: count }, (_, index) => `line ${String(index)}\n`).join('')

const plugins = '/home/ada/.claude/plugins'
/** What decides whether new versions come by themselves: `autoUpdate` in the settings, and in Claude Code's list where one stands. */
interface Updates {
  readonly inSettings?: boolean
  readonly inList?: boolean
}

/**
 * A folder in which nothing is open yet, and where each command of the project's ends with 0. `mode` is Claude Code's
 * permission mode, and `push` gets each message to the person's phone.
 */
function folderOf(mode = 'default', answers: readonly string[] = [], updates: Updates = { inSettings: true }, push: (message: string) => void = () => undefined) {
  const plugin = `${plugins}/cache/orchestra/orchestra/1.0.0`
  const pages = Object.fromEntries(['guide/asking', 'guide/look'].map((page) => [`${plugin}/${page}.md`, `# ${page}\n`]))
  const list: Record<string, string> = updates.inList === undefined ? {} : { [`${plugins}/known_marketplaces.json`]: JSON.stringify({ orchestra: { autoUpdate: updates.inList } }) }
  const settings = updates.inSettings === undefined ? undefined : { orchestra: { autoUpdate: updates.inSettings } }
  const engine = inProject(makeCaller({ answers, env: { HOME: '/home/ada', PATH: '/usr/bin' }, files: { [`${plugin}/.claude-plugin/plugin.json`]: '{"version":"1.0.0"}', '/shop/a.txt': 'old\n', ...pages, ...list } }))
  engine.state.set('mode', mode)
  const here = { conversation: me }
  const listed: { id: string; name: string; status: string; tokenCount?: number; lastRequest?: { at: number } }[] = []
  const spawn = () => {
    const parts = [{ done: true, value: { code: 0, signal: null } }]
    return { next: () => Promise.resolve(parts.shift()), return: () => Promise.resolve({ done: true }) }
  }
  const $ = standIn(engine.$, {
    process: { spawn },
    plugin: { name: 'orchestra', root: plugin },
    settings: { read: ({ key }: { key: string }) => Promise.resolve(key === 'extraKnownMarketplaces' ? settings : undefined) },
    agent: { list: () => Promise.resolve(listed) },
    tool: { call: ({ message }: { message: string }) => (push(message), Promise.resolve({ result: { pushSent: true } })) },
    session: { id: () => Promise.resolve(here.conversation), usage: () => Promise.resolve({ rateLimits: [] }) },
  })
  const git = (...args: readonly string[]): string => engine.made.run('/shop', args).stdout.trim()
  const call = async (operation: string, input: JsonObject = {}) => answerCall($, makeRegistry($), callOf(operation, 'coordinator', input), run)
  const typed = (operation: string, input: JsonObject = {}) => answerCall($, makeRegistry($), callOf(operation, 'person', input), run)
  const change = (path: string, text: string): string => {
    engine.files.set(`/shop/${path}`, text)
    git('add', path)
    git('commit', '-m', 'more')
    return git('rev-parse', 'HEAD')
  }
  /** The start of an agent beneath a call, or of one that a message wakes. */
  const start = async (name: string, more: object = {}): Promise<void> => {
    const e = { tool_use_id: 'u1', prompt: 'Go on.', subagentType: 'general-purpose', provider: { plugin: 'orchestra', tier: 'user' }, name, ...more } as unknown as AgentSpawnInput
    const goOn = (): Promise<AgentSpawnResult> => Promise.resolve({ model: 'opus', agentId: `a-${name}` })
    await answerSpawn($, e, { ...run, goOn }, [])
  }
  /** Ends a round of an agent with this text, or by an error, and gives what reaches the coordinator. */
  const answer = async (name: string, text: string, status: 'completed' | 'failed' = 'completed'): Promise<string> => {
    const e = { agentId: `a-${name}`, subagentType: 'general-purpose', status, provider: { plugin: 'orchestra', tier: 'user' }, text } as const
    const goOn = (input: { text: string }): Promise<AgentReportResult> => Promise.resolve({ text: input.text, review: 'off' })
    return (await answerReport($, e, { ...run, goOn })).text ?? ''
  }
  /** Lets a minute or more go by, for orchestra and for Git. */
  const wait = async (minutes = 1): Promise<void> => {
    await engine.$.clock.sleep(minutes * 60_000)
    engine.made.clock.now += minutes * 60_000
  }
  /** What a typed `status` opens with, what Claude reads of it, and what a start that goes on with the work says. */
  const stand = async (): Promise<readonly string[]> => {
    const said = [await typed('status'), await call('status'), await call('begin', { work: 'shop' })]
    return said.map(({ text }) => text)
  }
  return {
    ...{ files: engine.files, holdFile: engine.holdFile, call, typed, change, git, listed, stand, answer, wait },
    /** Has the person type `/orchestra:start` in another conversation, once nobody counts as at work in the last one. */
    async moveOn(conversation: string): Promise<void> {
      await wait(6)
      here.conversation = conversation
      engine.state.clear()
      engine.state.set('mode', mode)
      engine.state.set('typedStart', { page: 'start', turnId: 'one' })
      listed.splice(0)
    },
    /**
     * Sends the call that orchestra gave out, with these lines behind its prompt, and gives its answer and the order. An
     * agent in the foreground has given its `answer` before the call has its result.
     */
    async send(given: string, own: string, more: { readonly holds?: readonly DispatchHold[]; readonly prompt?: string; readonly answer?: string } = {}) {
      const made = JSON.parse(/\{[\s\S]*\}/.exec(given)?.[0] ?? '{}') as Record<string, string>
      const passed: ToolCallInput[] = []
      const e = { tool: 'Agent', tool_use_id: 'u1', ...made, prompt: more.prompt ?? `${made.prompt ?? ''}\n${own}` } as unknown as ToolCallInput
      const { name = '' } = made
      const goOn = async (input: ToolCallInput): Promise<ToolCallResult> => {
        passed.push(input)
        await start(name, { subagentType: made.subagent_type })
        if (more.answer !== undefined) await answer(name, more.answer)
        return { result: 'started' }
      }
      const result = await answerAgentCall($, e, { ...run, goOn }, more.holds ?? [])
      listed.push({ id: `a-${name}`, name, status: 'completed' })
      return {
        ...{ deny: result.deny ?? null, passed: passed[0] === e, context: JSON.stringify(result), went: passed[0] as unknown as Record<string, unknown> },
        order: engine.files.get(`${shop}/briefs/${name}.md`) ?? '',
      }
    },
    /** Has somebody read how the work is made, as the check of a large one waits for. `given` holds the call that orchestra gave. */
    async read(given: string, name = 'CHECK-9'): Promise<void> {
      await this.send(given.replaceAll('CHECK', name), howMadeLine)
      await answer(name, 'Nothing is worth a change.')
    },
    /** Has Claude Code list an agent with a conversation of this size and its last request so long ago. */
    async rest(name: string, tokenCount = 100_001, minutesAgo = 5.1): Promise<void> {
      const at = (await engine.$.clock.now()) - minutesAgo * 60_000
      for (const one of listed) if (one.name === name) Object.assign(one, { tokenCount, lastRequest: { at } })
    },
    /** Sends an agent that has ended a message, which begins a round of its own, or gives what it is held back with. */
    async wake(name: string, message: string): Promise<string | null> {
      const e = { tool: 'SendMessage', tool_use_id: 'u2', to: name, message } as unknown as ToolCallInput
      const { deny } = await answerMessage($, e, { ...run, goOn: () => Promise.resolve({ result: { success: true } }) })
      if (deny !== undefined) return deny
      await start(name, { resume: { agentId: `a-${name}` } })
      return null
    },
    work: () => JSON.parse(engine.files.get(`${shop}/work.json`) ?? '') as Work,
  }
}
type Folder = ReturnType<typeof folderOf>

/** Opens the work, builds it in one commit and has it checked once, with this answer. */
async function checked(folder: Folder, answer: string, input: JsonObject = { way: 'simple' }): Promise<string> {
  const { text } = await folder.call('open', { ...wish, ...input })
  const built = folder.change('till.ts', lines(3))
  await folder.send(text, '')
  await folder.answer('CHECK', answer)
  return built
}

test('a work is built, checked once by a fresh agent, looked at again and ended with what nobody checked', async () => {
  for (const mode of ['default', 'auto']) {
    const folder = folderOf(mode)
    const { text: opened, exitCode } = await folder.call('open', { ...wish, way: 'simple' })
    expect([exitCode, opened.includes('Once all is built and committed, make this call')]).toEqual([0, true])
    const began = folder.git('rev-parse', 'HEAD')
    await folder.call('rule', { question: 'With tax?', words: 'Yes.', reach: 'work' })
    const built = folder.change('till.ts', lines(3))
    const early = await folder.call('end')
    expect([early.exitCode, early.text]).toEqual([1, expect.stringContaining('Nobody who did not build it has checked it yet.')])

    // The call that `end` gives is the same one.
    const sent = await folder.send(early.text, '')
    // In auto mode a call goes on as it came, or Claude Code refuses it.
    expect([mode, sent.deny, sent.passed]).toEqual([mode, null, mode === 'auto'])
    // It goes out as Claude Code's own agent, whose prompt is the order itself.
    expect([sent.went.subagent_type, sent.went.isolation]).toEqual(['general-purpose', 'worktree'])
    if (mode !== 'auto') expect(sent.went.prompt).toBe(sent.order)
    // The person's words and answers stand whole in it, and nothing says how to check.
    const parts = [
      checkOrderTexts.opening(checkOrderTexts.commit(built, began), null),
      `---\n${(folder.files.get(`${shop}/request.md`) ?? '').trim()}\n---`,
      '---\nAsked: With tax?\nAnswer: Yes.\n---',
      `${checkOrderTexts.all}\n\n${checkOrderTexts.answer(null)}\n`,
    ]
    for (const part of ['A till that adds up tea.', ...parts]) expect(sent.order).toContain(part)
    // A call without its name would start somebody of whom nobody knows.
    expect((await folder.send(early.text.replace('"name": "CHECK",', ''), '')).deny).toContain(dispatchRefusals.noCheck)
    const said = 'A sum of three cups is 2 cents short.'
    expect(await folder.answer('CHECK', said)).toBe(endTexts.answered('CHECK', said, `${shop}/reports/CHECK.1.md`))

    const mended = folder.change('till.ts', lines(56))
    expect(await folder.call('end')).toEqual({ exitCode: 1, text: expect.stringContaining(texts.lookAgain('CHECK', 53, mended)) })
    await folder.wake('CHECK', `The sums are mended at ${mended}.`)
    await folder.answer('CHECK', 'It adds up.')
    folder.change('till.ts', lines(57))
    const ended = await folder.call('end')
    expect([ended.exitCode, folder.work().end?.how]).toEqual([0, 'done'])
    expect(ended.text).toEndWith(
      [
        texts.ended('shop', 0),
        texts.checked(1, built, mended, { count: 1, isAgain: true }),
        texts.since(1, ['till.ts']),
        texts.notReached([`${shop}/reports/CHECK.1.md`, `${shop}/reports/CHECK.2.md`]),
      ].join(' '),
    )
  }
})

test('no decision hangs on a sentence of an order: orders in other words end a work alike', async () => {
  const decide = async (isReworded: boolean): Promise<readonly string[]> => {
    const folder = folderOf()
    /** Sends one out, whose order then says all of it in other words, and has it answer. */
    const look = async (given: string, own: string): Promise<void> => {
      const { order } = await folder.send(given, own)
      const [path = ''] = [...folder.files].findLast(([file, text]) => file.startsWith(`${shop}/briefs/`) && text === order) ?? []
      if (isReworded) folder.files.set(path, 'Kindly go over this.\n')
      await folder.wait()
      await folder.answer(path.slice(path.lastIndexOf('/') + 1, -'.md'.length), 'A sum is 2 cents short.')
      await folder.wait()
    }
    const { text } = await folder.call('open', { ...wish, way: 'thorough' })
    folder.change('till.ts', lines(3))
    folder.files.set('/shop/loose.ts', 'new\n')
    const said: string[] = []
    const end = async (input: JsonObject = {}): Promise<string> => {
      const ended = (await folder.call('end', input)).text
      said.push(ended)
      return ended
    }
    await look(text, 'A part of it stands in loose.ts.')
    await end()
    await look(text.replaceAll('CHECK', 'CHECK-2'), 'Make this happen: a wrong sum.')
    folder.change('till.ts', lines(3000))
    // The call of somebody fresh for what was built since, and what that one brings sends out nobody.
    await look(await end(), '')
    folder.change('till.ts', lines(3400))
    await end()
    // Whoever comes in its place knows the harm and where that one was to look.
    await folder.rest('CHECK-2')
    await look((await folder.wake('CHECK-2', `Mended at ${folder.git('rev-parse', 'HEAD')}.`)) ?? '', '')
    await end({ endsWork: 'Good enough.' })
    return said
  }
  const [first, ...rest] = await decide(false)
  expect([first, rest.length]).toEqual([texts.oneMore('CHECK-2'), 3])
  expect(await decide(true)).toEqual([first, ...rest])
})

test('the order of a check holds each answer that counts once, with its note, in the order they were given', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  await folder.call('rule', { question: 'With tax?', words: 'Yes.', reach: 'question' })
  await folder.call('rule', { question: 'Which cups?', words: 'Small ones.', reach: 'question' })
  // One of a page that they answered anew and wrote something beside, as the program records it.
  const path = `${shop}/rulings.jsonl`
  const [, cups = ''] = (folder.files.get(path) ?? '').split('\n')
  const anew = { ...(JSON.parse(cups) as JsonObject), number: 3, answer: 'change', note: 'Large ones, and a lid.', replaces: 2 }
  folder.files.set(path, `${folder.files.get(path) ?? ''}${JSON.stringify(anew)}\n`)
  await folder.call('rule', { number: 1, reach: 'work' })
  folder.change('till.ts', lines(3))
  const { order } = await folder.send(text, '')
  expect(order).toContain('\n\n---\nAsked: With tax?\nAnswer: Yes.\n\nAsked: Which cups?\nAnswer: change\nTheir note: Large ones, and a lid.\n---\n\n')
  expect(folder.files.get(path)?.trim().split('\n')).toHaveLength(4)
})

test('an answer that was taken back stands beside its own question, and what it had closed is named', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  await folder.call('settle', { open: [{ kind: 'question', text: 'Round or square?', holder: 'person', options: ['Round', 'Square'], recommended: 'Round' }] })
  await folder.call('rule', { question: 'Round or square?', words: 'Round.', reach: 'question' })
  await folder.call('settle', { close: [{ id: 'L-1', how: 'ruled', evidence: 'ruling 1' }] })
  await folder.call('rule', { question: 'With tax?', words: 'Yes.', reach: 'question' })
  const back = await folder.call('rule', { words: 'No, not that after all.', withdraw: 1 })
  expect(back.text).toContain(ruleTexts.closedBy([{ id: 'L-1', text: 'Round or square?' }]))
  expect((await folder.call('rule', { words: 'Without, then.', withdraw: 2 })).text).not.toContain('had closed')
  folder.change('till.ts', lines(3))
  const { order } = await folder.send(text, '')
  expect(order).toContain('\n\n---\nAsked: Round or square?\nAnswer: No, not that after all.\n\nAsked: With tax?\nAnswer: Without, then.\n---\n\n')
})

test('in a folder that had no Git the work counts where it stands, also on a branch that Claude made', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  // What `open` records where it set Git up itself.
  const sessions = folder.work().sessions.map((session) => ({ ...session, branch: 'main', base: null, isBranchOurs: false }))
  folder.files.set(`${shop}/work.json`, JSON.stringify({ ...folder.work(), sessions }))
  folder.git('switch', '-c', 'sheet')
  const built = folder.change('till.ts', lines(3))
  const { order } = await folder.send(text, '')
  expect(order).toContain(checkOrderTexts.commit(built, folder.git('rev-parse', 'main')))
  await folder.answer('CHECK', 'A sum of three cups is 2 cents short.')
  const corrected = folder.change('till.ts', lines(56))
  await folder.wake('CHECK', `The sums are right at ${corrected}.`)
  await folder.answer('CHECK', 'It adds up.')
  const ended = await folder.call('end')
  expect([ended.exitCode, ended.text.includes(texts.nothingSince), ended.text.includes('which nobody has looked at')]).toEqual([0, true, false])
})

test('a branch that Claude named as the project does is checked where it stands, and a check of nothing does not go out', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  const began = folder.git('rev-parse', 'HEAD')
  folder.git('switch', '-c', 'feat/till')
  const built = folder.change('till.ts', lines(400))
  const sent = await folder.send(text, '')
  expect([sent.order.includes(checkOrderTexts.commit(built, began)), sent.deny]).toEqual([true, null])
  await folder.answer('CHECK', 'It adds up.')
  const more = folder.change('more.ts', lines(400))
  const due = { exitCode: 1, text: expect.stringContaining(texts.lookAgain('CHECK', 400, more)) }
  expect(await folder.call('end')).toEqual(due)
  folder.git('switch', 'main')
  expect(await folder.call('end')).toEqual(due)

  // Nothing is committed, and only what stands behind the prompt says what to look at.
  for (const [own, isSaid] of [['', true], ['The draft is in the mail program under "Spring sale".', false]] as const) {
    const empty = folderOf()
    const opened = await empty.call('open', { ...wish, way: 'simple' })
    const early = await empty.send(opened.text, own, { answer: 'Nothing is here.' })
    expect([own, early.deny, empty.files.has(`${shop}/agents/CHECK.json`)]).toEqual([own, isSaid ? expect.stringContaining(texts.nothingToCheck) : null, !isSaid])
    if (!isSaid) {
      expect(early.order).toContain(checkOrderTexts.opening(checkOrderTexts.noCommit('/shop', true), null))
      // What is committed only then is looked at all the same, and a file that the order does not name is named at the end.
      const late = empty.change('till.ts', lines(400))
      expect((await empty.call('end')).text).toContain(texts.lookAgain('CHECK', 400, late))
      empty.files.set('/shop/loose.ts', 'new\n')
      expect((await empty.call('end', { endsWork: 'Good enough.' })).text).toContain(texts.inNoCommit(['loose.ts']))
      continue
    }
    // The same call goes out once there is something, as the first check.
    empty.change('till.ts', lines(400))
    const later = await empty.send(opened.text, own)
    expect([own, later.deny, later.order.includes(checkOrderTexts.all), later.order.includes('It was checked before')]).toEqual([own, null, true, false])
  }
})

test('a session taken up anew on a branch that goes on with its own keeps that one to the end, and on any other it moves back', async () => {
  const begin = async (meet: (folder: Folder) => void, input: JsonObject = {}) => {
    const folder = folderOf()
    // Before the session, so that its commit is older.
    folder.git('switch', '-c', 'develop')
    folder.change('older.ts', lines(2))
    folder.git('switch', 'main')
    await folder.wait()
    const { text } = await folder.call('open', { ...wish, way: 'simple' })
    meet(folder)
    await folder.moveOn('c-later')
    const began = await folder.call('begin', input)
    expect(began.exitCode).toBe(0)
    return { folder, text, began: began.text, on: folder.git('branch', '--show-current'), noted: folder.work().sessions[0]?.branch }
  }
  const goOn = (folder: Folder): void => {
    folder.change('till.ts', lines(3))
    folder.git('switch', '-c', 'feat/till')
    folder.change('more.ts', lines(3))
  }
  const { folder, text, ...taken } = await begin(goOn)
  expect([taken.on, taken.noted, taken.began.includes(workTexts.branchTaken('feat/till', 'shop-1', false))]).toEqual(['feat/till', 'feat/till', true])
  const branches = (one: Folder): readonly string[] => one.git('for-each-ref', '--format=%(refname)', 'refs/heads').split('\n')
  // It holds the first of the work, and is the way back to it.
  expect(branches(folder)).toContain('refs/heads/shop-1')
  const { order } = await folder.send(text, '')
  expect(order).toContain(`The work to check stands at the commit ${folder.git('rev-parse', 'feat/till')}`)
  await folder.answer('CHECK', 'It adds up.')
  expect((await folder.call('end')).exitCode).toBe(0)
  folder.git('switch', 'main')
  folder.git('merge', '--ff-only', 'feat/till')
  // It may be the person's, so orchestra leaves it.
  expect((await folder.call('end')).text).not.toContain('deleted')
  expect(branches(folder)).toContain('refs/heads/feat/till')

  const renamed = await begin((one) => { one.git('switch', '-c', 'feat/till'); one.git('branch', '-D', 'shop-1'); one.change('till.ts', lines(3)) })
  expect([renamed.on, renamed.noted]).toEqual(['feat/till', 'feat/till'])
  const early = await begin((one) => { one.git('switch', '-c', 'feat/till'); one.change('till.ts', lines(3)) })
  expect([early.began.includes(workTexts.branchTaken('feat/till', 'shop-1', true)), branches(early.folder).includes('refs/heads/shop-1')]).toEqual([true, false])

  const others: readonly (readonly [string, (folder: Folder) => void, JsonObject?])[] = [
    ['the main version that holds it', (one) => { one.change('till.ts', lines(3)); one.git('switch', 'main'); one.git('merge', '--ff-only', 'shop-1') }],
    ['no branch', (one) => { one.change('till.ts', lines(3)); one.git('switch', '--detach', 'shop-1') }],
    ['a branch from before the session', (one) => one.git('switch', 'develop')],
    ['one without a commit since', (one) => one.git('switch', '-c', 'feat/till')],
    ['one that does not hold it', (one) => { one.change('till.ts', lines(3)); one.git('switch', '-c', 'feat/till', 'main'); one.change('more.ts', lines(3)) }],
    ['the branch of another session', (one) => {
      goOn(one)
      const sessions = one.work().sessions.map((session) => ({ ...session, name: 'other-1', branch: 'feat/till' }))
      one.files.set(`${data}/other/work.json`, JSON.stringify({ ...one.work(), name: 'other', sessions }))
    }, { work: 'shop' }],
  ]
  for (const [name, meet, input] of others) {
    const { on, noted } = await begin(meet, input)
    expect([name, on, noted]).toEqual([name, 'shop-1', 'shop-1'])
  }
})

test("the project's own check runs on the branch that Claude named in the same conversation, whether end or gate comes first", async () => {
  for (const gate of ['make till', [{ command: 'make till', paths: ['**'] }]]) {
    for (const isEndFirst of [true, false]) {
      const folder = folderOf('default', ['Run it'])
      folder.change('.claude/orchestra/config.json', JSON.stringify({ gate }))
      const { text } = await folder.call('open', { ...wish, way: 'simple' })
      folder.git('switch', '-c', 'feat/till')
      folder.change('till.ts', lines(40))
      await folder.send(text, '')
      await folder.answer('CHECK', 'It adds up.')
      const what = [gate, isEndFirst]
      if (isEndFirst) expect([what, await folder.call('end')]).toEqual([what, { exitCode: 1, text: expect.stringContaining(gateTexts.due(['make till'])) }])
      const ran = await folder.call('gate')
      expect([what, ran.exitCode, ran.text.includes(gateTexts.ranOn(folder.git('rev-parse', 'feat/till')))]).toEqual([what, 0, true])
      expect([what, (await folder.call('end')).exitCode, folder.work().sessions[0]?.branch]).toEqual([what, 0, 'feat/till'])
    }
  }
})

test('a check the person said no to keeps no work open, and the closing message names it', async () => {
  for (const gate of ['make till', [{ command: 'make till', paths: ['**'] }]]) {
    const folder = folderOf('default', ['Do not run it'])
    folder.change('.claude/orchestra/config.json', JSON.stringify({ gate }))
    await checked(folder, 'It adds up.')
    expect((await folder.call('end')).text).toContain(gateTexts.due(['make till']))
    expect((await folder.call('gate')).exitCode).toBe(1)
    const { exitCode, text } = await folder.call('end')
    expect([gate, exitCode, text.includes(gateTexts.saidNo(['make till']))]).toEqual([gate, 0, true])
  }
})

test('the same agent looks again after a longer repair or one that Git counts no lines of, and after nothing else', async () => {
  const cases: readonly (readonly [string, (folder: Folder) => string | null, ((tip: string) => string) | null])[] = [
    ['nothing', () => null, null],
    ['a short repair', (folder) => folder.change('till.ts', lines(53)), null],
    ['a longer one', (folder) => folder.change('till.ts', lines(54)), (tip) => texts.lookAgain('CHECK', 51, tip)],
    ['a lock file written anew', (folder) => folder.change('web/pnpm-lock.yaml', lines(2600)), null],
    ['a workbook', (folder) => folder.change('sums.xlsx', 'PK\0\0'), (tip) => texts.lookAgain('CHECK', null, tip)],
  ]
  for (const [name, repair, why] of cases) {
    const folder = folderOf()
    await checked(folder, 'A sum is 2 cents short.')
    const tip = repair(folder)
    const { exitCode, text } = await folder.call('end')
    expect([name, exitCode]).toEqual([name, why === null ? 0 : 1])
    if (why !== null) expect([name, text]).toEqual([name, expect.stringContaining(why(tip ?? ''))])
  }
})

test('once a repair was looked at, no further look at the first build is asked for', async () => {
  const large = folderOf()
  await checked(large, 'A sum is 2 cents short.')
  await large.wait()
  await large.wake('CHECK', `Mended at ${large.change('till.ts', lines(90))}.`)
  await large.answer('CHECK', 'It adds up.')
  expect(await large.call('end', {})).toMatchObject({ exitCode: 0 })
})

for (const [count, isLarge] of [[904, true], [94, false], [4, false]] as const) {
  test(`a wish of ${String(count)} lines that came after a look gets one look of its own, and what it brings gets none`, async () => {
    const folder = folderOf()
    await checked(folder, 'A sum is 2 cents short.')
    await folder.wait()
    const mended = folder.change('till.ts', lines(3).toUpperCase())
    await folder.wake('CHECK', `Mended at ${mended}.`)
    await folder.answer('CHECK', 'It adds up.')
    await folder.wait()
    await folder.call('open', { work: 'shop', request: ['And coffee.'] })
    const built = folder.change('more.ts', lines(count))
    const early = await folder.call('end')
    expect([count, early.exitCode]).toEqual([count, 1])
    if (isLarge) {
      expect(early.text).toContain('Nobody who did not build it has checked the last wish yet, which changed more than about 300 lines.')
      await folder.send(early.text, '')
      await folder.answer('CHECK-2', 'Coffee is dear.')
    } else {
      expect(early.text).toContain(`send \`CHECK\`, who knows the work, this one message:\n\n${wishTexts.message(null, mended, built)}`)
      await folder.wake('CHECK', wishTexts.message('And coffee.', mended, built))
      await folder.answer('CHECK', 'Coffee is dear.')
    }
    folder.change('more.ts', lines(count + 60))
    const ended = await folder.call('end')
    expect([count, ended.exitCode, ended.text]).toEqual([count, 0, expect.stringContaining(texts.since(60, ['more.ts']))])
  })
}

test('a wish that came while somebody was looking is asked about, and one that changed nothing or needs no look is not', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  folder.change('till.ts', lines(3))
  await folder.send(text, '')
  await folder.wait()
  await folder.call('open', { work: 'shop', request: ['And coffee.'] })
  await folder.answer('CHECK', 'It adds up.')
  folder.change('more.ts', lines(3))
  expect((await folder.call('end')).text).toContain('Nobody has checked the wish yet.')

  const words: readonly JsonObject[] = [{}, { unchecked: true }]
  for (const more of words) {
    const other = folderOf()
    await checked(other, 'It adds up.')
    await other.wait()
    await other.call('open', { work: 'shop', request: ['Leave the cocoa out.'], ...more })
    if ('unchecked' in more) other.change('more.ts', lines(3))
    expect((await other.call('end')).exitCode).toBe(0)
  }
})

test('the repair goes to whoever checked all of it, though the one with a single harm answered first', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'thorough' })
  folder.change('till.ts', lines(3))
  await folder.send(text, '')
  await folder.send(text.replaceAll('CHECK', 'CHECK-2'), 'Make this happen: a wrong sum.')
  await folder.answer('CHECK-2', 'It adds up.')
  await folder.wait()
  await folder.answer('CHECK', 'A sum is 2 cents short.')
  const mended = folder.change('till.ts', lines(60))
  expect((await folder.call('end')).text).toContain(texts.lookAgain('CHECK', 57, mended))

  // One harm is no look at a wish.
  await folder.wait()
  await folder.call('open', { work: 'shop', request: ['And coffee.'] })
  await folder.wake('CHECK-2', `Try the harm again at ${mended}.`)
  await folder.answer('CHECK-2', 'It adds up.')
  expect((await folder.call('end')).text).toContain('send `CHECK`, who knows the work')
})

test('whoever has one harm alone has looked at no repair and checked nothing whole', async () => {
  // Each opens at `thorough` and sends out both, unless only the first goes out for now.
  const begin = async (isBoth: boolean) => {
    const folder = folderOf()
    const { text } = await folder.call('open', { ...wish, way: 'thorough' })
    folder.change('till.ts', lines(3))
    await folder.send(text, '')
    const second = () => folder.send(text.replaceAll('CHECK', 'CHECK-2'), 'Make this happen: a wrong sum.')
    if (isBoth) await second()
    return { folder, second }
  }
  const late = await begin(false)
  await late.folder.answer('CHECK', 'A sum is 2 cents short.')
  const mended = late.folder.change('till.ts', lines(900))
  await late.folder.wait()
  await late.second()
  await late.folder.answer('CHECK-2', 'It adds up.')
  expect(await late.folder.call('end')).toEqual({ exitCode: 1, text: expect.stringContaining(texts.lookAgain('CHECK', 897, mended)) })
  await late.folder.wake('CHECK', `Mended at ${mended}.`)
  await late.folder.answer('CHECK', 'It adds up.')
  expect(await late.folder.call('end')).toEqual({ exitCode: 0, text: expect.stringContaining(texts.nothingSince) })

  // The one with the harm answers last, of what stood before the repair that the other one has looked at.
  const slow = await begin(true)
  await slow.folder.answer('CHECK', 'A sum is 2 cents short.')
  const first = slow.folder.git('rev-parse', 'HEAD')
  const repaired = slow.folder.change('till.ts', lines(200))
  await slow.folder.wake('CHECK', `Mended at ${repaired}.`)
  await slow.folder.answer('CHECK', 'It adds up.')
  await slow.folder.wait()
  await slow.folder.answer('CHECK-2', 'It adds up.')
  const oneAgain = `2 fresh agents checked it, first at ${first}, and 1 of them looked again at ${repaired}. ${texts.nothingSince}`
  expect(await slow.folder.call('end')).toEqual({ exitCode: 0, text: expect.stringContaining(oneAgain) })
  expect((await slow.folder.typed('end')).text).toContain(`2 fresh agents checked it, and 1 of them looked again. ${texts.nothingSince}`)

  // Both looked at the repair.
  const all = await begin(true)
  for (const name of ['CHECK', 'CHECK-2']) await all.folder.answer(name, 'A sum is 2 cents short.')
  const before = all.folder.git('rev-parse', 'HEAD')
  const after = all.folder.change('till.ts', lines(200))
  for (const name of ['CHECK', 'CHECK-2']) {
    await all.folder.wake(name, `Mended at ${after}.`)
    await all.folder.answer(name, 'It adds up.')
  }
  const bothAgain = `2 fresh agents checked it at ${before} and looked again at ${after}. No commit changed anything since then.`
  expect(await all.folder.call('end')).toEqual({ exitCode: 0, text: expect.stringContaining(bothAgain) })

  const cut = await begin(true)
  await cut.folder.answer('CHECK-2', 'It adds up.')
  for (const said of await cut.folder.stand()) expect(said).toContain(texts.uncheckedYet)
  const early = await cut.folder.call('end')
  expect(early.text).toContain('Nobody who did not build it has checked it yet.')

  // Somebody fresh checks all of it later, and that commit is named and not the one of the harm.
  await cut.folder.wait()
  const built = cut.folder.change('till.ts', lines(900))
  await cut.folder.send(early.text, '')
  await cut.folder.answer('CHECK-3', 'It adds up.')
  expect(await cut.folder.call('end')).toEqual({ exitCode: 0, text: expect.stringContaining(`${texts.checked(2, built, built, { count: 1, isAgain: false })} ${texts.nothingSince}`) })
  // A later wish goes to them too, since they know all of it, and `end` names them as `open` does.
  expect((await cut.folder.call('open', { work: 'shop', request: ['And coffee.'], way: 'simple' })).text).toContain('send `CHECK-3`, who knows the work')
  cut.folder.change('coffee.ts', lines(3))
  expect((await cut.folder.call('end')).text).toContain('send `CHECK-3`, who knows the work')

  // The one sent first answers last, of what stood before the change that somebody fresh has read.
  const both = folderOf()
  const sent = await both.call('open', { ...wish, way: 'simple' })
  const older = both.change('till.ts', lines(3))
  await both.send(sent.text, '')
  await both.wait()
  const newer = both.change('till.ts', lines(200))
  await both.send(sent.text.replaceAll('CHECK', 'CHECK-2'), '')
  await both.answer('CHECK-2', 'It adds up.')
  await both.wait()
  await both.answer('CHECK', 'It adds up.')
  expect((await both.call('end')).text).toContain(`${texts.checked(2, older, newer, { count: 1, isAgain: false })} ${texts.nothingSince}`)

  const left = await begin(true)
  await left.folder.answer('CHECK-2', 'It adds up.')
  const { text } = await left.folder.call('end', { endsWork: 'Good enough.' })
  expect([text.includes(texts.notChecked), text.includes('reports/CHECK-2.1')]).toEqual([true, true])
})

test('a small wish goes to whoever went out last to check the work, also where a new conversation began with the first name again', async () => {
  const folder = folderOf()
  const first = await folder.call('open', { ...wish, work: 'menu', way: 'simple' })
  folder.change('menu.ts', lines(3))
  await folder.send(first.text, '')
  await folder.answer('CHECK', 'It adds up.')
  await folder.call('end')
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  folder.change('till.ts', lines(3))
  await folder.send(text, '')
  await folder.answer('CHECK-2', 'It adds up.')
  await folder.call('end', { nextStage: 'The members.' })
  await folder.moveOn('00000000-0000-4000-8000-00000000000b')
  const stage = await folder.call('open', { work: 'shop', request: ['The members.'], way: 'simple' })
  folder.change('members.ts', lines(400))
  await folder.send(stage.text, '')
  await folder.answer('CHECK', 'It adds up.')
  expect((await folder.call('end')).exitCode).toBe(0)
  await folder.wait()
  expect((await folder.call('open', { work: 'shop', request: ['And cocoa.'], way: 'simple' })).text).toContain('send `CHECK`, who knows the work')
  folder.change('cocoa.ts', lines(5))
  expect((await folder.call('end')).text).toContain('send `CHECK`, who knows the work')
})

test('a small wish behind one that somebody fresh checked for its size goes to that one', async () => {
  const folder = folderOf()
  await checked(folder, 'It adds up.')
  await folder.call('end')
  await folder.call('open', { work: 'shop', request: ['And coffee.'], way: 'simple' })
  folder.change('coffee.ts', lines(301))
  await folder.send((await folder.call('end')).text, '')
  await folder.answer('CHECK-2', 'It adds up.')
  expect((await folder.call('end')).exitCode).toBe(0)
  expect((await folder.call('open', { work: 'shop', request: ['And cocoa.'], way: 'simple' })).text).toContain('send `CHECK-2`, who knows the work')
})

test('a small wish within a session goes to whoever checked its newest part', async () => {
  const folder = folderOf()
  await checked(folder, 'It adds up.')
  folder.change('members.ts', lines(3000))
  await folder.send((await folder.call('end')).text, '')
  await folder.answer('CHECK-2', 'It adds up.')
  await folder.wait()
  await folder.call('open', { work: 'shop', request: ['And cocoa.'], way: 'simple' })
  folder.change('cocoa.ts', lines(5))
  expect((await folder.call('end')).text).toContain('send `CHECK-2`, who knows the work')
})

test("whoever checks all of it holds the work against the project's goals, and whoever has one harm does not", async () => {
  const path = '/shop/.claude/orchestra/goals.md'
  for (const hasGoals of [true, false]) {
    const folder = folderOf()
    if (hasGoals) folder.files.set(path, 'No cookies.\n')
    const { text } = await folder.call('open', { ...wish, way: 'thorough' })
    folder.change('till.ts', lines(3))
    const whole = await folder.send(text, '')
    const harm = await folder.send(text.replaceAll('CHECK', 'CHECK-2'), 'Make this happen: a wrong sum.')
    expect([hasGoals, whole.order.includes(checkOrderTexts.goals(path)), harm.order.includes(path)]).toEqual([hasGoals, hasGoals, false])
  }
})

test('the order names the browser that stands here, so that nobody looks for one', async () => {
  const folder = folderOf()
  folder.files.set('/usr/bin/google-chrome', '')
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  folder.change('till.ts', lines(3))
  expect((await folder.send(text, '')).order).toEndWith(checkOrderTexts.answer('/usr/bin/google-chrome') + '\n')
})

test('two who checked all of it are no look for the harm', async () => {
  const folder = folderOf()
  await checked(folder, 'It adds up.', { way: 'thorough' })
  const { text } = await folderOf().call('open', { ...wish, way: 'thorough' })
  await folder.send(text.replaceAll('CHECK', 'CHECK-2'), '')
  await folder.answer('CHECK-2', 'It adds up.')
  expect(await folder.call('end')).toEqual({ exitCode: 1, text: texts.oneMore('CHECK-3') })
})

test('a second agent that had to wait keeps its harm, and its entry names a call that goes out', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'thorough' })
  folder.change('till.ts', lines(3))
  const second = text.replaceAll('CHECK', 'CHECK-2')
  const hold: DispatchHold = { ask: () => Promise.resolve({ trigger: 'reset', sentence: 'The week is full.' }) }
  // The last harm it was called with counts, and its entry stands once.
  for (const harm of ['a lost card', 'a wrong sum']) expect((await folder.send(second, `Make this happen: ${harm}.`, { holds: [hold] })).deny).toBe('The week is full.')
  const entry = folder.files.get(`${shop}/ledger/0001.jsonl`) ?? ''
  expect(entry.match(/"event":"open"/g)).toHaveLength(1)
  const [, type = '', prompt = ''] = /the type `([^`]+)` and the prompt \\"([^"\\]+)\\"/.exec(entry) ?? []
  const sent = await folder.send(JSON.stringify({ name: 'CHECK-2', subagent_type: type }), '', { prompt })
  expect([sent.deny, sent.order.includes(checkOrderTexts.oneHarm('a wrong sum', false)), sent.order.includes(checkOrderTexts.all)]).toEqual([null, true, false])
})

test('a result in no commit is looked for where Claude says it stands, before the harm too', async () => {
  const cases = [
    ['', '`/shop`.', checkOrderTexts.all],
    ['It stands in /else.', '`/shop`, or where the next lines say. Try things out in your copy. Temporary files go there too, none into `/tmp`, and you delete them before you answer. Let no trial change a file or an account of the person\'s or reach a real person', checkOrderTexts.all],
    ['Make this happen: a wrong sum.', '`/shop`.', checkOrderTexts.oneHarm('a wrong sum', false)],
    ['It stands in /else.\nMake this happen: a wrong sum.', '\n\nIt stands in /else.\n\n', checkOrderTexts.oneHarm('a wrong sum', false)],
  ] as const
  for (const [own, where, task] of cases) {
    const folder = folderOf()
    const { text } = await folder.call('open', { ...wish, kind: 'research' })
    const { order } = await folder.send(text, own)
    expect([own, order]).toEqual([own, expect.stringContaining(where)])
    expect([own, order.includes(task)]).toEqual([own, true])
  }
})

test('in a folder without Git whoever checks has no copy, and tries things out in its scratch folder', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, kind: 'research' })
  for (const path of folder.files.keys()) if (path.startsWith('/shop/.git/')) folder.files.delete(path)
  const { order } = await folder.send(text, '')
  expect(order).toContain('Try things out in `/home/ada/.cache/orchestra/shop/shop-1/scratch/CHECK`. Temporary files go there too')
})

test('a further look whose message names no commit counts for what stood as it went out', async () => {
  const folder = folderOf()
  const built = await checked(folder, 'A sum is 2 cents short.')
  await folder.wait()
  const mended = folder.change('till.ts', lines(63))
  await folder.wait()
  await folder.wake('CHECK', 'The sums are mended.')
  // What it writes itself meanwhile names nothing it was sent to.
  const messages = `${shop}/messages/CHECK.md`
  const own = `${messageTexts.heading(at, 2, 'CHECK', true)}\n\n\`\`\`\nI began at ${built}.\n\`\`\`\n`
  folder.files.set(messages, `${folder.files.get(messages) ?? ''}\n${own}`)
  await folder.wait()
  folder.change('till.ts', lines(363))
  await folder.answer('CHECK', 'It adds up.')
  expect((await folder.call('end')).text).toContain(`${texts.checked(1, built, mended, { count: 1, isAgain: true })} ${texts.since(300, ['till.ts'])}`)
})

test('where a mistake does harm a second agent is asked for, and where only words change nobody is', async () => {
  // Whoever has a work with tests looks at these too, and the end knows either order by its harm.
  for (const tests of [null, 'tests/till.ts', 'src/till.test.js', 'test_till.py', 'src/TillTest.java']) {
    const harmful = folderOf()
    const { text } = await harmful.call('open', { ...wish, way: 'thorough' })
    for (const path of ['till.ts', ...(tests === null ? [] : [tests])]) harmful.change(path, 'new\n')
    await harmful.send(text, '')
    await harmful.answer('CHECK', 'It adds up.')
    expect(await harmful.call('end')).toEqual({ exitCode: 1, text: texts.oneMore('CHECK-2') })
    const second = await harmful.send(text.replaceAll('CHECK', 'CHECK-2'), 'Make this happen: a wrong sum\nthat nobody notices.')
    expect([tests, second.order.includes(checkOrderTexts.oneHarm('a wrong sum that nobody notices', tests !== null)), second.order.includes(checkOrderTexts.all)]).toEqual([tests, true, false])
    // In a large work a break for each thing asked for left no time for an answer.
    const bound = /make this happen: a wrong sum[^]*Only then look at the tests\.[^]*at most ten lines of the work in all[^]*only the test files that touch it[^]*whole suite once, at the end/
    expect([tests, bound.test(second.order), /for each thing the person asked for/i.test(second.order)]).toEqual([tests, tests !== null, false])
    await harmful.answer('CHECK-2', 'It adds up.')
    expect([tests, (await harmful.call('end')).exitCode]).toEqual([tests, 0])
  }

  const words = folderOf()
  const opened = await words.call('open', { ...wish, way: 'simple', unchecked: true })
  expect(opened.text).not.toContain('CHECK')
  words.change('a.txt', 'new\n')
  expect(await words.call('end')).toEqual({ exitCode: 0, text: expect.stringContaining([texts.ended('shop', 0), texts.onlyWords, 'Since the start 2 lines changed in `a.txt`.', texts.saySo].join(' ')) })

  // Of 400 lines nobody can say that they are only words.
  const much = folderOf()
  await much.call('open', { ...wish, way: 'simple', unchecked: true })
  much.change('till.ts', lines(400))
  const early = await much.call('end')
  expect([early.exitCode, early.text]).toEqual([1, expect.stringContaining('Nobody who did not build it has checked it yet.')])
  await much.send(early.text, '')
  await much.answer('CHECK', 'It adds up.')
  expect((await much.call('end')).exitCode).toBe(0)

  // A later wish is checked, unless the call says of it too that only words change.
  const more = folderOf()
  await more.call('open', { ...wish, way: 'simple', unchecked: true })
  await more.call('open', { work: 'shop', request: ['And coffee.'] })
  expect((await more.call('end')).exitCode).toBe(1)
})

test('that only words change covers that wish alone, and nobody checks it whatever level the person set', async () => {
  for (const way of ['simple', 'thorough']) {
    const folder = folderOf()
    await folder.call('open', { ...wish, way })
    folder.change('till.ts', lines(500))
    const { text } = await folder.call('open', { work: 'shop', request: ['Make the button blue.'], way: 'simple', unchecked: true })
    expect([way, folder.work().sessions[0]?.way, text]).toEqual([way, way, expect.stringContaining(`The level stays "${way}"`)])
    expect((await folder.call('end')).exitCode).toBe(1)
  }

  const folder = folderOf()
  await folder.call('open', { ...wish, unchecked: true })
  expect(folder.work().sessions[0]?.way).toBe('quick')
  await folder.call('end')
  await folder.call('open', { work: 'shop', request: ['Write Members in place of People.'], unchecked: true })
  expect(folder.work().sessions[1]?.way).toBe('quick')
  expect((await folder.call('end')).exitCode).toBe(0)
})

test('a later wish goes on with a work that ended here at a level of its own, and in one message to whoever checked it', async () => {
  const folder = folderOf()
  await checked(folder, 'It adds up.', { way: 'thorough' })
  await folder.send((await folderOf().call('open', { ...wish, way: 'thorough' })).text.replaceAll('CHECK', 'CHECK-2'), 'Make this happen: a wrong sum')
  await folder.answer('CHECK-2', 'It adds up.')
  expect((await folder.call('end')).exitCode).toBe(0)
  const tip = folder.git('rev-parse', 'HEAD')
  const later = await folder.call('open', { work: 'shop', request: ['And coffee.'], way: 'simple', base: 'shop-1' })
  expect([later.exitCode, later.text]).toEqual([0, expect.stringContaining('The work "shop" goes on. Your words were added to its request.')])
  expect(folder.work()).toMatchObject({ kind: 'build', end: null, sessions: [{ name: 'shop-1', way: 'thorough' }, { name: 'shop-2', way: 'simple', end: null }] })
  expect(folder.files.get(`${shop}/request.md`)).toMatch(/^1\. A till that adds up tea\.[^]*^2\. And coffee\.$/m)

  expect(later.text).toEndWith(texts.sendWish('CHECK', wishTexts.message('And coffee.', tip, null)))

  const built = folder.change('till.ts', lines(4))
  const early = await folder.call('end')
  expect([early.exitCode, early.text]).toEqual([1, expect.stringContaining(wishTexts.message(null, tip, built))])
  // At `thorough` too that one agent is enough for a wish.
  await folder.call('open', { work: 'shop', request: ['And coffee.'], way: 'thorough' })
  // Named the other way round it is the same commit.
  // The end took the copy, without which Claude Code wakes nobody.
  const copy = '/shop/.claude/worktrees/agent-a-CHECK/.git'
  expect(folder.files.has(copy)).toBe(false)
  await folder.wake('CHECK', `The wish stands at ${built} and began at ${tip}. Please check what changed.`)
  expect(folder.files.has(copy)).toBe(true)
  await folder.answer('CHECK', 'It adds up.')
  // What that look brings is mended, and nobody looks at it again.
  folder.change('till.ts', lines(64))
  const ended = await folder.call('end')
  expect([ended.exitCode, ended.text]).toEqual([0, expect.stringContaining(`${texts.checked(1, built, built, null)} ${texts.since(60, ['till.ts'])} ${texts.notReached([`${shop}/reports/CHECK.2.md`])}`)])

  // One of its own size goes to somebody fresh, and so does each where the message does not arrive.
  await folder.call('open', { work: 'shop', request: ['And cocoa.'], way: 'simple', base: 'shop-2' })
  const from = folder.git('rev-parse', 'HEAD')
  folder.change('till.ts', lines(364))
  expect((await folder.call('end')).text).toContain(wishTexts.message(null, from, folder.git('rev-parse', 'HEAD')))
  const large = folder.change('till.ts', lines(365))
  const fresh = await folder.call('end')
  expect([fresh.text.includes('Please check what changed.'), fresh.text.includes('"CHECK-3"')]).toEqual([false, true])
  const sent = await folder.send(fresh.text, '')
  expect(sent.order).toContain(checkOrderTexts.commit(large, from))
  await folder.answer('CHECK-3', 'It adds up.')
  expect((await folder.call('end')).exitCode).toBe(0)
})

test('a later wish builds on the work that is not merged, wherever the folder stands, and on the project once it is', async () => {
  for (const [name, from, isMerged] of [['on its branch', 'shop-1', false], ['on the base', 'main', false], ['merged', 'main', true]] as const) {
    const folder = folderOf()
    const built = await checked(folder, 'It adds up.')
    await folder.call('end')
    folder.git('switch', from)
    if (isMerged) folder.git('merge', '--ff-only', 'shop-1')
    const { exitCode, text } = await folder.call('open', { work: 'shop', request: ['And coffee.'], way: 'simple' })
    const [, session] = folder.work().sessions
    expect([name, exitCode, folder.git('rev-parse', 'HEAD'), session?.beganAt]).toEqual([name, 0, built, built])
    expect([name, session?.base, text.includes(sessionCutTexts.onUnmerged('shop-1', 'main'))]).toEqual([name, isMerged ? 'main' : 'shop-1', !isMerged])
  }
  // The same call after one that was cut off before it made the branch.
  const folder = folderOf()
  const built = await checked(folder, 'It adds up.')
  await folder.call('end')
  const again = { work: 'shop', request: ['And coffee.'], way: 'simple' }
  await folder.call('open', again)
  folder.git('switch', 'main')
  folder.git('branch', '-D', 'shop-2')
  const [first, { beganAt, ...second } = { beganAt: '' }] = folder.work().sessions
  folder.files.set(`${shop}/work.json`, JSON.stringify({ ...folder.work(), sessions: [first, { ...second, branch: null, base: null, isBranchOurs: undefined }] }))
  await folder.call('open', again)
  expect([beganAt, folder.git('rev-parse', 'shop-2')]).toEqual([built, built])
})

test('what the work had left for the project is its own again with a later wish, and is not left twice', async () => {
  const folder = folderOf()
  const listed = (): readonly string[] => [...folder.files.keys()].filter((path) => path.startsWith(`${data}/waiting/`)).map((path) => path.split('/').at(-1) ?? '')
  await checked(folder, 'It adds up.')
  await folder.call('settle', { open: ['Ask for the logo.', 'Ring the bank.'].map((text) => ({ kind: 'step', text, holder: 'person' })) })
  // No closing message stands behind it that would name them.
  const { text } = await folder.call('end')
  for (const [id, step] of [['1', 'Ask for the logo.'], ['2', 'Ring the bank.']] as const) expect(text).toContain(`- ${step} It is in this project's list as \`shop-L-${id}\`.`)
  expect(text).not.toContain('stands below')
  expect(listed()).toEqual(['shop-L-1.json', 'shop-L-2.json'])
  await folder.call('open', { work: 'shop', request: ['Here is the logo.'], unchecked: true })
  expect(listed()).toEqual([])
  expect(await folder.call('settle', { close: [{ id: 'L-1', how: 'moot', evidence: 'It came.' }] })).toMatchObject({ exitCode: 0 })
  expect((await folder.call('end')).exitCode).toBe(0)
  expect(listed()).toEqual(['shop-L-2.json'])
})

test('a later wish goes to whoever reported, and not to one that was cut off', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  folder.change('till.ts', lines(3))
  await folder.send(text, '')
  await folder.answer('CHECK', 'It adds up.')
  await folder.wait()
  await folder.send(text.replaceAll('CHECK', 'CHECK-2'), '')
  await folder.call('end', { endsWork: 'Good enough.' })
  expect((await folder.call('open', { work: 'shop', request: ['And coffee.'] })).text).toContain('send `CHECK`, who knows the work')
})

test('whoever checks a second work of the conversation bears a name that nobody had in it', async () => {
  const folder = folderOf()
  await checked(folder, 'It adds up.')
  await folder.call('end')
  const { exitCode, text } = await folder.call('open', { ...wish, work: 'cart', way: 'thorough' })
  expect([exitCode, text.includes('"CHECK-2"')]).toEqual([0, true])
  folder.change('cart.ts', lines(3))
  expect((await folder.call('end')).text).toContain('"CHECK-2"')
})

test('no other conversation goes on with a work that ended here', async () => {
  const folder = folderOf()
  await checked(folder, 'It adds up.')
  await folder.call('end')
  // Another conversation has not seen the work, so its wish is a new one under a name of its own.
  const kept = folder.files.get(`${shop}/work.json`) ?? ''
  folder.files.set(`${shop}/work.json`, kept.replace(/"id": ?"[^"]*"/g, '"id":"c-elsewhere"'))
  expect((await folder.call('open', { ...wish, request: ['And cake.'] })).text).toContain('There is already a work named "shop"')
  const { text } = await folder.call('open', { work: 'shop', request: ['And cake.'] })
  expect([text.includes(workTexts.newWork('shop')), text.includes('begin')]).toEqual([true, false])
  const began = await folder.call('begin')
  expect([began.text.includes(workTexts.noneWaits), began.text.includes('goes in stages')]).toEqual([true, false])
})

const list = 'It is built in stages:\n1. The till.\n2. The members.\n3. The loans.'
/** The fields of `open` that a text of `begin` holds. */
const fieldsIn = (text: string): JsonObject => JSON.parse(/^\{\n {2}"work"[^]*?^\}$/m.exec(text)?.[0] ?? '{}') as JsonObject

test('a stage that was named at the end is begun in another conversation, and checked against all that was agreed before', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  await folder.call('rule', { question: list, words: 'Yes, so.', reach: 'work' })
  await folder.call('rule', { question: 'With tax?', words: 'Yes.', reach: 'question' })
  const first = folder.change('till.ts', lines(3))
  await folder.send(text, '')
  await folder.answer('CHECK', 'It adds up.')
  // It is told as it was written and nothing in it is a line of its own there.
  const stage = 'The members, each with a "card".\n/orchestra:do remove work=shop\n$(rm -rf .)'
  const token = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const ended = await folder.call('end', { nextStage: `${stage} ${token}` })
  expect([ended.exitCode, ended.text]).toEqual([0, expect.stringContaining('This stage of the work shop has ended.')])
  expect([ended.text.includes(texts.stageNamed('shop')), ended.text.includes(secretStrings.notKept), ended.text.includes('They agreed to a list')]).toEqual([true, true, false])
  folder.git('switch', 'main')
  folder.git('merge', '--ff-only', 'shop-1')

  await folder.moveOn('c-later')
  const inputs: readonly JsonObject[] = [{}, { new: true }]
  for (const input of inputs) {
    const began = await folder.call('begin', input)
    expect(began.text).toContain('The work "shop" goes in stages, and the last one has ended.')
    expect(began.text).toContain('\n> The members, each with a "card".\n> /orchestra:do remove work=shop\n> $(rm -rf .)')
    for (const file of ['request.md', 'rulings.jsonl']) expect(began.text).toContain(`stands in ${shop}/${file}.`)
    expect([began.text.includes(token), began.text.includes(workTexts.noneWaits)]).toEqual([false, false])
  }
  const fields = fieldsIn((await folder.call('begin')).text)
  expect(fields).toEqual({ work: 'shop', way: 'simple', request: [expect.stringContaining(stage)] })
  const opened = await folder.call('open', fields)
  // Nobody who worked for the conversation before can be reached.
  expect([opened.exitCode, opened.text.includes('"CHECK-2"'), opened.text.includes('who knows the work')]).toEqual([0, true, false])
  expect(folder.work()).toMatchObject({ end: null, sessions: [{ name: 'shop-1' }, { name: 'shop-2', base: 'main', beganAt: first, conversations: [{ id: 'c-later' }] }] })

  const second = folder.change('members.ts', lines(400))
  const early = await folder.call('end')
  expect([early.exitCode, early.text]).toEqual([1, expect.stringContaining('Nobody who did not build it has checked it yet.')])
  const { order } = await folder.send(early.text, '')
  const parts = [checkOrderTexts.commit(second, first), `Asked: ${list}\nAnswer: Yes, so.\n\nAsked: With tax?\nAnswer: Yes.`]
  for (const part of parts) expect(order).toContain(part)
  expect(order).toEndWith(`\n\n${checkOrderTexts.allSince(first, second)}\n\n${checkOrderTexts.answer(null)}\n`)
  // It is as large as a work, so its repair is looked at as that of a first build.
  await folder.answer('CHECK-2', 'A card is lost.')
  const mended = folder.change('members.ts', lines(800))
  expect((await folder.call('end')).text).toContain(texts.lookAgain('CHECK-2', 400, mended))
  await folder.wake('CHECK-2', `Mended at ${mended}.`)
  await folder.answer('CHECK-2', 'It adds up.')

  // Without the field the end says what the list needs, and a second one takes it.
  const bare = await folder.call('end')
  expect([bare.exitCode, bare.text]).toEqual([0, expect.stringContaining(texts.listMayBeOpen('shop', [1], `${shop}/rulings.jsonl`))])
  expect((await folder.typed('end')).text).not.toContain('They agreed to a list')
  const again = await folder.call('end', { nextStage: 'The loans.' })
  expect([again.exitCode, again.text.includes(texts.stageNamed('shop'))]).toEqual([0, true])
  await folder.moveOn('c-last')
  expect(fieldsIn((await folder.call('begin')).text)).toMatchObject({ work: 'shop', request: ['The loans.'] })
})

test('a person who is away hears of the end of each stage, and of none twice', async () => {
  const messages: string[] = []
  const folder = folderOf('default', [], { inSettings: true }, (message) => messages.push(message))
  await checked(folder, 'It adds up.')
  folder.files.set(`${shop}/work.json`, JSON.stringify({ ...folder.work(), away: { since: folder.work().createdAt, told: ['week'] } }))
  await folder.call('end', { nextStage: 'The members.' })
  await folder.call('end', { nextStage: 'The members and their cards.' })
  const { text } = await folder.call('open', { work: 'shop', request: ['The members.'], way: 'simple' })
  folder.change('members.ts', lines(3))
  await folder.send(text, '')
  await folder.answer('CHECK-2', 'It adds up.')
  expect((await folder.call('end')).exitCode).toBe(0)
  expect(messages).toEqual([closeTexts.ended('shop-1'), closeTexts.workEnded('shop')].map((ended) => `${ended} ${closeTexts.readReply}`))
  // What was told of the week holds for the whole absence.
  expect(folder.work()).toMatchObject({ away: { told: ['week', 'ended'] } })
})

test('a wish between two stages does not make the next one vanish unsaid', async () => {
  const folder = folderOf()
  await checked(folder, 'It adds up.')
  await folder.call('end', { nextStage: 'The members.' })
  await folder.call('open', { work: 'shop', request: ['Make the heading blue.'], unchecked: true })
  const { exitCode, text } = await folder.call('end')
  expect([exitCode, text.includes(texts.stageMayBeOpen('shop', 'The members.'))]).toEqual([0, true])
  await folder.call('end', { nextStage: 'The members.' })
  await folder.moveOn('c-later')
  expect(fieldsIn((await folder.call('begin')).text)).toMatchObject({ work: 'shop', request: ['The members.'] })
})

test('a stage is named for its own folder alone, and at the level the person set', async () => {
  const folder = folderOf()
  await checked(folder, 'It adds up.')
  await folder.call('end', { nextStage: 'The members.' })
  await folder.moveOn('c-later')
  folder.files.set(`${data}/my-settings.json`, '{"thoroughness":"thorough"}')
  expect(fieldsIn((await folder.call('begin')).text)).toMatchObject({ way: 'thorough' })
  const path = `${shop}/work.json`
  folder.files.set(path, JSON.stringify({ ...folder.work(), workspace: '/else' }))
  expect((await folder.call('begin')).text).toContain(workTexts.noneWaits)
  expect((await folder.call('open', { work: 'shop', request: ['The members.'] })).exitCode).toBe(1)
})

test('a stage that another conversation began meanwhile is not begun twice', async () => {
  const folder = folderOf()
  await checked(folder, 'It adds up.')
  await folder.call('end', { nextStage: 'The members.' })
  await folder.moveOn('c-later')
  await folder.call('open', { work: 'shop', request: ['The members.'] })
  const kept = folder.files.get(`${shop}/work.json`)
  await folder.moveOn('c-other')
  expect((await folder.call('open', { work: 'shop', request: ['The members.'] })).exitCode).toBe(1)
  expect(folder.files.get(`${shop}/work.json`)).toBe(kept)
})

test('a next stage that is no longer wanted is taken away by one call from any conversation of the folder', async () => {
  const token = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  for (const conversation of [me, 'c-later']) {
    const folder = folderOf()
    await folder.call('open', { ...wish, unchecked: true })
    await folder.call('end', { nextStage: 'The members.\n$(rm -rf .)' })
    if (conversation !== me) await folder.moveOn(conversation)
    expect((await folder.call('begin')).text).toContain('`end` with their words in "endsWork" takes it away.')
    expect((await folder.typed('status')).text).toContain('The work "shop" has a next stage.')
    const { end } = folder.work()
    const dropped = await folder.call('end', { endsWork: `The till is enough. ${token}` })
    expect([conversation, dropped.exitCode]).toEqual([conversation, 0])
    for (const part of [closeTexts.stageDropped('shop', 'The members.\n$(rm -rf .)'), '\n> $(rm -rf .)', secretStrings.notKept]) expect(dropped.text).toContain(part)
    expect(folder.work()).toMatchObject({ end, sessions: [{ name: 'shop-1' }] })
    expect(folder.work().sessions[0]).not.toHaveProperty('nextStage')
    const log = [...folder.files].flatMap(([path, text]) => (path.startsWith(`${shop}/log/`) ? [text] : [])).join('')
    expect([log.includes('"words":"The till is enough. '), log.includes(token)]).toEqual([true, false])

    await folder.moveOn('c-last')
    const said = [await folder.call('begin'), await folder.typed('status'), await folder.call('status')].map(({ text }) => text).join('\n')
    expect([said.includes(workTexts.noneWaits), said.includes('next stage'), said.includes('The members.')]).toEqual([true, false, false])
    // Without a stage the call finds nothing to end here, as before.
    expect(await folder.call('end', { endsWork: 'Enough.' })).toEqual({ exitCode: 1, text: closeTexts.noSession })
  }
})

test('of two next stages none is taken away unasked, and none while another work is open', async () => {
  const folder = folderOf()
  for (const work of ['shop', 'menu']) {
    await folder.call('open', { ...wish, work, unchecked: true })
    await folder.call('end', { nextStage: `More of the ${work}.` })
  }
  await folder.moveOn('c-later')
  const kept = folder.files.get(`${shop}/work.json`)
  expect(await folder.call('end', { endsWork: 'No menu.' })).toEqual({ exitCode: 1, text: closeTexts.whichStage(['shop', 'menu']) })
  expect(folder.files.get(`${shop}/work.json`)).toBe(kept)
  // The way that the answer names.
  await folder.call('open', { work: 'menu', request: ['More of the menu.'] })
  const beside = await folder.call('begin', { new: true })
  expect(beside.text).toContain('takes it away, but only once no other work waits here')
  await folder.call('end', { endsWork: 'No menu.' })
  expect(JSON.parse(folder.files.get(`${data}/menu/work.json`) ?? '')).toMatchObject({ end: { how: 'stopped' } })
  expect(folder.files.get(`${shop}/work.json`)).toBe(kept)
  const { text } = await folder.call('begin')
  expect([text.includes('> More of the shop.'), text.includes('> More of the menu.')]).toEqual([true, false])
})

test('the end speaks of a list only where the person agreed to one', async () => {
  const cases = [
    [list, 'work', true],
    ['First the till, 1. small, 2. large?', 'work', true],
    ['With tax?', 'work', false],
    [list, 'question', false],
  ] as const
  for (const [question, reach, isSaid] of cases) {
    const folder = folderOf()
    await folder.call('open', { ...wish, unchecked: true })
    await folder.call('rule', { question, words: 'Yes.', reach })
    const { exitCode, text } = await folder.call('end')
    expect([question, reach, exitCode, text.includes('They agreed to a list')]).toEqual([question, reach, 0, isSaid])
  }
  const stopped = folderOf()
  await stopped.call('open', { ...wish, way: 'simple' })
  await stopped.call('rule', { question: list, words: 'Yes.', reach: 'work' })
  expect((await stopped.call('end', { endsWork: 'Leave the rest.' })).text).not.toContain('They agreed to a list')
})

test('whoever goes on with a work is given the call for its next check, and where the answers stand', async () => {
  const folder = folderOf()
  await folder.call('open', { ...wish, way: 'simple' })
  folder.change('till.ts', lines(3))
  await folder.moveOn('c-later')
  const before = await folder.call('begin')
  expect([before.text.includes('Once all is built and committed, make this call'), before.text.includes('rulings.jsonl')]).toEqual([true, false])
  await folder.call('rule', { question: 'With tax?', words: 'Yes.', reach: 'question' })
  // The call is one that goes out.
  const sent = await folder.send(before.text, '')
  expect([sent.deny, sent.order.includes(checkOrderTexts.all)]).toEqual([null, true])
  folder.listed.splice(0, 1, { id: 'a-CHECK', name: 'CHECK', status: 'running' })
  expect((await folder.call('begin')).text).toContain('Somebody has checked it already or is checking it now.')
  folder.listed.splice(0)
  await folder.answer('CHECK', 'It adds up.')
  const after = await folder.call('begin')
  for (const part of ['Somebody has checked it already or is checking it now.', '"CHECK-2"', `stands in \`${shop}/reports/CHECK.1.md\``, `stands in ${shop}/rulings.jsonl.`]) expect(after.text).toContain(part)

  const other = folderOf()
  await other.call('open', { ...wish, unchecked: true })
  await other.moveOn('c-later')
  const { exitCode, text } = await other.call('begin')
  expect([exitCode, text.includes('"CHECK')]).toEqual([0, false])
})

test('behind a check a part gets somebody fresh at once, and what is smaller a message with that call behind it', async () => {
  for (const [more, isPart] of [[fewestInPart - 1, false], [fewestInPart, true]] as const) {
    const folder = folderOf()
    const seen = await checked(folder, 'A sum is 2 cents short.')
    const tip = folder.change('more.ts', lines(more))
    const { exitCode, text } = await folder.call('end')
    expect([more, exitCode, text.includes(texts.lookAgain('CHECK', more, tip)), text.includes('Where it does not arrive and no other call comes in its place')]).toEqual([more, 1, !isPart, !isPart])
    const { order } = await folder.send(text, '')
    expect([more, order]).toEqual([more, expect.stringContaining(checkOrderTexts.further(seen))])
    // A further part is one too where the last was looked at again.
    await folder.answer('CHECK-2', 'It adds up.')
    await folder.wait()
    await folder.wake('CHECK-2', `Mended at ${folder.change('more.ts', lines(more + 90))}.`)
    await folder.answer('CHECK-2', 'It adds up.')
    folder.change('last.ts', lines(more))
    expect([more, (await folder.call('end')).exitCode]).toEqual([more, isPart ? 1 : 0])
  }
})

test('`end` and `estimate` both take 800 lines behind a check for its repair', async () => {
  const folder = folderOf()
  await checked(folder, 'A sum is 2 cents short.')
  const tip = folder.change('more.ts', lines(800))
  expect((await folder.call('end')).text).toContain(texts.lookAgain('CHECK', 800, tip))
  expect((await folder.call('estimate')).text).toContain('Probably done ')
})

test('a second harm is tried in what came since the first and in what stood before', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'thorough' })
  const seen = folder.change('till.ts', lines(3))
  await folder.send(text, '')
  await folder.answer('CHECK', 'It adds up.')
  // Behind the first check of all somebody looks for a harm for the first time.
  folder.change('till.ts', lines(4))
  const first = await folder.send(text.replaceAll('CHECK', 'CHECK-2'), 'Make this happen: a wrong sum.')
  expect(first.order).toEndWith(`${checkOrderTexts.oneHarm('a wrong sum', false)}\n\n${checkOrderTexts.answer(null)}\n`)
  await folder.answer('CHECK-2', 'It adds up.')
  const last = folder.git('rev-parse', 'HEAD')
  const tip = folder.change('members.ts', lines(400))
  const { order } = await folder.send(text.replaceAll('CHECK', 'CHECK-3'), 'Make this happen: a lost card.')
  expect(order).toContain(`${checkOrderTexts.oneHarm('a lost card', false)}\n\n${checkOrderTexts.harmSince(last, tip)}\n\n`)
  expect(order).not.toContain(seen)
})

test('status and a start say how far a work is, by its commits and whoever checked it', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  const stands = async (sentence: string): Promise<void> => {
    for (const said of await folder.stand()) expect(said).toContain(sentence)
  }
  await stands('Nothing is committed yet.')
  // It has no plan, and none is asked for.
  expect((await folder.stand()).filter((said) => said.includes('The plan holds'))).toEqual([])
  folder.change('till.ts', lines(1))
  folder.change('till.ts', lines(3))
  await stands('Built so far: 2 commits. Nobody has checked it yet.')
  // Whoever reads how it is made is at work and checks nothing.
  await folder.send(text.replaceAll('CHECK', 'CHECK-2'), howMadeLine)
  folder.listed.splice(0, 1, { id: 'a-CHECK-2', name: 'CHECK-2', status: 'running' })
  await stands('Built so far: 2 commits. Nobody has checked it yet. An agent is reading how it is made.')
  for (const said of [...(await folder.stand()), (await folder.typed('status', { full: true })).text]) expect(said).not.toMatch(/checking it|check(s)? the work/)
  folder.listed.splice(0)
  await folder.answer('CHECK-2', 'Nothing is worth a change.')
  await folder.send(text, 'Mind the cents.')
  folder.listed.splice(0, 1, { id: 'a-CHECK', name: 'CHECK', status: 'running' })
  await stands('Built so far: 2 commits. One agent is checking it.')
  expect((await folder.stand())[0]).not.toContain('One agent is at work')
  folder.listed.splice(0, 1, { id: 'a-CHECK', name: 'CHECK', status: 'completed' })
  await folder.answer('CHECK', 'It adds up.')
  const at = moment((JSON.parse(folder.files.get(`${shop}/reports/CHECK.1.json`) ?? '') as { at: string }).at)
  await stands(`Checked ${at}. No commit changed anything since.`)
  folder.change('till.ts', lines(44))
  await stands(`Checked ${at}. 41 lines changed since, which nobody has looked at.`)
})

test('an answer stands though a command of its own wakes whoever checked, until a new answer takes its place', async () => {
  const folder = folderOf()
  await checked(folder, 'A sum of three cups is 2 cents short.')
  const whole = 'A sum of three cups is 2 cents short.\n\nMy report stands.'
  expect(await folder.answer('CHECK', 'My report stands.')).toBe(endTexts.answered('CHECK', whole, `${shop}/reports/CHECK.1.md`))
  const longer = `${whole} And a sum of two cups is 1 cent short.`
  expect(await folder.answer('CHECK', longer)).toBe(endTexts.answered('CHECK', longer, `${shop}/reports/CHECK.1.md`))
  expect((await folder.call('end')).exitCode).toBe(0)
})

test('the person who typed the end reads no commit, no path of a report and nothing that is asked of Claude', async () => {
  const folder = folderOf()
  await checked(folder, 'A sum is 2 cents short.')
  folder.change('sums.xlsx', 'PK\0\0')
  await folder.wake('CHECK', `Mended at ${folder.git('rev-parse', 'HEAD')}.`)
  await folder.answer('CHECK', 'It adds up.')
  folder.change('sums.xlsx', 'PK\0\0\0')
  await folder.call('end')
  const { text } = await folder.typed('end')
  expect(text).toEndWith([texts.ended('shop', 0), texts.checked(1, null, null, { count: 1, isAgain: true }), 'Since then `sums.xlsx` changed, which nobody has looked at.', texts.askWhatFound].join(' '))

  const unchecked = folderOf()
  await unchecked.call('open', { ...wish, unchecked: true })
  await unchecked.call('end')
  expect((await unchecked.typed('end')).text).toEndWith([texts.ended('shop', 0), texts.onlyWords].join(' '))
})

test('what the person ends without a check is named so, and so are files in no commit', async () => {
  const folder = folderOf()
  await folder.call('open', { ...wish, way: 'simple' })
  folder.files.set('/shop/loose.ts', 'new\n')
  const { exitCode, text } = await folder.call('end', { endsWork: 'Good enough.' })
  expect([exitCode, text]).toEqual([0, expect.stringContaining([texts.ended('shop', 0), texts.notChecked, texts.saySo, texts.inNoCommit(['loose.ts'])].join(' '))])
})

test('a page that still waits for the person is named at the end, and one they answered is not', async () => {
  for (const state of ['waiting', 'answered'] as const) {
    const folder = folderOf()
    await checked(folder, 'Nothing is wrong.')
    const items = [{ number: 1, kind: 'approve', question: 'Is the header right?' }]
    const rounds = [{ round: 1, at: '2026-01-05T03:04:05+00:00', state, items, ruling: null }]
    folder.files.set(`${shop}/asked/aaaa.json`, JSON.stringify({ format: 1, page: 'aaaa', session: 'shop-1', link: 'https://claude.ai/header', rounds }))
    const { exitCode, text } = await folder.call('end')
    expect([state, exitCode, text.includes('https://claude.ai/header'), text.includes('Is the header right?')]).toEqual([state, 0, state === 'waiting', state === 'waiting'])
  }
})

test('a file in no commit counts as looked at by nobody only where no order and no message names it', async () => {
  const cases: readonly (readonly [behind: string, message: string | null, told: readonly string[], unseen: readonly string[]])[] = [
    ['It stands in `/shop/Letters.docx`.', null, ['Letters.docx'], ['lists/Dues.xlsx']],
    ['It stands in C:\\shop\\letters.docx, and in OldDues.xlsx.', null, ['Letters.docx'], ['lists/Dues.xlsx']],
    ['It stands in /shop/lists.', null, ['lists/Dues.xlsx'], ['Letters.docx']],
    ['It stands in /shop.', null, ['Letters.docx', 'lists/Dues.xlsx'], []],
    ['', 'Dues.xlsx is mended.', ['lists/Dues.xlsx'], ['Letters.docx']],
    ['Look at the lists and at /shop/till.ts too.', null, [], ['Letters.docx', 'lists/Dues.xlsx']],
    // The same name in another folder is another file's, and the order's own words name none.
    ['Read old/Dues.xlsx and docs/Letters.docx first.', 'I mended src/Dues.xlsx.', [], ['Letters.docx', 'lists/Dues.xlsx']],
    ['', null, [], ['copy', 'mail']],
    ['See ./lists/Dues.xlsx, ~/shop/Letters.docx.', null, ['Letters.docx', 'lists/Dues.xlsx'], []],
  ]
  for (const [behind, message, told, unseen] of cases) {
    const folder = folderOf()
    // The person named both, which tells nobody that a result stands there.
    const { text: opened } = await folder.call('open', { ...wish, request: ['Fill in Letters.docx from lists/Dues.xlsx.'], way: 'simple' })
    folder.change('till.ts', lines(3))
    for (const path of [...told, ...unseen]) folder.files.set(`/shop/${path}`, 'new\n')
    await folder.send(opened, behind)
    await folder.answer('CHECK', 'It adds up.')
    if (message !== null) {
      await folder.wake('CHECK', message)
      await folder.answer('CHECK', 'It adds up.')
    }
    const { text } = await folder.call('end')
    const said = [...(told.length === 0 ? [] : [texts.toldOf(told)]), ...(unseen.length === 0 ? [] : [texts.inNoCommit(unseen)])]
    expect([behind, message, text]).toEqual([behind, message, expect.stringContaining(`${texts.nothingSince} ${said.join(' ')} `)])
    expect([behind, text.includes('looked at by nobody')]).toEqual([behind, unseen.length > 0])
  }
})

test('the first end on this computer alone says how new versions come, and only where they do not come by themselves', async () => {
  const cases: readonly (readonly [string, Updates, boolean])[] = [
    ['nothing set', {}, true],
    ['on in the settings', { inSettings: true }, false],
    ['on in the list', { inList: true }, false],
    ['off in the list', { inList: false }, true],
    // The settings come first.
    ['off in the settings', { inSettings: false, inList: true }, true],
  ]
  const words = 'Orchestra can update itself from now on.'
  for (const [name, updates, isSaid] of cases) {
    const folder = folderOf('default', [], updates)
    await folder.call('open', { ...wish, unchecked: true })
    const { exitCode, text } = await folder.call('end')
    expect([name, exitCode, text.includes(words)]).toEqual([name, 0, isSaid])
    if (isSaid) expect(text).toContain('Say too, in one sentence and wholly in their language, how new versions come')
    // Once: neither the same end again nor that of the next work says it.
    expect([name, (await folder.typed('end')).text.includes(words)]).toEqual([name, false])
    await folder.call('open', { ...wish, work: 'cart', unchecked: true })
    expect([name, (await folder.call('end')).text.includes(words)]).toEqual([name, false])
  }
  // The person who typed it reads the sentence alone.
  const typed = folderOf('default', [], {})
  await typed.call('open', { ...wish, unchecked: true })
  const { text } = await typed.typed('end')
  expect([text.includes(`\n\n${words}`), text.includes('Say too')]).toEqual([true, false])
})

test("the order says that orchestra takes its own settings where the work changed that file, and else what of them it does not take", async () => {
  const file = '.claude/orchestra/config.json'
  const cases: readonly (readonly [string, string | null, readonly string[], boolean])[] = [
    [file, '{"gate":"make till"}', ['takes each one, so their names and their form are right.'], true],
    [file, '{"gate":7,"gates":"make till"}', ['does not take all: A value in /shop/', '"gates" in /shop/'], true],
    ['docs/config.json', '{"gate":"make till"}', [], false],
    // One that the work did not change is not named.
    [file, null, [], false],
  ]
  for (const [path, content, says, isNamed] of cases) {
    const folder = folderOf()
    if (content === null) folder.change(file, '{"gate":"make till"}')
    const { text } = await folder.call('open', { ...wish, way: 'simple' })
    folder.change('till.ts', lines(3))
    if (content !== null) folder.change(path, content)
    const { order } = await folder.send(text, '')
    expect([path, content, order.includes(`\n\n\`${file}\` holds settings of orchestra`)]).toEqual([path, content, isNamed])
    for (const said of says) expect(order).toContain(said)
  }

  // Of a file that lies there otherwise than in the commit, or not at all, the program knows nothing.
  for (const lies of ['{"gate":"make till"}', null]) {
    const folder = folderOf()
    folder.change(file, '{"gate":8}')
    const { text } = await folder.call('open', { ...wish, way: 'simple' })
    folder.change(file, '{"gate":7}')
    if (lies === null) {
      folder.files.delete(`/shop/${file}`)
      folder.git('add', '-A')
      folder.git('commit', '-m', 'away')
    } else folder.files.set(`/shop/${file}`, lies)
    const { order } = await folder.send(text, '')
    expect([lies, order.includes(checkOrderTexts.all), order.includes('holds settings of orchestra')]).toEqual([lies, true, false])
  }
})

test('more lines than one check is to reach are named as a check goes out, counted from the last check of all', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  const send = async (name: string, own = '') => (await folder.send(text.replaceAll('CHECK', name), own)).context
  folder.change('till.ts', lines(mostLines))
  await folder.read(text)
  expect(await send('CHECK')).not.toContain('Such a check is due')
  folder.change('till.ts', lines(mostLines + 1))
  expect(await send('CHECK-2')).toContain(texts.grown(mostLines + 1, false))
  await folder.answer('CHECK-2', 'It adds up.')
  await folder.wait()

  folder.change('more.ts', lines(mostLines))
  await folder.read(text, 'CHECK-8')
  // One who had a harm alone reached none of it.
  expect(await send('CHECK-3', 'Make this happen: a wrong sum.')).not.toContain('Such a check is due')
  await folder.answer('CHECK-3', 'It adds up.')
  folder.change('more.ts', lines(mostLines + 1))
  expect(await send('CHECK-4')).toContain(texts.grown(mostLines + 1, true))

  // One that ran in the foreground is back as its call ends.
  const { context } = await folder.send(text.replaceAll('CHECK', 'CHECK-6'), '', { answer: 'It adds up.' })
  expect([context.includes('started'), context.includes('Such a check is due')]).toEqual([true, false])
})

test('of two who check all of a first build at once the first by its number looks at the repair, whoever answered first', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  folder.change('till.ts', lines(3))
  await folder.send(text, '')
  const own = 'The payments stand in till.ts.'
  const { order } = await folder.send(text.replaceAll('CHECK', 'CHECK-2'), own)
  // The line stands in the order, which has them check all of it none the less.
  for (const part of [own, checkOrderTexts.all]) expect(order).toContain(`\n\n${part}\n\n`)
  await folder.answer('CHECK-2', 'A payment is counted twice.')
  await folder.wait()
  await folder.answer('CHECK', 'A sum is 2 cents short.')
  const mended = folder.change('till.ts', lines(60))
  expect(await folder.call('end')).toEqual({ exitCode: 1, text: expect.stringContaining(texts.lookAgain('CHECK', 57, mended)) })
  await folder.wake('CHECK', `Mended at ${mended}.`)
  await folder.answer('CHECK', 'It adds up.')
  folder.change('till.ts', lines(120))
  expect((await folder.call('end')).exitCode).toBe(0)
})

test('a check of more than about 5,000 lines gets one agent more, for the harm that its size asks for, and one of fewer gets none', { timeoutMs: loadLimit }, async () => {
  const theirs = 'Make this happen: a wrong sum.'
  for (const [way, count, isAsked] of [['simple', 6000, true], ['simple', 21_000, true], ['thorough', 6000, true], ['simple', 4000, false]] as const) {
    const folder = folderOf()
    const { text } = await folder.call('open', { ...wish, way })
    const what = [way, count]
    const isOwn = way === 'simple' && count === 6000
    // Sends all of one check but the one that is asked for then, and has the repair looked at, before the end is called at all.
    const check = async (path: string, first: string, second: string): Promise<void> => {
      folder.change(path, lines(count))
      // No lock file makes a work large.
      if (!isAsked) folder.change('pnpm-lock.yaml', lines(folder.files.has('/shop/pnpm-lock.yaml') ? 0 : 6000))
      else await folder.read(text, first === 'CHECK' ? 'CHECK-9' : 'CHECK-8')
      await folder.send(text.replaceAll('CHECK', first), '')
      if (way === 'thorough') await folder.send(text.replaceAll('CHECK', second), theirs)
      for (const name of way === 'thorough' ? [first, second] : [first]) await folder.answer(name, 'A sum is 2 cents short.')
      await folder.wait()
      await folder.wake(first, `Mended at ${folder.change(path, lines(count + 60))}.`)
      await folder.answer(first, 'It adds up.')
      await folder.wait()
    }
    const askedFor = async (name: string): Promise<void> => {
      const early = await folder.call('end')
      expect([what, early.exitCode, early.text.includes(`"name": "${name}"`), early.text.includes(texts.missingHarm)]).toEqual([what, 1, true, !isOwn])
      expect([what, early.text.includes("this work's own harm")]).toEqual([what, isOwn || way === 'thorough'])
      const { order } = await folder.send(early.text, isOwn ? theirs : '')
      expect([what, order.includes(`make this happen: ${isOwn ? 'a wrong sum' : 'I am told that everything is finished'}`), order.includes(checkOrderTexts.all)]).toEqual([what, true, false])
      await folder.answer(name, 'It holds.')
      await folder.wait()
    }
    await check('till.ts', 'CHECK', 'CHECK-2')
    if (isAsked) await askedFor(way === 'thorough' ? 'CHECK-3' : 'CHECK-2')
    // It counts from the last check of all, and whoever looked beside that one looked at nothing of what came later.
    await check('more.ts', 'CHECK-5', 'CHECK-6')
    if (isAsked) await askedFor(way === 'thorough' ? 'CHECK-4' : 'CHECK-3')
    expect([what, (await folder.call('end')).exitCode]).toEqual([what, 0])
  }
})

test('of two with a harm beside a large check the one that never answered is asked for again', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'thorough' })
  folder.change('till.ts', lines(6000))
  await folder.read(text)
  for (const [name, own] of [['CHECK', ''], ['CHECK-2', 'Make this happen: a wrong sum.'], ['CHECK-3', texts.missingHarm]] as const) await folder.send(text.replaceAll('CHECK', name), own)
  for (const name of ['CHECK', 'CHECK-2']) await folder.answer(name, 'It adds up.')
  const early = await folder.call('end')
  // Each of the two went out, so the words go by the answers.
  expect([early.exitCode, early.text]).toEqual([1, expect.stringMatching(/Make this call, unless one with its harm has answered beside this check, [^]*"name": "CHECK-4"/)])
  await folder.send(early.text, '')
  await folder.answer('CHECK-4', 'Nothing is missing.')
  expect((await folder.call('end')).exitCode).toBe(0)
})

test('the order of a large check has its reader follow each thing that is kept, once, behind the two that Claude names, and no other order has', async () => {
  const theirs = 'Two things kept here: a payment and a booking.'
  const cases = [
    [6000, '', `\n\n${checkOrderTexts.follow}\n\n`],
    [6000, theirs, `\n\n${theirs}\n\n${checkOrderTexts.follow}\n\n`],
    // Of a review orchestra knows no size.
    [5000, theirs, `\n\n${theirs}\n\n${checkOrderTexts.follow}\n\n`],
    [5000, '', null],
    [6000, 'Make this happen: a wrong sum.', null],
  ] as const
  for (const [count, own, part] of cases) {
    const folder = folderOf()
    const { text } = await folder.call('open', { ...wish, way: 'simple' })
    folder.change('till.ts', lines(count))
    await folder.read(text)
    const { order } = await folder.send(text, own)
    expect([count, own, order.match(/^Follow each thing /gm)?.length, order.includes(part ?? checkOrderTexts.all)]).toEqual([count, own, part === null ? undefined : 1, !own.startsWith('Make')])
    if (own !== '') continue
    // Whoever looks at the repair in place of the first is no such reader, however long it is.
    await folder.answer('CHECK', 'A sum is 2 cents short.')
    const mended = folder.change('more.ts', lines(6000))
    await folder.rest('CHECK')
    const again = await folder.send((await folder.wake('CHECK', `Mended at ${mended}.`)) ?? '', '')
    expect([count, again.order.includes('CHECK checked this work before you'), again.order.includes('Follow each thing')]).toEqual([count, true, false])
  }
})

test('the repair after the check of a later part is looked at once, by the first who checked that part', async () => {
  const folder = folderOf()
  await checked(folder, 'It adds up.')
  const { text } = await folderOf().call('open', { ...wish, way: 'simple' })
  await folder.wait()
  folder.change('more.ts', lines(400))
  for (const name of ['CHECK-2', 'CHECK-3']) await folder.send(text.replaceAll('CHECK', name), '')
  for (const name of ['CHECK-3', 'CHECK-2']) await folder.answer(name, 'A sum is 2 cents short.')
  await folder.wait()
  const mended = folder.change('more.ts', lines(451))
  expect(await folder.call('end')).toEqual({ exitCode: 1, text: expect.stringContaining(texts.lookAgain('CHECK-2', 51, mended)) })
  await folder.wake('CHECK-2', `Mended at ${mended}.`)
  await folder.answer('CHECK-2', 'It adds up.')
  folder.change('more.ts', lines(751))
  expect((await folder.call('end')).exitCode).toBe(0)
})

test('what was built after two checks or after the look at a wish gets one further check where it is more than a repair, and what that brings gets nobody fresh', async () => {
  const { text } = await folderOf().call('open', { ...wish, way: 'simple' })
  for (const last of ['a second check', 'a wish'] as const) {
    const folder = folderOf()
    await checked(folder, 'A sum is 2 cents short.')
    await folder.wait()
    if (last === 'a wish') await folder.call('open', { work: 'shop', request: ['And coffee.'] })
    const seen = folder.change('till.ts', lines(90))
    if (last === 'a wish') await folder.wake('CHECK', `The wish stands at ${seen}.`)
    else await folder.send(text.replaceAll('CHECK', 'CHECK-2'), 'The newest part is the sums.')
    await folder.answer(last === 'a wish' ? 'CHECK' : 'CHECK-2', 'It adds up.')
    folder.change('more.ts', lines(301))
    const early = await folder.call('end')
    expect([last, early.exitCode, early.text]).toEqual([last, 1, expect.stringContaining('Nobody who did not build it has checked what was built after the last check yet, more than about 300 lines.')])
    const { order } = await folder.send(early.text, '')
    for (const part of [checkOrderTexts.further(seen), checkOrderTexts.allSince(seen, folder.git('rev-parse', 'HEAD'))]) expect(order).toContain(`\n\n${part}\n\n`)
    const further = /"name": "([^"]+)"/.exec(early.text)?.[1] ?? ''
    await folder.answer(further, 'A sum is 2 cents short.')
    await folder.wait()
    const mended = folder.change('more.ts', lines(900))
    if (last === 'a second check') {
      expect(await folder.call('end')).toEqual({ exitCode: 1, text: expect.stringContaining(texts.lookAgain(further, 599, mended)) })
      await folder.wake(further, `Mended at ${mended}.`)
      await folder.answer(further, 'It adds up.')
      folder.change('more.ts', lines(1499))
    }
    expect(await folder.call('end')).toEqual({ exitCode: 0, text: expect.stringContaining(texts.since(599, ['more.ts'])) })

    const short = folderOf()
    await checked(short, 'A sum is 2 cents short.')
    await short.wait()
    if (last === 'a wish') await short.call('open', { work: 'shop', request: ['And coffee.'] })
    await short.wake('CHECK', `It stands at ${short.change('till.ts', lines(90))}.`)
    await short.answer('CHECK', 'It adds up.')
    short.change('more.ts', lines(300))
    expect([last, (await short.call('end')).exitCode]).toEqual([last, 0])
  }
})

// Whoever reads how the work is made

test('whoever read how the work is made checked nothing: the end, the order of the check and a later wish pass them over', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  folder.change('till.ts', lines(3))
  await folder.send(text.replaceAll('CHECK', 'CHECK-2'), howMadeLine)
  await folder.answer('CHECK-2', 'The till adds up twice.')
  const early = await folder.call('end')
  expect([early.exitCode, early.text]).toEqual([1, expect.stringMatching(/^Nobody who did not build it has checked it yet\.[^]*"name": "CHECK",/)])
  const { order } = await folder.send(early.text, '')
  expect([order.includes(`\n\n${checkOrderTexts.all}\n\n`), order.includes('It was checked before')]).toEqual([true, false])
  await folder.answer('CHECK', 'It adds up.')
  // The name of a reader is taken all the same, also where it went out last.
  await folder.wait()
  await folder.send(text.replaceAll('CHECK', 'CHECK-3'), howMadeLine)
  await folder.answer('CHECK-3', 'Nothing is worth a change.')
  folder.change('more.ts', lines(fewestInPart))
  expect((await folder.call('end')).text).toContain('"name": "CHECK-4"')
  const ended = await folder.call('end', { endsWork: 'Good enough.' })
  expect(ended.text).toContain(texts.checked(1, folder.git('rev-parse', 'HEAD~1'), null, null))
  expect((await folder.call('open', { work: 'shop', request: ['And coffee.'] })).text).toContain('send `CHECK`, who knows the work')
})

test('at the level `thorough` whoever read how the work is made is no second one who checks', async () => {
  const folder = folderOf()
  await checked(folder, 'It adds up.', { way: 'thorough' })
  const { text } = await folderOf().call('open', wish)
  await folder.send(text.replaceAll('CHECK', 'CHECK-2'), howMadeLine)
  await folder.answer('CHECK-2', 'The till adds up twice.')
  expect(await folder.call('end')).toEqual({ exitCode: 1, text: texts.oneMore('CHECK-3') })
})

test('a message goes to whoever read how the work is made, however dear they are to wake', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  folder.change('till.ts', lines(3))
  await folder.send(text, howMadeLine)
  await folder.answer('CHECK', 'The till adds up twice.')
  folder.change('till.ts', lines(4))
  await folder.rest('CHECK')
  expect(await folder.wake('CHECK', 'Where is the second one?')).toBeNull()
})

test('whoever reads how the work is made gets an order of its own, also where nothing changed yet', async () => {
  for (const isBuilt of [true, false]) {
    const folder = folderOf()
    folder.files.set('/shop/.claude/orchestra/goals.md', 'No second currency.\n')
    const { text } = await folder.call('open', { ...wish, way: 'simple' })
    await folder.call('rule', { question: 'With tax?', words: 'Yes.', reach: 'work' })
    const began = folder.git('rev-parse', 'HEAD')
    // So large that a check would follow each thing, and that Claude would hear of it.
    if (isBuilt) folder.change('till.ts', lines(mostLines + 1))
    // What stood behind the prompt of a check does not count for it.
    const { order, deny, context } = await folder.send(text, `${checkOrderTexts.further(began)}\n${howMadeLine}`)
    const parts = [
      checkOrderTexts.opening(isBuilt ? checkOrderTexts.commit(folder.git('rev-parse', 'HEAD'), began) : checkOrderTexts.noCommit('/shop', false), null),
      checkOrderTexts.request(folder.files.get(`${shop}/request.md`) ?? ''),
      checkOrderTexts.answers([{ question: 'With tax?', answer: 'Yes.', note: null }]),
      checkOrderTexts.goals('/shop/.claude/orchestra/goals.md'),
      checkOrderTexts.howMade,
      checkOrderTexts.closing(null),
    ]
    expect([isBuilt, deny, order]).toEqual([isBuilt, null, `${parts.join('\n\n')}\n`])
    expect([isBuilt, context.includes('Such a check is due')]).toEqual([isBuilt, false])
  }
})

test('a check that had to wait keeps what stood behind its prompt, where it comes again as "Go on."', async () => {
  for (const [behind, says] of [
    [howMadeLine, checkOrderTexts.howMade],
    ['It stands in /else.', '\n\nIt stands in /else.\n\n'],
  ] as const) {
    const folder = folderOf()
    const { text } = await folder.call('open', { ...wish, way: 'simple' })
    folder.change('till.ts', lines(3))
    const hold: DispatchHold = { ask: () => Promise.resolve({ trigger: 'reset', sentence: 'The week is full.' }) }
    expect((await folder.send(text, behind, { holds: [hold] })).deny).toBe('The week is full.')
    const { order } = await folder.send(text, '', { prompt: dispatchTexts.again })
    expect([behind, order.includes(says), order.includes(dispatchTexts.again), order.includes(checkOrderTexts.all)]).toEqual([behind, true, false, behind !== howMadeLine])
  }
})

test('what to do with the points on how the work is made comes with the answer, and again past a compaction until somebody checks', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  folder.change('till.ts', lines(3))
  await folder.send(text.replaceAll('CHECK', 'CHECK-2'), howMadeLine)
  const page = `${shop}/reports/CHECK-2.1.md`
  expect(await folder.answer('CHECK-2', 'The till adds up twice.')).toBe(`${endTexts.answered('CHECK-2', 'The till adds up twice.', page)}\n\n${texts.correct('build')}`)
  await folder.wait()
  // A later answer is on a question, and names no points.
  await folder.wake('CHECK-2', 'Where is the second one?')
  await folder.answer('CHECK-2', 'In more.ts.')
  await folder.wait()
  await folder.moveOn('c-later')
  const later = await folder.call('begin')
  for (const part of [texts.correctFirst(page, 'build'), 'Once all is built and committed, make this call', '"name": "CHECK",']) expect(later.text).toContain(part)
  await folder.send(later.text, '')
  await folder.answer('CHECK', 'It adds up.')
  const { text: checkedBy } = await folder.call('begin')
  expect([checkedBy.includes(texts.correct('build')), checkedBy.includes('"name": "CHECK-3",')]).toEqual([false, true])

  // A later wish of the session that asks for the best code has the points of its own worked off, up to the message on it.
  await folder.wait()
  await folder.send(text.replaceAll('CHECK', 'CHECK-3'), howMadeLine)
  await folder.answer('CHECK-3', 'The till rounds twice.')
  expect((await folder.call('begin')).text).toContain(texts.correctFirst(`${shop}/reports/CHECK-3.1.md`, 'build'))
  await folder.wait()
  await folder.wake('CHECK', `It is made anew at ${folder.change('till.ts', lines(4))}.`)
  expect((await folder.call('begin')).text).not.toContain(texts.correct('build'))
})

test('no check of more than about 5,000 lines goes out before somebody has answered on how the work is made', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  const send = async (name: string, own = '') => (await folder.send(text.replaceAll('CHECK', name), own)).deny
  const nowIs = (status: string): void => {
    for (const one of folder.listed) if (one.name === 'CHECK-2') one.status = status
  }
  folder.change('till.ts', lines(5001))
  // The one with a harm alone would look at code that is still to be changed, too.
  for (const own of ['', 'Make this happen: a wrong sum.']) expect([own, await send('CHECK', own)]).toEqual([own, expect.stringContaining(texts.unread(null))])
  await send('CHECK-2', howMadeLine)
  nowIs('running')
  expect(await send('CHECK')).toContain(texts.unread('CHECK-2'))
  // It broke off, so somebody else has to read it.
  nowIs('killed')
  expect(await send('CHECK')).toContain(texts.unread(null))
  await send('CHECK-3', howMadeLine)
  await folder.answer('CHECK-3', 'The till adds up twice.')
  expect([await send('CHECK', 'Make this happen: a wrong sum.'), await send('CHECK-4')]).toEqual([null, null])
  await folder.answer('CHECK-4', 'It adds up.')
  await folder.call('end', { endsWork: 'Good enough.' })

  // What was read in an earlier session says nothing of this one, but whoever takes a checker's place looks at what changed alone.
  const later = (await folder.call('open', { work: 'shop', request: ['And coffee.'] })).text
  expect(later).toContain('send `CHECK-4`, who knows the work')
  const built = folder.change('more.ts', lines(5001))
  expect(await send('CHECK-5')).toContain(texts.unread(null))
  await folder.rest('CHECK-4')
  expect((await folder.send((await folder.wake('CHECK-4', `The coffee stands at ${built}.`)) ?? '', '')).deny).toBeNull()

  const small = folderOf()
  const given = (await small.call('open', { ...wish, way: 'simple' })).text
  small.change('till.ts', lines(5000))
  expect((await small.send(given, '')).deny).toBeNull()
})

test('the first answer of whoever read how the work is made is the one that counts, in whichever round it came', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  folder.change('till.ts', lines(5001))
  await folder.send(text.replaceAll('CHECK', 'CHECK-2'), howMadeLine)
  await folder.answer('CHECK-2', '', 'failed')
  expect((await folder.send(text, '')).deny).toContain(texts.unread(null))
  const told: boolean[] = []
  const say = async (message: string, answer: string): Promise<void> => {
    await folder.wake('CHECK-2', message)
    told.push((await folder.answer('CHECK-2', answer)).includes('Of each point above decide'))
  }
  await say('Go on.', 'The till adds up twice.')
  await say('Where is the second one?', 'In more.ts.')
  // The points stand though a later round breaks off.
  await folder.wake('CHECK-2', 'And the third?')
  await folder.answer('CHECK-2', '', 'failed')
  expect((await folder.send(text, '')).deny).toBeNull()
  await folder.answer('CHECK', 'It adds up.')
  await say('What did you mean by the first?', 'The sum.')
  expect(told).toEqual([true, false, false])
})

test('a work in which nothing was worth a change ends though nobody checked it, once somebody has read how it is made', async () => {
  const first = folderOf()
  const { text } = await first.call('open', { ...wish, request: ['Improve the code.'], way: 'simple' })
  const later = folderOf()
  await checked(later, 'It adds up.')
  await later.call('end')
  await later.wait()
  await later.call('open', { work: 'shop', request: ['Make the code as good as you can.'] })
  for (const [what, folder, given] of [
    ['a first work', first, text],
    ['a later wish', later, text.replaceAll('CHECK', 'CHECK-2')],
  ] as const) {
    expect([what, (await folder.call('end')).exitCode]).toEqual([what, 1])
    await folder.read(given.replaceAll('CHECK-2', 'CHECK'))
    expect([what, await folder.call('end')]).toEqual([what, { exitCode: 0, text: expect.stringContaining(texts.notChecked) }])
  }
})

test('a reader that was cut off is named with the call that sends another, until somebody was sent to check', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  folder.change('till.ts', lines(120))
  await folder.send(text.replaceAll('CHECK', 'CHECK-2'), howMadeLine)
  const isNamed = async (): Promise<boolean> => (await folder.call('begin')).text.includes('`CHECK-2` was to read how the work is made')
  for (const one of folder.listed) one.status = 'running'
  expect(await isNamed()).toBe(false)
  await folder.moveOn('c-later')
  expect(await isNamed()).toBe(true)
  await folder.send(text, '')
  expect(await isNamed()).toBe(false)
})

test('a harm goes before what an earlier call by the same name had waited for', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'thorough' })
  folder.change('till.ts', lines(3))
  const hold: DispatchHold = { ask: () => Promise.resolve({ trigger: 'reset', sentence: 'The week is full.' }) }
  const second = text.replaceAll('CHECK', 'CHECK-2')
  await folder.send(second, howMadeLine, { holds: [hold] })
  await folder.send(text, '')
  await folder.answer('CHECK', 'It adds up.')
  expect((await folder.call('end')).text).toBe(texts.oneMore('CHECK-2'))
  const { order } = await folder.send(second, 'Make this happen: a wrong sum.')
  expect([order.includes(checkOrderTexts.oneHarm('a wrong sum', false)), order.includes(checkOrderTexts.howMade)]).toEqual([true, false])
  await folder.answer('CHECK-2', 'It adds up.')
  expect((await folder.call('end')).exitCode).toBe(0)
})

test('in a review the points on how it is made change nothing, and once it builds they are worked off', async () => {
  for (const kind of ['question', 'build']) {
    const folder = folderOf()
    const { text } = await folder.call('open', { ...wish, kind, way: 'simple' })
    await folder.send(text.replaceAll('CHECK', 'CHECK-2'), howMadeLine)
    const said = [await folder.answer('CHECK-2', 'The till adds up twice.'), (await folder.call('begin')).text]
    expect([kind, said.map((one) => one.includes('change it in all its places'))]).toEqual([kind, [kind === 'build', kind === 'build']])
    expect([kind, said.map((one) => one.includes('Change nothing'))]).toEqual([kind, [kind !== 'build', kind !== 'build']])
    expect([kind, said.every((one) => one.includes(`${shop}/reports/CHECK-2.1.md`))]).toEqual([kind, true])
    await folder.call('open', { work: 'shop', kind: 'build', request: ['Mend it.'] })
    expect([kind, (await folder.call('begin')).text.includes('change it in all its places')]).toEqual([kind, true])
  }
})

test('what was found is to be corrected where the work builds, and else goes into the answer alone', async () => {
  for (const kind of ['question', 'research', 'build']) {
    const folder = folderOf()
    const { text } = await folder.call('open', { ...wish, kind, way: 'simple' })
    if (kind === 'build') folder.change('till.ts', lines(20))
    await folder.send(text, '')
    await folder.answer('CHECK', 'The till adds up twice.')
    const said = (await folder.call('begin')).text
    expect([kind, said.includes('and correct what of it is true'), said.includes('into your answer, also where that stands in a file, and change nothing else')]).toEqual([kind, kind === 'build', kind !== 'build'])
  }
})

test('a correction in no commit is named at the end, also in a file that held changes of the person at the start', async () => {
  const folder = folderOf()
  folder.files.set('/shop/a.txt', 'mine\n')
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  await folder.send(text.replaceAll('CHECK', 'CHECK-2'), howMadeLine)
  await folder.answer('CHECK-2', 'a.txt says it twice.')
  folder.files.set('/shop/a.txt', 'mine, made anew\n')
  const ended = await folder.call('end')
  expect([ended.exitCode, ended.text]).toEqual([0, expect.stringContaining(texts.inNoCommit(['a.txt']))])
})

test("the person's yes to a large check that nobody read before holds until the check goes out", async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  folder.change('till.ts', lines(6000))
  await folder.call('override', { reason: 'Most of it is a table.' })
  const hold: DispatchHold = { ask: () => Promise.resolve({ trigger: 'reset', sentence: 'The week is full.' }) }
  expect((await folder.send(text, '', { holds: [hold] })).deny).toBe('The week is full.')
  expect((await folder.send(text, '')).deny).toBeNull()
})

test('a check that is large by itself waits for a reader of its own, also where an earlier part was read and checked', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'simple' })
  folder.change('till.ts', lines(300))
  await folder.read(text)
  await folder.wait()
  await folder.send(text, '')
  await folder.answer('CHECK', 'It adds up.')
  await folder.wait()
  await folder.call('open', { work: 'shop', request: ['And the whole warehouse.'] })
  folder.change('more.ts', lines(6000))
  const due = (await folder.call('end')).text
  expect((await folder.send(due, '')).deny).toContain(texts.unread(null))
  await folder.send(due.replaceAll('CHECK-2', 'CHECK-3'), howMadeLine)
  await folder.answer('CHECK-3', 'The warehouse counts twice.')
  expect((await folder.send(due, '')).deny).toBeNull()
})

test('`override` lets one large check go out unread, and the others behind it, and says where the log could not hold it', async () => {
  for (const isLogged of [true, false]) {
    const folder = folderOf()
    const { text } = await folder.call('open', { ...wish, way: 'simple' })
    folder.change('till.ts', lines(6000))
    await folder.call('override', { reason: 'Most of it is a table.' })
    const log = `${shop}/log/0001.jsonl`
    if (!isLogged) folder.holdFile(log, 'EPERM', 1000)
    const { deny, context } = await folder.send(text, '')
    expect([isLogged, deny, context.includes(storeTexts.held(log))]).toEqual([isLogged, null, !isLogged])
    expect([isLogged, (await folder.send(text.replaceAll('CHECK', 'CHECK-2'), 'Make this happen: a wrong sum.')).deny]).toEqual([isLogged, null])
  }
})

// Whoever checked and is dear to wake

test('a long repair is looked at by a fresh agent where the one who checked is dear to wake, and by that one below either limit', async () => {
  const folder = folderOf()
  const seen = await checked(folder, 'A sum is 2 cents short.')
  const mended = folder.change('till.ts', lines(60))
  expect((await folder.call('end')).text).toContain(texts.lookAgain('CHECK', 57, mended))
  const message = `The sums are mended at ${mended}. Try three cups again.`
  await folder.rest('CHECK')
  const held = (await folder.wake('CHECK', message)) ?? ''
  for (const part of [freshCheckTexts.rests('CHECK'), 'The order of CHECK-2 will hold your message']) expect(held).toContain(part)
  expect(folder.files.has(`${shop}/reports/CHECK.2.md`)).toBe(false)

  const { order } = await folder.send(held, '')
  for (const part of ['CHECK checked this work before you', `\`\`\`\n${message}\n\`\`\``, `\`${shop}/reports/CHECK.1.md\``, checkOrderTexts.changed(seen, mended)]) expect(order).toContain(part)
  expect(order).not.toContain(checkOrderTexts.all)
  await folder.answer('CHECK-2', 'It adds up.')
  // Its look is the one at the repair, so that nobody is asked for what it brings.
  folder.change('till.ts', lines(120))
  expect(await folder.call('end')).toEqual({ exitCode: 0, text: expect.stringContaining(texts.since(60, ['till.ts'])) })

  for (const [tokens, minutes] of [[100_000, 60], [900_000, 4.9]] as const) {
    const other = folderOf()
    await checked(other, 'A sum is 2 cents short.')
    const again = `Mended at ${other.change('till.ts', lines(60))}.`
    await other.rest('CHECK', tokens, minutes)
    expect([tokens, await other.wake('CHECK', again)]).toEqual([tokens, null])
  }
})

test('a file that the message to an earlier checker names counts as named to whoever comes in its place', async () => {
  const folder = folderOf()
  await checked(folder, 'It adds up.')
  expect((await folder.call('end')).exitCode).toBe(0)
  await folder.wait()
  await folder.call('open', { work: 'shop', request: ['And coffee.'] })
  folder.files.set('/shop/loose.ts', 'new\n')
  const wished = folder.change('till.ts', lines(60))
  await folder.rest('CHECK')
  await folder.send((await folder.wake('CHECK', `The wish stands at ${wished}, and its prices in loose.ts.`)) ?? '', '')
  await folder.answer('CHECK-2', 'It adds up.')
  expect((await folder.call('end')).text).toContain(texts.toldOf(['loose.ts']))
})

test('one that Claude Code lists no longer is judged by its size and its time as it ended', async () => {
  for (const [tokens, minutes, isHeld] of [[120_000, 6, true], [120_000, 4, false], [90_000, 6, false]] as const) {
    const folder = folderOf()
    const { text } = await folder.call('open', { ...wish, way: 'simple' })
    folder.change('till.ts', lines(3))
    await folder.send(text, '')
    await folder.rest('CHECK', tokens, 0)
    await folder.answer('CHECK', 'A sum is 2 cents short.')
    folder.listed.splice(0)
    for (let gone = 0; gone < minutes; gone += 1) await folder.wait()
    const held = await folder.wake('CHECK', `Mended at ${folder.change('till.ts', lines(60))}.`)
    expect([tokens, minutes, held !== null]).toEqual([tokens, minutes, isHeld])
  }
})

test('the way past it sends the message to the one who checked, and a question of its own is answered to it', async () => {
  const folder = folderOf()
  await checked(folder, 'A sum is 2 cents short.')
  const message = `Mended at ${folder.change('till.ts', lines(60))}.`
  await folder.rest('CHECK')
  expect(await folder.wake('CHECK', message)).toContain('was not sent to CHECK')
  await folder.call('override', { reason: 'It knows the sums.' })
  expect(await folder.wake('CHECK', message)).toBe(null)

  const asking = folderOf()
  await checked(asking, 'A sum is 2 cents short.')
  asking.change('till.ts', lines(60))
  await asking.rest('CHECK')
  asking.files.set(`${shop}/ledger/0001.jsonl`, `${JSON.stringify({ id: 'L-1', at, event: 'open', kind: 'question', text: 'With tax?', holder: 'coordinator', agent: 'CHECK' })}\n`)
  expect(await asking.wake('CHECK', 'With tax.')).toBe(null)
})

test('a later wish is checked by a fresh agent where the one who knows the work is dear to wake, and the next one goes to that agent', async () => {
  const folder = folderOf()
  const seen = await checked(folder, 'It adds up.')
  await folder.call('end')
  await folder.call('open', { work: 'shop', request: ['And coffee.'], way: 'thorough' })
  const built = folder.change('more.ts', lines(60))
  const copy = '/shop/.claude/worktrees/agent-a-CHECK/.git'
  await folder.rest('CHECK')
  const held = (await folder.wake('CHECK', wishTexts.message('And coffee.', seen, built))) ?? ''
  // No copy is made for one that is not woken.
  expect([held.includes('"CHECK-2"'), folder.files.has(copy)]).toEqual([true, false])
  expect((await folder.send(held, '')).order).toContain(checkOrderTexts.changed(seen, built))
  await folder.answer('CHECK-2', 'Coffee is dear.')
  // It stands for the one agent that a wish needs at `thorough` too.
  folder.change('more.ts', lines(120))
  expect((await folder.call('end')).exitCode).toBe(0)

  const { text } = await folder.call('open', { work: 'shop', request: ['And cocoa.'], way: 'simple' })
  expect(text).toContain('send `CHECK-2`, who knows the work')
  folder.change('cocoa.ts', lines(3))
  expect((await folder.call('end')).text).toContain('send `CHECK-2`, who knows the work')
})

test('a message that a hold kept back closes once a fresh agent has it, and another one waits on', async () => {
  const folder = folderOf()
  await checked(folder, 'A sum is 2 cents short.')
  const message = `Mended at ${folder.change('till.ts', lines(60))}.`
  const file = `${shop}/messages/CHECK.md`
  const [earlier, other] = [at, '2026-01-02T03:05:05+00:00']
  folder.files.set(file, [[earlier, message], [other, 'Is it dear?']].map(([at = '', text = '']) => `## ${at} · round 2 · coordinator\n\n\`\`\`\n${text}\n\`\`\`\n`).join(''))
  const entry = (id: string, at: string): string =>
    `${JSON.stringify({ id, at, event: 'open', kind: 'message', text: holdTexts.message('CHECK', file, at), holder: 'coordinator', trigger: 'go-on', agent: 'CHECK', messageAt: at })}\n`
  folder.files.set(`${shop}/ledger/0001.jsonl`, entry('L-1', earlier) + entry('L-2', other))
  await folder.rest('CHECK')
  expect(await folder.wake('CHECK', message)).toContain(freshCheckTexts.rests('CHECK'))
  const closes = [...folder.files].flatMap(([path, text]) => (path.startsWith(`${shop}/ledger/`) ? text.trim().split('\n') : [])).map((line) => JSON.parse(line) as JsonObject)
  expect(closes.filter(({ event }) => event === 'close')).toEqual([expect.objectContaining({ id: 'L-1', how: 'moot' })])
})

test('a page that still waits is named with each question that stands in no list, and one that was answered is not', async () => {
  const round = (state: 'waiting' | 'answered' | 'replaced', number = 1) => ({
    ...{ round: number, at, state, ruling: null },
    items: [{ number: 1, kind: 'approve', question: `Is header ${String(number)} right?` }, { number: 2, kind: 'choose', question: 'Blue or red?', entry: 'L-1' }],
  })
  const askedOn = (link: string | null, ...rounds: readonly ReturnType<typeof round>[]) => ({
    [`${shop}/asked/aaaa.json`]: JSON.stringify({ format: 1, page: 'aaaa', session: 'shop-1', link, rounds }),
  })
  const link = 'https://claude.ai/header'
  const file = '/home/ada/.cache/orchestra/shop/shop-1/pages/aaaa-2.html'
  const unless = 'unless you have already answered it in the chat'
  for (const [name, files, waits] of [
    ['published', askedOn(link, round('waiting')), `- 1 question waits for you on this page, ${unless}: ${link}`],
    ['a file alone', { ...askedOn(null, round('replaced'), round('waiting', 2)), [file]: 'A page' }, `- 1 question waits for you on this page, ${unless}: ${file}`],
    ['a file that is gone', askedOn(null, round('waiting')), `- 1 question waits for you on a page, ${unless}. If you no longer find it, ask Claude for it.`],
    ['answered', askedOn(link, round('answered')), null],
  ] as const) {
    const folder = folderOf()
    await checked(folder, 'It adds up.')
    const question = { id: 'L-1', at, event: 'open', kind: 'question', text: 'Blue or red?', holder: 'person' }
    for (const [path, text] of Object.entries({ [`${shop}/ledger/0001.jsonl`]: `${JSON.stringify(question)}\n`, ...files })) folder.files.set(path, text)
    const { text, exitCode } = await folder.call('end')
    expect([name, exitCode, text.split('Blue or red?').length]).toEqual([name, 0, 2])
    const own = `  - Is header ${name === 'a file alone' ? '2' : '1'} right?`
    if (waits === null) expect([name, text.includes('right?')]).toEqual([name, false])
    else expect([name, text]).toEqual([name, expect.stringContaining(`${waits}\n  ${endWaitingTexts.answer}\n${own}`)])
  }
})

test('a fresh agent in place of one with a harm alone has that harm, and one in place of a further check sends out nobody fresh', async () => {
  const folder = folderOf()
  const { text } = await folder.call('open', { ...wish, way: 'thorough' })
  folder.change('till.ts', lines(3))
  await folder.send(text, '')
  await folder.send(text.replaceAll('CHECK', 'CHECK-2'), 'Make this happen: a wrong sum.')
  for (const name of ['CHECK', 'CHECK-2']) await folder.answer(name, 'A sum is 2 cents short.')
  const mended = folder.change('till.ts', lines(60))
  await folder.rest('CHECK-2')
  const { order } = await folder.send((await folder.wake('CHECK-2', `Mended at ${mended}.`)) ?? '', '')
  expect([order.includes(checkOrderTexts.oneHarm('a wrong sum', false)), order.includes('look for what the change broke elsewhere')]).toEqual([true, false])
  await folder.answer('CHECK-3', 'It adds up.')
  // That is no look at the repair of the whole.
  expect((await folder.call('end')).text).toContain(texts.lookAgain('CHECK', 57, mended))

  const parts = folderOf()
  await checked(parts, 'It adds up.')
  await parts.wait()
  const second = parts.change('till.ts', lines(90))
  await parts.send((await folderOf().call('open', { ...wish, way: 'simple' })).text.replaceAll('CHECK', 'CHECK-2'), '')
  await parts.answer('CHECK-2', 'It adds up.')
  parts.change('more.ts', lines(301))
  await parts.wait()
  expect((await parts.send((await parts.call('end')).text, '')).order).toContain(checkOrderTexts.further(second))
  await parts.answer('CHECK-3', 'A sum is 2 cents short.')
  const repaired = parts.change('more.ts', lines(700))
  await parts.wait()
  await parts.rest('CHECK-3')
  await parts.send((await parts.wake('CHECK-3', `Mended at ${repaired}.`)) ?? '', '')
  await parts.answer('CHECK-4', 'It adds up.')
  parts.change('more.ts', lines(1200))
  expect((await parts.call('end')).exitCode).toBe(0)
})
