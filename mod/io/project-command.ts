// The command of the project's own file, run through a shell.
import type { EngineInterface, ProcessSpawnRequest } from 'claude-code'
import { gateTexts } from '../text/gate.ts'
import { git } from './git.ts'
import { isSandboxed } from './sandbox.ts'

export interface Ended {
  readonly exitCode: number
  readonly seconds: number
  /** What it printed, both streams in the order they came. */
  readonly printed: string
}

/**
 * The command `$2` prints into the file `$1`, and the shell prints that once the command has ended. A program that the
 * command leaves running would hold a pipe open, and the wait would last as long as the program does. The file lies in
 * the temporary folder, since the sandbox lets nothing be written into orchestra's own.
 */
const script = 'out="${TMPDIR:-/tmp}/$1"; (eval "$2") >"$out" 2>&1; code=$?; cat "$out"; rm -f "$out"; exit "$code"'

/** Runs a command that the person has allowed to its end, however long that takes. */
export async function runProject($: EngineInterface, folder: string, command: string): Promise<Ended> {
  const began = await $.clock.now()
  const ended = await runInShell($, folder, command)
  return { ...ended, seconds: Math.round(((await $.clock.now()) - began) / 1000) }
}

async function runInShell($: EngineInterface, folder: string, command: string): Promise<Omit<Ended, 'seconds'>> {
  const shell = await findShell($, folder)
  if (shell === null) return { exitCode: 1, printed: gateTexts.noShell }
  const file = `orchestra-${Math.random().toString(16).slice(2, 10)}`
  const request = { argv: [shell, '-c', script, shell, file, command], cwd: folder }
  if (!(await isSandboxed($))) return follow($, request)
  try {
    return await follow($, { ...request, sandbox: true })
  } catch (error) {
    // After any other failure a plain run would do outside the sandbox what the person's setting forbids.
    if (!String(error).includes('sandbox is off')) throw error
    return follow($, request)
  }
}

/** The shell, or `null` on Windows without Git for Windows. */
async function findShell($: EngineInterface, folder: string): Promise<string | null> {
  if ((await $.session.info()).platform !== 'windows') return 'sh'
  const answer = await git($, folder, ['--exec-path'])
  if (answer.kind !== 'done') return null
  // The one under `usr/bin` finds no `cp` unless the caller's path holds it.
  const bash = `${answer.printed.trim().replace(/(?:\/[^/]+){3}$/, '')}/bin/bash.exe`
  return (await $.fs.exists(bash)) ? bash : null
}

/** Runs it to its end, and rejects where it cannot start. `$.process.run` would end it after ten minutes. */
async function follow($: EngineInterface, request: ProcessSpawnRequest): Promise<Omit<Ended, 'seconds'>> {
  const child = $.process.spawn(request)
  let printed = ''
  for (;;) {
    const next = await child.next()
    // One that a signal ended has no code of its own.
    if (next.done === true) return { exitCode: next.value.code ?? 1, printed }
    printed += next.value.text
  }
}
