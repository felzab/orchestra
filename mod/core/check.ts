// Who checks a work, and when: one conversation builds it, and fresh agents check all of it once it is done.
import type { Changes } from './changed-lines.ts'
import type { Helper, LogLine, Report, Session } from './records.ts'

/** The levels a call and a person name. */
export const levels = ['simple', 'thorough'] as const
export type Level = (typeof levels)[number]

/**
 * The level by its name. A record holds `quick` for a simple work that nobody checks, since only a few words or a single
 * thing of the look change.
 */
export const levelOf = (way: Session['way']): Level => (way === 'thorough' ? way : 'simple')

/** Whether an agent went out for one harm alone and leaves all else to others, so that it does not know all of the work. */
export const hasOneHarm = ({ errand }: Pick<Helper, 'errand'>): boolean => (errand?.harm ?? null) !== null

/** Whether an agent went out to read how the work is made, and leaves its faults to others, so that it checked nothing. */
export const isReader = ({ errand }: Pick<Helper, 'errand'>): boolean => (errand?.asks ?? null) !== null

/** The name of an agent that checks a work: the first one's, and with a number each further one's of the same work. */
export const isCheckName = (name: string): boolean => /^CHECK(?:-(?:[2-9]|[1-9]\d+))?$/.test(name)

/** The first such name that no agent of the work has. */
export function freeCheckName(taken: readonly string[]): string {
  let count = 1
  const name = (): string => (count === 1 ? 'CHECK' : `CHECK-${String(count)}`)
  while (taken.includes(name())) count += 1
  return name()
}

const sentAt = ({ dispatchedAt = '' }: Helper): number => Date.parse(dispatchedAt) || 0

/**
 * The last who went out to check all of the work before this session, whom a later wish goes to, or `null` where nobody did. The
 * number in a name does not say who it is, since a further conversation can begin with `CHECK` again. One that was cut off
 * has no report.
 */
export const knownChecker = (helpers: readonly Helper[], session: Session): string | null =>
  helpers.filter((one) => one.session !== session.name && one.report !== null && !hasOneHarm(one) && !isReader(one)).toSorted((one, other) => sentAt(one) - sentAt(other)).at(-1)?.name ?? null

/** One round of an agent that checked. */
export interface Look {
  readonly name: string
  readonly round: number
  readonly at: string
  /** The commit it looked at, or `null` where the result is in none. */
  readonly commit: string | null
}

export const lookOf = ({ name, round, at, commit }: Report): Look => ({ name, round, at, commit: commit ?? null })

/** One round, with what decides whether it is a look at the last wish. */
export interface AskedLook extends Look {
  /** When the order or the message went out. What came after that they were not asked about. */
  readonly askedAt: string
  /** Whether they were to make one harm happen and to leave all else to somebody else, so that a repair or a wish is no matter of theirs. */
  readonly isOneHarm: boolean
  /** Whether they had looked before, or stand in the place of one who had. */
  readonly isAgain: boolean
}

/** What the records of a work say of the check of one session. */
export interface Checked {
  /** Each round in which somebody checked the work of this session, in the order they were asked for. */
  readonly looks: readonly AskedLook[]
  /** When the last wish came into the open session, or `null` for none. */
  readonly wishAt: string | null
  /** All agents of the work that went out to check it. */
  readonly checkers: readonly Helper[]
  /** All that went out to read how it is made. */
  readonly readers: readonly Helper[]
  /** The answer of whoever read it last in this session, or `null` where nobody has answered. */
  readonly read: Look | null
  /** The same as long as nobody was asked since to check the work, and else `null`. */
  readonly toCorrect: Look | null
  /** Whoever went out last in this session to read it, as long as nobody was asked since to check the work and no answer is there, or `null`. */
  readonly unanswered: Helper | null
  /** Whether somebody went out in this session, and not a message alone, also where that one went to somebody in their place. */
  readonly isByNew: boolean
}

/**
 * The answer of whoever went out by this name to read how the work is made: the first that was filed, in whichever round.
 * What they answer later is on a question and names no points.
 */
export const answerOfReader = (name: string, reports: readonly Report[]): Report | undefined =>
  reports.filter((one) => one.name === name).toSorted((one, other) => one.round - other.round)[0]

/**
 * Whoever checked the work before may have answered a message on a later wish, so each round that a message of this session
 * began counts too.
 */
export function checkedIn(session: Session, agents: readonly Helper[], reports: readonly Report[], log: readonly LogLine[]): Checked {
  const checkers = agents.filter((one) => !isReader(one))
  const readers = agents.filter(isReader)
  const isInPlace = ({ errand }: Helper): boolean => (errand?.succeeds ?? null) !== null
  const ofSession = log.filter((line) => line.session === session.name)
  const looks = reports.flatMap((report): readonly AskedLook[] => {
    const { name, round, at } = report
    const checker = checkers.find((one) => one.name === name)
    const message = ofSession.find((line) => line.kind === 'messaged' && line.agent === name && line.round === round)
    if (checker === undefined || (checker.session !== session.name && message === undefined)) return []
    const askedAt = message?.at ?? checker.dispatchedAt ?? at
    return [{ ...lookOf(report), askedAt, isOneHarm: hasOneHarm(checker), isAgain: round > 1 || isInPlace(checker) }]
  })
  const askedAt = [...checkers.map(sentAt), ...ofSession.flatMap((line) => (line.kind === 'messaged' && checkers.some(({ name }) => name === line.agent) ? [Date.parse(line.at)] : []))]
  const isLast = (at: number): boolean => askedAt.every((one) => one <= at)
  const own = readers.filter((one) => one.session === session.name).toSorted((one, other) => sentAt(one) - sentAt(other))
  const reader = own.at(-1)
  const read = own.flatMap(({ name }) => answerOfReader(name, reports) ?? []).at(-1)
  const toCorrect = read !== undefined && isLast(Date.parse(read.at)) ? lookOf(read) : null
  // Two calls of one message go out within a second, and whoever of them answers first is not the first for that.
  const byName = (one: AskedLook, other: AskedLook): number => one.name.localeCompare(other.name, 'en', { numeric: true })
  return {
    looks: looks.toSorted((one, other) => Date.parse(one.askedAt) - Date.parse(other.askedAt) || byName(one, other) || Date.parse(one.at) - Date.parse(other.at)),
    wishAt: ofSession.findLast((line) => line.kind === 'wentOn' && line.operation === 'open')?.at ?? null,
    checkers,
    readers,
    read: read === undefined ? null : lookOf(read),
    toCorrect,
    unanswered: toCorrect === null && reader !== undefined && isLast(sentAt(reader)) ? reader : null,
    isByNew: checkers.some((one) => one.session === session.name && !isInPlace(one)),
  }
}

// What is still to be checked. Every bound stands here, in changed lines.

/** A later wish of more lines is a work of its own size, and somebody fresh checks it. */
export const linesOfOwnSize = 300

/** Where more lines changed since, whoever checked looks at the repair too. */
const linesToLookAt = 50

/**
 * From so many on what follows a check is a part of its own and no repair, and the minutes of the ended works, which were
 * mostly small, say nothing of a work, whether it is checked part by part or once at its end. In proportion to the two large
 * works that were measured, which the text of `begin` names, one of this size takes 18 to 45 minutes, as long as the longest
 * of the trials that `estimate` goes by.
 */
export const fewestInPart = 2500

/** Above so many that one check looks at, one more agent goes out beside it: section 5 of the start page. */
export const linesOfLargeCheck = 5000

/**
 * Up to so many that one looks for this work's own harm, and above them for what is missing. At about 7,000 lines the first
 * named 12 of 25 known faults and the second 5 and 3, and at 39,000 the second held. Nothing was measured between the two, so
 * the bound is a judgement.
 */
const linesForOwnHarm = 20_000

/** Above so many Claude asks itself whether one conversation can still hold the work. */
export const mostLines = 7000

/** What it is judged by, all of it read once. */
export interface CheckFacts extends Checked {
  readonly session: Session
  /** Whether the session builds a later wish, and neither the first of the work nor its next stage. */
  readonly isLaterWish: boolean
  /** What was built since the last look at all of it, or since the start where there was none, or `null` where no commit holds it. */
  readonly built: Changes | null
}

/** Those who looked at all of it and not for one harm alone. */
export const wholeLooks = (looks: readonly AskedLook[]): readonly AskedLook[] => looks.filter(({ isOneHarm }) => !isOneHarm)

const isBefore = (at: string, wishAt: string | null): boolean => wishAt !== null && Date.parse(at) < Date.parse(wishAt)

/** Whether what is checked is a wish that came to a work somebody had checked, in this session or before it. */
const isWish = ({ looks, wishAt, isLaterWish }: CheckFacts): boolean =>
  isLaterWish || wholeLooks(looks).some(({ askedAt }) => isBefore(askedAt, wishAt))

/**
 * Whether more than a repair was built behind the last look, such as another part, so that somebody fresh checks it. After the
 * first check a repair may be long. Behind a further look a shorter one counts already, but not what the check of such a part
 * brings, or each long repair would send out the next one.
 */
export function isNewPart(facts: CheckFacts): boolean {
  const { looks, checkers, built } = facts
  const whole = wholeLooks(looks)
  const last = whole.at(-1)
  if (last === undefined || built === null) return false
  if (built.size >= fewestInPart) return true
  const isFirst = whole.every(({ commit, isAgain }) => commit === last.commit && !isAgain)
  const isOfPart = (checkers.find(({ name }) => name === last.name)?.errand?.further ?? null) !== null
  return (isWish(facts) || !isFirst) && built.size > linesOfOwnSize && !isOfPart
}

/**
 * The commits between which the last fresh check of all had to look, from the check of all before it or from the start, and
 * how many looked for one harm beside it, or `null` where there was none.
 */
export function lastFresh({ looks, session }: Pick<CheckFacts, 'looks' | 'session'>): { readonly from: string; readonly to: string; readonly harms: number } | null {
  const at = looks.findLastIndex(({ isOneHarm, isAgain }) => !isOneHarm && !isAgain)
  const to = looks[at]?.commit ?? null
  // Several who go out at once look at the same commit and are one check.
  const before = looks.findLastIndex((one, index) => index < at && !one.isOneHarm && one.commit !== to)
  const from = looks[before]?.commit ?? session.beganAt ?? null
  if (to === null || from === null) return null
  return { from, to, harms: looks.slice(before + 1).filter((one) => one.isOneHarm && !one.isAgain && one.commit !== from).length }
}

/** What keeps a session open until somebody has looked. */
export type Due =
  /** Nobody checked it, or not the last wish, which is large. */
  | { readonly kind: 'all' | 'wish' }
  /** Nobody checked the last wish, which was built on the commit `from`, and this one knows the work. */
  | { readonly kind: 'asked'; readonly name: string; readonly from: string }
  /** A large check lacks somebody beside it: with this work's own harm, for what is missing, or both. */
  | { readonly kind: 'besideLarge'; readonly harm: 'own' | 'missing' | 'both' }
  /** Nobody looked for one harm. */
  | { readonly kind: 'harm' }
  /** What was built since the commit `from` is more than a repair. */
  | { readonly kind: 'part'; readonly from: string }
  /** This one has not looked at the repair of what they found at the commit `from`. */
  | { readonly kind: 'repair'; readonly name: string; readonly from: string }

/** What of a session's work is still to be checked, or `null` where nothing is. `fresh` is `lastFresh` with the size of what it had to look at. */
export function dueOf(facts: CheckFacts, fresh: { readonly size: number; readonly harms: number } | null): Due | null {
  const { session, looks, wishAt, checkers, read, isByNew, isLaterWish, built } = facts
  const whole = wholeLooks(looks)
  const last = whole.at(-1)
  const askWho = (name: string | null, from: string | null): Due => {
    if (name === null || from === null || built === null) return { kind: 'all' }
    return built.size > linesOfOwnSize ? { kind: 'wish' } : { kind: 'asked', name, from }
  }
  // Whoever read how it is made may have named nothing worth a change, and a check would have nothing to look at.
  if (last === undefined && read !== null && built?.paths.length === 0) return null
  if (last === undefined) return askWho(isLaterWish ? knownChecker(checkers, session) : null, session.beganAt ?? null)
  if (isBefore(last.askedAt, wishAt) && (built === null || built.paths.length > 0)) return askWho(last.name, last.commit)

  const isHarmful = session.way === 'thorough' && isByNew
  if (fresh !== null && fresh.size > linesOfLargeCheck && fresh.harms < (isHarmful ? 2 : 1)) {
    return { kind: 'besideLarge', harm: isHarmful ? 'both' : fresh.size > linesForOwnHarm ? 'missing' : 'own' }
  }
  if (isHarmful && !looks.some(({ isOneHarm }) => isOneHarm)) return { kind: 'harm' }

  const { commit: from } = last
  if (built === null || from === null) return null
  if (isNewPart(facts)) return { kind: 'part', from }
  // Each check gets one further look at its repairs, and a later wish the one look. Several who go out at once are one
  // check, and the first of them looks.
  const newest = whole.filter(({ commit }) => commit === from)
  if (isWish(facts) || newest.some(({ isAgain }) => isAgain) || (!built.hasUncounted && built.size <= linesToLookAt)) return null
  return { kind: 'repair', name: (newest[0] ?? last).name, from }
}
