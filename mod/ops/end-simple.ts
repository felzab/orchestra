// The end of a work without a plan: what keeps it open, and the facts of what nobody checked. Git and the records of
// whoever checked give both, so that no word of the conversation's own decides.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { planFile, reportPage, rulingsFile, workFolder } from '../core/paths.ts'
import { asPlan, asRuling, type Session, type Work } from '../core/records.ts'
import { isNextStage, isSimple, knownChecker, linesOfOwnSize, linesToLookAt, type Look } from '../core/simple.ts'
import { standingRulings } from '../core/sources.ts'
import type { EndFacts, EndPart, Place, Scope } from '../core/types.ts'
import { nextCheckName, runs } from '../io/agents.ts'
import { findPageFile, findWaiting, stillOpen } from '../io/asked.ts'
import { listStatus } from '../io/commit-own.ts'
import { ask, commitAt } from '../io/git.ts'
import type { Live } from '../io/holder.ts'
import { readOpen } from '../io/ledger.ts'
import { readJson, readLines } from '../io/store.ts'
import { nameFile } from '../io/work.ts'
import { findAllWorks } from '../io/works.ts'
import { gateTexts } from '../text/gate.ts'
import { entryTexts, sentence } from '../text/entries.ts'
import { handbackSteps } from '../text/handback.ts'
import { checkOrderTexts, linesForOwnHarm, linesOfLargeCheck, simpleSteps, simpleTexts as texts, wishTexts } from '../text/simple.ts'
import { type Asked, callOfCheck, findTold, isFurtherCheck, readLooks, sizeOf, spanOf, tipOfSession, withoutHarm } from './check-order.ts'
import { gateStand, whysOfGate } from './gate-stand.ts'
import { fewestInPart, sayWeekAtEnd } from './estimate-simple.ts'
import { statusTexts } from '../text/status.ts'

export const isSimpleEnd = ({ work, plan }: EndFacts): boolean => isSimple(work, plan)

export function simpleParts($: EngineInterface): readonly EndPart[] {
  return [
    { kind: 'bar', name: simpleSteps.askCheck, ask: (facts) => askCheck($, facts) },
    { kind: 'section', name: handbackSteps.outcome, text: (facts) => sayUnchecked($, facts) },
    { kind: 'section', name: simpleSteps.nameStage, text: (facts) => sayStage($, facts) },
    { kind: 'section', name: handbackSteps.yours, text: async (facts) => (await sayPages($, facts)).join('\n') || null },
    { kind: 'section', name: handbackSteps.updates, text: (facts) => sayUpdates($, facts) },
  ]
}

/** Whose session it is about, and where. */
interface Where {
  readonly call: { readonly place: Place }
  readonly session: Session
}

/** What changed in the session's work since this commit, with the `size` a bound is held to, or `null` where the result is in no commit. */
async function changesSince($: EngineInterface, { call, session }: Where, commit: string | null) {
  const { workspace } = call.place
  if (commit === null) return null
  const tip = await tipOfSession($, workspace, session)
  if (tip === null) return null
  const [span, size] = await Promise.all([spanOf($, workspace, { base: commit, commit: tip }), sizeOf($, workspace, commit, tip)])
  return { tip, size, ...span }
}

export async function askCheck($: EngineInterface, facts: EndFacts): Promise<string | null> {
  const { call, folder, work, session } = facts
  if (session.end !== null) return null
  // What was to change only words or a look is asked about once it is as large as a wish of its own size.
  const isUnasked = session.way === 'quick' && ((await changesSince($, facts, session.beganAt ?? null))?.size ?? 0) <= linesOfOwnSize
  const why = isUnasked ? null : await whyUnchecked($, facts)
  // A repair makes a commit of its own, so the project's own check is asked for once all else is done.
  return why ?? ((await whysOfGate($, call, { folder, work, session })).join('\n\n') || null)
}

/**
 * How many lines the last fresh check of all had to look at and how many looked for one harm beside it, or `null` where the
 * lines were no more than one agent reads well. It counts from the check of all before it, or from the start.
 */
async function harmsBesideLarge($: EngineInterface, { call, session }: Where, looks: readonly Asked[]): Promise<{ readonly size: number; readonly harms: number } | null> {
  const at = looks.findLastIndex(({ isOneHarm, isAgain }) => !isOneHarm && !isAgain)
  const commit = looks[at]?.commit ?? null
  if (commit === null) return null
  // Several who go out at once look at the same commit and are one check.
  const before = looks.findLastIndex((one, index) => index < at && !one.isOneHarm && one.commit !== commit)
  const base = looks[before]?.commit ?? session.beganAt ?? null
  const size = base === null ? 0 : await sizeOf($, call.place.workspace, base, commit)
  if (size <= linesOfLargeCheck) return null
  return { size, harms: looks.slice(before + 1).filter((one) => one.isOneHarm && !one.isAgain && one.commit !== base).length }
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
    if (built.size > linesOfOwnSize) return texts.unchecked(next, 'wish')
    return texts.wishUnchecked(known, wishTexts.message(null, base, built.tip), next)
  }
  // A stage is as large as a work, so it is checked as the first build of one is.
  const isLaterWish = work.sessions.length > 1 && !isNextStage(work, session)
  if (last === undefined) {
    const whoKnow = await withoutHarm($, folder, all)
    return askLook(isLaterWish ? knownChecker(whoKnow, session) : null, session.beganAt ?? null)
  }
  const isBeforeWish = ({ askedAt }: Asked): boolean => wishAt !== null && Date.parse(askedAt) < Date.parse(wishAt)
  const before = whole.findLast(isBeforeWish)
  if (before !== undefined && whole.every(isBeforeWish)) {
    const built = await changesSince($, facts, before.commit)
    if (built === null || built.paths.length > 0) return askLook(before.name, before.commit)
  }
  const isHarmful = session.way === 'thorough' && isByNew
  const large = await harmsBesideLarge($, facts, looks)
  if (large !== null && large.harms < (isHarmful ? 2 : 1)) {
    const harm = isHarmful ? 'both' : large.size > linesForOwnHarm ? 'missing' : 'own'
    return texts.largeCheck(await callOfCheck($, call, { folder, session }, await nextCheckName($, folder, names), harm === 'own' ? null : texts.missingHarm), harm)
  }
  if (isHarmful && !looks.some(({ isOneHarm }) => isOneHarm)) return texts.oneMore(await nextCheckName($, folder, names))
  // Each check gets one further look at its repairs, and a later wish the one look.
  const isWish = isLaterWish || before !== undefined
  const since = await changesSince($, facts, last.commit)
  if (since === null || last.commit === null) return null
  // Several who go out at once are one check, and the first of them looks at its repairs.
  const newest = whole.filter(({ commit }) => commit === last.commit)
  const isLookedAt = newest.some(({ isAgain }) => isAgain)
  // After the first check more than a repair may have been built, such as another part. What the check of that brings sends
  // out nobody fresh, or each long repair would send out the next one.
  const isLater = isWish || isLookedAt || newest.length < whole.length
  const isPart = since.size >= fewestInPart
  const callFurther = async (seen: string): Promise<string> =>
    callOfCheck($, call, { folder, session }, await nextCheckName($, folder, names), checkOrderTexts.further(seen))
  if (isPart || (isLater && since.size > linesOfOwnSize && !(await isFurtherCheck($, folder, last.name)))) {
    return texts.unchecked(await callFurther(last.commit), 'further')
  }
  if (isWish || isLookedAt || (!since.hasUncounted && since.size <= linesToLookAt)) return null
  const look = texts.lookAgain((newest[0] ?? last).name, since.hasUncounted ? null : since.changedLines, since.tip)
  return `${look}\n\n${texts.orElse(await callFurther(last.commit))}`
}

/**
 * The call by which what is built next is checked, for whoever goes on with a work without a plan and no longer has what
 * `open` said, or `null` where nobody is to check it.
 */
export async function sayNextCheck($: EngineInterface, scope: Scope, { folder, kind, session }: Pick<Live, 'folder' | 'kind' | 'session'>): Promise<string | null> {
  const plan = await readJson($, planFile(folder), asPlan)
  if (plan.kind !== 'missing' || !isSimple({ kind }, null) || session.way === 'quick') return null
  const { looks, checkers, all } = await readLooks($, { folder, session })
  const own = await withoutHarm($, folder, checkers.filter((one) => one.session === session.name))
  const running = await Promise.all(own.map((one) => runs($, one)))
  const call = await callOfCheck($, scope, { folder, session }, await nextCheckName($, folder, all.map(({ name }) => name)))
  if (!looks.some(({ isOneHarm }) => !isOneHarm) && !running.includes(true)) return texts.makeCall(call)
  return texts.makeLaterCall(call, looks.map(({ name, round }) => reportPage(folder, name, round)))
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

/** Whether this end, or the one it gives again, named what the next stage builds. */
const namesStage = ({ call, session }: EndFacts): boolean => call.input.nextStage !== undefined || session.nextStage !== undefined

/**
 * For Claude: how the next stage begins, or, where none was named, that what is open in a list the person agreed to needs
 * the same name. No record says what of a list is done.
 */
async function sayStage($: EngineInterface, facts: EndFacts): Promise<string | null> {
  const { call, folder, work, session, endsWork } = facts
  if (call.caller === 'person') return null
  if (namesStage(facts)) return texts.stageNamed(work.name)
  if (endsWork !== null || work.end?.how === 'stopped') return null
  const before = work.sessions[work.sessions.findIndex(({ name }) => name === session.name) - 1]?.nextStage
  const { items } = await readLines($, rulingsFile(folder), asRuling)
  const lists = standingRulings(items).filter(({ ruling }) => ruling.reach === 'work' && isList(ruling.question ?? ''))
  const said = [
    ...(before === undefined ? [] : [texts.stageMayBeOpen(work.name, before)]),
    ...(lists.length === 0 ? [] : [texts.listMayBeOpen(work.name, lists.map(({ ruling }) => ruling.number), rulingsFile(folder))]),
  ]
  return said.join('\n\n') || null
}

/** Whether a text that was put to the person lists several things, by its lines or its numbers, since it comes in any language. */
const isList = (text: string): boolean => text.trim().split(/\n\s*/).length > 1 || (text.match(/(?:^|\s)\d+[.):]\s/g) ?? []).length > 1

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
    changesSince($, ending, last === undefined ? (session.beganAt ?? null) : last.commit),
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
  const week = isPerson ? null : await sayWeekAtEnd($, { work, lines }, session)
  const changed = since === null || since.paths.length === 0 ? null : ([since.hasUncounted ? null : since.changedLines, since.paths] as const)
  const said =
    last === undefined
      ? [...(session.way === 'quick' ? [texts.onlyWords, changed === null ? null : texts.sinceStart(...changed)] : [texts.notChecked]), isPerson ? null : texts.saySo]
      : [
          texts.checked(names.length, from, to, laterOf(looks, last.commit)),
          since === null ? null : changed === null ? texts.nothingSince : texts.since(...changed),
        ]
  // The record the call was made with has no end yet at the first one.
  const endedAt = session.end === null ? await $.clock.now() : Date.parse(session.end)
  // One that another conversation took up lay idle in between.
  const minutes = session.conversations.length > 1 ? null : (endedAt - Date.parse(session.start)) / 60_000
  const facts = [
    ...[texts.ended(work.name, minutes, namesStage(ending)), ...said, told.length === 0 ? null : texts.toldOf(told), unseen.length === 0 ? null : texts.inNoCommit(unseen)],
    refused.length === 0 ? null : gateTexts.saidNo(refused),
    looks.length === 0 ? null : isPerson ? texts.askWhatFound : texts.notReached(looks.map(({ name, round }) => reportPage(folder, name, round))),
  ]
  return [facts.filter((one) => one !== null).join(' '), ...(week === null ? [] : [texts.ifAsked(week)]), ...(stays ?? []).map(({ text }) => text)].join('\n\n')
}

/** The person ended the work between two sessions, when the last one was handed back long ago. */
export const isBetween = ({ endsWork, session }: EndFacts): boolean => endsWork !== null && session.end !== null

/** The pages of the work that still wait for the person, each with its questions that are no entry of the ledger, which names every other. */
export async function sayPages($: EngineInterface, { call, folder, work, session, next }: EndFacts): Promise<readonly string[]> {
  const [open, { items, unreadable }] = await Promise.all([readOpen($, call, work.name), findWaiting($, folder, work.sessions.map(({ name }) => name))])
  const pages = await Promise.all(
    items.map(async (page) => {
      const left = (await stillOpen($, folder, page, open)).flatMap(({ entry, question }) => (typeof entry !== 'string' && typeof question === 'string' ? [question] : []))
      if (left.length === 0) return []
      // A later round that was not published leaves the link at an earlier one, and no file says so.
      const file = page.link !== null && page.round === 1 ? null : await findPageFile($, call.place, work.name, page)
      const waits = statusTexts.pageWaits(left.length, page.link, file, { isHere: true, isOfEarlier: page.session !== session.name, isWhole: true, mayBeAnswered: true })
      return [entryTexts.page(waits, left, next === null)]
    }),
  )
  return [...unreadable.map((file) => `- ${sentence(nameFile(file))}`), ...pages.flat()]
}

/** How updates come by themselves, at the first end on this computer alone, and not where they do already. */
export async function findUpdates($: EngineInterface, facts: EndFacts): Promise<readonly string[]> {
  const { call, work, session } = facts
  const { items: works } = await findAllWorks($, call.place.roots)
  const isFirst =
    !isBetween(facts) &&
    works.every((one) =>
      one.sessions.every(({ name, end }) => end === null || (one.name === work.name && name === session.name)),
    )
  return isFirst && !(await areUpdatesOn($)) ? [texts.updates[await findWay($)]] : []
}

/**
 * Whether new versions come by themselves, as Claude Code decides it: by `autoUpdate` at the marketplace in the settings,
 * else in its own list of marketplaces, else not (https://code.claude.com/docs/en/plugins/loading, "Which marketplaces and
 * plugins auto-update"). Where that cannot be read they are told how, which costs a sentence alone.
 */
async function areUpdatesOn($: EngineInterface): Promise<boolean> {
  try {
    // An installed copy lies in `<plugins>/cache/<marketplace>/<plugin>/<version>`, and one loaded for a session anywhere.
    const [, plugins, marketplace = 'orchestra'] = /^(.*)\/cache\/([^/]+)\/[^/]+\/[^/]+$/.exec($.plugin.root.replaceAll('\\', '/')) ?? []
    const switchIn = (list: unknown): unknown => (list as Partial<Record<string, { readonly autoUpdate?: unknown } | null>> | null | undefined)?.[marketplace]?.autoUpdate
    const set = switchIn(await $.settings.read({ key: 'extraKnownMarketplaces' }))
    if (typeof set === 'boolean' || plugins === undefined) return set === true
    return switchIn(JSON.parse(await $.fs.read(`${plugins}/known_marketplaces.json`))) === true
  } catch {
    return false
  }
}

/** Where the person can change a setting of Claude Code's, by what this session is drawn on. */
export async function findWay($: EngineInterface): Promise<'app' | 'terminal' | 'either'> {
  const surfaces = await $.session.surfaces()
  if (surfaces.includes('desktop')) return 'app'
  return surfaces.includes('terminal') ? 'terminal' : 'either'
}
