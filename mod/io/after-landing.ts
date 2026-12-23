// What goes once an agent's work has landed.
import type { EngineInterface } from 'claude-code'
import type { Landing } from '../core/landing.ts'
import { asHelper, type Helper } from '../core/records.ts'
import type { AgentTree } from '../core/types.ts'
import { afterLandingTexts } from '../text/after-landing.ts'
import { endTexts } from '../text/end.ts'
import { recordFile } from './agents.ts'
import { removeTree, tipOf } from './remove-tree.ts'
import { readJson } from './store.ts'
import { nameFile } from './work.ts'

/**
 * Removes the agent's tree and branch where nothing is left in them, and says what stays, why, and what to do about it. The
 * same goes for each agent whose work this one took up, since it came in with this landing. `removeTree` looks whether
 * each may go, and whether its folder is gone then. What the person said to keep stays, since the merge was asked of the
 * work and not of the copy, in which Git names no file that it ignores.
 */
export async function clearLanded(
  $: EngineInterface,
  { scope, folder, agent, tree }: Landing,
): Promise<readonly string[]> {
  const said: string[] = []
  const clear = async ({ name, keptAt }: Helper, one: AgentTree): Promise<void> => {
    if (keptAt !== undefined) {
      const path = (await $.fs.exists(one.path)) ? one.path : null
      const isLeft = path !== null || (await tipOf($, scope.place.workspace, one.branch)) !== null
      if (isLeft) said.push(endTexts.kept(name, one.branch, path))
      return
    }
    const removed = await removeTree($, scope, one, 'landed')
    if (removed.kind === 'removed') return
    said.push(removed.why)
    // Of what stays behind a removal that had begun, the reason itself says how it goes.
    if (!removed.isBegun) said.push(afterLandingTexts.giveUp(name))
  }
  await clear(agent, tree)
  let { succeeds = null } = agent
  // Two records name each other only where one was edited by hand.
  const met = new Set([agent.name])
  while (succeeds !== null && !met.has(succeeds)) {
    met.add(succeeds)
    const record = await readJson($, recordFile(folder, succeeds), asHelper)
    if (record.kind === 'unreadable') said.push(afterLandingTexts.unread(succeeds, nameFile(record.file)))
    if (record.kind !== 'found') break
    const { agentId = null, tree: path = null, branch = null } = record.value
    if (agentId !== null && path !== null && branch !== null) {
      await clear(record.value, { agentId, path, branch, commit: null })
    }
    succeeds = record.value.succeeds ?? null
  }
  return said
}
