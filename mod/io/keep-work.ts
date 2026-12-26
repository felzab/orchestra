// What an agent left uncommitted, kept on a branch before its tree goes.
import type { EngineInterface } from 'claude-code'
import { logFolder, workFile } from '../core/paths.ts'
import { asLogLine, asWork, isOfKind, type LogLine } from '../core/records.ts'
import type { AgentTree, Phase, Scope } from '../core/types.ts'
import { discardTexts } from '../text/discard.ts'
import { keepWorkTexts } from '../text/keep-work.ts'
import type { GitResult } from './git.ts'
import { type BranchStand, isOnlyMissing, runGit, standOf, tipOf } from './remove-tree.ts'
import { readJson, readLines } from './store.ts'
import { branchOf } from './tree-record.ts'
import { changedBeyondSetUp, readChanges } from './tree-setup.ts'
import { commitToRead } from './unlanded.ts'

/**
 * Each branch that stays, with its last commit, as the log's line `discarded` holds them. The tree's own stays where the
 * session's branch does not hold that commit. A second one stays where the tree stood on no branch or on another one.
 */
export interface Kept {
  readonly branches: readonly { readonly branch: string; readonly tip: string }[]
  /** The tree's own branch, which `removeTree` need not ask for again. */
  readonly stand: BranchStand
}

/** The agent whose tree it is, and the folder of its work. */
interface Owner {
  readonly name: string
  readonly folder: string
}

/**
 * Commits what the agent's tree holds uncommitted beyond what the set-up left, and names the branches that stay. A tree
 * that stands on no branch, or on one of the agent's own making, gets a new one there, since no record knows its commits.
 * In a folder that is gone or holds no `.git` of its own no git runs, since it would answer for the checkout around it, and
 * none in one that does not bear the agent's id, as where the record was changed to name the person's own checkout.
 */
export async function keepWork($: EngineInterface, scope: Scope, tree: AgentTree, owner: Owner): Promise<Phase<Kept>> {
  const isItsOwn = tree.path.endsWith(`/.claude/worktrees/agent-${tree.agentId}`)
  if (isItsOwn && (await $.fs.exists(`${tree.path}/.git`))) {
    const why = await commitRest($, scope, tree, owner)
    if (why !== null) return { kind: 'stops', text: why }
  }
  const kept = await findKept($, scope, tree)
  // As after its landing, or after an earlier call that ended.
  if (kept.stand.tip === null && kept.branches.length === 0 && !(await $.fs.exists(tree.path))) {
    return { kind: 'stops', text: discardTexts.nothing(owner.name) }
  }
  return { kind: 'goes', said: [], ...kept }
}

const apartOf = (tree: AgentTree): string => `${branchOf(tree.agentId)}-detached`

/**
 * The branches made for what stood on none, and the name the next one gets: whoever is woken once the first was kept can
 * leave something again.
 */
async function findApart($: EngineInterface, { place }: Scope, tree: AgentTree): Promise<{ readonly made: Kept['branches']; readonly next: string }> {
  const made: { branch: string; tip: string }[] = []
  for (;;) {
    const branch = made.length === 0 ? apartOf(tree) : `${apartOf(tree)}-${String(made.length + 1)}`
    const tip = await tipOf($, place.workspace, branch)
    if (tip === null) return { made, next: branch }
    made.push({ branch, tip })
  }
}

/** What stays of the agent's work as its branches stand now. */
async function findKept($: EngineInterface, scope: Scope, tree: AgentTree): Promise<Kept> {
  const stand = await standOf($, scope, tree)
  const { made } = await findApart($, scope, tree)
  return { branches: [...(stand.tip !== null && !stand.isLanded ? [{ branch: tree.branch, tip: stand.tip }] : []), ...made], stand }
}

/**
 * What stays of the agent's work where it was given up and nothing came to it since, or `null`: the branches are those of
 * the last line `discarded` on it, each at the commit named there. Without such a line git is not asked.
 */
export async function findGivenUp(
  $: EngineInterface,
  scope: Scope,
  tree: AgentTree,
  { name, lines }: { readonly name: string; readonly lines: readonly LogLine[] },
): Promise<Kept | null> {
  const noted = lines
    .flatMap((line) => (isOfKind(line, 'discarded') && line.agent === name ? [line.branches] : []))
    .at(-1)
  if (noted === undefined) return null
  const kept = await findKept($, scope, tree)
  const isSame =
    kept.branches.length === noted.length &&
    kept.branches.every(({ branch, tip }) => noted.some((one) => one.branch === branch && one.tip === tip))
  return isSame ? kept : null
}

/** Commits the rest to the branch it belongs on, and gives why that failed, or `null`. */
async function commitRest(
  $: EngineInterface,
  scope: Scope,
  tree: AgentTree,
  { name, folder }: Owner,
): Promise<string | null> {
  const { path } = tree
  // The agent may have staged what the set-up left, or a deletion, whose path `add` finds nowhere any more.
  await linesOf($, path, ['reset'])
  const changed = await findChanged($, scope, tree, { name, folder })
  // Git names a repository of its own as one folder and would commit nothing of its files.
  const inside = changed.find((one) => one.endsWith('/'))
  if (inside !== undefined) return keepWorkTexts.holdsRepository(name, path, inside.slice(0, -1))
  const [at = ''] = await linesOf($, path, ['branch', '--show-current'])
  // On one made for it a call that was cut short had begun.
  const isElsewhere = at !== tree.branch && !at.startsWith(apartOf(tree))
  if (isElsewhere && (changed.length > 0 || !(await isHeld($, path, { name, folder })))) {
    const { next } = await findApart($, scope, tree)
    const cut = await runGit($, path, ['switch', '-c', next])
    if (hasFailed(cut)) return keepWorkTexts.notKept(name, path, wordsOf(cut))
  }
  if (changed.length === 0) return null
  const stdin = changed.map((one) => `${one}\0`).join('')
  // By standard input, since a command line of Windows ends at about 32,000 letters.
  const byInput = ['--pathspec-from-file=-', '--pathspec-file-nul']
  const added = await runGit($, path, ['--literal-pathspecs', 'add', '-A', ...byInput], stdin)
  // Without the project's hooks: they guard its history, and this commit never lands. The option is for those set in git's
  // configuration, which run though Claude Code switches the folder of hooks off (git-commit, "--no-verify").
  const commit = ['commit', '--no-verify', '-m', keepWorkTexts.message(name)]
  const answer = hasFailed(added) ? added : await runGit($, path, commit)
  return hasFailed(answer) ? keepWorkTexts.notKept(name, path, wordsOf(answer)) : null
}

/**
 * What the agent changed and did not commit. Where its work was given up before, a file that is only missing went with a
 * removal that was cut short, and a commit of it would delete a file of the project in the agent's name.
 */
async function findChanged(
  $: EngineInterface,
  scope: Scope,
  tree: AgentTree,
  { name, folder }: Owner,
): Promise<readonly string[]> {
  const changed = await changedBeyondSetUp($, scope, tree)
  if (changed.length === 0) return changed
  const { items: lines } = await readLines($, logFolder(folder), asLogLine)
  if ((await findGivenUp($, scope, tree, { name, lines })) === null) return changed
  const missing = (await readChanges($, tree.path)).filter(isOnlyMissing).map(({ path }) => path)
  return changed.filter((path) => !missing.includes(path))
}

/**
 * Whether a branch that orchestra knows, a session's or an agent's, holds the commit the tree stands on. One an agent made
 * for itself does not count: nothing lists it, so the work would stand where nobody looks. The commit its order had it
 * read is not its work, whatever holds it.
 */
async function isHeld($: EngineInterface, tree: string, { name, folder }: Owner): Promise<boolean> {
  const [head] = await linesOf($, tree, ['rev-parse', 'HEAD'])
  if (head === (await commitToRead($, folder, name))) return true
  const work = await readJson($, workFile(folder), asWork)
  const sessions = work.kind === 'found' ? work.value.sessions.map(({ branch }) => branch) : []
  const refs = await linesOf($, tree, ['for-each-ref', '--format=%(refname)', '--contains', 'HEAD', 'refs/heads'])
  return refs
    .map((ref) => ref.slice('refs/heads/'.length))
    .some((branch) => sessions.includes(branch) || branch.startsWith(branchOf('')))
}

const hasFailed = (answer: GitResult | 'missing'): boolean => answer === 'missing' || answer.exitCode !== 0

/** What git printed. */
const wordsOf = (answer: GitResult | 'missing'): string =>
  answer === 'missing' ? answer : `${answer.stdout}\n${answer.stderr}`.trim()

/** The lines git prints. It throws in git's words where git does not answer. */
async function linesOf($: EngineInterface, folder: string, args: readonly string[]): Promise<readonly string[]> {
  const answer = await runGit($, folder, args)
  if (answer === 'missing' || answer.exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${wordsOf(answer)}`)
  return answer.stdout.split('\n').filter((line) => line !== '')
}
