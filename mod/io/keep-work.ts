// What an agent left uncommitted, kept on a branch before its tree goes.
import type { EngineInterface } from 'claude-code'
import { workFile, workFolder } from '../core/paths.ts'
import { asHelper, asWork } from '../core/records.ts'
import type { AgentTree, Phase, Scope } from '../core/types.ts'
import { discardTexts } from '../text/discard.ts'
import { keepWorkTexts } from '../text/keep-work.ts'
import { findStarted, recordFile } from './agents.ts'
import { git, type GitResult } from './git.ts'
import { gitWithHooks } from './hooks.ts'
import { changeJson, readJson } from './store.ts'
import { branchOf } from './tree-record.ts'
import { changedBeyondSetUp, leftBySetUp } from './tree-setup.ts'
import { endUnwritten } from './work.ts'

/**
 * Each branch that stays, with its last commit, as the log's line `discarded` holds them. The tree's own stays where the
 * session's branch does not hold that commit. A second one stays where the tree stood on no branch or on another one.
 */
interface Kept {
  readonly branches: readonly { readonly branch: string; readonly tip: string }[]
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
  const apart = `${branchOf(tree.agentId)}-detached`
  const isItsOwn = tree.path.endsWith(`/.claude/worktrees/agent-${tree.agentId}`)
  if (isItsOwn && (await $.fs.exists(`${tree.path}/.git`))) {
    const why = await commitRest($, scope, tree, owner, apart)
    if (why !== null) return { kind: 'stops', text: why }
  }
  const { workspace } = scope.place
  const [first, second] = [await tipOf($, workspace, tree.branch), await tipOf($, workspace, apart)]
  // As after its landing, or after an earlier call that ended.
  if (first === null && second === null && !(await $.fs.exists(tree.path))) {
    return { kind: 'stops', text: discardTexts.nothing(owner.name) }
  }
  const branches: { branch: string; tip: string }[] = []
  if (first !== null && !(await isInSession($, scope, tree.agentId, first))) {
    branches.push({ branch: tree.branch, tip: first })
  }
  if (second !== null) branches.push({ branch: apart, tip: second })
  return { kind: 'goes', said: [], branches }
}

/** The last commit of a branch, or `null` where there is no such branch. */
async function tipOf($: EngineInterface, folder: string, branch: string): Promise<string | null> {
  const answer = await git($, folder, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`])
  // It ends with 1 where there is none.
  if (answer === 'missing' || answer.exitCode > 1) throw new Error(wordsOf(answer))
  return answer.exitCode === 0 ? answer.stdout.trim() : null
}

/**
 * Whether the branch of the agent's session holds the commit, as `removeTree` asks before it deletes the agent's branch.
 * Where that branch is not known or gone, what the session's checkout stands on counts in its place.
 */
async function isInSession($: EngineInterface, scope: Scope, agentId: string, commit: string): Promise<boolean> {
  const { workspace, roots } = scope.place
  const started = await findStarted($, agentId)
  const work =
    started.kind === 'found'
      ? await readJson($, workFile(workFolder(roots, started.value.work)), asWork)
      : ({ kind: 'missing' } as const)
  const sessions = work.kind === 'found' ? work.value.sessions : []
  const branch = started.kind === 'found' ? sessions.find(({ name }) => name === started.value.session)?.branch : null
  const tip = typeof branch === 'string' ? await tipOf($, workspace, branch) : null
  const answer = await git($, workspace, ['merge-base', '--is-ancestor', commit, tip ?? 'HEAD'])
  return answer !== 'missing' && answer.exitCode === 0
}

/** Commits the rest to the branch it belongs on, and gives why that failed, or `null`. */
async function commitRest(
  $: EngineInterface,
  scope: Scope,
  tree: AgentTree,
  { name, folder }: Owner,
  apart: string,
): Promise<string | null> {
  const { path } = tree
  // The agent may have staged what the set-up left.
  if ((await leftBySetUp($, scope, tree.agentId)).files.length > 0) await linesOf($, path, ['reset'])
  const changed = await changedBeyondSetUp($, scope, tree)
  const [at = ''] = await linesOf($, path, ['branch', '--show-current'])
  // On `apart` a call that was cut short had begun.
  const isElsewhere = at !== tree.branch && at !== apart
  if (isElsewhere && (changed.length > 0 || !(await isHeld($, path, folder)))) {
    const unwritten = endUnwritten(
      await changeJson($, scope, recordFile(folder, name), asHelper, (old) =>
        old === null ? null : { created: [...(old.created ?? []), { kind: 'branch', name: apart }] },
      ),
    )
    if (unwritten !== null) return unwritten.text
    const cut = await git($, path, ['switch', '-c', apart])
    if (hasFailed(cut)) return keepWorkTexts.notKept(name, path, wordsOf(cut))
  }
  if (changed.length === 0) return null
  const stdin = changed.map((one) => `${one}\0`).join('')
  // By standard input, since a command line of Windows ends at about 32,000 letters.
  const byInput = ['--pathspec-from-file=-', '--pathspec-file-nul']
  const added = await git($, path, ['--literal-pathspecs', 'add', '-A', ...byInput], { stdin })
  const answer = hasFailed(added) ? added : await gitWithHooks($, path, ['commit', '-m', keepWorkTexts.message(name)])
  return hasFailed(answer) ? keepWorkTexts.notKept(name, path, wordsOf(answer)) : null
}

/**
 * Whether a branch that orchestra knows, a session's or an agent's, holds the commit the tree stands on. One an agent made
 * for itself does not count: nothing lists it, so the work would stand where nobody looks.
 */
async function isHeld($: EngineInterface, tree: string, folder: string): Promise<boolean> {
  const work = await readJson($, workFile(folder), asWork)
  const sessions = work.kind === 'found' ? work.value.sessions.map(({ branch }) => branch) : []
  const refs = await linesOf($, tree, ['for-each-ref', '--format=%(refname)', '--contains', 'HEAD', 'refs/heads'])
  return refs
    .map((ref) => ref.slice('refs/heads/'.length))
    .some((branch) => sessions.includes(branch) || branch.startsWith(branchOf('')))
}

const hasFailed = (answer: GitResult | 'missing'): boolean => answer === 'missing' || answer.exitCode !== 0

/** What git and a hook of the project's printed. */
const wordsOf = (answer: GitResult | 'missing'): string =>
  answer === 'missing' ? answer : `${answer.stdout}\n${answer.stderr}`.trim()

/** The lines git prints. It throws in git's words where git does not answer. */
async function linesOf($: EngineInterface, folder: string, args: readonly string[]): Promise<readonly string[]> {
  const answer = await git($, folder, args)
  if (answer === 'missing' || answer.exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${wordsOf(answer)}`)
  return answer.stdout.split('\n').filter((line) => line !== '')
}
