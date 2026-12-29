// What a fault of orchestra's own leaves behind, who hears of it, and what is none.
import { expect, test } from 'claude-code/testing'
import { afterFault, type FaultPlace, guard, onward, orFault, recordFault, refusedCalls } from '../mod/io/fault.ts'
import { FileTrouble } from '../mod/io/store.ts'
import { faultTexts } from '../mod/text/fault.ts'
import { data, faultsIn, makeCaller, shownIn } from './caller.ts'
import { standIn } from './engine.ts'

/** The signal of a handler that Claude Code has not given up on. */
const whole = new AbortController().signal
const event: FaultPlace = { event: 'turn.start' }
const refuse = (error: Error) => (): Promise<never> => Promise.reject(error)

/** An error as Claude Code throws one for a call of its own: without a frame of the plugin's. */
function refusal(text: string): Error {
  const error = new Error(`orchestra: ${text}`)
  error.name = 'HooksError'
  error.stack = `HooksError: ${error.message}\n    at err (evalmachine.<anonymous>:14:15)`
  return error
}

function thrownAt(place: 'here' | 'there', message = 'x'): Error {
  try {
    if (place === 'here') throw new Error(message)
    throw new Error(message)
  } catch (error) {
    return error as Error
  }
}

let count = 0
/** A conversation of its own for each, since a conversation is told of a fault once. */
function talk(files: Readonly<Record<string, string>> = {}, work?: object) {
  count += 1
  const engine = makeCaller({ conversation: `talk-${String(count)}`, files, ...(work === undefined ? {} : { work }) })
  engine.state.set('mode', 'plan')
  engine.agents.push(
    { id: 'a1', type: 'orchestra:check', status: 'running' },
    { id: 'a2', type: 'Ada Lovelace', status: 'running' },
  )
  return engine
}

const reportOf = async (error: unknown, place = event) => {
  const engine = talk()
  await recordFault(engine.$, place, error)
  const [fault] = faultsIn(engine)
  if (fault === undefined) throw new Error('no fault was recorded')
  return fault.report
}

// What a fault holds

test('a report of a fault holds no path, no name and no key of anybody, wherever they stood', async () => {
  const planted = ['/home/ada/secret-shop', 'Ada Lovelace', 'sk-planted-0123456789']
  const all = planted.join(' ')
  const errors = [
    new Error(all),
    new Error(all, { cause: all }),
    refusal(`$.fs.read(${all}) failed: ENOENT`),
    refusal(`$.process.run(${all}) failed to start: ENOENT: Command '${all}' not found`),
    new SyntaxError(`JSON Parse error: Unexpected identifier "${all}"`),
    new Error(`x\n    at ${all} ([source:1]:2:3)\n    at Ada ([source:1]:2:3)`),
    { name: all, message: all, stack: all },
    all,
  ]
  for (const error of errors) {
    const report = JSON.stringify(await reportOf(error, { ...event, agentId: 'a2' }))
    for (const value of [...planted, 'Ada']) expect(report).not.toContain(value)
  }
})

test('a fault says where it came up, in which versions and in which work', async () => {
  const engine = talk({}, { conversation: 'talk' })
  await recordFault(engine.$, { event: 'tool.call', tool: 'open', agentId: 'a1' }, new RangeError('planted'))
  expect(faultsIn(engine)).toMatchObject([
    {
      at: '2026-01-02T03:04:05.000Z',
      conversation: `talk-${String(count)}`,
      work: 'shop',
      report: {
        versions: { plugin: '1.0.0', claudeCode: '2.1.358', system: 'linux' },
        where: { event: 'tool.call', tool: 'open', agent: 'orchestra:check', permissionMode: 'plan' },
        what: { class: 'RangeError' },
      },
    },
  ])
  expect(engine.files.get(`${data}/faults.jsonl`)).not.toContain('planted')
})

test('a message outside the list stays out, and one on the list loses its values', async () => {
  const thrownBy = (run: () => void): unknown => {
    try {
      run()
      return null
    } catch (error) {
      return error
    }
  }
  const none = JSON.parse('{}') as { planted: () => void; deeper: { planted: () => void } }
  const cases: readonly (readonly [unknown, string, string | undefined])[] = [
    [new RangeError('a planted text'), 'RangeError', undefined],
    [refusal('$.fs.read(/a) failed: b) failed: ENOENT'), 'HooksError', '$.fs.read(...) failed: ENOENT'],
    [refusal('session.redact: takes { text } (a string) (host check)'), 'HooksError', '$.session.redact: a wrong argument'],
    [refusal('$.session.usage: did not answer within 10000ms'), 'HooksError', '$.session.usage: no answer'],
    ['a planted text', 'string', undefined],
    // Real throws, since only they show that the list still has the engine's own words.
    [
      thrownBy(() => {
        none.deeper.planted()
      }),
      'TypeError',
      'undefined is not an object',
    ],
    [
      thrownBy(() => {
        none.planted()
      }),
      'TypeError',
      'is not a function',
    ],
    [
      thrownBy(() => {
        JSON.parse('{"planted')
      }),
      'SyntaxError',
      'JSON Parse error',
    ],
  ]
  for (const [error, name, message] of cases) {
    const { what } = await reportOf(error)
    expect([what.class, what.message]).toEqual([name, message])
  }
})

test('two throws at one place share a signature, and at two places they do not', async () => {
  const signature = async (error: unknown, name = 'turn.start') => (await reportOf(error, { event: name })).signature
  const one = await signature(thrownAt('here', 'one'))
  expect(one).toMatch(/^[0-9a-f]{12}$/)
  expect(await signature(thrownAt('here', 'two\n    at x ([source:1]:2:3)'))).toBe(one)
  expect(await signature(thrownAt('there', 'one'))).not.toBe(one)
  // Claude Code numbers the files anew in each run. Where the memory was swept before the stack was read, it names none.
  for (const file of ['[source:99]', 'unknown']) {
    const renamed = thrownAt('here')
    renamed.stack = renamed.stack?.replace(/\[source:\d+\]/g, file) ?? ''
    expect(await signature(renamed)).toBe(one)
  }
  expect(await signature(thrownAt('here', 'one'), 'session.end')).not.toBe(one)
  expect(await signature(refusal('$.fs.read(/a) failed: ENOENT'))).toBe(await signature(refusal('$.fs.read(/b) failed: ENOENT')))
  expect(await signature(refusal('$.fs.list(/a) failed: ENOENT'))).not.toBe(
    await signature(refusal('$.fs.read(/a) failed: ENOENT')),
  )
})

// Who hears of it

test('a handler that breaks again leaves one line, and the person is told once and offered one report', async () => {
  const engine = talk()
  for (let round = 0; round < 2; round += 1) {
    await expect(guard(engine.$, event, whole, refuse(thrownAt('here')))).rejects.toThrow('x')
  }
  await Promise.allSettled([1, 2].map(() => guard(engine.$, event, whole, refuse(thrownAt('there')))))
  const signatures = faultsIn(engine).map(({ report }) => report.signature)
  expect(new Set(signatures).size).toBe(2)
  const [first = '', second = ''] = signatures
  expect(shownIn(engine).slice(0, 1)).toEqual([faultTexts.recorded(null, first, true)])
  expect(shownIn(engine)[1]).toBe(faultTexts.recorded(null, second, false))
})

test('a person who wants no reports is told of the fault alone', async () => {
  const engine = talk({ [`${data}/my-settings.json`]: '{"faultReports":"never"}' })
  const text = await recordFault(engine.$, { event: 'tool.call', tool: 'open' }, new Error('x'))
  expect([text, shownIn(engine)]).toEqual([
    faultTexts.recorded('open', faultsIn(engine)[0]?.report.signature ?? '', false),
    [text],
  ])
})

test('a .catch is given a sentence, and records only the handler that ran out of its time', async () => {
  const engine = talk()
  expect(await afterFault(engine.$, event, { kind: 'throw', message: 'x', budget: 15_000 })).toBe(faultTexts.stopped)
  expect(faultsIn(engine)).toEqual([])
  const late = await afterFault(engine.$, event, { kind: 'timeout', budget: 15_000 })
  expect(faultsIn(engine)).toMatchObject([{ report: { what: { class: 'TimeoutError' } } }])
  expect(shownIn(engine)).toEqual([late])
})

test('a command that is answered with the sentence does not show it as well', async () => {
  const engine = talk()
  await recordFault(engine.$, { event: 'command.run', isAnswered: true }, new Error('x'))
  expect([faultsIn(engine).length, shownIn(engine)]).toEqual([1, []])
})

test('a step that breaks gives null, and what stands behind it goes on', async () => {
  const engine = talk()
  expect(await orFault(engine.$, event, refuse(new Error('x')))).toBe(null)
  expect(await orFault(engine.$, event, () => Promise.resolve('done'))).toBe('done')
  expect(faultsIn(engine).length).toBe(1)
})

test('what cannot be recorded is told once', async () => {
  const engine = talk()
  const broken = standIn(engine.$, { clock: { now: refuse(new Error('planted')) } })
  for (let round = 0; round < 2; round += 1)
    expect(await recordFault(broken, event, new Error('x'))).toBe(faultTexts.unsaved(null))
  expect(shownIn(engine)).toEqual([faultTexts.unsaved(null)])
})

test('a fault that Claude Code tells nothing of is recorded all the same', async () => {
  const engine = talk()
  const no = refuse(new Error('planted'))
  const deaf = standIn(engine.$, { agent: { list: no }, session: { ...engine.$.session, version: no, info: no } })
  // The folder is found by `$.session.info`, so this one is answered as it is asked for that.
  const some = standIn(deaf, { session: { ...deaf.session, info: engine.$.session.info } })
  await recordFault(some, { ...event, agentId: 'a1' }, new Error('x'))
  expect(faultsIn(engine)).toMatchObject([{ report: { versions: { claudeCode: 'unknown' }, where: { agent: 'another agent' } } }])
})

// What is no fault

test('a call that Claude Code refuses, a full disk and a file that cannot be used are told and are no fault', async () => {
  const engine = talk()
  expect(await recordFault(engine.$, event, refusal('$.process.run: refused by a rule'))).toBe(
    faultTexts.refused('$.process.run'),
  )
  expect([shownIn(engine), refusedCalls()]).toEqual([[], ['$.process.run']])
  const full = refusal('$.fs.write(/a) failed: ENOSPC')
  const trouble = new FileTrouble('another program holds /a')
  for (const error of [full, full, trouble, trouble]) await recordFault(engine.$, event, error)
  expect(shownIn(engine)).toEqual([faultTexts.full, faultTexts.file('another program holds /a')])
  expect(faultsIn(engine)).toEqual([])
})

test('a missing file, a wrong argument and a call without an answer are faults', async () => {
  for (const text of [
    '$.fs.read(/a) failed: ENOENT',
    '$.process.run(git) failed to start: EACCES: no right',
    '$.session.redact: takes { text } (a string) (host check)',
    '$.session.usage: did not answer within 10000ms',
  ]) {
    expect((await reportOf(refusal(text))).what.class).toBe('HooksError')
  }
})

test('a handler that Claude Code has given up on, and what breaks beneath one, leave nothing', async () => {
  const engine = talk()
  await expect(guard(engine.$, event, AbortSignal.abort(), refuse(new Error('given up')))).rejects.toThrow('given up')
  const goOn = onward(refuse(new Error('beneath')))
  await expect(guard(engine.$, event, whole, () => goOn(null))).rejects.toThrow('beneath')
  expect([faultsIn(engine), shownIn(engine)]).toEqual([[], []])
})
