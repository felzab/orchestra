// What `end` asks, in which order it goes, how it is taken up again, and how a work ends.
import type { AgentStatus, EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Helper, Plan, Session, Work } from '../mod/core/records.ts'
import type { Answer, Caller, EndPart, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { endParts } from '../mod/ops/end-parts.ts'
import { end } from '../mod/ops/end.ts'
import { note } from '../mod/ops/note.ts'
import { askAboutReading } from '../mod/text/covered.ts'
import { writePage } from '../mod/text/end-note.ts'
import { askAboutAgents, askAboutReports, askAboutStages, endPartTexts } from '../mod/text/end-parts.ts'
import { endPlanStep } from '../mod/text/end-plan.ts'
import { readingStep } from '../mod/text/end-reading.ts'
import { endSteps, endTexts } from '../mod/text/end.ts'
import { askAboutFinal } from '../mod/text/final.ts'
import { handbackTexts } from '../mod/text/handback.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { simpleSteps } from '../mod/text/simple.ts'
import { stopTexts } from '../mod/text/stop.ts'
import { agentFiles, callOf, cutAt, data, faultsIn, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'
import { loadLimit } from './engine.ts'

const shop = `${data}/shop`
const at = recorded.createdAt
const treeOf = (agentId: string): string => `/shop/.claude/worktrees/agent-${agentId}`
const jsonLines = (lines: readonly object[]): string => lines.map((line) => `${JSON.stringify(line)}\n`).join('')

const planned = (name: string, state: Plan['sessions'][0]['state'] = 'planned'): Plan['sessions'][0] => ({
  number: 2,
  name,
  state,
  specification: null,
  preconditions: [],
})
const requirement = {
  id: 'REQ-1',
  statement: 'It counts stock.',
  source: 'sentence 1',
  proof: 'A test',
  kind: 'test' as const,
  session: 'shop-1',
}

interface Given {
  readonly session?: Partial<Session>
  readonly work?: Partial<Work>
  readonly plan?: Partial<Plan>
  readonly files?: Readonly<Record<string, string>>
  readonly answers?: readonly string[]
}

/** A project in whose session `shop-1` this conversation works. `end` has every part of the program's own. */
function project({ session, work, plan, files = {}, answers = [] }: Given = {}) {
  const mine = worked(me, {
    ...cutAt('0a1b2c3', { isBranchOurs: false }),
    conversations: [{ id: me, title: null, since: at }],
    ...session,
  })
  const record = JSON.parse(mine.files?.[`${shop}/work.json`] ?? '') as Work
  const engine = inProject(
    makeCaller({
      answers,
      files: {
        ...mine.files,
        [`${shop}/work.json`]: JSON.stringify({ ...record, ...work }),
        [`${shop}/plan.json`]: JSON.stringify({ format: 1, sessions: [], ...plan }),
        [`${shop}/request.md`]: '',
        ...files,
      },
    }),
  )
  engine.made.run('/shop', ['switch', '-c', 'shop-1'])
  const listed: { id: string; status: AgentStatus; type: string }[] = []
  const called: JsonObject[] = []
  /** What becomes of a call of `TaskStop`. */
  const stops: { answer: (id: string) => { readonly deny?: string } } = {
    answer: (id) => {
      for (const one of listed) if (one.id === id) one.status = 'killed'
      return {}
    },
  }
  const $ = {
    ...engine.$,
    agent: { list: () => Promise.resolve(listed) },
    session: { ...engine.$.session, surfaces: () => Promise.resolve([]) },
    tool: {
      ...engine.$.tool,
      call: (call: JsonObject & { readonly task_id?: string }) => {
        called.push(call)
        return Promise.resolve(call.tool === 'TaskStop' ? stops.answer(call.task_id ?? '') : {})
      },
    },
  } as unknown as EngineInterface
  const read = (name: string): unknown => JSON.parse(engine.files.get(`${shop}/${name}`) ?? '')
  return {
    ...engine,
    $,
    listed,
    called,
    stops,
    /** An agent that is at work and has a tree of its own. */
    addAgent: (agentId: string, name: string, change: Partial<Helper> = {}) => {
      engine.made.run('/shop', ['worktree', 'add', '-b', `worktree-agent-${agentId}`, treeOf(agentId)])
      for (const [path, text] of Object.entries(agentFiles(agentId, name, change))) engine.files.set(path, text)
    },
    work: () => read('work.json') as Work,
    /** The full version of the handback, as it is kept. */
    whole: () => engine.files.get(`${shop}/handbacks/shop-1.md`) ?? '',
    states: () => (read('plan.json') as Plan).sessions.map(({ state }) => state),
    /** What the log holds of the person's words at an end. */
    steps: () =>
      (engine.files.get(`${shop}/log/0001.jsonl`) ?? '')
        .split('\n')
        .filter((line) => line.includes('"kind":"ending"'))
        .map((line) => JSON.parse(line) as { readonly step: string; readonly words: string }),
    end: (
      input: JsonObject = {},
      parts: readonly EndPart[] = endParts($),
      { caller = 'coordinator', engine: own = $ }: {
        readonly caller?: Caller
        readonly engine?: EngineInterface
      } = {},
    ): Promise<Answer> =>
      answerCall(own, { operations: [end(own, parts)] }, callOf('end', caller, input), { ...run }),
  }
}

test('a part of each sort is asked at its place, and with none of them the end goes without', async () => {
  const bar: EndPart = { kind: 'bar', name: 'planted bar', ask: () => Promise.resolve('The bar holds.') }
  const section: EndPart = { kind: 'section', name: 'planted section', text: () => Promise.resolve('The section.') }
  const settled: string[] = []
  const question: EndPart = {
    kind: 'question',
    name: 'planted question',
    ask: () =>
      Promise.resolve({
        question: 'Blue or red?',
        options: ['Blue', 'Red'],
        settle: (words) => {
          settled.push(words)
          return Promise.resolve(words === 'Red' ? 'Red keeps it open.' : null)
        },
      }),
  }
  const answers = ['Blue']
  const cases: readonly (readonly [readonly EndPart[], readonly string[], number, string, readonly string[]])[] = [
    [[], [], 0, endTexts.workEnded('shop'), []],
    [[bar, question, section], [], 1, 'The bar holds.', []],
    [[section], [], 0, `${endTexts.workEnded('shop')}\n\nThe section.`, []],
    [[question], answers, 0, endTexts.workEnded('shop'), ['Blue or red?']],
    [[question, section], ['Red'], 1, 'Red keeps it open.', ['Blue or red?']],
  ]
  for (const [parts, given, exitCode, text, asked] of cases) {
    const one = project({ answers: given })
    expect(await one.end({}, parts)).toEqual({ exitCode, text })
    expect(one.asked).toEqual([...asked])
    expect(typeof one.work().sessions[0]?.end).toBe(exitCode === 0 ? 'string' : 'object')
    if (given === answers) expect(one.steps()[0]).toMatchObject({ step: 'planted question', words: 'Blue' })
  }
  expect(settled).toEqual(['Blue', 'Red'])
  // No agent is stopped for an end the plan refuses, and the reader finds the note written.
  const asked = endParts(project().$).flatMap(({ kind, name }) => (kind === 'section' ? [] : [name]))
  expect(asked).toEqual([endPlanStep, askAboutStages, askAboutAgents, askAboutReports, askAboutReading, askAboutFinal, writePage, readingStep, simpleSteps.askCheck])
})

test('the steps go in one order, and a call cut off behind any of its writes is taken up by the next', { timeoutMs: loadLimit }, async () => {
  const entry = { id: 'L-1', at, event: 'open', kind: 'step', text: 'Call the bank', holder: 'person' }
  const open = () => {
    const one = project({
      plan: { sessions: [planned('shop-1', 'running')] },
      files: { [`${shop}/ledger/0001.jsonl`]: jsonLines([entry]) },
    })
    one.addAgent('a7', 'S1-BUILD', { state: 'reported' })
    return { ...one, parts: endParts(one.$).filter(({ kind }) => kind === 'section') }
  }
  const left = (one: ReturnType<typeof open>): number => [...one.files.keys()].filter((path) => /\/waiting\//.test(path)).length
  /** What is done: the copy is gone, the list holds what is open, the end stands in the work, and it stands in the plan. */
  const done = (one: ReturnType<typeof open>): string =>
    [
      one.made.commitOf('worktree-agent-a7') === null,
      left(one) === 1,
      one.work().end !== null && one.work().sessions[0]?.end === one.work().end?.at,
      one.states()[0] === 'ended',
    ]
      .map(Number)
      .join('')

  const stood = new Set<string>()
  let isCut = true
  for (let cut = 0; isCut; cut += 1) {
    const one = open()
    let calls = 0
    // From this call on nothing is written and no program runs, as after a kill.
    const alive = <T>(work: () => Promise<T>): Promise<T> =>
      (calls += 1) > cut ? Promise.reject(new Error('killed')) : work()
    const { fs, process } = one.$
    const cutOff = {
      ...one.$,
      fs: {
        ...fs,
        write: (...given: Parameters<typeof fs.write>) => alive(() => fs.write(...given)),
        rename: (...given: Parameters<typeof fs.rename>) => alive(() => fs.rename(...given)),
      },
      process: { run: (...given: Parameters<typeof process.run>) => alive(() => process.run(...given)) },
    } as unknown as EngineInterface
    await one.end({}, one.parts, { engine: cutOff })
    isCut = calls > cut
    stood.add(done(one))
    const { end: before } = one.work()

    const second = await one.end({}, one.parts)
    expect([cut, second.exitCode, done(one)]).toEqual([cut, 0, '1111'])
    if (before !== null) expect([cut, one.work().end]).toEqual([cut, before])

    // The handback the person never saw is given again, and once more it is the same.
    const settled = one.work()
    const third = await one.end({}, one.parts)
    expect([cut, third, one.work()]).toEqual([cut, second, settled])
    expect(third.text).toContain(handbackTexts.short.workEnded('shop', null))
    expect(third.text).toContain(`\n- Call the bank.\n`)
  }
  expect([...stood]).toEqual(['0000', '1000', '1100', '1110', '1111'])
})

test('with agents at work the person says what becomes of them, and without an answer none is stopped', async () => {
  const { wait, stop, stay } = endPartTexts
  const names = ['S1-BUILD', 'S2-BUILD']
  const running = endTexts.running('shop-1', names)
  const cases: readonly (readonly [string, readonly string[], string | null])[] = [
    ['nobody', [], running],
    ['wait', [wait], running],
    ['stay', [stay], endPartTexts.stays],
    ['own words', ['Only the second'], `${running}\n\n${endPartTexts.answered('Only the second')}`],
    ['stop', [stop], null],
    ['one goes on', [stop], endPartTexts.notAllStopped('shop-1')],
  ]
  for (const [name, answers, says] of cases) {
    const one = project({ answers })
    for (const [index, agent] of names.entries()) {
      const agentId = `a${String(index + 7)}`
      one.addAgent(agentId, agent)
      one.listed.push({ id: agentId, status: 'running', type: 'orchestra:writer' })
    }
    // The first has changed something, the second nothing.
    one.files.set(`${treeOf('a7')}/own.ts`, 'new\n')
    const { answer } = one.stops
    if (name === 'one goes on') one.stops.answer = (id) => (id === 'a8' ? { deny: 'It is busy.' } : answer(id))
    const { exitCode, text } = await one.end()
    expect([name, one.asked]).toEqual([name, [endPartTexts.question('shop-1', null, names)]])
    const stopped = one.called.filter(({ tool }) => tool === 'TaskStop').map((one) => one.task_id)
    expect([name, stopped]).toEqual([name, answers[0] === stop ? ['a7', 'a8'] : []])
    const [session] = one.work().sessions
    expect([name, session?.stoppedAt, typeof session?.end]).toEqual([name, null, says === null ? 'string' : 'object'])
    for (const agentId of ['a7', 'a8']) {
      expect([name, agentId, one.made.commitOf(`worktree-agent-${agentId}`) !== null]).toEqual([name, agentId, true])
    }
    if (says !== null) {
      const refused = name === 'one goes on' ? `${stopTexts.unstopped('S2-BUILD', 'It is busy.')}\n\n` : ''
      expect([name, exitCode, text]).toEqual([name, 1, refused + says])
    } else {
      expect(exitCode).toBe(0)
      // Each once, under what is left: the one with a change as unlanded work, the other as a copy that stays.
      for (const said of [handbackTexts.short.unmerged([], true), handbackTexts.short.copies(1)]) expect(text).toContain(said)
      const [, left = ''] = one.whole().split(`## ${handbackTexts.headings.left}`)
      expect(left).toContain(`- ${endTexts.stopped('S2-BUILD', treeOf('a8'))}`)
      expect(left).toContain('- The agent S1-BUILD')
      expect(left).not.toContain('S1-BUILD was stopped')
      expect(one.steps().filter(({ words }) => words === stop)).toHaveLength(1)
    }
  }
})

test('nobody is stopped for a session that would stay open all the same', async () => {
  const { wait, stop, stay } = endPartTexts
  const stages: Session['stages'] = [{ stage: 'whole', number: 1, item: 'S9', commit: null, base: null, tree: null, readers: ['S9-REVIEW-CODE'] }]
  const reader = { type: 'orchestra:reviewer', job: 'review-code', item: 'S9' }
  const study = { type: 'orchestra:runner', job: 'research', item: 'S1' }
  const found = (change: object, ...more: readonly object[]) => ({
    files: { [`${shop}/ledger/0001.jsonl`]: jsonLines([{ id: 'L-1', at, event: 'open', kind: 'finding', text: 'It adds up wrong.', holder: 'coordinator', from: 'S1-REVIEW-CODE 1 F1', ...change }, ...more]) },
  })
  // As `settle` puts a finding to the person.
  const asked = { id: 'L-1', at, event: 'change', kind: 'question', text: 'Up or down?', holder: 'person', options: ['Up', 'Down'], recommended: 'Up', leaves: 'Down', item: null, ruling: null }
  const filed = agentFiles('a8', 'S2-READ', { state: 'reported', type: 'orchestra:reviewer', job: 'review-code', item: 'S2', tree: null, branch: null })
  const [plain] = recorded.sessions
  if (plain === undefined) throw new Error('no session')
  const quick: Session = { ...plain, ...cutAt('0a1b2c3', { isBranchOurs: false }), way: 'quick', conversations: [{ id: me, title: null, since: at }] }
  // A work of two sessions, one of them at thorough, is read once more as a whole.
  const last = { work: { sessions: [{ ...quick, name: 'shop-0', way: 'thorough' as const, branch: null, conversations: [], end: at }, { ...quick, number: 2 }] } }
  /** The last says that the agents may be stopped, that nobody is asked, or why the session stays open without them. */
  const cases: readonly (readonly [string, string, Partial<Helper>, Given, JsonObject, 'stop' | 'unasked' | 'needed' | 'anyway'])[] = [
    ['a reader of an open stage', 'S9-REVIEW-CODE', reader, { session: { stages } }, {}, 'unasked'],
    ['the same, and the whole work ends', 'S9-REVIEW-CODE', reader, { session: { stages } }, { endsWork: 'Stop here.' }, 'stop'],
    ['the writer of a repair', 'S1-FIX', { job: 'fix', item: 'S1' }, {}, {}, 'needed'],
    ['the same, and the whole work ends', 'S1-FIX', { job: 'fix', item: 'S1' }, {}, { endsWork: 'Stop here.' }, 'stop'],
    ['the reader of the note', 'shop-1-READ-PLAN', { type: 'orchestra:runner', job: 'read-plan', item: 'shop-1' }, { plan: { sessions: [planned('shop-2')] } }, {}, 'needed'],
    ['a study', 'S1-RESEARCH', study, {}, {}, 'stop'],
    ['a study, and something important is open', 'S1-RESEARCH', study, found({ class: 'important' }), {}, 'anyway'],
    ['the same, and the whole work ends', 'S1-RESEARCH', study, found({ class: 'important' }), { endsWork: 'Stop here.' }, 'stop'],
    ['a study, and something small is to be mended', 'S1-RESEARCH', study, found({ class: 'minor' }), {}, 'anyway'],
    ['a study, and what the person has to decide was not put to them', 'S1-RESEARCH', study, found({ class: 'minor' }, asked), {}, 'anyway'],
    ['a study, and a report nobody judged', 'S1-RESEARCH', study, { files: { ...filed, [`${shop}/reports/S2-READ.1.json`]: '{}' } }, {}, 'anyway'],
    ['a study, and nobody read the whole work at its end', 'S1-RESEARCH', study, last, {}, 'anyway'],
  ]
  for (const [name, agent, change, given, input, how] of cases) {
    const hold = how === 'needed' || how === 'anyway' ? how : null
    const one = project({ ...given, answers: [hold === null ? stop : wait] })
    one.addAgent('a7', agent, change)
    one.listed.push({ id: 'a7', status: 'running', type: change.type ?? 'orchestra:writer' })
    const options: unknown[] = []
    const { ask } = one.$.ui
    const seen = {
      ...one.$,
      ui: {
        ...one.$.ui,
        ask: (...given: Parameters<typeof ask>) => {
          options.push(given[1])
          return ask(...given)
        },
      },
    }
    const parts = endParts(seen).filter(({ kind, name: part }) => kind === 'question' || part === askAboutStages)
    const ledger = one.files.get(`${shop}/ledger/0001.jsonl`)
    const { exitCode } = await one.end(input, parts, { engine: seen })
    expect([name, options]).toEqual([name, how === 'unasked' ? [] : [hold === null ? [wait, stop, stay] : [wait, stay]]])
    const question = endPartTexts.question('shop-1', input.endsWork === undefined ? null : 'shop', [agent], hold)
    expect([name, one.asked]).toEqual([name, how === 'unasked' ? [] : [question]])
    // Whoever wants the agent to stop is sent to the command for it, and not to end all of the work.
    expect([name, question.includes('If you stop an agent'), question.includes('/orchestra:stop')]).toEqual([name, hold === null, hold !== null])
    const isStopped = one.called.some(({ tool }) => tool === 'TaskStop')
    expect([name, exitCode, isStopped]).toEqual([name, how === 'stop' ? 0 : 1, how === 'stop'])
    // The look at what is left notes nothing, as in which repair a finding is mended.
    if (how === 'anyway') expect([name, one.files.get(`${shop}/ledger/0001.jsonl`)]).toEqual([name, ledger])
  }
})

test('a report nobody judged keeps the session open, also one filed while the dialog stood open, and else it is named', async () => {
  const page = `${shop}/reports/S2-READ.1.md`
  const open = (answers: readonly string[] = [], more: Given = {}) => {
    const one = project({ answers, ...more })
    for (const [agentId, name] of [['a7', 'S1-BUILD'], ['a8', 'S2-READ']] as const) {
      one.addAgent(agentId, name, { state: 'reported' })
    }
    const file = () => one.files.set(`${shop}/reports/S2-READ.1.json`, '{}')
    return { ...one, file }
  }
  const early = open()
  early.file()
  const says = endPartTexts.notJudged('shop-1', ['S2-READ'])
  expect(await early.end()).toEqual({ exitCode: 1, text: says })
  expect(early.work().sessions[0]?.end).toBeNull()
  const line = { at, kind: 'judged', session: 'shop-1', conversation: me, agent: 'S2-READ', round: 1, verdict: 'accepted' }
  early.files.set(`${shop}/log/0001.jsonl`, jsonLines([line]))
  expect((await early.end()).exitCode).toBe(0)

  const late = open([endPartTexts.stop])
  late.listed.push({ id: 'a7', status: 'running', type: 'orchestra:writer' })
  const { ask } = late.$.ui
  const slow = {
    ...late.$,
    ui: {
      ...late.$.ui,
      ask: (...given: Parameters<typeof ask>) => {
        late.file()
        return ask(...given)
      },
    },
  }
  expect(await late.end({}, endParts(slow), { engine: slow })).toEqual({ exitCode: 1, text: says })

  // On the person's word the work ends all the same. Between two sessions nobody could judge it any more.
  for (const session of [{}, { end: at }]) {
    const over = open([], { session, plan: { sessions: [planned('shop-2')] } })
    over.file()
    const { exitCode, text } = await over.end({ endsWork: 'Leave it there.' })
    expect([exitCode, text]).toEqual([0, expect.stringContaining(handbackTexts.short.unread(1))])
    expect(over.whole()).toContain(handbackTexts.notLookedAt('S2-READ', page))
  }
  // A judgement that cannot be read may have been about this report, so nobody is sent to judge it anew.
  const inputs: readonly JsonObject[] = [{}, { endsWork: 'Leave it there.' }]
  for (const input of inputs) {
    const torn = open()
    torn.file()
    torn.files.set(`${shop}/log/0001.jsonl`, jsonLines([line]).slice(0, 40))
    const { exitCode, text } = await torn.end(input)
    expect([input, exitCode, text.includes('S2-READ')]).toEqual([input, 0, false])
  }
  const fell = open([], { session: { end: at } })
  fell.file()
  expect((await fell.end()).exitCode).toBe(0)
})

test('a work ends with its last session or on the word of the person, who then need not have all of it done', async () => {
  const ended = { end: '2026-01-01T09:00:00+00:00' }
  const open: Partial<Plan> = {
    sessions: [planned('shop-1', 'running'), planned('shop-2'), planned('shop-3', 'dropped')],
    requirements: [requirement],
  }
  const words = 'Leave it there.'
  const done = { exitCode: 0, how: 'done', states: ['ended', 'dropped'] }
  const stopped = { exitCode: 0, how: 'stopped', states: ['ended', 'dropped', 'dropped'] }
  const cases: readonly (readonly [string, Given, JsonObject, object])[] = [
    ['its last session', { plan: { sessions: [planned('shop-1', 'running'), planned('shop-2', 'dropped')] } }, {}, done],
    ['the last planned one fell away since', { session: ended, plan: { sessions: [planned('shop-1', 'ended'), planned('shop-2', 'dropped')] } }, {}, done],
    ['another comes', { plan: { sessions: [planned('shop-1', 'running'), planned('shop-2')] } }, {}, { exitCode: 0, how: undefined, states: ['ended', 'planned'] }],
    ['on their word', { plan: open }, { endsWork: words }, stopped],
    ['on their word between two sessions', { session: ended, plan: open }, { endsWork: words }, stopped],
    ['on their word, once it has ended', { session: ended, work: { end: { at, how: 'done' } }, plan: { sessions: [planned('shop-1', 'ended')] } }, { endsWork: words }, { ...done, states: ['ended'] }],
  ]
  for (const [name, given, input, expected] of cases) {
    const one = project(given)
    const asked: string[] = []
    const bar: EndPart = {
      kind: 'bar',
      name: 'bar',
      ask: () => {
        asked.push('bar')
        return Promise.resolve(null)
      },
    }
    const { exitCode, text } = await one.end(input, [bar, ...endParts(one.$).filter(({ kind }) => kind === 'section')])
    expect([name, { exitCode, how: one.work().end?.how, states: one.states() }]).toEqual([name, expected])
    const isStopped = expected === stopped
    expect([name, asked.length]).toEqual([name, isStopped || name.endsWith('has ended') ? 0 : 1])
    expect([name, text.includes('Begin the next session')]).toEqual([name, name === 'another comes'])
    expect([name, text.includes('It counts stock.')]).toEqual([name, isStopped])
    expect([name, text.includes(handbackTexts.workStopped('shop'))]).toEqual([name, isStopped])
    if (given.session === ended) expect([name, one.work().sessions[0]?.end]).toEqual([name, ended.end])
    expect([name, one.steps()]).toMatchObject([name, isStopped ? [{ step: endSteps.endsWork, words }] : []])
    expect([name, one.asked, faultsIn(one)]).toEqual([name, [], []])
  }

  // A call that ends without an end leaves the plan as it was, and a key in the words is kept nowhere.
  const key = `sk-ant-api03-${'a1B2'.repeat(20)}`
  const kept = project({ plan: open, answers: [`Wait, the key is ${key}.`] })
  kept.addAgent('a7', 'S1-BUILD')
  kept.listed.push({ id: 'a7', status: 'running', type: 'orchestra:writer' })
  const { exitCode, text } = await kept.end({ endsWork: `Stop, the key is ${key}.` })
  expect([exitCode, kept.states(), kept.work().end]).toEqual([1, ['running', 'planned', 'dropped'], null])
  expect(kept.asked).toEqual([endPartTexts.question('shop-1', 'shop', ['S1-BUILD'])])
  expect(text).toContain(secretStrings.notKept)
  expect(kept.steps()[0]?.words).toBe(`Stop, the key is ${secretStrings.removed}.`)
  expect([...kept.files.values()].filter((file) => file.includes(key))).toEqual([])
})

test('a log that cannot be read keeps a session open only where its note is still to be read by the next', async () => {
  const log = `${shop}/log/0001.jsonl`
  for (const [sessions, input, code] of [
    [[planned('shop-2')], {}, 1],
    [[planned('shop-2')], { endsWork: 'Leave it.' }, 0],
    [[], {}, 0],
  ] as const) {
    const one = project({ plan: { sessions: [...sessions] }, files: { [log]: '{"kind":\n' } })
    const { exitCode, text } = await one.end(input, [])
    expect([exitCode, typeof one.work().sessions[0]?.end]).toEqual([code, code === 0 ? 'string' : 'object'])
    expect(text).toContain(`${log}, line 1, cannot be read`)
  }
})

test('a person who is away is told of the end once', async () => {
  const away = { since: at }
  for (const [plan, says] of [
    [{}, 'The work shop has ended.'],
    [{ sessions: [planned('shop-2')] }, 'The session shop-1 has ended.'],
  ] as const) {
    const one = project({ work: { away }, plan })
    const message = `${says} ${endTexts.readReply}`
    for (const time of ['first', 'second']) {
      await one.end({}, [])
      expect([time, one.called]).toEqual([time, [{ tool: 'PushNotification', message, status: 'proactive' }]])
    }
  }
})

test('an agent stopped for the end keeps its copy in every later call too, and one that finished meanwhile was not stopped', async () => {
  const left = (one: ReturnType<typeof project>): string => one.whole().split(`## ${handbackTexts.headings.left}`)[1] ?? ''
  const says = (agent: string, agentId: string): string => `- ${endTexts.stopped(agent, treeOf(agentId))}`
  const agents = [
    ['a7', 'S1-BUILD', 'build'],
    ['a8', 'S2-PROOF', 'proof'],
    ['a9', 'S3-BUILD', 'build'],
  ] as const
  // A reader goes out before the end where a session comes next, so the end is reached by a later call.
  for (const refusing of [false, true]) {
    const one = project({ answers: [endPartTexts.stop], plan: { sessions: [planned('shop-1', 'running'), planned('shop-2')] } })
    for (const [agentId, name, job] of agents) {
      one.addAgent(agentId, name, { job, type: job === 'proof' ? 'orchestra:runner' : 'orchestra:writer' })
      one.listed.push({ id: agentId, status: 'running', type: 'orchestra:writer' })
    }
    const record = (name: string, state: Helper['state']): void => {
      const path = `${shop}/agents/${name}.json`
      one.files.set(path, JSON.stringify({ ...(JSON.parse(one.files.get(path) ?? '') as Helper), state }))
    }
    // The third is done while the dialog stands open.
    const done = one.listed[2]
    const { ask } = one.$.ui
    const slow = {
      ...one.$,
      ui: {
        ...one.$.ui,
        ask: (...given: Parameters<typeof ask>) => {
          if (done !== undefined) done.status = 'completed'
          record('S3-BUILD', 'reported')
          return ask(...given)
        },
      },
    }
    const { answer } = one.stops
    if (refusing) one.stops.answer = (id) => (id === 'a8' ? { deny: 'It is busy.' } : answer(id))
    const reading: EndPart[] = [{ kind: 'bar', name: 'reading', ask: () => Promise.resolve('A reader goes out.') }]
    const parts = endParts(one.$).filter(({ kind }) => kind !== 'bar')
    expect((await one.end({}, [...parts, ...reading], { engine: slow })).exitCode).toBe(1)
    // By now each end has written its record.
    record('S1-BUILD', 'stopped')
    record('S2-PROOF', 'stopped')
    for (const listed of one.listed) listed.status = 'killed'

    for (const call of ['the end', 'once more']) {
      const { exitCode, text } = await one.end({}, parts)
      expect([call, exitCode]).toEqual([call, 0])
      expect([call, left(one)]).toEqual([call, expect.stringContaining(says('S1-BUILD', 'a7'))])
      expect([call, left(one)]).toEqual([call, expect.stringContaining(says('S2-PROOF', 'a8'))])
      expect([call, `${text}\n${one.whole()}`.includes('S3-BUILD')]).toEqual([call, false])
      const stand = ['a7', 'a8', 'a9'].map((id) => one.made.commitOf(`worktree-agent-${id}`) !== null)
      expect([call, stand]).toEqual([call, [true, true, false]])
    }
    // Once it was given up, it is like any other.
    const log = `${shop}/log/0001.jsonl`
    const line = { at, kind: 'discarded', session: 'shop-1', conversation: me, agent: 'S2-PROOF', branches: [], reason: 'Not needed.' }
    one.files.set(log, `${one.files.get(log) ?? ''}${jsonLines([line])}`)
    await one.end({}, parts)
    expect(left(one)).not.toContain('S2-PROOF')
  }
})

test('a work does not end while something it leaves open is not in the list of its project', async () => {
  const entry = { id: 'L-1', at, event: 'open', kind: 'step', text: 'Call the bank', holder: 'person' }
  const ledger = `${shop}/ledger/0001.jsonl`
  const states: readonly (readonly [string, (one: ReturnType<typeof project>) => () => void])[] = [
    [
      'the list is held',
      ({ $ }) => {
        const { rename } = $.fs
        let isHeld = true
        $.fs.rename = (from, to) => (isHeld && to.includes('/waiting/') ? Promise.reject(new Error('EBUSY: planted: EBUSY')) : rename(from, to))
        return () => {
          isHeld = false
        }
      },
    ],
    [
      'the ledger is damaged',
      ({ files }) => {
        const whole = files.get(ledger) ?? ''
        files.set(ledger, `${whole}{"id":\n`)
        return () => {
          files.set(ledger, whole)
        }
      },
    ],
    [
      'the step breaks',
      ({ $ }) => {
        const { now } = $.clock
        const { read } = $.fs
        let state: 'before' | 'shut' | 'over' = 'before'
        // Once it has read the ledger the list is what asks for the time first.
        $.fs.read = ((path: string) => {
          if (state === 'before' && path === ledger) state = 'shut'
          return read(path)
        }) as typeof read
        $.clock.now = () => {
          if (state !== 'shut') return now()
          state = 'over'
          return Promise.reject(new Error('planted'))
        }
        return () => undefined
      },
    ],
  ]
  for (const [name, shut] of states) {
    const one = project({ files: { [ledger]: jsonLines([entry]) } })
    const free = shut(one)
    const { exitCode, text } = await one.end({}, [])
    expect([name, exitCode, one.work().end, one.work().sessions[0]?.end]).toEqual([name, 1, null, null])
    expect([name, text]).toEqual([name, expect.stringContaining(endTexts.listNotWhole('shop-1'))])
    free()
    expect([name, (await one.end({}, [])).exitCode, one.work().end?.how]).toEqual([name, 0, 'done'])
    expect([...one.files.keys()].filter((path) => path.includes('/waiting/'))).toHaveLength(1)
  }
})

test('a plan that one of two looks cannot read ends no work', async () => {
  const path = `${shop}/plan.json`
  for (const failing of [1, 2]) {
    const one = project({ plan: { sessions: [planned('shop-1', 'running'), planned('shop-2')] } })
    let looks = 0
    const read = (file: string) =>
      file === path && ++looks === failing ? Promise.reject(new Error('EBUSY: planted: EBUSY')) : one.$.fs.read(file)
    const shut = { ...one.$, fs: { ...one.$.fs, read } } as unknown as EngineInterface
    const { exitCode, text } = await one.end({}, [], { engine: shut })
    expect([failing, exitCode, one.work().end]).toEqual([failing, 1, null])
    expect(text).toContain(path)
  }
})

test('a typed end gives the handback of a finished work in another conversation, and opens nothing else there', async () => {
  const over = { session: { end: at }, work: { end: { at, how: 'done' as const } } }
  for (const [name, caller, given, code] of [
    ['typed', 'person', over, 0],
    ['called', 'coordinator', over, 1],
  ] as const) {
    const one = project(given)
    const { $ } = one
    const there = { ...$, session: { ...$.session, id: () => Promise.resolve('new-conversation') } }
    const { exitCode, text } = await one.end({}, undefined, { caller, engine: there })
    expect([name, exitCode]).toEqual([name, code])
    expect([name, text.includes(handbackTexts.short.workEnded('shop', null)), text === endTexts.noSession]).toEqual([name, code === 0, code === 1])
    expect([name, one.work().end, one.state.get('offered') ?? false]).toEqual([name, over.work.end, code === 0])
    // What the conversation can do then is what the first one could: nothing in a work that has ended.
    const noted = callOf('note', 'coordinator', { kind: 'unasked', text: 'A line' })
    expect((await answerCall(there, { operations: [note(there)] }, noted, { ...run })).exitCode).toBe(1)
  }
})
