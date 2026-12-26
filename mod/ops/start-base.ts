// What `begin` finds of the branch the next session begins at, and of the work of the session before.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import type { Session } from '../core/records.ts'
import type { Call, Section } from '../core/types.ts'
import { type Fetched, fetchBase, raiseBase } from '../io/base-level.ts'
import { historyOf } from '../io/history.ts'
import { isHomeBranch } from '../io/home-branch.ts'
import { askPull, checkedOut, isInBase, isOf } from '../io/merged-branch.ts'
import { remoteName } from '../io/remote.ts'
import { baseBelow, findBase } from '../io/session-cut.ts'
import { commitOf } from '../io/tree-record.ts'
import type { WorkState } from '../io/work.ts'
import { describeRaised, isApart, notFetched } from '../text/base-level.ts'
import { startBaseTexts, type Unmerged } from '../text/start-base.ts'
import type { View } from './start-parts.ts'

export function baseParts($: EngineInterface, { states, goesOn }: View): readonly Section[] {
  const state = goesOn ? states[0] : undefined
  // A session that goes on has its branch.
  if (state !== undefined && findOpenSession(state.work) !== null) return []
  return [{ name: 'base', lines: (call) => lookAtBase($, call, state) }]
}

/** What was found, and whether it is a check of a planned session that failed. */
interface Found {
  readonly text: string
  readonly isFailed: boolean
}

/** `state` is the work that is gone on with. Without one the next session is new work. */
async function lookAtBase($: EngineInterface, call: Call, state: WorkState | undefined): Promise<readonly string[]> {
  const history = await historyOf($, call.place.workspace)
  if (history.git !== 'yes') return []
  const isPlanned = state !== undefined && state.next !== null
  const isLinked = history.mainCheckout !== null
  const sessions = state?.work.sessions ?? []
  const fetched = await fetchBase($, call, sessions)
  const base = fetched === null ? null : await judgeBase($, call, fetched, { isPlanned, isLinked, sessions })
  const unmerged = isPlanned ? await findUnmerged($, call, sessions, fetched) : null

  const failed = base?.isFailed === true ? [base.text] : []
  const said = [
    ...(base?.isFailed === false ? [base.text] : []),
    ...(failed.length === 0 && unmerged === null ? [] : [startBaseTexts.failed(failed, unmerged)]),
  ]
  return said.length === 0 ? [] : [said.join('\n\n')]
}

/** The typed `start` of a planned session is the yes to the step of the base. In every other case `open` makes it. */
async function judgeBase(
  $: EngineInterface,
  call: Call,
  fetched: Fetched,
  {
    isPlanned,
    isLinked,
    sessions,
  }: { readonly isPlanned: boolean; readonly isLinked: boolean; readonly sessions: readonly Session[] },
): Promise<Found | null> {
  // No branch is cut in a linked worktree, so nothing there rests on the base.
  const isFailed = isPlanned && !isLinked
  if (fetched.kind === 'failed') {
    // `open` would move the base to what an earlier fetch brought, and for new work nobody was asked about that.
    const isLeft = !isPlanned && !isLinked && fetched.behind > 0 && fetched.own === 0
    const text = [notFetched(fetched), ...(isLeft ? [startBaseTexts.leave(fetched.name)] : [])].join('\n\n')
    return { text, isFailed }
  }
  if (fetched.behind === 0) return null
  if (isLinked) return { text: startBaseTexts.stays(fetched), isFailed }
  if (fetched.own > 0) return { text: isApart(fetched), isFailed }
  if (isPlanned && call.isTyped) {
    const raised = await raiseBase($, call, sessions)
    if (raised === null) return null
    // One that is not checked out here is no hindrance: the session's branch is cut from the remote's, which holds it.
    const isStopped = raised.kind === 'apart' || (raised.kind === 'refused' && raised.isOnIt)
    return { text: describeRaised(raised), isFailed: isStopped }
  }
  if (isPlanned) return { text: startBaseTexts.later(fetched), isFailed: false }
  const isOwn = await isHomeBranch($, call)
  return { text: isOwn ? startBaseTexts.offerOwn(fetched) : startBaseTexts.offer(fetched), isFailed: false }
}

/**
 * The last session with a branch, where its work is not merged. One that only read has no branch. A squashed merge leaves
 * none of its commits in the base, so GitHub is asked first. A branch that is gone from here counts as merged unless GitHub
 * says otherwise, since it is deleted only then.
 */
export async function findUnmerged(
  $: EngineInterface,
  call: Call,
  sessions: readonly Session[],
  fetched: Fetched | null,
): Promise<Unmerged | null> {
  const before = sessions.findLast(({ branch }) => branch !== null)
  if (before?.isBranchOurs !== true || before.branch === null) return null
  const { workspace } = call.place
  const { name: session, branch } = before
  const remote = await remoteName($, workspace)
  const pull = remote === null ? null : await askPull($, workspace, branch)
  const tip = await commitOf($, workspace, `refs/heads/${branch}`)
  const standing = await checkedOut($, workspace)
  const base = (await findBase($, call, null, baseBelow(sessions, standing)))?.name ?? before.base
  // A project without any other branch has nothing to merge it into.
  if (base === null) return null
  if (pull === null || pull.state === 'MERGED') {
    if (tip === null || (pull !== null && isOf(pull, tip))) return null
    if (await isInBase($, workspace, tip, base, remote)) return null
  }
  const states = { OPEN: 'open', CLOSED: 'closed', MERGED: 'ahead' } as const
  const state = pull !== null ? states[pull.state] : remote === null ? 'noRemote' : 'unknown'
  return {
    ...{ session, branch, base, remote, state },
    standing: standing ?? branch,
    isBaseBehind: fetched !== null && fetched.behind > 0 && fetched.own === 0,
    isBaseThere: remote !== null && (await commitOf($, workspace, `refs/remotes/${remote}/${base}`)) !== null,
    lacking: pull === null || tip === null || isOf(pull, tip) ? null : pull.head,
  }
}
