// The trees orchestra makes itself: where Claude Code can make none, and where a recorded one is gone.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { workFile, workFolder } from '../core/paths.ts'
import { asHelper, asWork, type Helper } from '../core/records.ts'
import type { AgentTree, JsonValue, Scope } from '../core/types.ts'
import { treeFallbackTexts } from '../text/tree-fallback.ts'
import { findStarted, recordFile } from './agents.ts'
import { git } from './git.ts'
import { look } from './holder.ts'
import { mainCheckoutOf } from './own-places.ts'
import { changeJson, readJson } from './store.ts'
import { branchOf, commitOf, noteTree } from './tree-record.ts'
import { setUpNote, setUpTree } from './tree-setup.ts'
import { spellPath } from './workspace.ts'

/** Ten minutes, the most Claude Code gives a call. */
const makingLimit = 10 * 60 * 1000

/** Why git made no tree, in its own words. */
interface NoTree {
  readonly refusal: string
}

/** What an agent whose tree was made anew is still to be told, by its id. */
const notes = new Map<string, string>()

/**
 * Makes a tree for the agent of this id at the session's commit. It comes back noted in the log and set up, so its caller
 * calls neither `noteTree` nor `setUpTree` for it.
 */
export async function makeTree($: EngineInterface, scope: Scope, agentId: string): Promise<AgentTree | NoTree> {
  const planned = await planTree($, scope, agentId)
  await noteTree($, scope, planned.tree)
  const made = await addPlanned($, scope, planned)
  if ('refusal' in made) return made
  const uncopied = await copyIncluded($, scope, made)
  if (uncopied !== null) notes.set(agentId, uncopied)
  await setUpTree($, scope, made)
  return made
}

/** The same tree, neither noted nor set up, for past a fault. One that stands already, as where its set-up broke, is it. */
export async function makePlainTree($: EngineInterface, scope: Scope, agentId: string): Promise<AgentTree | NoTree> {
  const planned = await planTree($, scope, agentId)
  if (await $.fs.exists(`${planned.tree.path}/.git`)) return planned.tree
  return addPlanned($, scope, planned)
}

/**
 * Makes the agent's recorded tree anew at its path and on its branch, or on a new branch of that name where that is gone,
 * as after a landing. It too comes back noted in the log and set up, and the agent's next turn begins with a note on it.
 * Where none is made, the coordinator reads why.
 */
export async function remakeTree($: EngineInterface, scope: Scope, agent: Helper): Promise<AgentTree | NoTree> {
  const made = await remake($, scope, agent)
  if ('refusal' in made) {
    // Claude Code answers such a message in words of its own, and hands the reason of a `deny` to nobody.
    const text = treeFallbackTexts.notContinued(agent.name, made.refusal)
    await $.session.append({ message: { type: 'user', content: [{ type: 'text', text }] } })
  }
  return made
}

async function remake($: EngineInterface, scope: Scope, agent: Helper): Promise<AgentTree | NoTree> {
  const { agentId = null, tree: path = null } = agent
  if (agentId === null || path === null) throw new Error('no tree is recorded')
  const branch = agent.branch ?? branchOf(agentId)
  const found = await ask($, scope.place.workspace, ['for-each-ref', '--format=%(refname)', `refs/heads/${branch}`])
  if ('refusal' in found) return found
  const hasBranch = found.printed.split('\n').includes(`refs/heads/${branch}`)
  const bar = await whatBars($, scope, path, branch)
  if (bar !== null) return bar
  const tree: AgentTree = { agentId, path, branch, commit: null, isOurs: true }
  const note = hasBranch ? treeFallbackTexts.again(branch) : treeFallbackTexts.anew(branch)
  // Before the tree stands, so that it is told of one made past a fault too.
  notes.set(agentId, note)
  const made = hasBranch ? await addAgain($, scope, tree) : await addAnew($, scope, agent, tree)
  if ('refusal' in made) {
    notes.delete(agentId)
    return made
  }
  const uncopied = await copyIncluded($, scope, made)
  notes.set(agentId, wordNote([note, uncopied]))
  await setUpTree($, scope, made)
  // A message has no result that could name a set-up that went wrong, as that of a dispatch does.
  notes.set(agentId, wordNote([note, uncopied, await setUpNote($, agentId)]))
  return made
}

const wordNote = (said: readonly (string | null)[]): string => said.filter((one) => one !== null).join('\n\n')

/** The note for the agent of this id whose turn begins, or `null`. It is given once. */
export function takeNote(agentId: string): string | null {
  const note = notes.get(agentId) ?? null
  notes.delete(agentId)
  return note
}

/** What stands in Git's list, `branch` being `null` for one that stands on a commit alone. */
interface Listed {
  readonly path: string
  readonly head: string
  readonly branch: string | null
}

/**
 * Why no tree may be made at this path on this branch, though its folder is gone. `--force` is for a folder Git still
 * lists. It would also give one branch to two checkouts, and lose the last name of a commit the gone one stood on.
 */
async function whatBars($: EngineInterface, scope: Scope, path: string, branch: string): Promise<NoTree | null> {
  const answer = await ask($, scope.place.workspace, ['worktree', 'list', '--porcelain'])
  if ('refusal' in answer) return answer
  const listed = answer.printed.split('\n\n').map((block): Listed => {
    const valueOf = (key: string): string | null => new RegExp(`^${key} (.*)$`, 'm').exec(block)?.[1] ?? null
    const ref = valueOf('branch')
    return {
      path: valueOf('worktree') ?? '',
      head: valueOf('HEAD') ?? '',
      branch: ref?.replace('refs/heads/', '') ?? null,
    }
  })
  // Git lists where a path leads, and the record may hold it through a link.
  const real = await spellPath($, path)
  const name = path.slice(path.lastIndexOf('/'))
  let own: Listed | null = null
  for (const one of listed) if (one.path.endsWith(name) && (await spellPath($, one.path)) === real) own = one
  const holder = listed.find((one) => one.branch === branch && one !== own)
  if (holder !== undefined) return { refusal: treeFallbackTexts.elsewhere(branch, holder.path) }
  if (own === null || own.branch === branch) return null
  if (own.branch !== null) return { refusal: treeFallbackTexts.otherBranch(own.branch, branch) }
  const holding = await ask($, scope.place.workspace, [
    'for-each-ref',
    '--format=%(refname)',
    '--contains',
    own.head,
    'refs/heads',
  ])
  if ('refusal' in holding) return holding
  return holding.printed === '' ? { refusal: treeFallbackTexts.noBranch(own.head) } : null
}

/** On its own branch, whose log line and record stand from before. */
async function addAgain($: EngineInterface, scope: Scope, tree: AgentTree): Promise<AgentTree | NoTree> {
  const { path, branch } = tree
  // The lock Claude Code left where its process was killed while the agent worked. Without one git only says so.
  await git($, scope.place.workspace, ['worktree', 'unlock', path])
  return add($, scope, tree, ['--force', path, branch], treeFallbackTexts.unfinishedAgain)
}

/** On a new branch, at the commit the session's checkout stands on, which the log and the record then name. */
async function addAnew(
  $: EngineInterface,
  scope: Scope,
  { name }: Helper,
  gone: AgentTree,
): Promise<AgentTree | NoTree> {
  const { agentId, path, branch } = gone
  const head = await ask($, scope.place.workspace, ['rev-parse', '--verify', 'HEAD'])
  if ('refusal' in head) return head
  const commit = head.printed.trim()
  const tree = { ...gone, commit }
  await noteTree($, scope, tree)
  const started = await findStarted($, agentId)
  if (started.kind !== 'found') throw new Error(started.kind)
  const file = recordFile(workFolder(scope.place.roots, started.value.work), name)
  const isTree = (one: JsonValue): boolean =>
    typeof one === 'object' && one !== null && 'kind' in one && one.kind === 'tree' && one.path === path
  const written = await changeJson($, scope, file, asHelper, (old) =>
    old === null
      ? null
      : { created: [...(old.created ?? []).filter((one) => !isTree(one)), { kind: 'tree', path, commit }] },
  )
  if (written.kind !== 'written') throw new Error(written.kind)
  return add($, scope, tree, ['--force', '-b', branch, path, commit], treeFallbackTexts.unfinishedAgain)
}

interface Planned {
  readonly tree: AgentTree
  /** What git is to start it from: the commit, and where the name stands for none that name, which git then refuses. */
  readonly start: string
}

/** The tree of a new agent under the main checkout, at the last commit of the session's branch. */
async function planTree($: EngineInterface, scope: Scope, agentId: string): Promise<Planned> {
  const { workspace, roots } = scope.place
  const root = await mainCheckoutOf($, workspace)
  const standing = await look($, scope)
  const work =
    standing.kind === 'holds' ? await readJson($, workFile(workFolder(roots, standing.held.work)), asWork) : null
  const branch = work?.kind === 'found' ? (findOpenSession(work.value)?.branch ?? null) : null
  // Without a recorded branch, what the session's checkout stands on.
  const start = branch === null ? 'HEAD' : `refs/heads/${branch}`
  const commit = await commitOf($, workspace, start)
  const path = `${root}/.claude/worktrees/agent-${agentId}`
  return { tree: { agentId, path, branch: branchOf(agentId), commit, isOurs: true }, start: commit ?? start }
}

function addPlanned($: EngineInterface, scope: Scope, { tree, start }: Planned): Promise<AgentTree | NoTree> {
  return add($, scope, tree, ['-b', tree.branch, tree.path, start])
}

async function add(
  $: EngineInterface,
  scope: Scope,
  tree: AgentTree,
  args: readonly string[],
  unfinished = treeFallbackTexts.unfinished,
): Promise<AgentTree | NoTree> {
  try {
    // On Windows, unless it is set so, git writes no path of more than 260 signs, and the copy lies deeper than the project.
    const long = ['-c', 'core.longpaths=true']
    const answer = await git($, scope.place.workspace, [...long, 'worktree', 'add', ...args], {
      timeoutMs: makingLimit,
    })
    if (answer === 'missing') return { refusal: treeFallbackTexts.gitMissing }
    return answer.exitCode === 0 ? tree : { refusal: answer.stderr.trim() }
  } catch (error) {
    // It outlasted its time. What it left stands noted, and nothing is deleted here.
    return { refusal: unfinished(tree.path, wordError(error)) }
  }
}

/** What git printed in this folder, or why it did not answer. A failure is never taken for an empty answer. */
async function ask(
  $: EngineInterface,
  folder: string,
  args: readonly string[],
): Promise<{ readonly printed: string } | NoTree> {
  const answer = await git($, folder, args, { timeoutMs: makingLimit })
  if (answer === 'missing') return { refusal: treeFallbackTexts.gitMissing }
  if (answer.exitCode !== 0) return { refusal: answer.stderr.trim() }
  return answer.isCut === true ? { refusal: treeFallbackTexts.cutOff } : { printed: answer.stdout }
}

/**
 * Copies the ignored files that the project's `.worktreeinclude` names from the main checkout into the tree, as
 * Claude Code does for its own trees (https://code.claude.com/docs/en/worktrees), before the set-up needs them. It gives
 * the sentence on what was not copied, or `null`, and never throws.
 */
async function copyIncluded($: EngineInterface, scope: Scope, tree: AgentTree): Promise<string | null> {
  const list = '.worktreeinclude'
  try {
    const main = await mainCheckoutOf($, scope.place.workspace)
    if (!(await $.fs.exists(`${main}/${list}`))) return null
    const named = await ask($, main, ['ls-files', '--others', '--ignored', `--exclude-from=${list}`, '-z'])
    if ('refusal' in named) return treeFallbackTexts.noneCopied(named.refusal)
    // A folder with a repository of its own, as another agent's tree, is listed by its name alone.
    const paths = named.printed.split('\0').filter((path) => path !== '' && !path.endsWith('/'))
    if (paths.length === 0) return null
    // It ends with 1 where it ignores none of them.
    const ignored = await git($, main, ['check-ignore', '-z', '--stdin'], { stdin: `${paths.join('\0')}\0` })
    if (ignored === 'missing' || ignored.exitCode > 1) {
      return treeFallbackTexts.noneCopied(ignored === 'missing' ? treeFallbackTexts.gitMissing : ignored.stderr.trim())
    }
    const failed: string[] = []
    for (const path of ignored.stdout.split('\0').filter((one) => one !== '')) {
      try {
        if (!(await $.fs.exists(`${tree.path}/${path}`))) await copyFile($, `${main}/${path}`, `${tree.path}/${path}`)
      } catch {
        failed.push(path)
      }
    }
    return failed.length === 0 ? null : treeFallbackTexts.notCopied(failed)
  } catch (error) {
    return treeFallbackTexts.noneCopied(wordError(error))
  }
}

/**
 * Copies a file into a folder that may not stand yet. Outside Windows `$.fs.copy` gives each copy the mode 600
 * (docs/platform.md, "Times and rights"), so a script could not be run there. `cp -p` keeps the mode, by POSIX.
 */
async function copyFile($: EngineInterface, from: string, to: string): Promise<void> {
  const { platform } = await $.session.info()
  if (platform === 'windows') return $.fs.copy(from, to)
  const command = 'mkdir -p "$(dirname "$2")" && cp -p "$1" "$2"'
  const { exitCode, stderr } = await $.process.run(['sh', '-c', command, 'sh', from, to], { timeoutMs: makingLimit })
  if (exitCode !== 0) throw new Error(stderr.trim())
}

const wordError = (error: unknown): string => (error instanceof Error ? error.message : String(error))
