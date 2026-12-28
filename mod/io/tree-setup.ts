// The set-up of a fresh tree by the project's own command.
import type { EngineInterface } from 'claude-code'
import { sessionCacheFolder, setUpFolder } from '../core/paths.ts'
import type { AgentTree, Scope } from '../core/types.ts'
import { treeSetupTexts, type Ending } from '../text/tree-setup.ts'
import { findStarted } from './agents.ts'
import { findLiveSession } from './at-hand.ts'
import { readSettings } from './config.ts'
import { runProject } from './project-command.ts'
import { writeText } from './store.ts'
import { step } from './work.ts'

/** For the command, in milliseconds. */
const longest = 10 * 60 * 1000

type Ran = Awaited<ReturnType<typeof runProject>>

/**
 * What makes the sentence of each set-up that went wrong, by the agent's id, until the reply to its dispatch has asked for
 * it. No file names a new agent while its tree is set up, so its name comes with the asking.
 */
const notes = new Map<string, (agent: string | null) => string>()

/**
 * Runs the command in the tree, before the agent's first turn. It throws where nothing can tell which session is live, and
 * where what became of the command could not be written down: the agent may start all the same.
 */
export async function setUpTree($: EngineInterface, scope: Scope, tree: AgentTree): Promise<void> {
  const command = (await readSettings($, scope)).inForce['tree.setup'].value
  if (typeof command !== 'string') return
  const folder = await folderOf($, scope, tree.agentId)
  if (folder === null) return
  const ran = await runProject($, scope, command, { folder: tree.path, timeoutMs: longest, mayAsk: false })
  await keepSetUp($, scope, { tree, folder, command }, ran)
}

/** Keeps what the command came to and what it printed in `folder`, for the agent. */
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
    const { kind } = await writeText($, scope, path, treeSetupTexts.file(command, ending, printed))
    if (kind !== 'written' && kind !== 'stopped') throw new Error(kind)
  })
}

/**
 * The sentence for the reply to a dispatch whose agent's tree was not set up as it should be, or `null`. It is given once,
 * in the process that set the tree up.
 */
export async function setUpNote($: EngineInterface, agentId: string): Promise<string | null> {
  const note = notes.get(agentId)
  if (note === undefined) return null
  notes.delete(agentId)
  const started = await findStarted($, agentId)
  return note(started.kind === 'found' ? started.value.name : null)
}

/**
 * The folder of its file, in that of the session the agent belongs to, or `null` where none is live. While the tree of
 * a new agent is made no entry names its session yet, and one that is not orchestra's never gets an entry: both belong to
 * the session that is live. It throws where a file that names that session cannot be read.
 */
async function folderOf($: EngineInterface, scope: Scope, agentId: string): Promise<string | null> {
  const { roots } = scope.place
  const started = await findStarted($, agentId)
  if (started.kind === 'found') {
    return setUpFolder(sessionCacheFolder(roots, started.value.work, started.value.session), agentId)
  }
  const live = await findLiveSession($, scope)
  return live === null ? null : setUpFolder(sessionCacheFolder(roots, live.work, live.session.name), agentId)
}
