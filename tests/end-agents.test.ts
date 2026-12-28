// What `end` asks where agents still run, in which order it goes, how it is taken up again, and how a work ends.
import type { AgentStatus, EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Helper, Session, Work } from '../mod/core/records.ts'
import type { Answer, Caller, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { end } from '../mod/ops/end.ts'
import { endAgentTexts } from '../mod/text/end-agents.ts'
import { endSteps, endTexts } from '../mod/text/end.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { stopTexts } from '../mod/text/stop.ts'
import { agentFiles, callOf, cutAt, data, faultsIn, inProject, logged, makeCaller, me, recorded, run, worked } from './caller.ts'
import { loadLimit } from './engine.ts'

const shop = `${data}/shop`
const at = recorded.createdAt
const treeOf = (agentId: string): string => `/shop/.claude/worktrees/agent-${agentId}`
const jsonLines = (lines: readonly object[]): string => lines.map((line) => `${JSON.stringify(line)}\n`).join('')

interface Given {
  readonly session?: Partial<Session>
  readonly work?: Partial<Work>
  readonly files?: Readonly<Record<string, string>>
  readonly answers?: readonly string[]
}

/** A project in whose session `shop-1` this conversation works. Nobody has to check it unless a test says so. */
function project({ session, work, files = {}, answers = [] }: Given = {}) {
  const mine = worked(me, {
    ...cutAt('0a1b2c3', { isBranchOurs: false, way: 'quick' }),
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
        [`${shop}/request.md`]: '',
        ...files,
      },
    }),
  )
  engine.made.run('/shop', ['switch', '-c', 'shop-1'])
  engine.files.set(`${shop}/work.json`, (engine.files.get(`${shop}/work.json`) ?? '').replace('0a1b2c3', engine.made.commitOf('main') ?? ''))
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
    plugin: { root: '/plugin' },
    settings: { read: () => Promise.resolve({ orchestra: { autoUpdate: true } }) },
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
    /** What the log holds of the person's words at an end. */
    steps: () =>
      (engine.files.get(`${shop}/log/0001.jsonl`) ?? '')
        .split('\n')
        .filter((line) => line.includes('"kind":"ending"'))
        .map((line) => JSON.parse(line) as { readonly step: string; readonly words: string }),
    end: (
      input: JsonObject = {},
      { caller = 'coordinator', engine: own = $ }: {
        readonly caller?: Caller
        readonly engine?: EngineInterface
      } = {},
    ): Promise<Answer> =>
      answerCall(own, { operations: [end(own)] }, callOf('end', caller, input), { ...run }),
  }
}

test('the steps go in one order, and a call cut off behind any of its writes is taken up by the next', { timeoutMs: loadLimit }, async () => {
  const entry = { id: 'L-1', at, event: 'open', kind: 'step', text: 'Call the bank', holder: 'person' }
  const open = () => {
    const one = project({ files: { [`${shop}/ledger/0001.jsonl`]: jsonLines([entry]) } })
    one.addAgent('a7', 'CHECK', { state: 'reported' })
    return one
  }
  const left = (one: ReturnType<typeof open>): number => [...one.files.keys()].filter((path) => /\/waiting\//.test(path)).length
  /** What is done: the copy is gone, the list holds what is open, and the end stands in the work. */
  const done = (one: ReturnType<typeof open>): string =>
    [
      one.made.commitOf('worktree-agent-a7') === null,
      left(one) === 1,
      one.work().end !== null && one.work().sessions[0]?.end === one.work().end?.at,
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
    await one.end({}, { engine: cutOff })
    isCut = calls > cut
    stood.add(done(one))
    const { end: before } = one.work()

    const second = await one.end()
    expect([cut, second.exitCode, done(one)]).toEqual([cut, 0, '111'])
    if (before !== null) expect([cut, one.work().end]).toEqual([cut, before])

    // The outcome the person never saw is given again, and once more it is the same.
    const settled = one.work()
    const third = await one.end()
    expect([cut, third, one.work()]).toEqual([cut, second, settled])
    expect(third.text).toContain('The work shop has ended.')
    expect(third.text).toContain('\n- Call the bank. ')
  }
  expect([...stood]).toEqual(['000', '100', '110', '111'])
})

test('with agents at work the person says what becomes of them, and without an answer none is stopped', async () => {
  const { wait, stop, stay } = endAgentTexts
  const names = ['CHECK', 'CHECK-2']
  const running = endTexts.running('shop-1', names)
  const cases: readonly (readonly [string, readonly string[], string | null])[] = [
    ['nobody', [], running],
    ['wait', [wait], running],
    ['stay', [stay], endAgentTexts.stays],
    ['own words', ['Only the second'], `${running}\n\n${endAgentTexts.answered('Only the second')}`],
    ['stop', [stop], null],
    ['one goes on', [stop], endAgentTexts.notAllStopped('shop-1')],
  ]
  for (const [name, answers, says] of cases) {
    const one = project({ answers })
    for (const [index, agent] of names.entries()) {
      const agentId = `a${String(index + 7)}`
      // An agent that this session does not need.
      one.addAgent(agentId, agent, { item: 'shop-0' })
      one.listed.push({ id: agentId, status: 'running', type: 'general-purpose' })
    }
    // The first has changed something, the second nothing.
    one.files.set(`${treeOf('a7')}/own.ts`, 'new\n')
    const { answer } = one.stops
    if (name === 'one goes on') one.stops.answer = (id) => (id === 'a8' ? { deny: 'It is busy.' } : answer(id))
    const { exitCode, text } = await one.end()
    expect([name, one.asked]).toEqual([name, [endAgentTexts.question('shop-1', null, names)]])
    const stopped = one.called.filter(({ tool }) => tool === 'TaskStop').map((one) => one.task_id)
    expect([name, stopped]).toEqual([name, answers[0] === stop ? ['a7', 'a8'] : []])
    const [session] = one.work().sessions
    expect([name, session?.stoppedAt, typeof session?.end]).toEqual([name, null, says === null ? 'string' : 'object'])
    for (const agentId of ['a7', 'a8']) {
      expect([name, agentId, one.made.commitOf(`worktree-agent-${agentId}`) !== null]).toEqual([name, agentId, true])
    }
    if (says !== null) {
      const refused = name === 'one goes on' ? `${stopTexts.unstopped('CHECK-2', 'It is busy.')}\n\n` : ''
      expect([name, exitCode, text]).toEqual([name, 1, refused + says])
    } else {
      expect(exitCode).toBe(0)
      // Each is named, whether it changed something or not.
      expect(text).toContain(endTexts.stopped('CHECK', treeOf('a7')))
      expect(text).toContain(endTexts.stopped('CHECK-2', treeOf('a8')))
      expect(one.steps().filter(({ words }) => words === stop)).toHaveLength(1)
    }
  }
})

test('nobody is stopped for a session that would stay open all the same', async () => {
  const { wait, stop, stay } = endAgentTexts
  // Of an earlier session of the work, which this one does not wait for.
  const earlier = { item: 'shop-0', session: 'shop-0' }
  const endsWork = 'Stop here.'
  /** The last says that the agents may be stopped, or why the session stays open without them. */
  const cases: readonly (readonly [string, Partial<Helper>, Given, JsonObject, 'stop' | 'needed' | 'anyway'])[] = [
    ['whoever checks this session', { item: 'shop-1' }, {}, {}, 'needed'],
    ['the same, and the whole work ends', { item: 'shop-1' }, {}, { endsWork }, 'stop'],
    ['one of an earlier session', earlier, {}, {}, 'stop'],
    ['the same, and nobody has checked this one', earlier, { session: { way: 'simple' } }, {}, 'anyway'],
    ['the same, and the whole work ends', earlier, { session: { way: 'simple' } }, { endsWork }, 'stop'],
  ]
  for (const [name, change, given, input, how] of cases) {
    const hold = how === 'stop' ? null : how
    const one = project({ ...given, answers: [hold === null ? stop : wait] })
    one.addAgent('a7', 'CHECK', { job: 'check', ...change })
    one.listed.push({ id: 'a7', status: 'running', type: 'general-purpose' })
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
    const { exitCode } = await one.end(input, { engine: seen })
    expect([name, options]).toEqual([name, [hold === null ? [wait, stop, stay] : [wait, stay]]])
    const question = endAgentTexts.question('shop-1', input.endsWork === undefined ? null : 'shop', ['CHECK'], hold)
    expect([name, one.asked]).toEqual([name, [question]])
    // Whoever wants the agent to stop is sent to the command for it, and not to end all of the work.
    expect([name, question.includes('If you stop it'), question.includes('/orchestra:stop')]).toEqual([name, hold === null, hold !== null])
    const isStopped = one.called.some(({ tool }) => tool === 'TaskStop')
    expect([name, exitCode, isStopped]).toEqual([name, how === 'stop' ? 0 : 1, how === 'stop'])
  }
})

test('a work ends once it was checked or on the word of the person, who then need not have all of it done', async () => {
  const over = { end: '2026-01-01T09:00:00+00:00' }
  const words = 'Leave it there.'
  const cases: readonly (readonly [string, Given, JsonObject, 'done' | 'stopped' | undefined])[] = [
    ['nobody has to check it', {}, {}, 'done'],
    ['nobody has checked it yet', { session: { way: 'simple' } }, {}, undefined],
    ['on their word', { session: { way: 'simple' } }, { endsWork: words }, 'stopped'],
    // As between two sessions of a work that went by a plan.
    ['on their word, once its session has ended', { session: over }, { endsWork: words }, 'stopped'],
    ['on their word, once it has ended', { session: over, work: { end: { at, how: 'done' } } }, { endsWork: words }, 'done'],
  ]
  for (const [name, given, input, how] of cases) {
    const one = project(given)
    const { exitCode, text } = await one.end(input)
    expect([name, exitCode, one.work().end?.how]).toEqual([name, how === undefined ? 1 : 0, how])
    expect([name, text.includes('The work shop has ended.')]).toEqual([name, how !== undefined])
    if (given.session?.end !== undefined) expect([name, one.work().sessions[0]?.end]).toEqual([name, over.end])
    expect([name, one.steps()]).toMatchObject([name, how === 'stopped' ? [{ step: endSteps.endsWork, words }] : []])
    expect([name, one.asked, faultsIn(one)]).toEqual([name, [], []])
  }

  // A key in the words is kept nowhere, also where the session goes on.
  const key = `sk-ant-api03-${'a1B2'.repeat(20)}`
  const kept = project({ answers: [`Wait, the key is ${key}.`] })
  kept.addAgent('a7', 'CHECK')
  kept.listed.push({ id: 'a7', status: 'running', type: 'general-purpose' })
  const { exitCode, text } = await kept.end({ endsWork: `Stop, the key is ${key}.` })
  expect([exitCode, kept.work().end]).toEqual([1, null])
  expect(kept.asked).toEqual([endAgentTexts.question('shop-1', 'shop', ['CHECK'])])
  expect(text).toContain(secretStrings.notKept)
  expect(kept.steps()[0]?.words).toBe(`Stop, the key is ${secretStrings.removed}.`)
  expect([...kept.files.values()].filter((file) => file.includes(key))).toEqual([])
})

test('a log that cannot be read is named, and the session ends all the same', async () => {
  const log = `${shop}/log/0001.jsonl`
  const one = project({ files: { [log]: '{"kind":\n' } })
  const { exitCode, text } = await one.end({ endsWork: 'Leave it.' })
  expect([exitCode, one.work().end?.how]).toEqual([0, 'stopped'])
  expect(text).toContain(`${log}, line 1, cannot be read`)
})

test('a person who is away is told of the end once', async () => {
  for (const [input, says] of [
    [{}, 'The work shop has ended.'],
    [{ nextStage: 'The members.' }, 'The session shop-1 has ended.'],
  ] as const) {
    const one = project({ work: { away: { since: at } } })
    const message = `${says} ${endTexts.readReply}`
    for (const time of ['first', 'second']) {
      await one.end(input)
      expect([time, one.called]).toEqual([time, [{ tool: 'PushNotification', message, status: 'proactive' }]])
    }
  }
})

test('an agent stopped for the end keeps its copy in every later call too, and one that finished meanwhile was not stopped', async () => {
  for (const refusing of [false, true]) {
    const one = project({ answers: [endAgentTexts.stop, endAgentTexts.stop] })
    for (const [agentId, name] of [['a7', 'CHECK'], ['a8', 'CHECK-2'], ['a9', 'CHECK-3']] as const) {
      one.addAgent(agentId, name, { job: 'check', item: 'shop-0' })
      one.listed.push({ id: agentId, status: 'running', type: 'general-purpose' })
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
          record('CHECK-3', 'reported')
          return ask(...given)
        },
      },
    }
    const { answer } = one.stops
    if (refusing) one.stops.answer = (id) => (id === 'a8' ? { deny: 'It is busy.' } : answer(id))
    expect((await one.end({}, { engine: slow })).exitCode).toBe(refusing ? 1 : 0)
    // By now each end has written its record.
    record('CHECK', 'stopped')
    record('CHECK-2', 'stopped')
    for (const listed of one.listed) listed.status = 'killed'

    for (const call of ['the end', 'once more']) {
      const { exitCode, text } = await one.end()
      expect([call, exitCode]).toEqual([call, 0])
      for (const [name, agentId] of [['CHECK', 'a7'], ['CHECK-2', 'a8']] as const) expect([call, text]).toEqual([call, expect.stringContaining(endTexts.stopped(name, treeOf(agentId)))])
      expect([call, text.includes('CHECK-3')]).toEqual([call, false])
      const stand = ['a7', 'a8', 'a9'].map((id) => one.made.commitOf(`worktree-agent-${id}`) !== null)
      expect([call, stand]).toEqual([call, [true, true, false]])
    }
    // Once it was given up, it is like any other.
    const log = `${shop}/log/0001.jsonl`
    const line = { at, kind: 'discarded', session: 'shop-1', conversation: me, agent: 'CHECK-2', branches: [], reason: 'Not needed.' }
    one.files.set(log, `${one.files.get(log) ?? ''}${jsonLines([line])}`)
    expect((await one.end()).text).not.toContain('CHECK-2')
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
    const { exitCode, text } = await one.end()
    expect([name, exitCode, one.work().end, one.work().sessions[0]?.end]).toEqual([name, 1, null, null])
    expect([name, text]).toEqual([name, expect.stringContaining(endTexts.listNotWhole('shop-1'))])
    free()
    expect([name, (await one.end()).exitCode, one.work().end?.how]).toEqual([name, 0, 'done'])
    expect([...one.files.keys()].filter((path) => path.includes('/waiting/'))).toHaveLength(1)
  }
})

test('a typed end gives the outcome of a finished work in another conversation, and opens nothing else there', async () => {
  const over = { session: { end: at }, work: { end: { at, how: 'done' as const } } }
  for (const [name, caller, given, code] of [
    ['typed', 'person', over, 0],
    ['called', 'coordinator', over, 1],
  ] as const) {
    const one = project(given)
    const { $ } = one
    const there = { ...$, session: { ...$.session, id: () => Promise.resolve('new-conversation') } }
    const { exitCode, text } = await one.end({}, { caller, engine: there })
    expect([name, exitCode]).toEqual([name, code])
    expect([name, text.includes('The work shop has ended.'), text === endTexts.noSession]).toEqual([name, code === 0, code === 1])
    expect([name, one.work().end, one.state.get('offered') ?? false]).toEqual([name, over.work.end, code === 0])
  }
})

test("behind the recorded end the week's share is noted and the window unset, each past a step that breaks", async () => {
  const window = 'CLAUDE_CODE_AUTO_COMPACT_WINDOW'
  const week = () => Promise.resolve({ rateLimits: [{ kind: 'seven_day', percentUsed: 12 }] })
  const planted = () => Promise.reject(new Error('planted'))
  const cases = [
    ['nothing breaks', week, () => Promise.resolve([]), 1],
    ['the share of the week', planted, () => Promise.resolve([]), 0],
    ['what is said before them', week, planted, 1],
  ] as const
  for (const [name, usage, surfaces, shares] of cases) {
    const one = project()
    const set: unknown[] = []
    const engine = {
      ...one.$,
      env: {
        get: (key: string) => (key === window ? Promise.resolve('500000') : one.$.env.get(key)),
        set: (...given: unknown[]) => Promise.resolve(set.push(given)),
      },
      session: { ...one.$.session, usage, surfaces },
      settings: { read: () => Promise.resolve({}) },
    } as unknown as EngineInterface
    const { exitCode } = await one.end({}, { engine })
    expect([name, exitCode, one.work().end?.how, set]).toEqual([name, 0, 'done', [[window, undefined]]])
    expect([name, logged(one).filter((kind) => kind === 'usage').length]).toEqual([name, shares])
  }
})
