// The commands of the project's own file, run through a shell.
import type { EngineInterface, ProcessSpawnRequest } from 'claude-code'
import { randomHex } from '../core/time.ts'
import type { Approval, Scope } from '../core/types.ts'
import { projectCommandTexts } from '../text/project-command.ts'
import { mayRun, type Noting } from './command-approval.ts'
import { git } from './git.ts'
import { isSandboxed } from './sandbox.ts'
import { writeText } from './store.ts'

const tailLines = 40
/** In characters. One takes three bytes at most, and `$.fs.write` refuses more than 4 MiB. */
const mostInOneFile = 1_000_000

interface ProjectInit {
  /** Where it runs. */
  readonly folder: string
  /**
   * The file its whole output goes into, for one that may run for long. What goes beyond a million characters stands in
   * files beside it, `<output>.2.txt` and so on, each named at the end of the one before. Where one cannot be written,
   * `tail` ends with a sentence that says so.
   */
  readonly output?: string
  /** `null` for no limit. */
  readonly timeoutMs: number | null
  /** Whether the person may be asked about a command they have not judged yet, as `mayRun` takes it. */
  readonly mayAsk: boolean
}

type ProjectRun =
  | { readonly kind: 'notRun'; readonly why: Exclude<Approval, 'allowed'> }
  /** `exitCode` is `null` where the command outlasted its time. `tail` holds its last lines. */
  | { readonly kind: 'ran'; readonly exitCode: number | null; readonly seconds: number; readonly tail: string }

interface Ended {
  readonly exitCode: number | null
  /** What it printed, both streams in the order they came. */
  readonly printed: string
}

/**
 * The command `$2` prints into the file `$1`, and the shell prints that once the command has ended. A program that the
 * command leaves running would hold a pipe open, and the wait would last as long as the program does. The file lies in
 * the temporary folder, since the sandbox lets nothing be written into orchestra's own.
 */
const runScript = 'out="${TMPDIR:-/tmp}/$1"; (eval "$2") >"$out" 2>&1; code=$?; cat "$out"; rm -f "$out"; exit "$code"'
/** What a command had printed that was stopped before the shell came to it. */
const readScript = 'out="${TMPDIR:-/tmp}/$1"; cat "$out"; rm -f "$out"'

/** Runs the command where the person allowed it, which this asks itself. */
export async function runProject(
  $: EngineInterface,
  scope: Noting,
  command: string,
  init: ProjectInit,
): Promise<ProjectRun> {
  const approval = await mayRun($, scope, command, init.mayAsk)
  if (approval !== 'allowed') return { kind: 'notRun', why: approval }
  const began = await $.clock.now()
  const { exitCode, printed } = await runInShell($, scope, command, init)
  const seconds = Math.round(((await $.clock.now()) - began) / 1000)
  const lost = init.output === undefined ? null : await keep($, scope, init.output, printed)
  const tail = printed.trimEnd().split('\n').slice(-tailLines)
  return { kind: 'ran', exitCode, seconds, tail: [...tail, ...(lost === null ? [] : [lost])].join('\n') }
}

/** Writes the whole output, and answers with a sentence where a file did not take it: the command has run all the same. */
async function keep($: EngineInterface, scope: Scope, output: string, printed: string): Promise<string | null> {
  for (let part = 1; ; part += 1) {
    const path = part === 1 ? output : `${output}.${String(part)}.txt`
    const text = printed.slice((part - 1) * mostInOneFile, part * mostInOneFile)
    const isLast = part * mostInOneFile >= printed.length
    const more = isLast ? '' : `\n${projectCommandTexts.goesOn(`${output}.${String(part + 1)}.txt`)}\n`
    // It throws where the disk is full.
    const written = await writeText($, scope, path, `${text}${more}`).catch(() => null)
    if (written?.kind !== 'written') return projectCommandTexts.notKept(path)
    if (isLast) return null
  }
}

async function runInShell(
  $: EngineInterface,
  scope: Scope,
  command: string,
  { folder, timeoutMs }: ProjectInit,
): Promise<Ended> {
  const shell = await findShell($, scope)
  if (shell === null) return { exitCode: 1, printed: projectCommandTexts.noShell }
  const file = `orchestra-${randomHex()}`
  const run = async (sandbox: Pick<ProcessSpawnRequest, 'sandbox'>): Promise<Ended> => {
    const start = (limit: number | null, script: string, ...more: readonly string[]): Promise<Ended> =>
      follow($, { argv: [shell, '-c', script, shell, file, ...more], cwd: folder, ...sandbox }, limit)
    const ended = await start(timeoutMs, runScript, command)
    if (ended.exitCode !== null) return ended
    return { exitCode: null, printed: (await start(null, readScript)).printed }
  }
  try {
    if (!(await isSandboxed($))) return await run({})
    try {
      return await run({ sandbox: true })
    } catch (error) {
      // After any other failure a plain run would do outside the sandbox what the person's setting forbids.
      if (!String(error).includes('sandbox is off')) throw error
      return await run({})
    }
  } catch (error) {
    // Claude Code names the shell as missing where the folder is.
    const isThere = await $.fs.exists(folder).catch(() => true)
    const why = isThere ? projectCommandTexts.notStarted(String(error)) : projectCommandTexts.noFolder(folder)
    return { exitCode: 1, printed: why }
  }
}

/** The shell, or `null` on Windows without Git for Windows. */
async function findShell($: EngineInterface, { place }: Scope): Promise<string | null> {
  if ((await $.session.info()).platform !== 'windows') return 'sh'
  // Asked in the session's folder, since git counts as missing in a folder that is gone.
  const answer = await git($, place.workspace, ['--exec-path'])
  if (answer === 'missing' || answer.exitCode !== 0) return null
  // The one under `usr/bin` finds no `cp` unless the caller's path holds it.
  const bash = `${answer.stdout.trim().replace(/(?:\/[^/]+){3}$/, '')}/bin/bash.exe`
  return (await $.fs.exists(bash).catch(() => false)) ? bash : null
}

/** Runs it to its end, or to the end of its time, and rejects where it cannot start. */
async function follow($: EngineInterface, request: ProcessSpawnRequest, timeoutMs: number | null): Promise<Ended> {
  // `$.process.run` takes ten minutes at most, and gives nothing of what was printed where they run out.
  const child = $.process.spawn(request)
  const time = { isOver: false }
  const end = (): void => {
    time.isOver = true
    // It kills the child with every process it started, and ends the wait below.
    void child.return({ code: null, signal: null })
  }
  const timer = timeoutMs === null ? null : $.clock.after(timeoutMs, end)
  let printed = ''
  try {
    for (;;) {
      const next = await child.next()
      if (next.done !== true) printed += next.value.text
      else if (time.isOver) return { exitCode: null, printed }
      // One that a signal ended has no code of its own.
      else return { exitCode: next.value.code ?? 1, printed }
    }
  } finally {
    timer?.cancel()
  }
}
