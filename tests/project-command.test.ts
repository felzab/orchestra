// The commands of the project's own file.
import { expect, test } from 'claude-code/testing'
import type { EngineInterface, ProcessSpawnChunk, ProcessSpawnRequest, ProcessSpawnResult } from 'claude-code'
import { toHex } from '../mod/core/time.ts'
import { makeScope } from '../mod/events/session.ts'
import { runProject } from '../mod/io/project-command.ts'
import { data, makeCaller, me, run, worked } from './caller.ts'
import type { Given } from './engine.ts'

/** What one start of the command comes to. Without `end` it runs on until it is ended. */
interface Child {
  readonly refusal?: string
  readonly pieces?: readonly (readonly [ProcessSpawnChunk['stream'], string])[]
  readonly end?: ProcessSpawnResult
}

const command = 'cp notes.txt marker && sed -n 1p marker'
const well: Child = { end: { code: 0, signal: null } }
const noSandbox: Child = {
  refusal: '$.process.spawn(sh) failed to start: the sandbox is off or not available in this session',
}
const toTheEnd = { folder: '/shop', timeoutMs: null, mayAsk: false }

interface Computer {
  readonly platform?: Given['platform']
  /** What `git --exec-path` prints, or `null` where there is no git. */
  readonly execPath?: string | null
  readonly files?: Given['files']
  readonly sandbox?: { readonly enabled: boolean }
  readonly answers?: Given['answers']
}

/** The person's yes to the command, as `mayRun` looks for it. */
async function yesTo(text: string): Promise<Given['files']> {
  const digest = toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))))
  const entry = { id: 'p1', words: '', question: null, argument: null, work: 'shop', at: '2026-01-02T03:04:05+00:00' }
  return { [`${data}/policies/p1.json`]: JSON.stringify({ ...entry, workspace: '/shop', digest }) }
}

/** The folder `/shop`, in which the command may run. `children` holds what each start of it comes to, in their order. */
async function shopThatRuns(children: readonly Child[], computer: Computer = {}) {
  const { platform = 'linux', execPath = null, files = {}, sandbox, answers = [] } = computer
  const given = worked(me)
  const engine = makeCaller({ ...given, answers, files: { ...given.files, ...(await yesTo(command)), ...files } })
  const started: ProcessSpawnRequest[] = []
  const left = [...children]
  let note: () => void = () => undefined
  const firstStart = new Promise<void>((resolve) => {
    note = resolve
  })
  const spawn = (request: ProcessSpawnRequest) => {
    started.push(request)
    note()
    const { refusal, pieces = [], end } = left.shift() ?? well
    const waiting = [...pieces]
    let stop: () => void = () => undefined
    // Claude Code gives no value where the stream was closed before the child had ended.
    const closed = new Promise((resolve) => {
      stop = () => {
        resolve({ done: true, value: undefined })
      }
    })
    const next = () => {
      if (refusal !== undefined) return Promise.reject(new Error(refusal))
      const piece = waiting.shift()
      if (piece) return Promise.resolve({ done: false, value: { stream: piece[0], text: piece[1] } })
      return end === undefined ? closed : Promise.resolve({ done: true, value: end })
    }
    const close = () => {
      stop()
      return closed
    }
    return { next, return: close }
  }
  const answerGit = () =>
    execPath === null
      ? Promise.reject(new Error('$.process.run(git) failed to start: ENOENT'))
      : Promise.resolve({ exitCode: 0, stdout: `${execPath}\n`, stderr: '' })
  const $ = {
    ...engine.$,
    process: { run: answerGit, spawn },
    session: { ...engine.$.session, info: () => Promise.resolve({ transcriptPath: '', platform }) },
    settings: { read: () => Promise.resolve(sandbox) },
  } as unknown as EngineInterface
  // The folders of the made-up disk are spelled as on Linux.
  return { ...engine, $, scope: await makeScope(engine.$, run), started, firstStart }
}

test('a command the person has not allowed starts no process, and none is asked about where nobody may be', async () => {
  for (const [mayAsk, answers, why, questions] of [
    [false, ['Run it'], 'unasked', 0],
    [true, ['Do not run it'], 'refused', 1],
  ] as const) {
    const { $, scope, started, asked } = await shopThatRuns([], { answers })
    const ended = await runProject($, scope, 'rm -r dist', { ...toTheEnd, mayAsk })
    expect([ended, asked.length, started]).toEqual([{ kind: 'notRun', why }, questions, []])
  }
})

test('the command goes as one word to sh, on Windows to the bash of Git for Windows, and its exit code counts', async () => {
  const bash = 'C:/Program Files/Git/bin/bash.exe'
  const windows = {
    platform: 'windows',
    execPath: 'C:/Program Files/Git/mingw64/libexec/git-core',
    files: { [bash]: '', 'C:/Program Files/Git/usr/bin/bash.exe': '' },
  } as const
  for (const [computer, shell, code] of [
    [{}, 'sh', 0],
    [{ platform: 'macos' }, 'sh', 3],
    [windows, bash, 3],
  ] as const) {
    const { $, scope, started } = await shopThatRuns(
      [{ pieces: [['stdout', 'one\n']], end: { code, signal: null } }],
      computer,
    )
    const ended = await runProject($, scope, command, toTheEnd)
    expect(ended).toEqual({ kind: 'ran', exitCode: code, seconds: 0, tail: 'one' })
    expect(started.map(({ argv, cwd }) => [argv[0], argv.at(-1), cwd])).toEqual([[shell, command, '/shop']])
  }
})

test('on Windows without the bash of Git for Windows the command counts as failed and says what is missing', async () => {
  for (const execPath of [null, 'C:/msys64/usr/lib/git-core']) {
    const files = { 'C:/msys64/usr/bin/bash.exe': '' }
    const { $, scope, started } = await shopThatRuns([], { platform: 'windows', execPath, files })
    const ended = await runProject($, scope, command, toTheEnd)
    expect([ended, started]).toEqual([
      { kind: 'ran', exitCode: 1, seconds: 0, tail: expect.stringContaining('Git for Windows') },
      [],
    ])
  }
})

test('a command a signal ended has failed, and one that outlasts its time has no exit code but what it printed', async () => {
  const killed = await shopThatRuns([{ end: { code: null, signal: 'SIGKILL' } }])
  expect(await runProject(killed.$, killed.scope, command, toTheEnd)).toEqual({
    kind: 'ran',
    exitCode: 1,
    seconds: 0,
    tail: '',
  })
  // The shell that was to print the file is ended with the command, so another one does.
  const { $, scope, started, firstStart } = await shopThatRuns([
    {},
    { pieces: [['stdout', 'installing\n']], end: { code: 0, signal: null } },
  ])
  const running = runProject($, scope, command, { ...toTheEnd, timeoutMs: 600_000 })
  await firstStart
  await $.clock.sleep(600_000)
  expect(await running).toEqual({ kind: 'ran', exitCode: null, seconds: 600, tail: 'installing' })
  const [file, again] = started.map(({ argv }) => argv[4])
  expect([file, again]).toEqual([expect.stringContaining('orchestra-'), file])
})

test('all that a command printed is kept in its file, and what one write does not take in the next', async () => {
  const lines = Array.from({ length: 100_000 }, (_, index) => `case ${String(index)} passed\n`)
  const output = `${data}/shop/shop-1/gate/1.txt`
  const { $, scope, files } = await shopThatRuns([
    {
      pieces: [
        ['stdout', lines.join('')],
        ['stderr', 'Caf\u00E9 is '],
        ['stdout', 'shut\n'],
        ['stderr', 'two failed\n'],
      ],
      end: { code: 1, signal: null },
    },
  ])
  const ended = await runProject($, scope, command, { ...toTheEnd, output })
  const goesOn = `\nThis goes on in ${output}.2.txt.\n`
  const [first = '', second = ''] = [files.get(output), files.get(`${output}.2.txt`)]
  expect([first.endsWith(goesOn), first.length < 1_100_000, second.length < 1_100_000]).toEqual([true, true, true])
  expect(first.slice(0, -goesOn.length) + second).toBe(`${lines.join('')}Caf\u00E9 is shut\ntwo failed\n`)
  const tail = [...lines.slice(-38), 'Caf\u00E9 is shut\n', 'two failed'].join('')
  expect(ended).toEqual({ kind: 'ran', exitCode: 1, seconds: 0, tail })
})

test('a command keeps its exit code and its last lines where its file cannot be written, and says so', async () => {
  const output = `${data}/shop/shop-1/gate/1.txt`
  const full = () => Promise.reject(new Error('ENOSPC: no space left on device, write failed: ENOSPC'))
  for (const isFull of [true, false]) {
    const { $, scope, holdFile } = await shopThatRuns([
      { pieces: [['stdout', 'two failed\n']], end: { code: 3, signal: null } },
    ])
    if (!isFull) holdFile(output, 'EBUSY', Infinity)
    const barred = isFull ? { ...$, fs: { ...$.fs, write: full } } : $
    const ended = await runProject(barred, scope, command, { ...toTheEnd, output })
    const tail = `two failed\nWhat it printed could not be kept in ${output}.`
    expect(ended).toEqual({ kind: 'ran', exitCode: 3, seconds: 0, tail })
  }
})

test('a command runs in the sandbox where the person has turned it on, and plainly only where there is none', async () => {
  const timedOut = { refusal: '$.process.spawn(sh) aborted' }
  const noFolder = { refusal: '$.process.spawn(sh) failed to start: Working directory "/gone" no longer exists.' }
  for (const [enabled, children, folder, starts, exitCode, tail] of [
    [false, [well], '/shop', [undefined], 0, ''],
    [true, [noSandbox, well], '/shop', [true, undefined], 0, ''],
    [true, [{ end: { code: 2, signal: null } }], '/shop', [true], 2, ''],
    [true, [timedOut], '/shop', [true], 1, 'aborted'],
    [true, [noFolder], '/gone', [true], 1, 'the folder /gone is not there'],
  ] as const) {
    const { $, scope, started } = await shopThatRuns(children, { sandbox: { enabled } })
    const ended = await runProject($, scope, command, { ...toTheEnd, folder })
    expect(ended).toEqual({ kind: 'ran', exitCode, seconds: 0, tail: expect.stringContaining(tail) })
    expect(started.map(({ sandbox }) => sandbox)).toEqual([...starts])
  }
})
