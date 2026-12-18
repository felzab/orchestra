// Runs Claude Code with the arguments given and ends with its exit code: node scripts/claude.ts <arguments>
//
// With the desktop app alone Windows has no `claude` on its path. There the app's own program runs, whose path the app
// hands to the shells it starts, and in any other shell the one in WSL, in the same folder. Where none is found this ends
// with 127, as a shell does for a command it cannot find.

import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { delimiter, join } from 'node:path'

const notFound = 127

function run(program: string, args: string[]): number {
  const env = { ...process.env, DISABLE_AUTOUPDATER: '1' }
  const { error, status } = spawnSync(program, args, { stdio: 'inherit', env })
  if (error && 'code' in error && error.code === 'ENOENT') return notFound
  if (error) throw error
  return status ?? 1
}

/** The program `claude` names on the path of Windows, and else the desktop app's own. */
function findOnWindows(): string | undefined {
  // npm puts a claude.cmd there, which Node starts only through a shell that would read the arguments once more. So
  // the program that file calls is taken in its place.
  const names = ['claude.exe', 'node_modules/@anthropic-ai/claude-code/bin/claude.exe']
  const onPath = (process.env.PATH ?? '')
    .split(delimiter)
    .filter((folder) => folder !== '')
    .flatMap((folder) => names.map((name) => join(folder, name)))
  return [...onPath, process.env.CLAUDE_CODE_EXECPATH ?? ''].find((path) => existsSync(path))
}

/** Runs the `claude` a login shell of WSL finds. */
function runInWsl(args: string[]): number {
  // --exec keeps WSL from handing the line to a first shell, which would expand each `$` in it.
  const shell = ['--exec', 'bash', '-lc']
  const isThere = spawnSync('wsl.exe', [...shell, 'command -v claude'], { stdio: 'ignore' }).status === 0
  return isThere ? run('wsl.exe', [...shell, 'DISABLE_AUTOUPDATER=1 exec claude "$@"', 'claude', ...args]) : notFound
}

function runClaude(args: string[]): number {
  if (process.platform !== 'win32') return run('claude', args)
  const program = findOnWindows()
  return program === undefined ? runInWsl(args) : run(program, args)
}

process.exitCode = runClaude(process.argv.slice(2))
if (process.exitCode === notFound) {
  const missing =
    process.platform === 'win32'
      ? "claude.exe on the path, nor npm's, no CLAUDE_CODE_EXECPATH that leads to one, and none in WSL"
      : 'claude on the path'
  console.error(`scripts/claude.ts: no ${missing}`)
}
