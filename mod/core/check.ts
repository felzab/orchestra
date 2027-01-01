// What of a work is still to be checked. Every bound stands here, in changed lines.
import type { Changes } from './changed-lines.ts'
import { type Check, type Look, reportFile, type Work } from './work.ts'

/** A wish of more lines is a work of its own size, and somebody fresh checks it. */
export const linesOfOwnSize = 300

/** Where more lines changed since, whoever checked looks at the correction too. */
const linesToLookAt = 50

/**
 * From so many on what follows a check is a part of its own and no correction. In proportion to two large works that were
 * measured, one of this size takes 18 to 45 minutes to build.
 */
const fewestInPart = 2500

/** Above so many that one check looks at, one more agent goes out beside it: section 5 of the start page. */
export const linesOfLargeCheck = 5000

/**
 * Up to so many that one looks for this work's own harm, and above them for what is missing. At about 7,000 lines the first
 * named 12 of 25 known faults and the second 5 and 3, and at 39,000 the second held. Nothing was measured between the two, so
 * the bound is a judgement.
 */
const linesForOwnHarm = 20_000

/** What a line behind the order of a new agent opens with, by which it is told what that one is sent out for. */
export const errandLines = { made: 'How is it made?', harm: 'Make this happen:' } as const
/** What the line opens with that has it take somebody's place. */
export const placeLine = (agentId: string): string => `This check takes the place of ${agentId}.`
/** The line that has it check commits too which stood there before the work began. */
export const olderLine = (commit: string): string => `Nobody has checked the state before either: read all since commit ${commit}.`
/** The commit in that line, or `null` without one. */
export const olderIn = (prompt: string): string | null => new RegExp(olderLine('([0-9a-f]+)')).exec(prompt)?.[1] ?? null

/** What the last line of every answer opens with, but that of who was sent for one harm alone. */
export const notOpenedLine = 'Not opened:'

/** The page shows that line between quotation marks, and an agent may keep them, make a heading of it or put a remark in it. */
const lineOfFiles = new RegExp(`^[ \\t*_>#"'\`-]*${notOpenedLine.replace(':', '(?: \\([^)]*\\))?:')}[ \\t*_]*(.*?)[\\s*_.]*$`, 'i')

/** The files behind that line, or in the list below it, an empty text where the answer has no such line, or `null` for none. */
function notOpenedIn(answer: string): string | null {
  const lines = answer.split('\n')
  const at = lines.findLastIndex((line) => lineOfFiles.test(line))
  if (at < 0) return ''
  const list = lines.slice(at + 1).map((line) => line.trim().replace(/^[-*] /, '')).filter((line) => line !== '')
  const said = lineOfFiles.exec(lines[at] ?? '')?.[1] || list.join(', ')
  // A `.git` in its copy is Git's own, with nothing of the project's in it. A remark behind "none" that a file was read as its
  // changes leaves it at none, and any other may name one that was not read.
  return /^["'`]*(?:(?:none|nothing)["'`]*(?: \([^)]*\bread as (?:its|their)\b[^)]*\))?|\.git["'`]*(?: \([^)]*\))?)["'`.]*$/i.test(said) ? null : said
}

/**
 * What is left unopened behind an answer to the last look of a check, in the form of `Look.notOpened`. Who was sent for one harm
 * alone owes no such line. A second answer to the same look, `isSecond`, that has none leaves what the first one said, and one to
 * a further message has nothing to say where nothing was left before.
 */
export function leftBehind({ errand, looks }: Check, answer: string, isSecond: boolean): string | null {
  if (errand === 'harm') return null
  const files = notOpenedIn(answer)
  if (files !== '') return files
  if (isSecond) return looks.at(-1)?.notOpened ?? null
  return looks.at(-2)?.notOpened === null ? null : ''
}

/**
 * The shares of a review that nobody has read, each once: whoever was sent for it last has given no answer since the last wish,
 * and nobody who was sent for the same one is `atWork` on it.
 */
export function unreadShares(work: Work, atWork: readonly Check[]): readonly string[] {
  if (work.kind !== 'question') return []
  // One that has answered and was cut off at a further message has still read its share.
  const isRead = ({ looks }: Check): boolean => looks.some((look) => isAtWish(work, look))
  const isOfWish = ({ looks }: Check): boolean => (looks.at(-1)?.askedAt ?? '') >= work.wishAt
  // Whoever was asked last stands last among the checks.
  const lastOf = new Map(work.checks.filter(isOfWish).map((check) => [check.share, check]))
  return [...lastOf.values()].flatMap((check) =>
    isRead(check) || atWork.some(({ share }) => share === check.share) ? [] : [check.share ?? ''],
  )
}

/** What keeps a work open until somebody has looked. */
export type Due =
  /** Nobody has looked at all of it since the last wish, and somebody fresh is to: all that came since the commit `from`. */
  | { readonly kind: 'all'; readonly from: string | null }
  /** Nobody has looked at a small wish, and this one knows the work. */
  | { readonly kind: 'wish'; readonly agentId: string }
  /** Beside the check one more is asked for, or two: for this work's own harm, for what is missing, or for both. */
  | { readonly kind: 'beside'; readonly harm: 'own' | 'missing' | 'both' }
  /** What was built since the look at the commit `from` is more than a correction. */
  | { readonly kind: 'part'; readonly from: string }
  /** This one has not looked at the correction of what the check found. */
  | { readonly kind: 'correction'; readonly agentId: string }

/** An answered look at all of the work. */
interface Seen extends Look {
  readonly agentId: string
  readonly olderFrom: string | null
  /** Whether that agent, or the one whose place it took, had looked before. */
  readonly isAgain: boolean
}

export const isAnswered = ({ answeredAt }: Look): boolean => answeredAt !== null
/** Whether a look says something of the last wish. What was asked for before it does not. */
export const isAtWish = ({ wishAt }: Pick<Work, 'wishAt'>, look: Look): boolean => isAnswered(look) && look.askedAt >= wishAt

/**
 * Whether what a look found may still have to be corrected: one at the last wish, or the one behind which nobody has looked at
 * what is built, since a wish on the way can come before its points are corrected.
 */
export const mayStand = (work: Pick<Work, 'kind' | 'wishAt' | 'from'>, look: Look): boolean =>
  isAtWish(work, look) || (work.kind === 'build' && isAnswered(look) && look.commit !== null && look.commit === work.from)

/** What the answered looks found, by the paths of their reports, of those alone that `isMeant` takes. */
export const reportsOf = (folder: string, checks: readonly Check[], isMeant: (look: Look) => boolean = isAnswered): readonly string[] =>
  checks.flatMap(({ agentId, looks }) =>
    looks.flatMap((look, index) => (isMeant(look) ? [reportFile(folder, agentId, index + 1)] : [])),
  )

/** The agent that went out first in a line of agents of which each took the place of the one before. */
function firstOf(agentId: string, checks: readonly Check[]): Check | undefined {
  const check = checks.find((one) => one.agentId === agentId)
  return check === undefined || check.inPlaceOf === null ? check : firstOf(check.inPlaceOf, checks)
}

/** The answered looks at all of the work, in the order they were asked for. */
export const wholeLooks = ({ checks }: Pick<Work, 'checks'>): readonly Seen[] =>
  checks
    .filter(({ errand }) => errand === 'all')
    .flatMap(({ agentId, olderFrom, inPlaceOf, looks }) =>
      looks.map((look, index) => ({ ...look, agentId, olderFrom, isAgain: index > 0 || inPlaceOf !== null })),
    )
    .filter(isAnswered)
    .toSorted((one, other) => one.askedAt.localeCompare(other.askedAt))

/** Whether somebody has looked at all of what is built. A review before it was of something else. */
export const isSeen = ({ checks }: Pick<Work, 'checks'>): boolean =>
  wholeLooks({ checks: checks.filter(({ share }) => share === null) }).length > 0

/** Those that say something of the last wish. */
export const looksAtWish = (work: Pick<Work, 'checks' | 'wishAt'>): readonly Seen[] =>
  wholeLooks(work).filter((look) => isAtWish(work, look))

/**
 * Whether the files were read since that an agent left unopened, such as who read how the work is made: the first check of all of
 * it, for the same wish, went out behind that one and has left none. A later check, or one in somebody's place, reads only what
 * came since.
 */
export function isReadSince({ checks, wishAt }: Work, { share, olderFrom, looks }: Check): boolean {
  const last = looks.findLast(isAnswered)
  if (share !== null || last === undefined) return false
  const isBehindWish = (looks[0] ?? last).askedAt >= wishAt
  const wholes = wholeLooks({ checks: checks.filter((one) => one.share === null) }).filter(({ askedAt }) => askedAt >= wishAt === isBehindWish)
  const [next] = wholes
  if (next === undefined || next.isAgain || next.askedAt <= last.askedAt) return false
  if (olderFrom !== null && olderFrom !== next.olderFrom) return false
  return wholes.findLast(({ agentId }) => agentId === next.agentId)?.notOpened === null
}

/** The commit since which nobody has looked at all of it, or `null` without Git. */
export const uncheckedFrom = (work: Work): string | null => {
  const last = looksAtWish(work).at(-1)
  return last === undefined ? work.from : last.commit
}

/**
 * The commit since which nobody was sent to read how the work is made, for a work whose last wish nobody has looked at. `start` is
 * the state before all that is to be checked.
 */
export function unreadFrom(work: Work, start: string | null): string | null {
  const before = wholeLooks(work).at(-1)?.askedAt ?? ''
  const readers = work.checks.filter(({ errand }) => errand === 'made').flatMap(({ looks }) => looks)
  const isRead = ({ askedAt, status }: Look): boolean => askedAt > before && status !== 'failed' && status !== 'stopped'
  return readers.findLast(isRead)?.commit ?? start
}

/** What the last fresh check had to look at. */
interface Span {
  /** The commit of the check before it, or the state before. */
  readonly from: string
  readonly to: string
  /** When that check before it was asked for, or an empty text where there was none. */
  readonly after: string
}

export function spanOfCheck(work: Work): Span | null {
  const looks = looksAtWish(work)
  const fresh = looks.findLast(({ isAgain }) => !isAgain)
  const to = fresh?.commit ?? null
  // Several who go out at once look at the same commit and are one check.
  const before = looks.slice(0, looks.findIndex(({ commit }) => commit === to)).at(-1)
  const from = before?.commit ?? fresh?.olderFrom ?? work.from
  return to === null || from === null ? null : { from, to, after: before?.askedAt ?? '' }
}

/**
 * What of a work is still to be checked, or `null` where nothing is. `since` is what changed since `uncheckedFrom`, and `checked`
 * the lines within `spanOfCheck`; each is `null` where no commit tells it.
 */
export function dueOf(work: Work, since: Changes | null, checked: number | null): Due | null {
  const { kind, level, wishAt, from, checks } = work
  if (kind === 'question') return null
  const size = since?.lines ?? 0
  if (level === 'unchecked' && size <= linesOfOwnSize) return null

  const sinceWish = ({ looks }: Check): boolean => looks.some((look) => isAtWish(work, look))
  const looks = looksAtWish(work)
  const last = looks.at(-1)
  if (last === undefined) {
    // Whoever read how it is made may have named nothing worth a change, and a check would have nothing to look at.
    if (since?.files === 0 && checks.some((check) => check.errand === 'made' && sinceWish(check))) return null
    const known = wholeLooks(work).at(-1)
    return known === undefined || work.isStage || since === null || size > linesOfOwnSize
      ? { kind: 'all', from }
      : { kind: 'wish', agentId: known.agentId }
  }

  // Who takes somebody's place, or was asked about a wish by a message, brings nobody else along.
  const isNew = checks.some(
    ({ errand, inPlaceOf, looks: [first] }) =>
      errand !== 'made' && inPlaceOf === null && first !== undefined && first.askedAt >= wishAt,
  )
  const isHarmful = level === 'thorough' && isNew
  const harms = checks.filter((check) => check.errand === 'harm' && check.inPlaceOf === null && sinceWish(check))
  if (checked !== null && checked > linesOfLargeCheck) {
    const span = spanOfCheck(work)
    const beside = harms.filter(
      ({ looks: [first] }) => first !== undefined && first.askedAt > (span?.after ?? '') && first.commit !== span?.from,
    )
    if (beside.length < (isHarmful ? 2 : 1)) {
      return { kind: 'beside', harm: isHarmful ? 'both' : checked > linesForOwnHarm ? 'missing' : 'own' }
    }
  }
  if (isHarmful && harms.length === 0) return { kind: 'beside', harm: 'own' }

  if (since === null || last.commit === null) return null
  if (isNewPart(work, looks, size)) return { kind: 'part', from: last.commit }
  // Each check, a look at a wish among them, gets one further look at its correction, by the first of those who went out at
  // once.
  const isFurther = ({ agentId, askedAt }: Seen): boolean =>
    looks.some((one) => one.askedAt < askedAt && firstOf(one.agentId, checks) === firstOf(agentId, checks))
  const checker = looks.find((look) => look.commit === last.commit && !isFurther(look))
  if (checker === undefined || (!since.hasUncounted && size <= linesToLookAt)) return null
  return { kind: 'correction', agentId: checker.agentId }
}

/**
 * Whether more than a correction was built behind the last look, such as another part, so that somebody fresh checks it. After
 * the first check a correction may be long. Behind a further look a shorter one counts already, but not what the check of such a
 * part brings, or each long correction would send out the next one.
 */
function isNewPart({ checks, wishAt }: Work, looks: readonly Seen[], size: number): boolean {
  if (size >= fewestInPart) return true
  const last = looks.at(-1)
  if (last?.isAgain !== true || size <= linesOfOwnSize) return false
  const first = firstOf(last.agentId, checks)?.looks[0]
  const isOfPart = first !== undefined && first.askedAt >= wishAt && first.commit !== looks[0]?.commit
  return !isOfPart
}
