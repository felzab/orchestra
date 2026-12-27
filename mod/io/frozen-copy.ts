// What the readers of a stage of the review read, kept as it was when they were ordered: a checkout of one commit or a copy
// of the result's files, the change as one file, and the messages of its commits.
import type { EngineInterface } from 'claude-code'
import { countLines } from '../core/changed-lines.ts'
import { isAbsoluteOn, reviewFolder, sessionCacheFolder, workFile } from '../core/paths.ts'
import { liesIn } from '../core/places.ts'
import { asWork, type SessionStage } from '../core/records.ts'
import type { Call, Scope, Written } from '../core/types.ts'
import { frozenTexts as texts } from '../text/frozen-copy.ts'
import { workTexts } from '../text/work.ts'
import { behindDashes, changedPaths } from './changed-count.ts'
import { ask } from './git.ts'
import { findLiveSession, type Live } from './holder.ts'
import { findStageTree, halfMadeLock, refusalIn, removeTree, runGit } from './remove-tree.ts'
import { changeJson, inTurn, reach, writeText } from './store.ts'
import { endUnwritten, nameFile } from './work.ts'
import { spellOrNull } from './workspace.ts'

/** What was changed between two commits, in these paths alone where some are given. */
interface Span {
  readonly base: string
  readonly commit: string
  readonly paths?: readonly string[]
}

/**
 * The paths a span changes, and how many lines, with those of a new file. A file that was only moved counts none, and
 * `hasUncounted` is whether one changed in which Git counts no lines, such as a workbook.
 */
export async function spanOf(
  $: EngineInterface,
  folder: string,
  { base, commit, paths = [] }: Span,
): Promise<{ readonly paths: readonly string[]; readonly changedLines: number; readonly hasUncounted: boolean }> {
  const counting = ['--literal-pathspecs', 'diff', '--numstat', base, commit, ...behindDashes(paths)]
  const [changed, counts] = await Promise.all([
    changedPaths($, folder, base, commit, paths),
    ask($, folder, counting, 'throws'),
  ])
  return { paths: changed, changedLines: countLines(counts, []), hasUncounted: /^-\t-\t/m.test(counts) }
}

/** What is said of a stage: its kind with its number, as its folder is named. */
export const nameOf = ({ stage, number }: Pick<SessionStage, 'stage' | 'number'>): string => `${stage}-${String(number)}`

/** The folder of a stage of the session. */
export const folderOf = (
  { place }: Scope,
  { work, session }: Pick<Live, 'work' | 'session'>,
  { stage, number }: SessionStage,
): string => reviewFolder(sessionCacheFolder(place.roots, work, session.name), stage, number)

/** Changes what the session's record holds of a stage. `change` is called anew at each try, so it answers from `old` alone. */
export function changeStage(
  $: EngineInterface,
  scope: Scope,
  { folder, session }: Live,
  { stage, number }: SessionStage,
  change: (old: SessionStage) => SessionStage,
): Promise<Written> {
  const isIt = (one: SessionStage): boolean => one.stage === stage && one.number === number
  return changeJson($, scope, workFile(folder), asWork, (old) =>
    old === null
      ? null
      : {
          sessions: old.sessions.map((one) =>
            one.name === session.name
              ? { ...one, stages: (one.stages ?? []).map((other) => (isIt(other) ? change(other) : other)) }
              : one,
          ),
        },
  )
}

type Frozen =
  /** `tree` is `null` for a slice that is read in its writer's own tree. */
  | { readonly folder: string; readonly tree: string | null }
  | { readonly kind: 'stops'; readonly text: string }

/**
 * Makes what the readers of this stage read, which stands in the session's record by then. `results` are the files that
 * hold the result where it is in no commit, each by its whole path or from the project's folder. What stands there already
 * stays as it is, so that a second call, also one behind a kill, adds what is missing and ends with the same folder.
 */
export async function freeze(
  $: EngineInterface,
  call: Call,
  stage: SessionStage,
  { paths = [], results = [] }: { readonly paths?: readonly string[]; readonly results?: readonly string[] },
): Promise<Frozen> {
  const live = await findLiveSession($, call)
  if (live === null) return { kind: 'stops', text: workTexts.stopped }
  const folder = folderOf(call, live, stage)
  const tree = `${folder}/tree`
  const { commit, base } = stage
  const make = async (): Promise<string | null> => {
    if (commit === null) return stage.tree === null ? null : copyResults($, call, tree, results)
    const unmade = stage.tree === 'worktree' ? await placeTree($, call, tree, commit) : null
    if (unmade !== null || base === null) return unmade
    const [change, messages] = [`${folder}/change.diff`, `${folder}/messages.txt`]
    const undone = (await $.fs.exists(change)) ? null : await writeDiff($, call, change, { base, commit, paths })
    if (undone !== null || (await $.fs.exists(messages))) return undone
    return writeByGit($, call, messages, (output) => ['log', '--format=commit %H%n%n%B', output, `${base}..${commit}`])
  }
  const text = await inTurn(folder, make)
  return text === null ? { folder, tree: stage.tree === null ? null : tree } : { kind: 'stops', text }
}

/**
 * Brings the tree of a stage to a later commit, over whatever a reader or a program changed in it, and makes it where the
 * stage has none. It gives why that did not work, or `null`.
 */
export function moveTree($: EngineInterface, scope: Scope, folder: string, commit: string): Promise<string | null> {
  const tree = `${folder}/tree`
  return inTurn(folder, async () => {
    const unmade = await placeTree($, scope, tree, commit)
    if (unmade !== null) return unmade
    const refusal = refusalIn(await runGit($, tree, ['checkout', '--force', '--detach', commit]))
    return refusal === null ? null : texts.notMoved(tree, refusal)
  })
}

/**
 * Has a checkout of the commit stand there, on no branch. One that stands stays, whatever its commit, and one that a kill
 * left half made or half removed is made anew. A folder that git does not list as this tree is touched only where it holds
 * nothing.
 */
async function placeTree($: EngineInterface, scope: Scope, tree: string, commit: string): Promise<string | null> {
  const { workspace } = scope.place
  const entry = await findStageTree($, workspace, tree)
  if (entry !== undefined) {
    if (entry.lock !== halfMadeLock && (await $.fs.exists(`${tree}/.git`))) return null
    const removed = await removeTree($, scope, { path: tree }, 'read')
    if (removed.kind === 'kept') return removed.why
  } else {
    const inside = await reach($, tree, $.fs.list(tree))
    if (inside.kind === 'unreadable') return nameFile(inside.file)
    if (inside.kind === 'found' && inside.value.length > 0) return texts.inTheWay(tree)
  }
  const refusal = refusalIn(await runGit($, workspace, ['worktree', 'add', '--detach', tree, commit]))
  return refusal === null ? null : texts.notMade(tree, refusal)
}

/**
 * Has git write what it prints into a file, whole or not at all, and gives why that did not work, or `null`. Git writes it
 * itself, since a call gives back 4 MiB at most and loses each byte that is not UTF-8. `argsWith` gets the option for it.
 */
async function writeByGit($: EngineInterface, scope: Scope, file: string, argsWith: (output: string) => readonly string[]): Promise<string | null> {
  const unfinished = `${file}.unfinished`
  // Git makes no folder for it.
  const unopened = endUnwritten(await writeText($, scope, unfinished, ''))
  if (unopened !== null) return unopened.text
  const refusal = refusalIn(await runGit($, scope.place.workspace, argsWith(`--output=${unfinished}`)))
  if (refusal !== null) return texts.notWritten(file, refusal)
  await $.fs.rename(unfinished, file)
  return null
}

/** Has git write into a file what a span changes, or what each of these commits does, as `writeByGit` does it. */
export function writeDiff(
  $: EngineInterface,
  scope: Scope,
  file: string,
  change: Span | { readonly commits: readonly string[] },
): Promise<string | null> {
  // A name outside ASCII stands as it is, and no program of the person's shows the change its own way.
  const options = ['--no-ext-diff', '--no-textconv']
  // Of several commits `git show` closes the file behind the first before 2.39, and one walk over all of them does not.
  const asked =
    'commits' in change
      ? ['log', '--no-walk=unsorted', '-p', '--format=commit %H', '--diff-merges=first-parent', ...options]
      : ['diff', ...options]
  const what = 'commits' in change ? change.commits : [change.base, change.commit, ...behindDashes(change.paths ?? [])]
  return writeByGit($, scope, file, (output) => ['-c', 'core.quotePath=false', '--literal-pathspecs', ...asked, output, ...what])
}

/**
 * Copies each file into the folder, one of the project by its path from there and any other by its whole path. One that
 * was copied before stays, so that a later change of the file changes nothing for a reader. Nothing is copied where one of
 * them cannot be, since the readers would take what they find for the whole result.
 */
async function copyResults(
  $: EngineInterface,
  { place: { workspace } }: Scope,
  tree: string,
  results: readonly string[],
): Promise<string | null> {
  if (results.length === 0) return texts.noResult
  const { platform } = await $.session.info()
  const found = await Promise.all(
    results.map(async (named) => {
      const from = await spellOrNull($, isAbsoluteOn(platform, named) ? named : `${workspace}/${named}`)
      const stand = from === null ? null : await reach($, from, $.fs.stat(from))
      return { named, from, isFile: stand?.kind === 'found' && stand.value.kind === 'file' }
    }),
  )
  const lost = found.filter(({ isFile }) => !isFile).map(({ named }) => named)
  if (lost.length > 0) return texts.lostResults(lost)
  for (const { from } of found) {
    if (from === null) continue
    const own = liesIn(from, workspace) ? from.slice(workspace.length + 1) : from.replace(/^\/|:/g, '')
    const to = `${tree}/${own}`
    if (await $.fs.exists(to)) continue
    // A copy that is cut short leaves what it wrote.
    await $.fs.copy(from, `${to}.unfinished`)
    await $.fs.rename(`${to}.unfinished`, to)
  }
  return null
}
