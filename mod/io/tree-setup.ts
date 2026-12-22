// The set-up of a fresh tree by the project's own command, and what it left there.
import type { EngineInterface } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { findOpenSession } from '../core/holder.ts'
import { sessionCacheFolder, setUpFolder, workFile, workFolder } from '../core/paths.ts'
import { asLeftBySetUp, asWork, type LeftBySetUp } from '../core/records.ts'
import type { AgentTree, Approval, Scope, Written } from '../core/types.ts'
import { dispatchSteps } from '../text/dispatch.ts'
import { treeSetupTexts, type Ending } from '../text/tree-setup.ts'
import { findStarted } from './agents.ts'
import { readSettings } from './config.ts'
import { git } from './git.ts'
import { look } from './holder.ts'
import { runProject } from './project-command.ts'
import { reach, readJson, writeJson, writeText } from './store.ts'
import { step } from './work.ts'

/** For the command, and for Git's look at the tree of a very large project. In milliseconds. */
const longest = 10 * 60 * 1000

/** What the set-up of a tree came to. */
type SetUp =
  /** The project has no such command, or the conversation holds no live session any more. */
  | { readonly kind: 'none' }
  | { readonly kind: 'notRun'; readonly command: string; readonly why: Exclude<Approval, 'allowed'> }
  /** `exitCode` is `null` where the command outlasted its time. */
  | { readonly kind: 'ran'; readonly command: string; readonly exitCode: number | null }

type Ran = Awaited<ReturnType<typeof runProject>>

/**
 * What makes the sentence of each set-up that went wrong, by the agent's id, until the reply to its dispatch has asked for
 * it. No file names a new agent while its tree is set up, so its name comes with the asking.
 */
const notes = new Map<string, (agent: string | null) => string>()

/**
 * Runs the command in the tree, before the agent's first turn. It throws where nothing can tell which session is live, and
 * where what the command left could not be written down: the agent may start all the same, and each change in its tree then
 * counts as its own.
 */
export async function setUpTree($: EngineInterface, scope: Scope, tree: AgentTree): Promise<SetUp> {
  const command = (await readSettings($, scope)).inForce['tree.setup'].value
  if (typeof command !== 'string') return { kind: 'none' }
  const folder = await folderOf($, scope, tree.agentId)
  if (folder === null) return { kind: 'none' }
  const ran = await runProject($, scope, command, { folder: tree.path, timeoutMs: longest, mayAsk: false })
  await keepSetUp($, scope, { tree, folder, command }, ran)
  return ran.kind === 'notRun'
    ? { kind: 'notRun', command, why: ran.why }
    : { kind: 'ran', command, exitCode: ran.exitCode }
}

/** Keeps what the command came to, in `folder`: what it printed, for the agent, and what it left, for each later look. */
export async function keepSetUp(
  $: EngineInterface,
  scope: Scope,
  { tree, folder, command }: { readonly tree: AgentTree; readonly folder: string; readonly command: string },
  ran: Ran,
): Promise<void> {
  const ending: Ending = ran.kind === 'notRun' ? ran.why : ran.exitCode
  const printed = ran.kind === 'notRun' ? '' : ran.tail.replaceAll('\r\n', '\n')
  const path = `${folder}/set-up.txt`
  if (ending !== 0) notes.set(tree.agentId, (agent) => treeSetupTexts.note(agent, command, ending, path))
  await step(treeSetupTexts.keep, async () => {
    const writes = [await writeText($, scope, path, treeSetupTexts.file(command, ending, printed))]
    // One that did not run left nothing, and the list of a tree that stood here before speaks of another copy.
    const left = ran.kind === 'notRun' ? { files: [] } : await listLeft($, tree)
    writes.push(await writeJson($, scope, listFile(folder), left))
    const failed = writes.find(({ kind }) => kind !== 'written' && kind !== 'stopped')
    if (failed !== undefined) throw new Error(failed.kind)
  })
}

/**
 * What the set-up left in the tree of the agent of this id, from its file, so that a later process knows it too. Where the
 * file is missing or cannot be read it is nothing, so that every change counts as the agent's.
 */
export async function leftBySetUp($: EngineInterface, scope: Scope, agentId: string): Promise<LeftBySetUp> {
  const folder = await folderOf($, scope, agentId).catch(() => null)
  if (folder === null) return { files: [] }
  const found = await readJson($, listFile(folder), asLeftBySetUp)
  return found.kind === 'found' ? found.value : { files: [] }
}

/**
 * Each path that git reports as changed or new in the tree beyond what the set-up left there. In doubt a path is named. It
 * throws where git cannot say, so that nobody takes a tree it could not read for one that holds nothing.
 */
export async function changedBeyondSetUp(
  $: EngineInterface,
  scope: Scope,
  tree: AgentTree,
): Promise<readonly string[]> {
  const left = new Map((await leftBySetUp($, scope, tree.agentId)).files.map((file) => [file.path, file]))
  const changes = await readChanges($, tree.path)
  const stands = await readStands(
    $,
    tree.path,
    changes.filter(({ path }) => left.has(path)),
  )
  const isLeft = (path: string): boolean => {
    const [then, now] = [left.get(path), stands.get(path)]
    return now !== undefined && then?.size === now.size && then.mtimeMs === now.mtimeMs
  }
  return changes.map(({ path }) => path).filter((path) => !isLeft(path))
}

/**
 * Writes down how the files the set-up left stand now, and lists no other. `land` calls it behind the project's steps, before
 * which it found nothing changed beyond the set-up: so a change of such a file is a step's, and is not taken for the agent's
 * at the next look. `null` where there was nothing to write.
 */
export async function keepStands($: EngineInterface, scope: Scope, tree: AgentTree): Promise<Written | null> {
  const { files } = await leftBySetUp($, scope, tree.agentId)
  const folder = files.length === 0 ? null : await folderOf($, scope, tree.agentId)
  if (folder === null) return null
  const stands = await readStands($, tree.path, await readChanges($, tree.path))
  return writeJson($, scope, listFile(folder), {
    files: files.map((file) => ({ ...file, ...stands.get(file.path) })),
  })
}

/**
 * The sentence for the reply to a dispatch whose agent's tree was not set up as it should be, or `null`. It is given once,
 * in the process that set the tree up.
 */
export async function setUpNote($: EngineInterface, _scope: Scope, agentId: string): Promise<string | null> {
  const note = notes.get(agentId)
  if (note === undefined) return null
  notes.delete(agentId)
  const started = await findStarted($, agentId)
  return note(started.kind === 'found' ? started.value.name : null)
}

const listFile = (folder: string): string => `${folder}/set-up.json`

/**
 * The folder of both files, in that of the session the agent belongs to, or `null` where none is live. While the tree of
 * a new agent is made no entry names its session yet, and one that is not orchestra's never gets an entry: both belong to
 * the session that is live. It throws where a file that names that session cannot be read.
 */
async function folderOf($: EngineInterface, scope: Scope, agentId: string): Promise<string | null> {
  const { roots } = scope.place
  const started = await findStarted($, agentId)
  if (started.kind === 'found') {
    return setUpFolder(sessionCacheFolder(roots, started.value.work, started.value.session), agentId)
  }
  const standing = await look($, scope)
  if (standing.kind === 'unknown') throw new StepFailed(dispatchSteps.work, new Error(standing.file.cause))
  if (standing.kind !== 'holds') return null
  const { work } = standing.held
  const read = await readJson($, workFile(workFolder(roots, work)), asWork)
  if (read.kind === 'unreadable') throw new StepFailed(dispatchSteps.work, new Error(read.file.cause))
  const session = read.kind === 'found' ? findOpenSession(read.value) : null
  return session === null ? null : setUpFolder(sessionCacheFolder(roots, work, session.name), agentId)
}

/** A path that Git reports, relative to the tree, with the two letters of its status. */
interface Changed {
  readonly path: string
  readonly code: string
}

export async function readChanges($: EngineInterface, tree: string): Promise<readonly Changed[]> {
  // Without a `.git` of its own git would answer for the checkout around the tree.
  if (!(await $.fs.exists(`${tree}/.git`))) throw new Error(treeSetupTexts.noCheckout(tree))
  // On Windows Git passes over a folder whose path is too long, with a warning and exit code 0, unless it is set so.
  const status = ['-c', 'core.longpaths=true', 'status', '--porcelain', '-z', '-uall', '--no-renames']
  const answer = await git($, tree, status, { timeoutMs: longest })
  if (answer === 'missing') throw new Error(treeSetupTexts.gitMissing)
  if (answer.exitCode !== 0) throw new Error(answer.stderr.trim())
  const entries = answer.stdout.split('\0')
  // Claude Code keeps the first 4 MiB of an output, and only a whole one ends with the sign behind its last path.
  if (entries.pop() !== '') throw new Error(treeSetupTexts.cutOff)
  return entries.map((entry) => ({ code: entry.slice(0, 2), path: entry.slice(3) }))
}

interface Stand {
  readonly size: number
  readonly mtimeMs: number
}

/**
 * How each of these files stands, by the listing of its folder, which gives 0 and 0 for a link, whatever becomes of what
 * the link leads to. One that git says is deleted has 0 and 0 too. Any other that the listing does not tell is left out,
 * and so is a folder, as git names a repository within the tree: its own time says nothing of a change inside.
 */
export async function readStands(
  $: EngineInterface,
  tree: string,
  changes: readonly Changed[],
): Promise<ReadonlyMap<string, Stand>> {
  const above = (path: string): string => path.slice(0, path.lastIndexOf('/') + 1)
  const list = async (folder: string) => {
    const at = `${tree}/${folder}`.replace(/\/$/, '')
    const listed = await reach($, at, $.fs.list(at))
    return (listed.kind === 'found' ? listed.value : []).map((entry) => [`${folder}${entry.name}`, entry] as const)
  }
  const entries = new Map((await Promise.all([...new Set(changes.map(({ path }) => above(path)))].map(list))).flat())
  return new Map(
    changes.flatMap(({ path, code }) => {
      const entry = entries.get(path)
      if (entry === undefined) return code.includes('D') ? [[path, { size: 0, mtimeMs: 0 }] as const] : []
      return entry.kind === 'dir' ? [] : [[path, { size: entry.size, mtimeMs: entry.mtimeMs }] as const]
    }),
  )
}

async function listLeft($: EngineInterface, { path: tree }: AgentTree): Promise<LeftBySetUp> {
  const changes = await readChanges($, tree)
  const stands = await readStands($, tree, changes)
  return {
    files: changes.flatMap(({ path, code }) => {
      const stand = stands.get(path)
      // A file it staged is new too: the last commit does not hold it.
      return stand === undefined ? [] : [{ path, isNew: /[?A]/.test(code), ...stand }]
    }),
  }
}
