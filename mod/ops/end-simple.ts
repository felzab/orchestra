// The end of a work without a plan: what keeps it open, and the facts of what nobody checked. Git and the records of
// whoever checked give both, so that no word of the conversation's own decides.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { agentsFolder, logFolder, planFile, reportPage, reportsFolder, workFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asPlan, asReport, type Session, type Work } from '../core/records.ts'
import { isChecker, isSimple, knownChecker, linesOfOwnSize, linesToLookAt, type Look, lookOf } from '../core/simple.ts'
import type { EndFacts, EndPart, Place } from '../core/types.ts'
import { nextCheckName, runs } from '../io/agents.ts'
import { listStatus } from '../io/commit-own.ts'
import { spanOf } from '../io/frozen-copy.ts'
import { ask, commitAt } from '../io/git.ts'
import { readEntries, readJson, readLines } from '../io/store.ts'
import { nameFile } from '../io/work.ts'
import { gateTexts } from '../text/gate.ts'
import { handbackSteps } from '../text/handback.ts'
import { simpleSteps, simpleTexts as texts, wishTexts } from '../text/simple.ts'
import { callOfCheck, findTold, harmOf, tipOfSession, withoutHarm } from './check-order.ts'
import { whysOfGate } from './end-review.ts'
import { gateStand } from './gate-stand.ts'
import { sayWeekAtEnd } from './estimate-simple.ts'
import { findUpdates, sayPages } from './handback.ts'

export const isSimpleEnd = ({ work, plan }: EndFacts): boolean => isSimple(work, plan)

export function simpleParts($: EngineInterface): readonly EndPart[] {
  return [
    { kind: 'bar', name: simpleSteps.askCheck, ask: (facts) => askCheck($, facts) },
    { kind: 'section', name: handbackSteps.outcome, text: (facts) => sayUnchecked($, facts) },
    { kind: 'section', name: handbackSteps.yours, text: async (facts) => (await sayPages($, facts)).join('\n') || null },
    { kind: 'section', name: handbackSteps.updates, text: (facts) => sayUpdates($, facts) },
  ]
}

/** One round, with what decides whether it is a look at the last wish. */
interface Asked extends Look {
  /** When the order or the message went out. What came after that they were not asked about. */
  readonly askedAt: string
  /** Whether they were to make one harm happen and to leave all else to somebody else, so that a repair or a wish is no matter of theirs. */
  readonly isOneHarm: boolean
}

/**
 * Each round in which somebody checked the work of this session, in the order they were asked for, and all agents of the
 * work. Whoever checked it before may have answered a message on a later wish, so each round that a message of this
 * session began counts too. `wishAt` is when the last wish came into the open session, or `null` for none.
 */
async function readLooks($: EngineInterface, { folder, session }: Pick<EndFacts, 'folder' | 'session'>) {
  const [helpers, reports, log] = await Promise.all([
    readEntries($, agentsFolder(folder), asHelper),
    readEntries($, reportsFolder(folder), asReport),
    readLines($, logFolder(folder), asLogLine),
  ])
  const all = helpers.items.map(({ value }) => value)
  const checkers = all.filter(isChecker)
  const own = checkers.filter((one) => one.session === session.name).map(({ name }) => name)
  const names = checkers.map(({ name }) => name)
  const ofSession = log.items.filter((line) => line.session === session.name)
  const looks = await Promise.all(
    reports.items.flatMap(({ value }): readonly Promise<Asked>[] => {
      const { name, round, at } = value
      const message = ofSession.find((line) => line.kind === 'messaged' && line.agent === name && line.round === round)
      if (!('unstructured' in value) || !(own.includes(name) || (names.includes(name) && message !== undefined))) return []
      const askedAt = message?.at ?? checkers.find((one) => one.name === name)?.dispatchedAt ?? at
      return [harmOf($, folder, name).then((harm) => ({ ...lookOf(value), askedAt, isOneHarm: harm !== null }))]
    }),
  )
  return {
    looks: looks.sort((one, other) => Date.parse(one.askedAt) - Date.parse(other.askedAt) || Date.parse(one.at) - Date.parse(other.at)),
    wishAt: ofSession.findLast((line) => line.kind === 'wentOn' && line.operation === 'open')?.at ?? null,
    checkers,
    lines: log.items,
    /** Whether somebody went out in this session, and not a message alone. */
    isByNew: own.length > 0,
    all,
    unreadable: [...helpers.unreadable, ...reports.unreadable, ...log.unreadable],
  }
}

/** Whose session it is about, and where. */
interface Where {
  readonly call: { readonly place: Place }
  readonly session: Session
}

/** What changed in the session's work since this commit, or `null` where the result is in no commit. */
async function changesSince($: EngineInterface, { call, session }: Where, commit: string | null) {
  const { workspace } = call.place
  if (commit === null) return null
  const tip = await tipOfSession($, workspace, session)
  return tip === null ? null : { tip, ...(await spanOf($, workspace, { base: commit, commit: tip })) }
}

export async function askCheck($: EngineInterface, facts: EndFacts): Promise<string | null> {
  const { call, folder, work, session } = facts
  if (session.end !== null) return null
  const why = session.way === 'quick' ? null : await whyUnchecked($, facts)
  // A repair makes a commit of its own, so the project's own check is asked for once all else is done.
  return why ?? ((await whysOfGate($, call, { folder, work, session })).join('\n\n') || null)
}

async function whyUnchecked($: EngineInterface, facts: EndFacts): Promise<string | null> {
  const { call, folder, work, session } = facts
  const { looks, wishAt, all, isByNew, unreadable } = await readLooks($, facts)
  const [shut] = unreadable
  if (shut !== undefined) return nameFile(shut)
  const whole = looks.filter(({ isOneHarm }) => !isOneHarm)
  const last = whole.at(-1)
  const names = all.map(({ name }) => name)
  /** The message on a wish built on `base` for whoever knows the work, or the call of somebody fresh. */
  const askLook = async (known: string | null, base: string | null): Promise<string> => {
    const next = await callOfCheck($, call, { folder, session }, await nextCheckName($, folder, names))
    const built = known === null ? null : await changesSince($, facts, base)
    if (known === null || base === null || built === null) return texts.unchecked(next)
    if (built.changedLines > linesOfOwnSize) return texts.unchecked(next, true)
    return texts.wishUnchecked(known, wishTexts.message(null, base, built.tip), next)
  }
  if (last === undefined) return askLook(knownChecker(await withoutHarm($, folder, all), session), session.beganAt ?? null)
  const { name: first } = whole[0] ?? last
  const isBeforeWish = ({ askedAt }: Asked): boolean => wishAt !== null && Date.parse(askedAt) < Date.parse(wishAt)
  const before = whole.findLast(isBeforeWish)
  if (before !== undefined && whole.every(isBeforeWish)) {
    const built = await changesSince($, facts, before.commit)
    if (built === null || built.paths.length > 0) return askLook(first, before.commit)
  }
  const isHarmful = session.way === 'thorough' && isByNew
  if (isHarmful && !looks.some(({ isOneHarm }) => isOneHarm)) return texts.oneMore(await nextCheckName($, folder, names))
  // The first build gets one further look at its repairs, and a later wish the one look.
  const isWish = work.sessions.length > 1 || before !== undefined
  if (isWish || whole.length > 1) return null
  const since = await changesSince($, facts, last.commit)
  if (since === null || (!since.hasUncounted && since.changedLines <= linesToLookAt)) return null
  return texts.lookAgain(first, since.hasUncounted ? null : since.changedLines, since.tip)
}

/** How far a work without a plan is, in a sentence or two, or `null` where Git holds nothing of its session. */
export async function sayStand($: EngineInterface, place: Place, work: Work): Promise<string | null> {
  const folder = workFolder(place.roots, work.name)
  const session = findOpenSession(work)
  const plan = await readJson($, planFile(folder), asPlan)
  if (session?.beganAt == null || plan.kind !== 'missing' || !isSimple(work, null)) return null
  const [built, { looks, checkers }] = await Promise.all([
    changesSince($, { call: { place }, session }, session.beganAt),
    readLooks($, { folder, session }),
  ])
  if (built === null) return null
  const last = looks.findLast(({ isOneHarm }) => !isOneHarm)
  const [listed, running, since] = await Promise.all([
    ask($, place.workspace, ['rev-list', `${session.beganAt}..${built.tip}`], 'throws'),
    Promise.all(checkers.map((one) => runs($, one))),
    changesSince($, { call: { place }, session }, last?.commit ?? null),
  ])
  const count = listed.split('\n').filter((line) => line !== '').length
  if (count === 0) return texts.noneYet
  const checking = running.filter(Boolean).length
  if (checking > 0) return `${texts.built(count)} ${texts.checking(checking)}`
  if (last === undefined) return session.way === 'quick' ? texts.built(count) : `${texts.built(count)} ${texts.uncheckedYet}`
  return texts.checkedAt(last.at, since)
}

/** Who looked at this commit behind an earlier look, or `null` where all looked at it once and at nothing else. */
function laterOf(looks: readonly Look[], commit: string | null) {
  const namesOf = (some: readonly Look[]): number => new Set(some.map(({ name }) => name)).size
  const atLast = looks.filter((look) => look.commit === commit)
  const again = namesOf(atLast.filter((look) => looks.some(({ name, round }) => name === look.name && round < look.round)))
  if (again > 0) return { count: again, isAgain: true }
  return namesOf(atLast) === namesOf(looks) ? null : { count: namesOf(atLast), isAgain: false }
}

/** How updates come by themselves, once: not where the answer of an end that stands already is given again. */
async function sayUpdates($: EngineInterface, facts: EndFacts): Promise<string | null> {
  const [line] = facts.isAgain ? [] : await findUpdates($, facts)
  if (line === undefined) return null
  const plain = line.replace(/^- /, '')
  return facts.call.caller === 'person' ? plain : texts.howUpdatesCome(plain)
}

/** That the work has ended, and what of it nobody checked, for the closing message. */
async function sayUnchecked($: EngineInterface, ending: EndFacts): Promise<string> {
  const { call, folder, work, session, stays } = ending
  const { looks, lines } = await readLooks($, ending)
  const whole = looks.filter(({ isOneHarm }) => !isOneHarm)
  const last = whole.at(-1)
  const tip = session.branch === null ? null : await commitAt($, call.place.workspace, 'HEAD')
  const [since, listed, gate] = await Promise.all([
    changesSince($, ending, last?.commit ?? null),
    session.branch === null ? null : listStatus($, call.place.workspace),
    tip === null ? null : gateStand($, call, { folder, kind: work.kind, commit: tip }),
  ])
  const refused = gate?.kind === 'notAsked' ? (gate.refused ?? []) : []
  const changes = listed?.kind === 'done' ? listed.changes : []
  const loose = changes.map(({ path }) => path).filter((path) => session.carried?.includes(path) !== true)
  const names = [...new Set(looks.map(({ name }) => name))]
  const told = await findTold($, call, folder, names, loose)
  const unseen = loose.filter((path) => !told.includes(path))
  // The person who typed the command reads it as it stands, without what is asked of Claude and without its commits.
  const isPerson = call.caller === 'person'
  const [from, to] = isPerson ? [null, null] : [whole[0]?.commit ?? null, last?.commit ?? null]
  const week = isPerson ? null : await sayWeekAtEnd($, lines, session)
  const said =
    last === undefined
      ? [session.way === 'quick' ? texts.onlyWords : texts.notChecked, isPerson ? null : texts.saySo]
      : [
          texts.checked(names.length, from, to, laterOf(looks, last.commit)),
          since === null ? null : since.paths.length === 0 ? texts.nothingSince : texts.since(since.hasUncounted ? null : since.changedLines, since.paths),
        ]
  // The record the call was made with has no end yet at the first one.
  const endedAt = session.end === null ? await $.clock.now() : Date.parse(session.end)
  // One that another conversation took up lay idle in between.
  const minutes = session.conversations.length > 1 ? null : (endedAt - Date.parse(session.start)) / 60_000
  const facts = [
    ...[texts.ended(work.name, minutes), ...said, told.length === 0 ? null : texts.toldOf(told), unseen.length === 0 ? null : texts.inNoCommit(unseen)],
    refused.length === 0 ? null : gateTexts.saidNo(refused),
    looks.length === 0 ? null : isPerson ? texts.askWhatFound : texts.notReached(looks.map(({ name, round }) => reportPage(folder, name, round))),
  ]
  return [facts.filter((one) => one !== null).join(' '), ...(week === null ? [] : [texts.ifAsked(week)]), ...(stays ?? []).map(({ text }) => text)].join('\n\n')
}
