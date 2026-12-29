// The set-up of Git in a folder that has none, after the person's yes, and what stays out of its first commit.
import type { EngineInterface } from 'claude-code'
import { takeInGroups } from '../core/groups.ts'
import { gitSetUpTexts } from '../text/folder.ts'
import { makeRuleSieve, verdictOn } from './deny-rules.ts'
import { excludeLines } from './exclude-line.ts'
import { git } from './git.ts'

/** `said` holds the sentences for Claude's reply, such as which files were left out; `why` says what stopped it. */
export type SetUp = { readonly isDone: true; readonly said: readonly string[] } | { readonly isDone: false; readonly why: string }

/** In bytes. GitHub takes no larger file, and a branch whose history holds one cannot be pushed there. */
export const largestFile = 100 * 1024 * 1024

/** Without the first a switch or a merge rewrites the line ends of text files where the person's git converts them. */
const settings = { 'core.autocrlf': 'false', 'core.longpaths': 'true' }
/** What every commit bears where git knows no name or no address, without which it makes none. */
const placeholders = { 'user.name': 'Orchestra', 'user.email': 'orchestra@localhost' }
/** The names of files that hold nothing but passwords or keys, each as a line for git's exclude file. */
const privateNames = [
  '.env*',
  '*.pem',
  '*.p12',
  '*.pfx',
  '*.jks',
  '*.keystore',
  '*.kdbx',
  'id_rsa',
  'id_dsa',
  'id_ecdsa',
  'id_ed25519',
  '.netrc',
  '.pgpass',
  '.git-credentials',
  'credentials.json',
]
/** Office lays the last beside each open document, and Git cannot read it. */
const excluded = [...privateNames, '~$*']
/** Such a file, or one in a folder of such a name, in any case, as git takes a name on Windows and macOS. */
const isPrivate = new RegExp(
  `(?:^|/)(?:${privateNames.map((name) => name.replaceAll('.', '\\.').replaceAll('*', '[^/]*')).join('|')})(?:/|$)`,
  'i',
)
/** The files that hold a secret or something else under the same name, and what tells the secret, near their beginning. */
const mixed = [
  // A presentation of Keynote ends so too. A key taken out of a `.pfx` file has some lines before its first.
  { name: /\.key$/i, secret: /^-----BEGIN/m },
  // Most hold plain settings, or name a variable for the token: https://docs.npmjs.com/cli/v11/configuring-npm/npmrc
  { name: /(?:^|\/)\.npmrc$/i, secret: /_(?:auth|authToken|password)\s*=\s*(?!\$\{)\S/ },
]

/** Why the set-up stops, as a person reads it. */
class Stopped extends Error {}

/**
 * Makes the repository with a first commit of the folder as it is, and goes on where an earlier call was cut short: each step
 * can be made twice. A repository without a commit gets its first one in the same way.
 */
export async function setUpGit($: EngineInterface, folder: string): Promise<SetUp> {
  try {
    return { isDone: true, said: await makeFirstCommit($, folder) }
  } catch (error) {
    if (error instanceof Stopped) return { isDone: false, why: error.message }
    throw error
  }
}

async function makeFirstCommit($: EngineInterface, folder: string): Promise<readonly string[]> {
  const top = await git($, folder, ['rev-parse', '--show-toplevel'])
  // Also where a repository further up ignores the folder.
  if (top.kind !== 'done' || top.printed.trim() !== folder) await run($, folder, ['init', '-b', 'main'])
  // The settings stand before the commit, so that it takes each file as it is.
  for (const [key, value] of Object.entries(settings)) await run($, folder, ['config', key, value])
  for (const [key, value] of Object.entries(placeholders)) {
    const known = await git($, folder, ['config', '--get', key])
    if (known.kind !== 'done' || known.printed.trim() === '') await run($, folder, ['config', key, value])
  }
  await excludeLines($, folder, excluded)

  // What was staged before, by the person or by a call that was cut short, would go in past every line that leaves it out.
  await run($, folder, ['read-tree', '--empty'])
  const listed = await run($, folder, ['status', '--porcelain', '-z', '-uall', '--ignored=matching'])
  const entries = listed.split('\0').filter((entry) => entry !== '')
  const paths = entries.flatMap((entry) => (entry.startsWith('?? ') ? [entry.slice(3)] : []))
  // Git names each file of a new folder by itself, but for one that has a repository of its own. Of that a commit would hold a
  // link that nobody can follow, and each change in it would count as one here.
  const inner = paths.filter((path) => path.endsWith('/'))
  const { closed, large } = await findUnfit($, folder, paths.filter((path) => !inner.includes(path)))
  await excludeLines($, folder, [...inner, ...closed, ...large].map(asLine))
  await run($, folder, ['add', '-A'])
  // An empty folder gets its commit too.
  await run($, folder, ['commit', '--allow-empty', '-m', gitSetUpTexts.firstCommit])

  // What a line leaves out by its name, one of the person's own too, is as closed as what is left out by its path.
  const ignored = entries.flatMap((entry) => (entry.startsWith('!! ') ? [entry.slice(3)] : []))
  const left = [...closed, ...ignored.filter((path) => isPrivate.test(path))]
  return [
    gitSetUpTexts.done,
    ...(inner.length === 0 ? [] : [gitSetUpTexts.inner(inner)]),
    ...(left.length === 0 ? [] : [gitSetUpTexts.closed(left.sort())]),
    ...(large.length === 0 ? [] : [gitSetUpTexts.large(large)]),
  ]
}

/** What git prints. It has the ten minutes that are the most Claude Code gives a call, since a large folder takes minutes. */
async function run($: EngineInterface, folder: string, args: readonly string[]): Promise<string> {
  const answer = await git($, folder, args, { timeoutMs: 10 * 60 * 1000 }).catch((error: unknown) => {
    if (String(error).includes('still running')) throw new Stopped(gitSetUpTexts.tooLong)
    if (String(error).includes('more than 4 MiB')) throw new Stopped(gitSetUpTexts.tooMany)
    throw error
  })
  if (answer.kind === 'done') return answer.printed
  // A file that another program holds open, or that this account may not read.
  const held = /^error: open\("(.+)"\): Permission denied$/m.exec(answer.words)?.[1]
  throw new Stopped(held === undefined ? gitSetUpTexts.refused(answer.words) : gitSetUpTexts.held(held))
}

/** The files the commit may not take: `closed` for a secret in them or by a rule of the person's, and `large` for their size. */
async function findUnfit(
  $: EngineInterface,
  folder: string,
  paths: readonly string[],
): Promise<{ readonly closed: readonly string[]; readonly large: readonly string[] }> {
  const mayMean = await makeRuleSieve($, folder)
  const isClosed = await takeInGroups(paths, async (path) => {
    const whole = `${folder}/${path}`
    if (isPrivate.test(path) || (await holdsSecret($, whole))) return true
    return (await mayMean(whole)) && (await verdictOn($, { tool: 'Read', input: { file_path: whole } })) === 'deny'
  })
  const closed = paths.filter((_path, index) => isClosed[index])
  const above = [...new Set(paths.map((path) => path.slice(0, path.lastIndexOf('/') + 1)))]
  const sizes = await takeInGroups(above, async (at) =>
    (await $.fs.list(`${folder}/${at}`)).flatMap(({ name, size }) => (size > largestFile ? [`${at}${name}`] : [])),
  )
  return { closed, large: sizes.flat().filter((path) => paths.includes(path) && !closed.includes(path)) }
}

async function holdsSecret($: EngineInterface, path: string): Promise<boolean> {
  const secret = mixed.find(({ name }) => name.test(path))?.secret
  if (secret === undefined) return false
  // A presentation can be large, so the beginning alone is read. One that does not open may hold a key.
  const start = await $.fs.read(path, { length: 4096 }).catch(() => null)
  return start === null || secret.test(start)
}

/** The line of git's exclude file that means this one file. A sign that no line can hold, or that arrived broken, stands for any. */
const asLine = (path: string): string => `/${path.replace(/[\\*?[ ]/g, '\\$&').replace(/[\r\n\uFFFD]+/g, '*')}`
