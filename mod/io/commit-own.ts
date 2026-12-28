// What must stay out of a history, and the commit the program makes of the person's own files without it.
import type { EngineInterface } from 'claude-code'
import { takeInGroups } from '../core/groups.ts'
import type { Scope } from '../core/types.ts'
import { commitOwnTexts } from '../text/commit-own.ts'
import { makeRuleSieve, ruleFor } from './deny-rules.ts'
import { git, isLate } from './git.ts'
import { heldFileIn } from './held-file.ts'
import { reach } from './store.ts'

/** The most Claude Code gives a call, since a commit of a large folder takes minutes. In milliseconds. */
const stepLimit = 600_000
/**
 * A file with such a name holds passwords or a key as a rule, whatever the folder's `.gitignore` says of it. On Windows and
 * macOS git takes a name in any case.
 */
export const isPrivateName = (path: string): boolean => /(?:^|\/)(?:\.env[^/]*|[^/]*\.pem)(?:\/|$)/i.test(path)

/** What git printed, or why it did not do it: in its own `words`, and in `text` as a person reads it. */
type Asked =
  | { readonly kind: 'done'; readonly printed: string }
  /** It did it, and said more than Claude Code hands on. */
  | { readonly kind: 'cut' }
  | { readonly kind: 'failed'; readonly words: string; readonly text: string }

/** Runs git without the repository's hooks, with the ten minutes a step of the set-up has. */
export async function askGit($: EngineInterface, folder: string, args: readonly string[], stdin?: string): Promise<Asked> {
  try {
    const answer = await git($, folder, args, { timeoutMs: stepLimit, ...(stdin === undefined ? {} : { stdin }) })
    if (answer.kind === 'done' || answer.kind === 'cut') return answer
    const { kind, words } = answer
    return { kind: 'failed', words, text: kind === 'missing' ? words : commitOwnTexts.refused(words) }
  } catch (error) {
    if (!isLate(error)) throw error
    return { kind: 'failed', words: '', text: commitOwnTexts.tooLong }
  }
}

export interface Change {
  /** The two letters of git's status, as `??` for a file git does not track and `!!` for one it ignores. */
  readonly code: string
  readonly path: string
}

type Listed = { readonly kind: 'done'; readonly changes: readonly Change[] } | { readonly kind: 'failed'; readonly text: string }

/** Each file of a new folder by itself, and a renamed one as the two it was and is. */
export const eachFile: readonly string[] = ['-uall', '--no-renames']

/** What `git status` lists by these options, or why there is no whole list. */
export async function listStatus($: EngineInterface, folder: string, options = eachFile): Promise<Listed> {
  // Without `-z` git writes a name with a space or a letter outside ASCII in quotes.
  const listed = await askGit($, folder, ['status', '--porcelain', '-z', ...options])
  if (listed.kind === 'cut') return { kind: 'failed', text: commitOwnTexts.tooMany }
  if (listed.kind === 'failed') return listed
  const entries = listed.printed.split('\0').filter((entry) => entry !== '')
  const changes = entries.map((entry) => ({ code: entry.slice(0, 2), path: entry.slice(3) }))
  // Where git shows a rename as one, the old name stands behind it, as an entry of its own.
  return { kind: 'done', changes: changes.filter((_one, index) => !/[RC]/.test(changes[index - 1]?.code ?? '')) }
}

/** The paths no commit of orchestra's may take, each from the repository's root. */
interface KeptOut {
  /** Those a rule of the person's denies to `Read`, and those for which `ruleFor` rejects: nobody knows that they may. */
  readonly denied: readonly string[]
  /** Each `.key` file that holds a private key, and each untracked file whose name says that it is private. */
  readonly secret: readonly string[]
  /** Those that have to stay out and cannot be named to git, and each `.key` file that cannot be opened now. */
  readonly shut: readonly string[]
}

/**
 * Looks through what `listStatus` gave, and commits nothing. The first commit asks it, and so do the note on a repository
 * without a commit and the list of the person's changes that come along, so that all three name the same files.
 */
export async function keptOut($: EngineInterface, scope: Scope, changes: readonly Change[]): Promise<KeptOut> {
  const mayMean = await makeRuleSieve($, scope.place.workspace)
  const judged = await takeInGroups(changes, async (change) => ({
    path: change.path,
    as: await judge($, scope, change, mayMean),
  }))
  const those = (as: Judged): readonly string[] => judged.filter((one) => one.as === as).map(({ path }) => path)
  return { denied: those('denied'), secret: those('secret'), shut: those('shut') }
}

type Judged = 'free' | 'denied' | 'secret' | 'shut'

async function judge(
  $: EngineInterface,
  scope: Scope,
  { code, path }: Change,
  mayMean: (path: string) => Promise<boolean>,
): Promise<Judged> {
  const whole = `${scope.place.workspace}/${path}`
  const isDenied = (await mayMean(whole)) && (await ruleFor($, 'read', whole).catch(() => 'deny')) === 'deny'
  const isPrivate = code === '??' && isPrivateName(path)
  const isKey = /\.key$/i.test(path)
  // What is no UTF-8 in a name arrives as this sign, and git would leave out no file of the name with it.
  if ((isDenied || isPrivate || isKey) && path.includes('\uFFFD')) return 'shut'
  if (isDenied) return 'denied'
  if (isPrivate) return 'secret'
  if (!isKey) return 'free'
  // A presentation of Keynote ends in `.key` too and can be large, so its beginning alone is read. A key taken out of a
  // `.pfx` file has some lines before its first.
  const start = await reach($, whole, $.fs.read(whole, { length: 4096 }))
  if (start.kind === 'unreadable') return 'shut'
  return start.kind === 'found' && /^-----BEGIN/m.test(start.value) ? 'secret' : 'free'
}

/** What a commit came to. */
type Committed =
  /** `inner` are the folders with a repository of their own, of which the commit holds a link and no file. */
  | { readonly kind: 'committed'; readonly inner: readonly string[] }
  /** Git or orchestra could not read this file, and nothing was committed. */
  | { readonly kind: 'held'; readonly path: string }
  /** It was not made, and `text` says why, in git's own words where it refused. */
  | { readonly kind: 'failed'; readonly text: string }

/** Makes the first commit of a repository, of all but what `keptOut` names. An empty folder gets one too. */
export async function commitOwn($: EngineInterface, scope: Scope, message: string): Promise<Committed> {
  const { workspace } = scope.place
  // What was staged before, by the person or by a call that was cut short, would go in past every path left out.
  const emptied = await askGit($, workspace, ['read-tree', '--empty'])
  if (emptied.kind === 'failed') return emptied
  const listed = await listStatus($, workspace)
  if (listed.kind === 'failed') return listed
  const { denied, secret, shut } = await keptOut($, scope, listed.changes)
  const [closed] = shut
  if (closed !== undefined) return { kind: 'held', path: closed }
  // `literal`, since a file named `a[1].txt` would else keep `a1.txt` out as well.
  const left = [...denied, ...secret]
  const names = [':/', ...left.map((path) => `:(exclude,top,literal)${path}`)]
  const add = ['add', '-A', '--pathspec-from-file=-', '--pathspec-file-nul']
  const added = await askGit($, workspace, add, names.map((name) => `${name}\0`).join(''))
  if (added.kind === 'failed') {
    const path = heldFileIn(added.words)
    return path === null ? added : { kind: 'held', path }
  }
  const made = await askGit($, workspace, ['commit', '--allow-empty', '-m', message])
  if (made.kind === 'failed') return made
  // Git names each file of a new folder by itself, but for one that has a repository of its own.
  const inner = listed.changes.map(({ path }) => path).filter((path) => path.endsWith('/') && !left.includes(path))
  return { kind: 'committed', inner }
}
