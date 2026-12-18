// The folder a conversation runs in, in one spelling.
import type { EngineInterface } from 'claude-code'

export interface Workspace {
  /** The checkout's top, in a linked worktree that worktree's, or the folder outside git and where git refuses. */
  readonly path: string
  /**
   * Whether git knows the folder. A bare repository counts, and since it has no checkout its path is the folder. Where
   * git refuses it counts too, so that nobody sets git up inside a checkout.
   */
  readonly isInGit: boolean
  /** What git said where it would not read the folder, as for a checkout of another user, or `null`. */
  readonly gitRefusal: string | null
  /** Whether it lies on a network location, where orchestra does not work. */
  readonly isOnNetwork: boolean
}

export async function findWorkspace($: EngineInterface, folder: string): Promise<Workspace> {
  const path = await spellPath($, folder)
  // No local path is spelled so, on no system.
  if (path.startsWith('//')) return { path, isInGit: false, gitRefusal: null, isOnNetwork: true }
  // Where there is no checkout, git answers the first question and fails at the second.
  const { printed, refusal } = await askGit($, path, ['rev-parse', '--git-common-dir', '--show-toplevel'])
  const [common = '', top = ''] = printed.split('\n')
  const gitRefusal = common === '' ? refusal : null
  const isInGit = common !== '' || gitRefusal !== null
  return { path: top === '' ? path : await spellPath($, top), isInGit, gitRefusal, isOnNetwork: false }
}

/**
 * One spelling for any path that is compared with another. What does not exist yet keeps its own spelling below the
 * last folder that does, and so does a network location, which Claude Code never touches. A link that leads nowhere is
 * thrown.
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
  try {
    // In its own words, since they are read below.
    const env = { LC_ALL: 'C' }
    const { exitCode, stdout, stderr } = await $.process.run(['git', ...question], { cwd: folder, env })
    // Outside git it says `not a git repository (or any ...`. Without the bracket it speaks of a worktree whose main
    // checkout is gone, and that is no folder outside git.
    const isRefused = exitCode !== 0 && !stderr.includes('repository (or any')
    return { printed: stdout, refusal: isRefused ? stderr.trim() : null }
  } catch (error) {
    // One that ran out of its time says nothing of the folder, and "outside git" would hide its works.
    if (!String(error).includes('failed to start')) throw error
    return { printed: '', refusal: null }
  }
}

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
    const { realPath } = await $.fs.stat(path, { resolve: true })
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
 * the case that was asked for. Two folders that differ in case alone are both listed, and stay two.
 */
async function takeListedNames($: EngineInterface, path: string): Promise<string> {
  const [drive = ''] = /^[A-Za-z]:/.exec(path) ?? []
  const names = path.slice(drive.length).split('/')
  let at = `${drive.toUpperCase()}/`
  for (const name of names.filter((one) => one !== '')) {
    // A folder that nobody may list leaves the name as it was resolved.
    const listed = await $.fs.list(at).then(
      (entries) => entries.map((entry) => entry.name),
      () => [name],
    )
    const alike = listed.filter((one) => one.toLowerCase() === name.toLowerCase())
    const [only = name] = alike
    at = below(at, alike.length === 1 ? only : name)
  }
  return at
}

const below = (folder: string, name: string): string => `${folder}${folder.endsWith('/') ? '' : '/'}${name}`
/** The folder a path stands in, without a separator at its end but for a root's, which stands in itself. */
const above = (path: string): string => path.replace(/(?<=\/)[^/]+\/*$/, '').replace(/(?<=[^/:])\/+$/, '')
