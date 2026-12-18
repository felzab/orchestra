// The folder a conversation runs in, in one spelling.
import type { EngineInterface } from 'claude-code'

export interface Workspace {
  /** The checkout's top, in a linked worktree that worktree's, or outside git the folder. */
  readonly path: string
  /** Whether git knows the folder. A bare repository counts, and since it has no checkout its path is the folder. */
  readonly isInGit: boolean
  /** Whether it lies on a network location, where orchestra does not work. */
  readonly isOnNetwork: boolean
}

export async function findWorkspace($: EngineInterface, folder: string): Promise<Workspace> {
  const path = await spellPath($, folder)
  // No local path is spelled so, on no system.
  if (path.startsWith('//')) return { path, isInGit: false, isOnNetwork: true }
  // Where there is no checkout, git answers the first question and fails at the second.
  const said = await askGit($, path, ['rev-parse', '--git-common-dir', '--show-toplevel'])
  const [common = '', top = ''] = said.split('\n')
  return { path: top === '' ? path : await spellPath($, top), isInGit: common !== '', isOnNetwork: false }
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
  return missing.reduce(below, spelled)
}

/** The names of the branches, those of a remote without the remote's name. Outside git there are none. */
export async function listBranches($: EngineInterface, folder: string): Promise<readonly string[]> {
  // Never `:short`, which turns `shop-3` into `heads/shop-3` where a tag has the same name.
  const local = await askGit($, folder, ['for-each-ref', '--format=%(refname:lstrip=2)', 'refs/heads'])
  const remote = await askGit($, folder, ['for-each-ref', '--format=%(refname:lstrip=3)', 'refs/remotes'])
  return [...new Set(`${local}\n${remote}`.split('\n').filter((name) => name !== ''))]
}

/** What git prints, also where it then fails. Without git, or in a folder that is gone, it prints nothing. */
async function askGit($: EngineInterface, folder: string, question: readonly string[]): Promise<string> {
  try {
    const { stdout } = await $.process.run(['git', ...question], { cwd: folder })
    return stdout
  } catch (error) {
    // One that ran out of its time says nothing of the folder, and "outside git" would hide its works.
    if (!String(error).includes('failed to start')) throw error
    return ''
  }
}

/**
 * Reads the two forms Claude Code itself does not: it takes the long-path prefix for a network location, and Git Bash's
 * `/c/...` for a folder `c`.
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
    const { real, missing } = await followLinks($, folder === '' ? '.' : folder.replace(/(?<=[^/:])\/+$/, ''))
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
    const alike = listed.filter((one) => fold(one) === fold(name))
    const [only = name] = alike
    at = below(at, alike.length === 1 ? only : name)
  }
  return at
}

const below = (folder: string, name: string): string => `${folder}${folder.endsWith('/') ? '' : '/'}${name}`
const fold = (name: string): string => name.normalize('NFC').toLowerCase()
