// The refusal of an order whose paths another writer is ordered to change.
import type { EngineInterface } from 'claude-code'
import { findJob, typeOf } from '../core/jobs.ts'
import { readFacts } from '../core/order.ts'
import { asHelper } from '../core/records.ts'
import type { BriefRefusal, RefusalFacts } from '../core/types.ts'
import { recordFile } from '../io/agents.ts'
import { isUnlanded } from '../io/claims.ts'
import { readJson } from '../io/store.ts'
import { unlandedWork } from '../io/unlanded.ts'
import { nameFile } from '../io/work.ts'
import { briefClaimTexts } from '../text/brief-claims.ts'
import { once, spelled } from './brief.ts'

/**
 * Refuses a writer's order that names a path another writer's order names too, or a folder above or below it, while that
 * writer waits to start, runs or has not landed. The orders of the same item, and of the agents whose work this one takes
 * up, are not compared.
 */
export function claimRefusal($: EngineInterface): BriefRefusal {
  return { name: 'claims', isPassable: true, ask: (facts) => findTaken($, facts) }
}

async function findTaken(
  $: EngineInterface,
  { item, job, input, folder, scope, orders: readAll }: RefusalFacts,
): Promise<string | null> {
  const found = findJob(job)
  if (found.kind !== 'job' || found.type !== 'writer') return null
  // An order holds an absolute path spelled, and so do the call's own paths by now.
  const own = await Promise.all(item.paths.map((path) => spelled($, path)))
  const { paths: more = [], after = null } = input as { readonly paths?: readonly string[]; readonly after?: string }
  const paths = [...own, ...more]
  if (paths.length === 0) return null

  const orders = await readAll()
  const [shut] = orders.unreadable
  if (shut !== undefined) return nameFile(shut)
  const line = new Set<string>()
  for (let name = after; name !== null && !line.has(name);) {
    line.add(name)
    name = orders.items.find((one) => one.name === name)?.succeeds ?? null
  }
  // The work's folder bears its name.
  const work = folder.slice(folder.lastIndexOf('/') + 1)
  // One look through the whole work answers for every order that meets.
  const left = once(() => unlandedWork($, scope, work))
  for (const { name, text } of orders.items) {
    if (line.has(name)) continue
    // One whose header names no job starts no agent.
    const facts = readFacts(text, name)
    if (facts === null || typeOf(facts.job) !== 'writer' || facts.item === item.id) continue
    const met = paths.flatMap((one) => facts.paths.filter((other) => meet(one, other)).map((other) => ({ one, other })))
    const [first] = met
    if (first === undefined) continue
    const record = await readJson($, recordFile(folder, name), asHelper)
    if (record.kind === 'unreadable') return nameFile(record.file)
    // An order without a record waits to be dispatched.
    if (record.kind === 'missing' || (await isUnlanded($, record.value, left))) {
      return briefClaimTexts.taken(first.one, name, first.other)
    }
  }
  return null
}

/** Whether two paths are one, or one of them is a folder above the other. */
function meet(one: string, other: string): boolean {
  const [names, others] = [namesOf(one), namesOf(other)]
  return names.every((name, index) => index >= others.length || name === others[index])
}

/** The names of a path in their order. The empty one before a leading separator stays, which tells an absolute path. */
function namesOf(path: string): readonly string[] {
  const names: string[] = []
  for (const [index, name] of path.split(/[\\/]/).entries()) {
    if (name === '..') names.pop()
    else if (name !== '.' && (name !== '' || index === 0)) names.push(name)
  }
  return names
}
