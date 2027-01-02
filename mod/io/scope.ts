// Where and when a handler runs.
import type { EngineInterface } from 'claude-code'
import { ask, git } from './git.ts'

/** ISO 8601 in UTC, as every moment in orchestra's files stands. Two of them compare as texts. */
export async function readTime($: EngineInterface): Promise<string> {
  return new Date(await $.clock.now()).toISOString()
}

/** What `call` gives, or `late` where it takes longer than `limit`, in milliseconds. The call itself runs on. */
export function inTime<T, L>($: EngineInterface, call: Promise<T>, limit: number, late: L): Promise<T | L> {
  return new Promise((resolve, reject) => {
    const timer = $.clock.after(limit, () => {
      resolve(late)
    })
    call.then(resolve, reject).finally(() => {
      timer.cancel()
    })
  })
}

/**
 * The folder this conversation works in, in the one spelling by which a work is found again: the top of its checkout, in a
 * linked worktree that one's, and else the folder it was started in. `$.session.cwd()` would follow the shell's `cd`.
 */
export async function findFolder($: EngineInterface): Promise<string> {
  const root = await $.session.root()
  const folder = (await realPath($, root)) ?? root.replaceAll('\\', '/')
  const top = (await ask($, folder, ['rev-parse', '--show-toplevel']))?.trim() ?? ''
  if (top === '' || top === folder) return folder
  // What the repository around a folder ignores is no part of that project.
  return (await git($, folder, ['check-ignore', '-q', folder])).kind === 'done' ? folder : top
}

/** Where a path really lies, with forward slashes, or `null` where that cannot be told. */
export async function realPath($: EngineInterface, path: string): Promise<string | null> {
  const { realPath: real } = await $.fs.stat(path, { resolve: true }).catch(() => ({ realPath: undefined }))
  return real?.replaceAll('\\', '/') ?? null
}

/** The main checkout of the repository a folder belongs to, under which the copies of agents stand, or the folder itself. */
export async function mainCheckoutOf($: EngineInterface, folder: string): Promise<string> {
  const shared = (await ask($, folder, ['rev-parse', '--path-format=absolute', '--git-common-dir']))?.trim() ?? ''
  return /^(.+)\/\.git$/.exec(shared)?.[1] ?? folder
}
