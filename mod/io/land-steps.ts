// The project's own steps of a landing, run in the agent's tree, or for the coordinator's own change in the session's
// checkout.
import type { EngineInterface } from 'claude-code'
import { isMatched } from '../core/globs.ts'
import type { Landing } from '../core/landing.ts'
import { gateFolder, sessionCacheFolder } from '../core/paths.ts'
import { asHelper, type Helper } from '../core/records.ts'
import { entryId, timeAt } from '../core/time.ts'
import type { Phase, Scope } from '../core/types.ts'
import { landStepsTexts } from '../text/land-steps.ts'
import { mergeTexts } from '../text/merge.ts'
import { recordFile } from './agents.ts'
import { readSettings, type Settings } from './config.ts'
import { ask, git, type GitResult } from './git.ts'
import { gitWithHooks, isLate } from './hooks.ts'
import { runProject } from './project-command.ts'
import { type Change, changeJson, removeFile } from './store.ts'
import { keepStands, readChanges } from './tree-setup.ts'
import { endUnwritten } from './work.ts'

interface StepsRun {
  readonly steps: readonly { readonly command: string; readonly exitCode: number }[]
  /**
   * Each path that a commit of the steps on this branch changed, from the repository's root. The commits of an earlier
   * call of `land` count, which `landCommits` of the agent's record names beside its merges: there the steps ran and the
   * landing ended behind them, so that this time they may have nothing left to change.
   */
  readonly paths: readonly string[]
}

/** An entry of `land.steps`, as its schema has it. */
interface Step {
  readonly command: string
  readonly paths: readonly string[]
}

/** A path the steps changed. */
interface Changed {
  readonly path: string
  readonly isNew: boolean
}

type Stops = Extract<Phase, { kind: 'stops' }>

/** Paths on git's standard input, since a command line of Windows ends at about 32,000 letters. */
const byInput = ['--pathspec-from-file=-', '--pathspec-file-nul']

/** For Git's look at what large files hold. In milliseconds. */
const longest = 10 * 60 * 1000

/**
 * Runs each step whose patterns match a path of the landing, and commits what the steps changed to the agent's branch. That
 * commit is added to `landCommits` of the agent's record before it answers, as the merge's in the tree is.
 */
export async function runSteps($: EngineInterface, landing: Landing): Promise<Phase<StepsRun>> {
  const { scope, work, agent, tree } = landing
  const read = await readSteps($, scope)
  if (read.kind === 'stops') return { kind: 'stops', text: `${read.text}\n${landStepsTexts.notMerged}` }
  /** The tree's last commit before the first step. */
  let start = ''
  const earlier = await pathsOf($, landing, agent.landCommits ?? [])
  const touched = new Set([...landing.paths, ...earlier])
  const steps: { command: string; exitCode: number }[] = []
  for (const { command, paths } of read.steps) {
    if (!isMatched(paths, [...touched])) continue
    const now = await $.clock.now()
    if (steps.length === 0) {
      start = (await ask($, tree.path, ['rev-parse', 'HEAD'])).trim()
      const unwritten = await note($, landing, () => ({ stepsBegan: timeAt(now) }))
      if (unwritten !== null) return { kind: 'stops', text: unwritten }
    }
    const folder = gateFolder(sessionCacheFolder(scope.place.roots, work, agent.session))
    const output = `${folder}/${agent.name}-${entryId(now)}.txt`
    const run = await runProject($, scope, command, { folder: tree.path, output, timeoutMs: null, mayAsk: true })
    if (run.kind === 'notRun') {
      return putBack($, landing, start, [landStepsTexts.notRun(command, run.why, tree.branch)])
    }
    if (run.exitCode !== 0) {
      return putBack($, landing, start, [
        landStepsTexts.failed(command, run.exitCode),
        ...(read.inForce['tree.setup'].value === null ? [landStepsTexts.notSetUp] : []),
        landStepsTexts.lastLines(run.tail, output),
      ])
    }
    steps.push({ command, exitCode: run.exitCode })
    // A later step may match a file that this one made, or committed by itself.
    for (const { path } of await changesIn($, landing)) touched.add(path)
    for (const path of await pathsOf($, landing, await commitsSince($, landing, start))) touched.add(path)
  }
  if (steps.length === 0) return { kind: 'goes', said: [], steps, paths: earlier }

  const refused = (await commitChanges($, landing)) ?? (await keepSetUpFiles($, landing))
  const made = await commitsSince($, landing, start)
  // One write, since a kill between two would leave the commit unnamed and no mark of it.
  const unwritten = await note($, landing, (old) => ({
    landCommits: [...(old.landCommits ?? []), ...made],
    ...(refused === null ? { stepsBegan: undefined } : {}),
  }))
  const stopped = refused ?? unwritten
  if (stopped !== null) return { kind: 'stops', text: stopped }
  const paths = [...new Set([...earlier, ...(await pathsOf($, landing, made))])]
  return { kind: 'goes', said: paths.length === 0 ? [] : [landStepsTexts.changed(paths)], steps, paths }
}

/** The project's steps, or why it is not known which there are. */
async function readSteps(
  $: EngineInterface,
  scope: Scope,
): Promise<Phase<{ readonly steps: readonly Step[]; readonly inForce: Settings['inForce'] }>> {
  const { inForce, refused, unsure } = await readSettings($, scope)
  // The value in force is then the default, by which the work would land without what the steps make.
  if (unsure.includes('land.steps')) {
    const told = refused.filter(({ key }) => key === 'land.steps' || key === null).map(({ text }) => text)
    return { kind: 'stops', text: landStepsTexts.unsure(told) }
  }
  return { kind: 'goes', said: [], steps: inForce['land.steps'].value as unknown as readonly Step[], inForce }
}

/**
 * Runs each step whose patterns match one of these paths in the session's checkout, where the coordinator's own change
 * stands. No commit is made there: it ends at the first step that changes a file, fails or may not run, and names each
 * file that git reports since and did not before. One with a change that was in no commit yet is left as it is, and named
 * however the call ends where it holds something else since, but ends nothing. Only where all have passed is a file of the
 * change named that is in no commit, since a step cut off can have left it.
 */
export async function runStepsHere(
  $: EngineInterface,
  scope: Scope,
  { work, session, paths }: { readonly work: string; readonly session: string; readonly paths: readonly string[] },
): Promise<Phase<Pick<StepsRun, 'steps'>>> {
  const read = await readSteps($, scope)
  if (read.kind === 'stops') return { kind: 'stops', text: `${read.text}\n${landStepsTexts.noneHere}` }
  const { roots, workspace: folder } = scope.place
  const steps: { command: string; exitCode: number }[] = []
  const overwritten = new Set<string>()
  const told = (): readonly string[] => (overwritten.size === 0 ? [] : [landStepsTexts.overwrittenHere([...overwritten])])
  for (const { command, paths: patterns } of read.steps) {
    if (!isMatched(patterns, paths)) continue
    const unsaved = await readChanges($, folder)
    const before = new Set(unsaved.map(({ path }) => path))
    const held = await contentsOf($, folder, before, unsaved)
    const output = `${gateFolder(sessionCacheFolder(roots, work, session))}/own-${entryId(await $.clock.now())}.txt`
    const run = await runProject($, scope, command, { folder, output, timeoutMs: null, mayAsk: true })
    if (run.kind === 'notRun') return { kind: 'stops', text: [landStepsTexts.notRunHere(command, run.why), ...told()].join('\n\n') }
    const { exitCode, tail } = run
    const since = await readChanges($, folder)
    const changed = since.map(({ path }) => path).filter((path) => !before.has(path))
    const holds = await contentsOf($, folder, before, since)
    for (const path of before) if (held.get(path) !== holds.get(path)) overwritten.add(path)
    if (exitCode !== 0 || changed.length > 0) {
      const said = [
        landStepsTexts.endedHere(command, exitCode),
        landStepsTexts.lastLines(tail, output),
        ...(changed.length === 0 ? [] : [landStepsTexts.changedHere(changed)]),
        ...told(),
        landStepsTexts.isRecorded,
      ]
      return { kind: 'stops', text: said.join('\n\n') }
    }
    steps.push({ command, exitCode })
  }
  const left = steps.length === 0 ? [] : (await readChanges($, folder)).filter(({ path }) => paths.includes(path))
  const said = [...told(), ...(left.length === 0 ? [] : [landStepsTexts.leftHere(left.map(({ path }) => path))])]
  return { kind: 'goes', said, steps }
}

/** Git's name for what each of these files holds, but for those that `changes` gives as deleted. */
async function contentsOf(
  $: EngineInterface,
  folder: string,
  paths: ReadonlySet<string>,
  changes: Awaited<ReturnType<typeof readChanges>>,
): Promise<ReadonlyMap<string, string>> {
  const gone = new Set(changes.filter(({ code }) => code.includes('D')).map(({ path }) => path))
  return new Map(await hash($, folder, [...paths].filter((path) => !gone.has(path))))
}

/** Git ends at the first file it cannot open, as one that another program holds, so a list it did not finish is halved. */
async function hash($: EngineInterface, folder: string, paths: readonly string[]): Promise<readonly (readonly [string, string])[]> {
  if (paths.length === 0) return []
  const stdin = paths.map((path) => `${path}\n`).join('')
  const answer = await git($, folder, ['-c', 'core.longpaths=true', 'hash-object', '--stdin-paths'], { stdin, timeoutMs: longest })
  if (answer !== 'missing' && answer.exitCode === 0 && !answer.isCut) {
    const names = answer.stdout.split('\n')
    return paths.map((path, index) => [path, names[index] ?? ''] as const)
  }
  if (paths.length === 1) return []
  const half = Math.ceil(paths.length / 2)
  return [...(await hash($, folder, paths.slice(0, half))), ...(await hash($, folder, paths.slice(half)))]
}

/** Changes the agent's record, and gives why that was not done, or `null`. */
async function note(
  $: EngineInterface,
  { scope, folder, agent }: Landing,
  change: (old: Helper) => Change<Helper>,
): Promise<string | null> {
  const written = await changeJson($, scope, recordFile(folder, agent.name), asHelper, (old) =>
    old === null ? null : change(old),
  )
  return endUnwritten(written)?.text ?? null
}

/** Lets a file of the set-up that a step changed count as the set-up's at the next call, or gives why it does not. */
async function keepSetUpFiles($: EngineInterface, { scope, tree }: Landing): Promise<string | null> {
  return endUnwritten(await keepStands($, scope, tree))?.text ?? null
}

/** What git and a hook of the project's printed. */
const wordsOf = (answer: GitResult | 'missing'): string =>
  answer === 'missing' ? answer : `${answer.stdout}\n${answer.stderr}`.trim()

const entriesOf = (printed: string): readonly string[] => printed.split('\0').filter((entry) => entry !== '')

/**
 * What git reports in the tree but the new files of the set-up, which are no step's work even where a step changed one. One
 * that the agent has committed since is tracked like any other.
 */
async function changesIn($: EngineInterface, { tree, leftBySetUp }: Landing): Promise<readonly Changed[]> {
  const left = new Set(leftBySetUp.files.map(({ path }) => path))
  return (await readChanges($, tree.path))
    .map(({ code, path }) => ({ path, isNew: code === '??' }))
    .filter(({ path, isNew }) => !(isNew && left.has(path)))
}

/** The commits the tree's branch got behind `start`. */
async function commitsSince($: EngineInterface, { tree }: Landing, start: string): Promise<readonly string[]> {
  return (await ask($, tree.path, ['rev-list', `${start}..HEAD`])).split('\n').filter((commit) => commit !== '')
}

/** Each path that those of the commits changed that lie on the branch, no landing has brought yet and are no merge. */
async function pathsOf(
  $: EngineInterface,
  { tree, sessionTip }: Landing,
  commits: readonly string[],
): Promise<readonly string[]> {
  if (commits.length === 0) return []
  const paths = new Set<string>()
  for (const line of entriesOf(await ask($, tree.path, ['log', '-z', '--format=%H %P', `${sessionTip}..HEAD`]))) {
    const [commit = '', parent = '', second] = line.split(' ')
    if (second !== undefined || !commits.includes(commit)) continue
    const changed = await ask($, tree.path, ['diff', '--name-only', '-z', '--no-renames', parent, commit])
    for (const path of entriesOf(changed)) paths.add(path)
  }
  return [...paths]
}

/**
 * Commits what the steps changed under the message of the agent's last commit, which a check of the project's has let
 * through, and gives why git did not take it, or `null`. Everything is unstaged first, since a step may have staged a file
 * of the set-up.
 */
async function commitChanges($: EngineInterface, landing: Landing): Promise<string | null> {
  const { tree, ownCommits } = landing
  await ask($, tree.path, ['reset'])
  const changes = await changesIn($, landing)
  if (changes.length === 0) return null
  const before = await ask($, tree.path, ['rev-parse', 'HEAD'])
  const stdin = changes.map(({ path }) => `${path}\0`).join('')
  const added = await git($, tree.path, ['--literal-pathspecs', 'add', '-A', ...byInput], { stdin })
  const answer =
    added === 'missing' || added.exitCode !== 0
      ? added
      : await gitWithHooks($, tree.path, ['commit', '-C', ownCommits[0] ?? 'HEAD']).catch((error: unknown) => {
          if (isLate(error)) return 'late' as const
          throw error
        })
  if (answer === 'late') {
    // One that was cut off behind its commit, as in the hook `post-commit`, is made.
    const isMade = (await ask($, tree.path, ['rev-parse', 'HEAD'])) !== before
    return isMade ? null : landStepsTexts.notCommitted(tree.path, mergeTexts.late)
  }
  if (answer !== 'missing' && answer.exitCode === 0) return null
  return landStepsTexts.notCommitted(tree.path, wordsOf(answer))
}

/** Ends the landing for the reasons in `said`, once the tree holds nothing uncommitted of the steps' any more. */
async function putBack($: EngineInterface, landing: Landing, start: string, said: readonly string[]): Promise<Stops> {
  const { tree } = landing
  await ask($, tree.path, ['reset'])
  const changes = await changesIn($, landing)
  const kept = (await restore($, landing, changes)) ?? (await keepSetUpFiles($, landing))
  const made = await commitsSince($, landing, start)
  const unwritten = await note($, landing, (old) => ({
    landCommits: [...(old.landCommits ?? []), ...made],
    ...(kept === null ? { stepsBegan: undefined } : {}),
  }))
  const text = [
    ...said,
    ...(made.length === 0 ? [] : [landStepsTexts.leftBehind(made, tree.branch)]),
    ...(kept === null ? [] : [landStepsTexts.notPutBack(tree.path, kept)]),
    ...(unwritten === null ? [] : [unwritten]),
  ].join('\n\n')
  return { kind: 'stops', text }
}

/** Puts each changed file back and takes each new one away, with the folders that leaves empty. Gives what it could not. */
async function restore(
  $: EngineInterface,
  { scope, tree }: Landing,
  changes: readonly Changed[],
): Promise<string | null> {
  const kept: string[] = []
  const stdin = changes.flatMap(({ path, isNew }) => (isNew ? [] : [`${path}\0`])).join('')
  if (stdin !== '') {
    const back = ['--literal-pathspecs', 'restore', '--source=HEAD', '--staged', '--worktree', ...byInput]
    const answer = await git($, tree.path, back, { stdin })
    if (answer === 'missing' || answer.exitCode !== 0) kept.push(wordsOf(answer))
  }
  const folders = new Set<string>()
  for (const { path } of changes.filter(({ isNew }) => isNew)) {
    const file = `${tree.path}/${path}`
    try {
      const unwritten = endUnwritten(await removeFile($, scope, file))
      if (unwritten !== null) kept.push(unwritten.text)
    } catch (error) {
      // As for a repository of its own, which git names as one entry and which is a folder that holds something.
      kept.push(`${file}: ${String(error)}`)
    }
    const parts = path.split('/').slice(0, -1)
    for (const index of parts.keys()) folders.add(parts.slice(0, index + 1).join('/'))
  }
  // The deepest first. One that holds something else is refused and stays.
  for (const folder of [...folders].sort((one, other) => other.length - one.length)) {
    await $.fs.remove(`${tree.path}/${folder}`).catch(() => undefined)
  }
  return kept.length === 0 ? null : kept.join('\n')
}
