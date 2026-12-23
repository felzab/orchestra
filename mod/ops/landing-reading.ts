// What a landing asks of the reading of its work.
import type { EngineInterface } from 'claude-code'
import { begunAt, findHolding } from '../core/covered.ts'
import type { DueFacts, LandingStand } from '../core/due.ts'
import { readFacts } from '../core/order.ts'
import type { Helper, LedgerEntry, PlannedItem } from '../core/records.ts'
import type { LandingCheck, LandingFacts, Scope } from '../core/types.ts'
import { changedPaths } from '../io/changed-count.ts'
import { ask } from '../io/git.ts'
import { givenItems } from '../io/ledger.ts'
import { FileShut, gapOfBranch, isRepair, readStand, type Stand } from '../io/readings.ts'
import { findLiveSession } from '../io/holder.ts'
import { nameFile } from '../io/work.ts'
import { coveredTexts as texts } from '../text/covered.ts'
import { findUnreadItems } from './end-review.ts'
import { letStand } from './fix-rounds.ts'
import { carriedCheck } from './landing-carried.ts'
import { askChecks, tellBroken } from './landing-checks.ts'
import { deniedCheck } from './landing-denied.ts'

/** Refuses work that nobody read as it is now, where the level asks for a reader. */
export function unreadCheck($: EngineInterface): LandingCheck {
  return checkOf($, 'not read', async ({ scope, agent, item, branch }, stand) => {
    if (stand.session.way === 'quick') return null
    if (item === null) return texts.noItem(agent.name)
    const gap = await gapOfBranch($, scope, stand, { item, branch, landCommits: agent.landCommits ?? [] })
    return gap === null ? null : texts.gap(gap, { by: agent.name, isReview: stand.work.kind === 'review' })
  })
}

/** Refuses work while an important finding on it is open that the person did not let stand. */
export function openFindingCheck($: EngineInterface): LandingCheck {
  return checkOf($, 'important finding open', async ({ scope, agent, item }, before) => {
    if (item === null) return null
    const ids = holdingOn(await letStand($, scope, before), item, agent).map(({ id }) => id)
    return ids.length === 0 ? null : texts.open(item.id, ids)
  })
}

/** The important findings that keep what this agent made of the item from landing. */
function holdingOn(stand: Stand, item: PlannedItem, agent: Helper): readonly LedgerEntry[] {
  // The findings of a review are its result.
  if (stand.work.kind === 'review') return []
  const given = givenItems(stand.ledger)
  const begun = begunAt(stand.log, agent, agent.rounds ?? 1)
  const elsewhere = isRepair(item, stand) ? mendedElsewhere(stand, agent, given) : []
  return findHolding({ item: item.id, begun, elsewhere, way: stand.session.way }, { ...stand, given })
}

/**
 * Where the agent's order names the findings of one cause, those of another: each that another order names, also where the
 * reader of that fix called it open, and each the item had when the agent was sent out. One that came since, as from whoever read this fix, is this agent's.
 */
function mendedElsewhere(stand: Stand, agent: Helper, given: ReturnType<typeof givenItems>): readonly string[] {
  const named = new Map(stand.orders.map(({ name, text }) => [name, readFacts(text, name)?.findings ?? []]))
  const own = named.get(agent.name) ?? []
  if (own.length === 0) return []
  const others = [...named].flatMap(([name, ids]) => (name === agent.name ? [] : ids))
  const sent = Date.parse(agent.dispatchedAt ?? '')
  const before = [...given].flatMap(([id, { at }]) => (Date.parse(at) < sent ? [id] : []))
  return [...others, ...before].filter((id) => !own.includes(id))
}

/**
 * What the landing of each accepted work would be refused for, and which changes of the coordinator's own nobody read yet.
 * Behind a file that cannot be read no landing is known to be free, and `status` names the file.
 */
export async function lookAhead(
  $: EngineInterface,
  scope: Scope,
  folder: string,
  accepted: readonly { readonly item: string; readonly name: string }[],
  isOwnAsked: boolean,
): Promise<Pick<DueFacts, 'landings' | 'own'>> {
  try {
    const stand = await letStand($, scope, await readStand($, folder))
    const landings = new Map<string, LandingStand>()
    for (const { item: id, name } of accepted) {
      const item = stand.plan.items?.find((one) => one.id === id)
      const agent = stand.helpers.find((one) => one.name === name)
      if (item === undefined || typeof agent?.branch !== 'string') continue
      const work = { item, branch: agent.branch, landCommits: agent.landCommits ?? [] }
      const gap = await gapOfBranch($, scope, stand, work)
      const holding = holdingOn(stand, item, agent)
      const isFree = gap === null && holding.length === 0
      landings.set(id, { gap, holding, reason: isFree ? await otherReason($, scope, stand, { ...work, agent }) : null })
    }
    const own = isOwnAsked ? await findUnreadItems($, scope, stand, true) : []
    return { landings, own: own.flatMap(({ gap, by }) => (gap === null ? [] : [{ gap, by }])) }
  } catch (error) {
    if (error instanceof FileShut) return { landings: null }
    throw error
  }
}

/** The sentence of the first other check that would refuse the landing, or `null`. */
async function otherReason(
  $: EngineInterface,
  scope: Scope,
  { session }: Stand,
  { agent, item, branch }: Pick<LandingFacts, 'agent' | 'item' | 'branch'>,
): Promise<string | null> {
  const { workspace } = scope.place
  const tip = `refs/heads/${branch}`
  const base = (await ask($, workspace, ['merge-base', `refs/heads/${session.branch ?? ''}`, tip])).trim()
  const paths = await changedPaths($, workspace, base, tip)
  const facts: LandingFacts = { scope, agent, item, branch, commits: [], paths, stepPaths: [] }
  const [refusal] = await askChecks($, [deniedCheck($), carriedCheck($)], facts, [])
  return refusal?.reason ?? null
}

/** Where it cannot be told nothing lands, as beside the person's changes: a check that breaks would be passed over. */
function checkOf(
  $: EngineInterface,
  name: string,
  look: (facts: LandingFacts, stand: Stand) => Promise<string | null>,
): LandingCheck {
  return {
    name,
    isPassable: true,
    ask: async (facts) => {
      try {
        const live = await findLiveSession($, facts.scope)
        if (live === null) throw new Error('no session is open')
        return await look(facts, await readStand($, live.folder))
      } catch (error) {
        if (facts.scope.signal.aborted) throw error
        if (error instanceof FileShut) return texts.unreadable(nameFile(error.file))
        await tellBroken($, facts, name, error)
        return texts.unknown
      }
    },
  }
}
