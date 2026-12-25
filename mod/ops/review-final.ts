// Has a work of several sessions read once more at its end, all of it against the whole request, by two agents that built
// none of it, and before them the proofs of the earlier sessions run again.
import type { EngineInterface } from 'claude-code'
import { isAccepted } from '../core/covered.ts'
import { isPlanning } from '../core/names.ts'
import { earlierProofs, readFacts } from '../core/order.ts'
import { reportPage } from '../core/paths.ts'
import { isElsewhere } from '../core/ready.ts'
import type { ReaderPlan } from '../core/readers.ts'
import type { Session, SessionStage, Work } from '../core/records.ts'
import type { Call, Outcome, Passable, Scope } from '../core/types.ts'
import { checklistsOf } from '../io/checklists.ts'
import { readSettings } from '../io/config.ts'
import { nameOf, spanOf } from '../io/frozen-copy.ts'
import { commitAt } from '../io/git.ts'
import { findLiveSession } from '../io/holder.ts'
import type { Stand as Readings } from '../io/readings.ts'
import { endUnreadable, ran, refuse, step } from '../io/work.ts'
import { finalTexts as texts } from '../text/final.ts'
import { orderSteps as steps, readerTexts, reviewAnswers } from '../text/review-orders.ts'
import { isHeldBy } from './end-review.ts'
import { landedHere } from './landing-reading.ts'
import { findUnread, lookAtReaders } from './review-end.ts'
import { blank, orderReaders, type OrderLists, type OwnReaders } from './review-orders.ts'
import { findTarget, readStand, type Stand, type Target } from './review-span.ts'
import { isStanding, landingsIn, undosIn } from './undo-parts.ts'

export async function orderFinal($: EngineInterface, call: Call, lists: OrderLists): Promise<Outcome | Passable> {
  const live = await step(steps.look, () => findLiveSession($, call))
  // What is answered without a session, or in one that plans, is the same at each stage.
  if (live !== null && live.kind !== 'plan') {
    const stand = await step(steps.look, () => readStand($, live))
    if ('kind' in stand) return stand
    const why = await step(steps.look, () => whyNoFinal($, call, stand))
    if (why !== null) return ran([why])
    const count = await step(steps.look, () => countUnrun($, call, stand))
    if (count > 0) return refuse(texts.proofsFirst(count))
  }
  return orderReaders($, call, lists, {
    findTarget: (stand, kept) => findWork($, call, stand, kept),
    chooseReaders: (asked) => chooseReaders($, asked),
  })
}

/** The sessions of a work without the one that only planned it. */
export const builtIn = (work: Work): readonly Session[] =>
  // The kind says it no more once the first of the others began. A plan session that built after all has a branch.
  work.sessions.filter(({ name, branch }) => !isPlanning({ ...work, kind: 'plan' }, name) || branch !== null)

/** Why nobody is to read the whole of the work at this end, or `null`. */
export async function whyNoFinal(
  $: EngineInterface,
  scope: Scope,
  { work, session, plan }: Pick<Readings, 'work' | 'session' | 'plan'>,
): Promise<string | null> {
  const sessions = builtIn(work)
  if (plan.sessions.some(({ name, state }) => state === 'planned' && name !== session.name)) return texts.notLast
  if (sessions.length < 2) return texts.oneSession
  if (!sessions.some(({ way }) => way === 'thorough')) return texts.noneThorough
  if (session.way === 'thorough') return null
  // With `auto` the lower level was orchestra's own choice for this session, which says nothing of the whole.
  const { value } = (await readSettings($, scope, work.name)).inForce.thoroughness
  return value === 'quick' || value === 'normal' ? texts.lowered : null
}

/** Whether a commit holds what was built in this session. A repair behind it is read by whoever found the fault. */
export async function holdsAll($: EngineInterface, scope: Scope, stand: Readings, commit: string | null): Promise<boolean> {
  return (await laterThan($, scope, stand, commit)).length === 0
}

async function laterThan($: EngineInterface, scope: Scope, stand: Readings, commit: string | null): Promise<readonly string[]> {
  const landed = new Set(landedHere(stand).map(({ item }) => item))
  const later: string[] = []
  for (const item of stand.plan.items ?? []) {
    if (landed.has(item.id) && !(await isHeldBy($, scope, stand, item, commit))) later.push(item.id)
  }
  return later
}

/** How many proofs of earlier sessions are commands, or 0 where a report on a run of them all, on this result, is accepted. */
async function countUnrun($: EngineInterface, scope: Scope, stand: Stand): Promise<number> {
  const { work, session, plan, helpers, orders, log } = stand
  const begun = work.sessions.map(({ name }) => name)
  const due = earlierProofs(plan.requirements ?? [], begun, session.name)
  if (due.length === 0) return 0
  for (const { name, item, job, session: own, rounds = 1 } of helpers) {
    const isLastRun = job === 'proof' && own === session.name && plan.items?.some((one) => one.id === item && one.stage === 'final')
    if (isLastRun !== true || !isAccepted(name, rounds, log)) continue
    const order = readFacts(orders.find((one) => one.name === name)?.text ?? '', name)
    if (order === null || !due.every(({ id }) => order.requirements.includes(id))) continue
    if (await holdsAll($, scope, stand, order.base)) return 0
  }
  return due.length
}

// What is read

/** All that the sessions of the work made: from where the first one began, or where nothing landed the files of each result. */
async function findWork($: EngineInterface, call: Call, stand: Stand, kept: SessionStage | null): Promise<Target | string> {
  const { workspace } = call.place
  const { work, session, log, live, helpers } = stand
  const whole = { on: { paths: [] }, items: [], item: null, isOnePart: false }
  const sessions = builtIn(work)
  const undos = undosIn(log)
  const landings = landingsIn(log).filter(({ commit }) => isStanding(undos, commit))
  const base = sessions.find(({ branch, beganAt }) => branch !== null && beganAt !== undefined)?.beganAt
  if (base !== undefined && landings.length > 0) {
    const commit = kept?.commit ?? (await commitAt($, workspace, session.branch === null ? 'HEAD' : `refs/heads/${session.branch}`))
    if (commit === null) throw new Error('git knows no commit at which the work ends')
    const { paths: changed, changedLines } = await spanOf($, workspace, { base, commit })
    const later = kept === null ? [] : await laterThan($, call, stand, commit)
    const own = new Set(landings.flatMap(({ paths }) => paths))
    // A study is in no commit, and what was built rests on it.
    const studies = helpers.filter(
      ({ name, job, rounds = 1, session: of }) => job === 'research' && sessions.some((one) => one.name === of) && isAccepted(name, rounds, log),
    )
    return {
      ...{ ...whole, commit, base, tree: 'worktree', isInCommit: true, changed, changedLines, later, pathsOf: new Map() },
      // Another work may have been merged between two sessions of this one.
      outside: changed.filter((path) => !own.has(path)),
      studies: studies.map(({ name, rounds = 1 }) => reportPage(live.folder, name, rounds)),
      ...{ writersTree: null, only: [], results: [], lost: [], left: [], ahead: [], replaces: [] },
    }
  }

  const found: (Target | string)[] = []
  for (const one of sessions) found.push(await findTarget($, call, { ...stand, session: one, live: { ...live, session: one } }, null))
  const results = found.filter((one) => typeof one !== 'string')
  const [first] = results
  if (first === undefined) return found.find((one) => typeof one === 'string') ?? texts.oneSession
  const all = (field: 'results' | 'lost' | 'left' | 'changed'): readonly string[] => [...new Set(results.flatMap((one) => one[field]))]
  return { ...first, ...whole, results: all('results'), lost: all('lost'), left: all('left'), changed: all('changed') }
}

// Who reads it

const none = { items: [], flows: [], files: [], asks: [], holds: [] }

/** One holds the request and every ruling, and one looks for what nobody asked for. */
function planBoth(asks: readonly string[]): readonly ReaderPlan[] {
  const reader = { job: 'review-intent', perspectives: ['intent'], carries: ['projectRules', 'intent'], ...none } as const
  return [
    { ...reader, checklists: ['conformance'], asks, questions: asks.length === 0 ? [] : ['statements'] },
    { ...reader, checklists: ['essential', 'practice'], questions: ['unmentioned'] },
  ]
}

/** The requirements of a session of which a later one changed a file, since nobody who read the later one held them. */
function findTouched({ work, plan, log }: Stand): readonly string[] {
  const names = work.sessions.map(({ name }) => name)
  const undos = undosIn(log)
  const landings = landingsIn(log).filter(({ commit }) => isStanding(undos, commit))
  const at = ({ session }: (typeof landings)[number]): number => names.indexOf(session)
  const touched = landings.filter((one) =>
    landings.some((later) => at(later) > at(one) && later.paths.some((path) => one.paths.includes(path))),
  )
  const ids = (plan.items ?? []).filter(({ id }) => touched.some(({ item }) => item === id)).flatMap(({ requirements }) => requirements)
  return (plan.requirements ?? []).filter((one) => ids.includes(one.id) && !isElsewhere(one, names)).map(({ id }) => id)
}

/** The two readers, or behind them with `rest` one more for each that left something, for just that. */
async function chooseReaders(
  $: EngineInterface,

  { lists, stand, target, rest }: Parameters<OwnReaders['chooseReaders']>[0],
): ReturnType<OwnReaders['chooseReaders']> {
  const { live, work } = stand
  const both = planBoth(findTouched(stand))
  const { outside, studies } = target
  const shared = [
    ...(outside.length === 0 ? [] : [texts.elsewhere(outside)]),
    ...(studies.length === 0 ? [] : [readerTexts.studies(studies)]),
  ]
  const drafts: { readonly plan: ReaderPlan; readonly notes: readonly string[]; readonly of?: string }[] = []
  if (rest === null) {
    const notes = target.commit === null ? [readerTexts.results(target)] : shared
    drafts.push(...both.map((plan) => ({ plan, notes })))
  } else {
    const { chains } = await lookAtReaders($, live, rest)
    const { items, unreadable } = await findUnread($, live.folder, rest, chains)
    const [shut] = unreadable
    if (shut !== undefined) return endUnreadable(shut)
    for (const [index, plan] of both.entries()) {
      const own = items.filter(({ of }) => chains[index]?.includes(of) === true)
      const [first] = own
      if (first === undefined) continue
      const isNamed = (id: string): boolean => own.some(({ what, left }) => new RegExp(`\\b${id}\\b`).test(`${what} ${left}`))
      const asks = plan.asks.filter(isNamed)
      const questions = asks.length === 0 ? plan.questions.filter((one) => one !== 'statements') : plan.questions
      drafts.push({ plan: { ...plan, asks, questions }, notes: [...shared, readerTexts.left(own)], of: first.of })
    }
    if (drafts.length === 0) return ran([reviewAnswers.nothingLeft(nameOf(rest))])
  }

  const readers: Exclude<Awaited<ReturnType<OwnReaders['chooseReaders']>>, Outcome>[number][] = []
  for (const draft of drafts) {
    const { job, perspectives, checklists } = draft.plan
    const facts = { item: blank, job, work, stage: 'final', paths: target.changed, isFace: false, perspectives } as const
    const found = await checklistsOf(lists.rules, { ...facts, checklists: checklists ?? undefined })
    const [shut] = found.unreadable
    if (shut !== undefined) return endUnreadable(shut)
    const { notes, ...chosen } = draft
    const said = notes.length === 0 ? {} : { notes: notes.join('\n') }
    readers.push({ ...chosen, ...said, paths: target.changed, isFace: false, lists: found.items.map((path) => path.replace(/^.*\/|\.md$/g, '')) })
  }
  return readers
}
