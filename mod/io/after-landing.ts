// What goes once an agent's work has landed.
import type { EngineInterface } from 'claude-code'
import type { Landing } from '../core/landing.ts'
import { asHelper } from '../core/records.ts'
import type { Phase } from '../core/types.ts'
import { afterLandingTexts } from '../text/after-landing.ts'
import { recordFile } from './agents.ts'
import { removeTree } from './remove-tree.ts'
import { readJson } from './store.ts'
import { nameFile } from './work.ts'

/**
 * Removes the agent's tree and branch where nothing is left in them, and says what stays and why. The same goes for each
 * agent whose work this one took up, since it came in with this landing. `removeTree` looks whether each may go, and
 * whether its folder is gone then.
 */
export async function clearLanded($: EngineInterface, { scope, folder, agent, tree }: Landing): Promise<Phase> {
  const said: string[] = []
  const own = await removeTree($, scope, tree, 'landed')
  if (own.kind === 'kept') said.push(own.why)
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
      const removed = await removeTree($, scope, { agentId, path, branch, commit: null }, 'landed')
      if (removed.kind === 'kept') said.push(removed.why)
    }
    succeeds = record.value.succeeds ?? null
  }
  return { kind: 'goes', said }
}
