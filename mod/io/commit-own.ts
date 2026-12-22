// What must stay out of a history, and the commit the program makes of the person's own files without it.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'
import { commitOwnTexts } from '../text/commit-own.ts'
import { ruleFor } from './deny-rules.ts'
import { git } from './git.ts'
import { heldFileIn } from './held-file.ts'
import { reach } from './store.ts'

/** The most Claude Code gives a call, since a commit of a large folder takes minutes. In milliseconds. */
const stepLimit = 600_000
/** Claude Code hands on the first 4 MiB of what a program prints, less a letter that the cut goes through. */
const mostPrinted = 4 * 1024 * 1024 - 3

/** What git printed, or why it did not do it: in its own `words`, and in `text` as a person reads it. */
type Asked =
  | { readonly kind: 'done'; readonly printed: string }
  | { readonly kind: 'failed'; readonly words: string; readonly text: string }

/** Runs git without the repository's hooks, with the ten minutes a step of the set-up has. */
export async function askGit(
  $: EngineInterface,
  folder: string,
  args: readonly string[],
  stdin?: string,
): Promise<Asked> {
  const from = await $.clock.now()
  try {
    const answer = await git($, folder, args, { timeoutMs: stepLimit, ...(stdin === undefined ? {} : { stdin }) })
    if (answer === 'missing') return { kind: 'failed', words: '', text: commitOwnTexts.notStarted }
    if (answer.exitCode === 0) return { kind: 'done', printed: answer.stdout }
    const words = answer.stderr.trim() || answer.stdout.trim()
    return { kind: 'failed', words, text: commitOwnTexts.refused(words) }
  } catch (error) {
    if ((await $.clock.now()) - from < stepLimit) throw error
    return { kind: 'failed', words: '', text: commitOwnTexts.tooLong }
  }
}

/** The paths no commit of orchestra's may take, each from the repository's root. */
interface KeptOut {
  /** Those a rule of the person's denies to `Read`, and those for which `ruleFor` rejects: nobody knows that they may. */
  readonly denied: readonly string[]
  /** Each `.key` file whose first line opens with `-----BEGIN`. */
  readonly secret: readonly string[]
}

interface Looked extends KeptOut {
  /** Each `.key` file that cannot be opened, so that nobody knows what it holds. */
  readonly shut: readonly string[]
  /** Why nothing was looked at, or `null`. */
  readonly fault: string | null
}

/**
 * Looks through what git reports as uncommitted in the folder, and commits nothing. The first commit asks it, and so do the
 * note on a repository without a commit and the list of the person's changes that come along, so that all three name the
 * same files.
 */
export async function keptOut($: EngineInterface, scope: Scope): Promise<KeptOut> {
  const { denied, secret } = await lookThrough($, scope)
  return { denied, secret }
}

async function lookThrough($: EngineInterface, scope: Scope): Promise<Looked> {
  const { workspace } = scope.place
  const listed = await askGit($, workspace, ['status', '--porcelain', '-z', '-uall', '--no-renames'])
  const isCut = listed.kind === 'done' && new TextEncoder().encode(listed.printed).length >= mostPrinted
  if (listed.kind === 'failed' || isCut) {
    const fault = listed.kind === 'failed' ? listed.text : commitOwnTexts.tooMany
    return { denied: [], secret: [], shut: [], fault }
  }
  const paths = listed.printed.split('\0').flatMap((entry) => (entry === '' ? [] : [entry.slice(3)]))
  const judged = await Promise.all(paths.map(async (path) => ({ path, as: await judge($, scope, path) })))
  const those = (as: Judged): readonly string[] => judged.filter((one) => one.as === as).map(({ path }) => path)
  return { denied: those('denied'), secret: those('secret'), shut: those('shut'), fault: null }
}

type Judged = 'free' | 'denied' | 'secret' | 'shut'

async function judge($: EngineInterface, scope: Scope, path: string): Promise<Judged> {
  const whole = `${scope.place.workspace}/${path}`
  const rule = await ruleFor($, scope, 'read', whole).catch(() => 'deny')
  if (rule === 'deny') return 'denied'
  if (!/\.key$/i.test(path)) return 'free'
  // A presentation of Keynote ends in `.key` too and can be large, so its beginning alone is read.
  const start = await reach($, whole, $.fs.read(whole, { length: 32 }))
  if (start.kind === 'unreadable') return 'shut'
  return start.kind === 'found' && start.value.startsWith('-----BEGIN') ? 'secret' : 'free'
}

/** What a commit came to. */
type Committed =
  | { readonly kind: 'committed'; readonly commit: string }
  /** Another program holds this file, and nothing was committed. */
  | { readonly kind: 'held'; readonly path: string }
  /** It was not made, and `text` says why, in git's own words where it refused. */
  | { readonly kind: 'failed'; readonly text: string }

/** Makes the first commit of a repository, of all but what `keptOut` names. An empty folder gets one too. */
export async function commitOwn($: EngineInterface, scope: Scope, message: string): Promise<Committed> {
  const { workspace } = scope.place
  // What was staged before, by the person or by a call that was cut short, would go in past every path left out.
  const emptied = await askGit($, workspace, ['read-tree', '--empty'])
  if (emptied.kind === 'failed') return emptied
  const { denied, secret, shut, fault } = await lookThrough($, scope)
  if (fault !== null) return { kind: 'failed', text: fault }
  const [closed] = shut
  if (closed !== undefined) return { kind: 'held', path: closed }
  // `literal`, since a file named `a[1].txt` would else keep `a1.txt` out as well.
  const names = [':/', ...[...denied, ...secret].map((path) => `:(exclude,top,literal)${path}`)]
  const add = ['add', '-A', '--pathspec-from-file=-', '--pathspec-file-nul']
  const added = await askGit($, workspace, add, names.map((name) => `${name}\0`).join(''))
  if (added.kind === 'failed') {
    const path = heldFileIn(added.words)
    return path === null ? added : { kind: 'held', path }
  }
  const made = await askGit($, workspace, ['commit', '--allow-empty', '-m', message])
  if (made.kind === 'failed') return made
  const tip = await askGit($, workspace, ['rev-parse', 'HEAD'])
  return tip.kind === 'failed' ? tip : { kind: 'committed', commit: tip.printed.trim() }
}
