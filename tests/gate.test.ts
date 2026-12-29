// The project's own check: when it runs, what is kept of it, and what waits for it.
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/work.ts'
import { end } from '../mod/ops/end.ts'
import { gate, whyUngated } from '../mod/ops/gate.ts'
import { approvalTexts, gateTexts } from '../mod/text/gate.ts'
import { checkRecord, data, inProject, lookRecord, makeCaller, workRecord } from './caller.ts'
import { standIn } from './engine.ts'

const config = '/shop/.claude/orchestra/config.json'
const printedTo = `${data}/works/shop/gate.txt`

/** A project whose file names `make check`, which ends so, having taken so many seconds. */
function project({ work = {}, code = 0, seconds = 3, printed = 'ok\n', file = '{"gate":"make check"}', answers = [approvalTexts.yes] }: {
  readonly work?: Partial<Work>
  readonly code?: number
  readonly seconds?: number
  readonly printed?: string
  readonly file?: string
  readonly answers?: readonly string[]
} = {}) {
  const engine = inProject(makeCaller({ work, files: { [config]: file }, answers }))
  const spawned: { readonly argv: readonly string[]; readonly sandbox?: boolean }[] = []
  const $ = standIn(engine.$, {
    process: {
      spawn: async function* (request: (typeof spawned)[number]) {
        spawned.push(request)
        await engine.$.clock.sleep(seconds * 1000)
        yield { stream: 'stdout', text: printed }
        return { code }
      },
    },
    settings: { read: () => Promise.resolve(undefined) },
  })
  return { ...engine, $, spawned, head: engine.made.commitOf('main') }
}

test('a check that passes is kept with its commit and its seconds, and one that fails with its last lines', async () => {
  const well = project()
  const { isDone, text } = await gate(well.$)
  expect([isDone, text.includes('`make check` passed with exit code 0 after 3 seconds.')]).toEqual([true, true])
  expect(well.record()).toMatchObject({ gateAt: well.head, gateSeconds: 3 })
  expect([well.spawned[0]?.argv.at(-1), well.files.get(printedTo)]).toEqual(['make check', 'ok\n'])

  const lines = Array.from({ length: 60 }, (_, index) => `line ${String(index + 1)}`).join('\n')
  const ill = project({ work: { gateAt: 'earlier', gateSeconds: 9 }, code: 2, printed: lines })
  const failed = await gate(ill.$)
  expect([failed.isDone, failed.text.includes('failed with exit code 2')]).toEqual([false, true])
  expect([failed.text.includes('> line 21\n'), failed.text.includes('line 20\n')]).toEqual([true, false])
  expect(ill.record()).toMatchObject({ gateAt: 'earlier', gateSeconds: 9 })
  expect(ill.files.get(printedTo)).toBe(lines)
})

test('a key that the check prints reaches neither the file nor the answer, also where the cut of a long output lies in it', async () => {
  // Made up, and put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  for (const printed of [`token ${key}\n`, `${key}${'\n'.repeat(999_990)}`]) {
    const { $, files } = project({ code: 1, printed })
    const { text } = await gate($)
    expect([text, files.get(printedTo) ?? key].map((one) => one.includes(key.slice(-9)))).toEqual([false, false])
  }
})

test('a check that takes twice as long as before is told, and one of some seconds is not', async () => {
  const told = async (before: number, seconds: number) =>
    (await gate(project({ work: { gateSeconds: before }, seconds }).$)).text.includes(`${String(before)} when it last passed`)
  expect([await told(40, 90), await told(60, 90), await told(3, 9)]).toEqual([true, false, false])
})

test('files in no commit are named first, and the check runs with them once the same call comes again', async () => {
  const { $, files, spawned } = project()
  files.set('/shop/loose.txt', '1')
  expect(await gate($)).toEqual({ isDone: false, text: gateTexts.uncommitted(['loose.txt']) })
  files.set('/shop/more.txt', '1')
  expect((await gate($)).text).toContain('`more.txt`')
  expect(spawned).toEqual([])
  const { isDone, text } = await gate($)
  expect([isDone, text.includes('together with the files that are in no commit')]).toEqual([true, true])
})

test('without a yes, a command, or a work that is open here nothing runs, and each is said', async () => {
  const no = project({ answers: [approvalTexts.no] })
  expect(await gate(no.$)).toEqual({ isDone: false, text: gateTexts.refused('make check') })
  const away = project({ work: { awaySince: '2026-01-02T03:04:05.000Z' } })
  expect(await gate(away.$)).toEqual({ isDone: false, text: gateTexts.unasked('make check', approvalTexts.away) })
  const none = project({ file: '{}' })
  expect(await gate(none.$)).toEqual({ isDone: true, text: gateTexts.notSet })
  const damaged = project({ file: '{"gate":' })
  expect([(await gate(damaged.$)).isDone, (await gate(damaged.$)).text.includes(config)]).toEqual([false, true])
  const over = project({ work: { endedAt: '2026-01-02T03:04:05.000Z' } })
  expect(await gate(over.$)).toEqual({ isDone: false, text: gateTexts.noWork })
  for (const { spawned } of [no, away, none, damaged, over]) expect(spawned).toEqual([])
})

test('a work waits for the check on its last commit, but for a command that the person or a rule of theirs keeps from running', async () => {
  const why = (engine: Pick<ReturnType<typeof project>, '$'>, change: Partial<Work> = {}, commit: string | null = 'c1') =>
    whyUngated(engine.$, workRecord(change), commit)
  const due = gateTexts.due('make check')
  expect(await why(project())).toBe(due)
  expect(await why(project(), { gateAt: 'c0' })).toBe(due)
  expect(await why(project(), { gateAt: 'c1' })).toBe(null)
  expect(await why(project(), { kind: 'question' })).toBe(null)
  expect(await why(project({ file: '{}' }))).toBe(null)
  // Without Git there is no commit, and none that passed.
  expect(await why(project(), {}, null)).toBe(due)
  expect(await why(project({ file: '{"gate":3}' }))).toContain(config)
  const no = project({ answers: [approvalTexts.no] })
  await gate(no.$)
  expect(await why(no)).toBe(null)
  const denied = standIn(project().$, { tool: { check: () => Promise.resolve({ decision: 'deny' }) } })
  expect(await why({ $: denied })).toBe(null)
})

test("the check runs in the person's sandbox, and outside it only where Claude Code says that it is off", async () => {
  for (const [words, runs] of [
    ['$.process.spawn: the sandbox is off', [true, undefined]],
    ['$.process.spawn: planted', [true]],
  ] as const) {
    const engine = project()
    const { spawn } = engine.$.process
    const asked: (boolean | undefined)[] = []
    const $ = standIn(engine.$, {
      settings: { read: () => Promise.resolve({ enabled: true }) },
      process: {
        spawn: (request: Parameters<typeof spawn>[0]) => {
          asked.push(request.sandbox)
          if (request.sandbox === true) return { next: () => Promise.reject(new Error(words)) }
          return spawn(request)
        },
      },
    })
    if (runs.length === 1) await expect(gate($)).rejects.toThrow('planted')
    else expect((await gate($)).isDone).toBe(true)
    expect(asked).toEqual([...runs])
  }
})

test('a checked work ends only once the check of the project has passed on its last commit', async () => {
  const { $, head, files, record } = project()
  const checks = [checkRecord({ looks: [lookRecord({ commit: head })] })]
  files.set(`${data}/works/shop/work.json`, JSON.stringify({ ...record(), from: head, checks }))
  expect(await end($, {})).toEqual({ isDone: false, text: gateTexts.due('make check') })
  expect(record().endedAt).toBe(null)
  expect((await gate($)).isDone).toBe(true)
  expect((await end($, {})).isDone).toBe(true)
})
