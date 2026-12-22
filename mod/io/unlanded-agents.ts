// Which agents still have their item.
import type { EngineInterface } from 'claude-code'
import { agentsFolder, workFolder } from '../core/paths.ts'
import { asHelper, type Helper } from '../core/records.ts'
import type { Gathered, Scope } from '../core/types.ts'
import { isUnlanded } from './claims.ts'
import { readEntries } from './store.ts'
import { unlandedWork } from './unlanded.ts'

/**
 * The records of the agents of this work that are about to start, run, or left work that is neither landed nor given up,
 * and each record that cannot be read. `readyItems` takes them. It throws where git cannot say what is left, as
 * `unlandedWork` does.
 */
export async function unlandedAgents($: EngineInterface, scope: Scope, work: string): Promise<Gathered<Helper>> {
  const { items, unreadable } = await readEntries($, agentsFolder(workFolder(scope.place.roots, work)), asHelper)
  // One look through the whole work answers for every agent.
  let looked: ReturnType<typeof unlandedWork> | null = null
  const left = (): ReturnType<typeof unlandedWork> => (looked ??= unlandedWork($, scope, work))
  const helpers = items.map(({ value }) => value)
  const stand = await Promise.all(helpers.map((helper) => isUnlanded($, helper, left)))
  return { items: helpers.filter((_helper, index) => stand[index]), unreadable }
}
