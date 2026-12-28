// The folder a conversation runs in, in one spelling.
import type { EngineInterface } from 'claude-code'
import { git } from './git.ts'
import { reach } from './store.ts'

export interface Workspace {
  /**
   * The checkout's top, in a linked worktree that worktree's, or the folder: outside git, in a bare repository, which has
   * no checkout, where the repository around it ignores it, and where git refuses.
   */
  readonly path: string
  /** What git said where it would not read the folder, as for a checkout of another user, or `null`. */
  readonly gitRefusal: string | null
}

export async function findWorkspace($: EngineInterface, folder: string): Promise<Workspace> {
  const path = await spellPath($, folder)
  // No local path is spelled so, on no system.
  if (path.startsWith('//')) return { path, gitRefusal: null }
  // Where there is no checkout, git answers the first question and fails at the second.
  const { printed, refusal } = await askGit($, path, ['rev-parse', '--git-common-dir', '--show-toplevel'])
  const [common = '', top = ''] = printed.split('\n')
  const gitRefusal = common === '' ? refusal : null
  if (top === '' || top === path || (await isIgnored($, path))) return { path, gitRefusal }
  return { path: await spellPath($, top), gitRefusal }
}

/**
 * Whether the repository around the folder ignores it, so that nothing made in the folder is ever part of it. Where git
 * cannot say, as with a damaged index, it throws: a no would take the outer project for the person's.
 */
export async function isIgnored($: EngineInterface, folder: string): Promise<boolean> {
  const answer = await git($, folder, ['check-ignore', '-q', folder])
  if (answer !== 'missing' && answer.exitCode > 1) throw new Error(answer.stderr)
  return answer !== 'missing' && answer.exitCode === 0
}

/**
 * One spelling for any path that is compared with another. What does not exist yet keeps its own spelling below the
 * last folder that does, and so does a network location, which Claude Code never touches. A link that leads nowhere is
 * thrown, and so is a path that does not come back.
 */
export async function spellPath($: EngineInterface, path: string): Promise<string> {
  const { platform } = await $.session.info()
  const isWindows = platform === 'windows'
  const asked = isWindows ? readWindowsPath(path) : path
  if (isWindows && asked.startsWith('//')) return asked
  const { real, missing } = await followLinks($, asked)
  // A drive letter may stand for a network location.
  const landed = isWindows ? readWindowsPath(real) : real
  const spelled = isWindows && landed.startsWith('//') ? landed : await takeListedNames($, landed)
  // Nothing there exists, so no link can turn a `..` another way.
  return missing.reduce((at, name) => (name === '.' ? at : name === '..' ? above(at) : below(at, name)), spelled)
}

/** The same, or `null` for a path whose look is refused or that leads nowhere, for whoever then passes it over. */
export function spellOrNull($: EngineInterface, path: string): Promise<string | null> {
  return spellPath($, path).catch(() => null)
}

/** The path as a tool of Claude Code's reads it: `~` as the home folder, and a relative one from the caller's own folder. */
export async function wholePath($: EngineInterface, path: string): Promise<string> {
  const { platform } = await $.session.info()
  const isWindows = platform === 'windows'
  if (/^~(?:$|[\\/])/.test(path)) {
    const home = isWindows ? await $.env.get('USERPROFILE') : await $.env.get('HOME')
    return `${home ?? ''}${path.slice(1)}`
  }
  const isWhole = (isWindows ? /^(?:[\\/]|[A-Za-z]:)/ : /^\//).test(path)
  return isWhole ? path : `${await $.session.cwd()}/${path}`
}

export interface Branches {
  /** Those here, and those of a remote without the remote's name. Outside git there are none. */
  readonly branches: readonly string[]
  /** What git said where it would not list them, so that none does not pass for "no branches", or `null`. */
  readonly gitRefusal: string | null
}

export async function listBranches($: EngineInterface, folder: string): Promise<Branches> {
  const { printed, refusal } = await askGit($, folder, [
    'for-each-ref',
    '--format=%(refname)',
    'refs/heads',
    'refs/remotes',
  ])
  const names = printed.split('\n').map((ref) => ref.replace(/^refs\/(?:heads|remotes\/[^/]+)\//, ''))
  return { branches: [...new Set(names.filter((name) => name !== ''))], gitRefusal: refusal }
}

interface GitAnswer {
  /** What it printed, also where it then failed. */
  readonly printed: string
  /** What it said where it failed, or `null` where it did not, and where the folder lies outside git. */
  readonly refusal: string | null
}

async function askGit($: EngineInterface, folder: string, question: readonly string[]): Promise<GitAnswer> {
  // One that ran out of its time says nothing of the folder, and "outside git" would hide its works: it rejects.
  const answer = await git($, folder, question)
  if (answer === 'missing') return { printed: '', refusal: null }
  const { exitCode, stdout, stderr } = answer
  const isRefused = exitCode !== 0 && !saysOutside(stderr)
  return { printed: stdout, refusal: isRefused ? stderr.trim() : null }
}

/**
 * Whether git says that it found no repository: `not a git repository (or any ...`. Without the bracket it speaks of a
 * worktree whose main checkout is gone, and that is no folder outside git.
 */
export const saysOutside = (stderr: string): boolean => stderr.includes('repository (or any')

/**
 * Reads the two forms Claude Code itself does not: it takes the long-path prefix for a network location, and for a
 * folder `c` the drive in `/c/...` of Git Bash and in `/cygdrive/c/...`, which a git of Cygwin's prints.
 */
function readWindowsPath(path: string): string {
  return path
    .replaceAll('\\', '/')
    .replace(/^\/\/[?.]\/(?=[A-Za-z]:)/, '')
    .replace(/^(?:\/cygdrive)?\/([A-Za-z])(?:\/|$)/, '$1:/')
}

/** Follows the links. `missing` holds the names at the end that do not exist. */
async function followLinks($: EngineInterface, path: string): Promise<{ real: string; missing: readonly string[] }> {
  try {
    const call = $.fs.stat(path, { resolve: true })
    const answer = await reach($, path, call)
    if (answer.kind === 'unreadable' && answer.file.cause === 'slow') throw new Error(`${path} did not come back`)
    // It has its answer by now, and a refusal is thrown on in Claude Code's own words.
    const { realPath } = await call
    if (realPath === undefined) throw new Error(`${path} leads nowhere`)
    return { real: realPath, missing: [] }
  } catch (error) {
    const [, folder = '', name = ''] = /^(.*?)([^/]+)\/*$/.exec(path) ?? []
    const isMissing = /\b(?:ENOENT|ENOTDIR)\b/.test(String(error))
    if (!isMissing || path === '.' || name === '' || /^[A-Za-z]:$/.test(name)) throw error
    const { real, missing } = await followLinks($, folder === '' ? '.' : above(path))
    return { real, missing: [...missing, name] }
  }
}

/**
 * Takes each name as its folder lists it, since in WSL a Windows drive answers to any case and Claude Code gives back
 * the case that was asked for. Two folders that differ in case alone are both listed, and stay two. The folders are
 * asked side by side, so that several that do not come back cost the wait of one.
 */
async function takeListedNames($: EngineInterface, path: string): Promise<string> {
  const [drive = ''] = /^[A-Za-z]:/.exec(path) ?? []
  const names = path
    .slice(drive.length)
    .split('/')
    .filter((one) => one !== '')
  const joined = (some: readonly string[]): string => some.reduce(below, `${drive.toUpperCase()}/`)
  const take = async (name: string, depth: number): Promise<string> => {
    const folder = joined(names.slice(0, depth))
    const listed = await reach($, folder, $.fs.list(folder))
    // One that nobody may list, or that does not come back, leaves the name as it was resolved.
    const entries = listed.kind === 'found' ? listed.value.map((entry) => entry.name) : []
    const alike = entries.filter((one) => one.toLowerCase() === name.toLowerCase())
    const [only = name] = alike
    return alike.length === 1 ? only : name
  }
  return joined(await Promise.all(names.map(take)))
}

export const below = (folder: string, name: string): string => `${folder}${folder.endsWith('/') ? '' : '/'}${name}`
/** The folder a path stands in, without a separator at its end but for a root's, which stands in itself. */
const above = (path: string): string => path.replace(/(?<=\/)[^/]+\/*$/, '').replace(/(?<=[^/:])\/+$/, '')
