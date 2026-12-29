// What `begin` finds of the branch a new work begins at.
import type { EngineInterface } from 'claude-code'
import type { Call, Section } from '../core/types.ts'
import { fetchBase, type Fetched } from '../io/base-level.ts'
import { historyOf } from '../io/history.ts'
import { isHomeBranch } from '../io/home-branch.ts'
import { type Ahead, findAhead } from '../io/session-cut.ts'
import { findAllWorks } from '../io/works.ts'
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
  // No branch is cut in a linked worktree, so nothing there rests on the base.
  const isLinked = history.mainCheckout !== null
  const isHome = !isLinked && (await isHomeBranch($, call))
  const level = fetched === null ? null : sayLevel(fetched, isLinked, isHome)
  const own = isLinked || isHome ? null : await findOwn($, call, history.branch)
  if (own === null) return level
  return [startBaseTexts.beginsThere(own), ...(level === null ? [] : [startBaseTexts.instead(own.main, level)])].join('\n\n')
}

/** How the base stands to the remote's, where it matters to a work that begins there. */
function sayLevel(fetched: Fetched, isLinked: boolean, isHome: boolean): string | null {
  if (fetched.kind === 'failed') {
    // `open` would move the base to what an earlier fetch brought, and nobody was asked about that.
    const isLeft = !isLinked && fetched.behind > 0 && fetched.own === 0
    return [notFetched(fetched), ...(isLeft ? [startBaseTexts.leave(fetched.name)] : [])].join('\n\n')
  }
  if (fetched.behind === 0) return null
  if (isLinked) return startBaseTexts.stays(fetched)
  if (fetched.own > 0) return isApart(fetched)
  return isHome ? startBaseTexts.offerOwn(fetched) : startBaseTexts.offer(fetched)
}

/**
 * The branch checked out, where it is the person's and holds commits that the base lacks. That of an unfinished work is not,
 * and of one that `open` made for a work that ended the sweep says that it is not merged.
 */
async function findOwn($: EngineInterface, call: Call, standing: string | null): Promise<Ahead | null> {
  const { roots, workspace } = call.place
  const ahead = await findAhead($, call, standing)
  if (ahead === null) return null
  const { items } = await findAllWorks($, roots)
  const sessions = items.filter((work) => work.workspace === workspace).flatMap((work) => work.sessions)
  return sessions.some(({ branch, end, isBranchOurs }) => branch === standing && (end === null || isBranchOurs === true)) ? null : ahead
}
