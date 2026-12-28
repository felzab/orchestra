// What `begin` finds of the branch a new work begins at.
import type { EngineInterface } from 'claude-code'
import type { Call, Section } from '../core/types.ts'
import { fetchBase } from '../io/base-level.ts'
import { historyOf } from '../io/history.ts'
import { isHomeBranch } from '../io/home-branch.ts'
import { isApart, notFetched } from '../text/base-level.ts'
import { startBaseTexts } from '../text/start-base.ts'
import type { View } from './start-parts.ts'

/** A work that is gone on with has its branch. */
export function baseParts($: EngineInterface, { goesOn }: View): readonly Section[] {
  return goesOn ? [] : [{ name: 'base', lines: async (call) => [(await sayBase($, call)) ?? ''].filter((text) => text !== '') }]
}

async function sayBase($: EngineInterface, call: Call): Promise<string | null> {
  const history = await historyOf($, call.place.workspace)
  if (history.git !== 'yes') return null
  const fetched = await fetchBase($, call, [])
  if (fetched === null) return null
  // No branch is cut in a linked worktree, so nothing there rests on the base.
  const isLinked = history.mainCheckout !== null
  if (fetched.kind === 'failed') {
    // `open` would move the base to what an earlier fetch brought, and nobody was asked about that.
    const isLeft = !isLinked && fetched.behind > 0 && fetched.own === 0
    return [notFetched(fetched), ...(isLeft ? [startBaseTexts.leave(fetched.name)] : [])].join('\n\n')
  }
  if (fetched.behind === 0) return null
  if (isLinked) return startBaseTexts.stays(fetched)
  if (fetched.own > 0) return isApart(fetched)
  return (await isHomeBranch($, call)) ? startBaseTexts.offerOwn(fetched) : startBaseTexts.offer(fetched)
}
