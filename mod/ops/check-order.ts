// The order of whoever checks a work. Nobody calls for it: it is written as the agent goes out, so that it
// names what stands by then.
import type { EngineInterface } from 'claude-code'
import { countLines } from '../core/changed-lines.ts'
import { isLockFile, isTest } from '../core/file-kinds.ts'
import { checkCallOf } from '../core/model.ts'
import { agentsFolder, briefFile, logFolder, messagesFile, reportPage, reportsFolder, requestFile, rulingsFile, scratchFolder, sessionCacheFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asReport, asRuling, type Errand, type Helper, type Session } from '../core/records.ts'
import { hasOneHarm, type Look, lookOf } from '../core/check.ts'
import { standingRulings } from '../core/sources.ts'
import type { Scope } from '../core/types.ts'
import { recordFile } from '../io/agents.ts'
import type { Live } from '../io/at-hand.ts'
import { changedPaths, countByPath } from '../io/changed-count.ts'
import { readSettings, settingsPath } from '../io/config.ts'
import { eachFile, listStatus } from '../io/commit-own.ts'
import { ask, commitAt, isIn } from '../io/git.ts'
import { historyOf } from '../io/history.ts'
import { readOpen } from '../io/ledger.ts'
import { messagesOf } from '../io/messages.ts'
import { readEntries, readJson, readLines, readText, writeText } from '../io/store.ts'
import { endUnwritten, step } from '../io/work.ts'
import { checkOrderTexts as texts, checkSteps, checkTexts, errandIn, isFollowing, linesOfLargeCheck, mostLines } from '../text/check.ts'
import { lookForBrowser } from './render.ts'

/**
 * The `Agent` call that sends somebody out to check the work, whose order is written as the call is made. `behind` is a line
 * for that order, which stands behind the prompt as one that Claude writes there does.
 */
export async function callOfCheck($: EngineInterface, scope: Scope, { folder, session }: Pick<Live, 'folder' | 'session'>, name: string, behind: string | null = null): Promise<string> {
  const [{ layers }, history] = await Promise.all([readSettings($, scope), historyOf($, scope.place.workspace)])
  const made = checkCallOf({ name, session: session.name, path: briefFile(folder, name), hasTree: history.git === 'yes', layers })
  return JSON.stringify(behind === null ? made : { ...made, prompt: `${made.prompt}\n${behind}` }, null, 2)
}

/**
 * The commit at which the session's work stands. Where orchestra cut no branch for it, as in a folder without Git before,
 * the work may stand on one that Claude made since, and a branch of its own is gone once it was merged. Where the folder
 * stands on a commit that holds that branch, the work goes on there, as on a branch that Claude named as the project does.
 * `null` where the session has no Git.
 */
export async function tipOfSession($: EngineInterface, workspace: string, { branch, base }: Pick<Session, 'branch' | 'base'>): Promise<string | null> {
  if (branch === null) return null
  const own = base !== null ? await commitAt($, workspace, `refs/heads/${branch}`) : null
  const head = await commitAt($, workspace, 'HEAD')
  return own === null || (head !== null && (await isIn($, workspace, own, head))) ? head : own
}

/** How many lines changed between two commits that say something of the size of the work, as those of a lock file do not. */
export async function sizeOf($: EngineInterface, workspace: string, base: string, commit: string): Promise<number> {
  const counts = await countByPath($, workspace, base, commit)
  return [...counts].reduce((sum, [path, count]) => sum + (isLockFile(path) ? 0 : count), 0)
}

/** What the coordinator wrote behind the prompt it was given, or all it wrote where that is not in it. */
export const linesBehind = (prompt: string, given: string): string => (prompt.startsWith(given) ? prompt.slice(given.length) : prompt).trim()

/** What an agent that checked has reported: the page of each round, and the commit it looked at last, or `null` for none. */
export async function reportedBy($: EngineInterface, folder: string, name: string): Promise<{ readonly pages: readonly string[]; readonly seen: string | null }> {
  const { items } = await readEntries($, reportsFolder(folder), asReport)
  const looks = items.flatMap(({ value }) => (value.name === name ? [lookOf(value)] : [])).sort((one, other) => one.round - other.round)
  return { pages: looks.map(({ round }) => reportPage(folder, name, round)), seen: looks.at(-1)?.commit ?? null }
}

/** One round, with what decides whether it is a look at the last wish. */
export interface Asked extends Look {
  /** When the order or the message went out. What came after that they were not asked about. */
  readonly askedAt: string
  /** Whether they were to make one harm happen and to leave all else to somebody else, so that a repair or a wish is no matter of theirs. */
  readonly isOneHarm: boolean
  /** Whether they had looked before, or stand in the place of one who had. */
  readonly isAgain: boolean
}

/**
 * Each round in which somebody checked the work of this session, in the order they were asked for, and all agents of the
 * work. Whoever checked it before may have answered a message on a later wish, so each round that a message of this
 * session began counts too. `wishAt` is when the last wish came into the open session, or `null` for none.
 */
export async function readLooks($: EngineInterface, { folder, session }: Pick<Live, 'folder' | 'session'>) {
  const [helpers, reports, log] = await Promise.all([
    readEntries($, agentsFolder(folder), asHelper),
    readEntries($, reportsFolder(folder), asReport),
    readLines($, logFolder(folder), asLogLine),
  ])
  const checkers = helpers.items.map(({ value }) => value)
  const own = checkers.filter((one) => one.session === session.name).map(({ name }) => name)
  const inPlace = checkers.filter(({ errand }) => (errand?.succeeds ?? null) !== null).map(({ name }) => name)
  const ofSession = log.items.filter((line) => line.session === session.name)
  const looks = reports.items.flatMap(({ value }): readonly Asked[] => {
    const { name, round, at } = value
    const checker = checkers.find((one) => one.name === name)
    const message = ofSession.find((line) => line.kind === 'messaged' && line.agent === name && line.round === round)
    if (checker === undefined || (checker.session !== session.name && message === undefined)) return []
    const askedAt = message?.at ?? checker.dispatchedAt ?? at
    return [{ ...lookOf(value), askedAt, isOneHarm: hasOneHarm(checker), isAgain: round > 1 || inPlace.includes(name) }]
  })
  // Two calls of one message go out within a second, and whoever of them answers first is not the first for that.
  const byName = (one: Asked, other: Asked): number => one.name.localeCompare(other.name, 'en', { numeric: true })
  return {
    looks: looks.toSorted((one, other) => Date.parse(one.askedAt) - Date.parse(other.askedAt) || byName(one, other) || Date.parse(one.at) - Date.parse(other.at)),
    wishAt: ofSession.findLast((line) => line.kind === 'wentOn' && line.operation === 'open')?.at ?? null,
    checkers,
    lines: log.items,
    /** Whether somebody went out in this session, and not a message alone, also where that one went to somebody in their place. */
    isByNew: own.some((name) => !inPlace.includes(name)),
    unreadable: [...helpers.unreadable, ...reports.unreadable, ...log.unreadable],
  }
}

/** The messages an agent got, in their order. */
async function messagesTo($: EngineInterface, folder: string, name: string): Promise<readonly string[]> {
  const file = await readText($, messagesFile(folder, name))
  return file.kind === 'found' ? messagesOf(file.value).map(({ text }) => text) : []
}

/**
 * Which of these paths, seen from the folder, one of these agents was told of, by name or by a folder it lies in: in what
 * Claude wrote on where the result is, or in a message, the last one to whoever it took the place of among them. The
 * person's own words tell nobody where to look.
 */
export async function findTold($: EngineInterface, { place: { workspace } }: Pick<Scope, 'place'>, folder: string, checkers: readonly Helper[], paths: readonly string[]): Promise<readonly string[]> {
  if (paths.length === 0) return []
  const told = await Promise.all(
    checkers.map(async ({ name, errand }) => {
      const succeeds = errand?.succeeds ?? null
      const [own, left] = await Promise.all([messagesTo($, folder, name), succeeds === null ? [] : messagesTo($, folder, succeeds)])
      return [errand?.where ?? '', ...own, ...left.slice(-1)]
    }),
  )
  const said = told.flat().join('\n').replaceAll('\\', '/')
  const top = workspace.split('/').at(-1) ?? ''
  return paths.filter((path) => {
    const parts = path.split('/')
    const above = parts.slice(1).map((_part, index) => parts.slice(0, index + 1).join('/'))
    // Behind another folder the same name is another file's, and a folder's name without a `/` may be a word like any other.
    const seenFromHere = [parts.at(-1) ?? path, path, ...above.map((one) => `${one}/`)]
    // In full a folder can be written in several ways, as by `~` or by either form of a drive, so its last name decides.
    const inFull = [path, ...above].map((one) => `${top}/${one}`)
    return seenFromHere.some((one) => isNamed(said, one)) || inFull.some((one) => isNamed(said, one, '/')) || isNamed(said, `/${top}`, '\\S')
  })
}

/** Whether the text names it as a whole, and not a longer path or name that holds it. `before` are further signs that may stand in front. */
const isNamed = (text: string, name: string, before = ''): boolean =>
  new RegExp(`(?:^|[\\s"'\`(*${before}])(?:\\./)?${name.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}/?(?=[.,;:]?(?:[\\s"'\`)*]|$))`, 'i').test(text)

/**
 * The commit that whoever checked the work last had seen, in whichever session, or `null` where nobody did or no commit held
 * the result. One who had a harm alone has checked nothing whole, so each of the two kinds counts for its own.
 */
async function seenBefore($: EngineInterface, folder: string, isOneHarm: boolean): Promise<string | null> {
  const [helpers, reports] = await Promise.all([readEntries($, agentsFolder(folder), asHelper), readEntries($, reportsFolder(folder), asReport)])
  const names = helpers.items.flatMap(({ value }) => (hasOneHarm(value) === isOneHarm ? [value.name] : []))
  const looks = reports.items.flatMap(({ value }) => (names.includes(value.name) ? [lookOf(value)] : []))
  return looks.sort((one, other) => Date.parse(one.at) - Date.parse(other.at)).findLast(({ commit }) => commit !== null)?.commit ?? null
}

/** What in this file of settings does not count, each in one sentence. */
async function faultsIn($: EngineInterface, scope: Scope, file: string): Promise<readonly string[]> {
  const { refused, ignored } = await readSettings($, scope)
  return [...refused, ...ignored].filter(({ path }) => path === file).map(({ text }) => text)
}

/** What whoever goes out in the place of this agent takes up: its reports, the commit it saw last and the last message to it. */
async function leftBy($: EngineInterface, folder: string, name: string) {
  const [{ pages, seen }, messages] = await Promise.all([reportedBy($, folder, name), messagesTo($, folder, name)])
  const message = messages.at(-1)
  // Without them they would check a part and take it for all.
  if (seen === null || message === undefined) throw new Error(`the report of ${name} or the message to it is gone`)
  return { name, pages, seen, message }
}

/** The order of a check as it was written. */
export interface CheckOrder {
  readonly text: string
  readonly errand: Errand
  /** The commit at which the work stands as the order goes out, or `null` for a work without one. */
  readonly commit: string | null
  /** What the answer to the call says besides, or `null` for nothing. */
  readonly grown: string | null
}

/**
 * What the agent of this name goes out for. A call that waited can come again without a part of it, as past a compaction,
 * and its entry in the ledger holds that. Whoever takes another's place takes over its harm and what it was asked about too.
 */
async function errandOf($: EngineInterface, scope: Scope, folder: string, name: string, behind: string): Promise<Errand> {
  const given = errandIn(behind)
  const { items } = await readOpen($, scope)
  const waited = items.findLast((entry) => entry.kind === 'dispatch' && entry.agent === name)?.errand
  const succeeds = given.succeeds ?? waited?.succeeds ?? null
  const before = succeeds === null ? null : await readJson($, recordFile(folder, succeeds), asHelper)
  const older = before?.kind === 'found' ? before.value.errand : null
  return {
    where: given.where || (waited?.where ?? ''),
    harm: given.harm ?? waited?.harm ?? older?.harm ?? null,
    further: given.further ?? waited?.further ?? older?.further ?? null,
    succeeds,
  }
}

/**
 * Writes the order anew at each call, since what was built goes on while a call waits. A first check that covers no change,
 * with nothing behind its prompt, gets none, and the answer is `null`. Only for an agent that has not started.
 */
export function writeCheckOrder(
  $: EngineInterface,
  scope: Scope,
  { folder, work, session }: Live,
  { name, behind }: { readonly name: string; readonly behind: string },
): Promise<CheckOrder | null> {
  return step(checkSteps.writeOrder, async () => {
    const { workspace } = scope.place
    const [request, rulings, commit, browser] = await Promise.all([
      readText($, requestFile(folder)),
      readLines($, rulingsFile(folder), asRuling),
      tipOfSession($, workspace, session),
      lookForBrowser($),
    ])
    // An order without their words would have somebody check what nobody asked for.
    if (request.kind !== 'found') throw new Error(request.kind === 'unreadable' ? request.file.cause : request.kind)
    const errand = await errandOf($, scope, folder, name, behind)
    const { where, harm, succeeds } = errand
    const left = succeeds === null ? null : await leftBy($, folder, succeeds)
    // Whoever takes such a one's place looks at what changed since that one looked.
    const further = left === null ? errand.further : null
    const base = session.beganAt ?? null
    const isInCommit = base !== null && commit !== null
    const hasCopy = isInCommit || (await historyOf($, workspace)).git === 'yes'
    const scratch = hasCopy ? null : scratchFolder(sessionCacheFolder(scope.place.roots, work, session.name), name)
    // One that was widened has a line of each reach, and is as old as its first.
    const answers = standingRulings(rulings.items)
      .toSorted((one, other) => Math.min(...one.numbers) - Math.min(...other.numbers))
      .map(({ ruling }) => (ruling.withdraws === null ? ruling : { ...ruling, question: rulings.items.find(({ number }) => number === ruling.withdraws)?.question ?? null }))
    const span = isInCommit ? await spanOf($, workspace, { base, commit }) : null
    const settings = settingsPath(scope, 'project')
    const ownFile = settings.slice(workspace.length + 1)
    // The program reads the file as it lies in the folder, so its word counts for the commit only where the two are one.
    const listed = span?.paths.includes(ownFile) === true && (await $.fs.exists(settings)) ? await listStatus($, workspace, [...eachFile, '--', ownFile]) : null
    const isRead = listed?.kind === 'done' && listed.changes.length === 0
    // The full path, since a file that is in no commit is missing in the agent's copy.
    const goals = `${workspace}/.claude/orchestra/goals.md`
    const hasGoals = harm === null && (await $.fs.exists(goals))
    const last = isInCommit && left === null ? await seenBefore($, folder, harm !== null) : null
    const seen = last === commit ? null : last
    const checked = (await readLooks($, { folder, session })).looks.findLast(({ isOneHarm }) => !isOneHarm)?.commit ?? null
    const size = isInCommit ? await sizeOf($, workspace, checked ?? base, commit) : 0
    if (checked === null && left === null && span?.paths.length === 0 && where === '') return null
    const isToFollow = size > linesOfLargeCheck && harm === null && left === null && !isFollowing(where)
    const parts = [
      // Where nothing was committed since the start, that commit does not hold the result.
      texts.opening(isInCommit && commit !== base ? texts.commit(commit, base) : texts.noCommit(workspace, where !== ''), scratch),
      ...(where === '' ? [] : [where]),
      ...(further === null ? [] : [texts.further(further)]),
      ...(isToFollow ? [texts.follow] : []),
      ...(left === null ? [] : [texts.left(left.name, left.pages, left.message)]),
      texts.request(request.value),
      ...(answers.length === 0 ? [] : [texts.answers(answers)]),
      ...(hasGoals ? [texts.goals(goals)] : []),
      ...(isRead ? [texts.settings(ownFile, await faultsIn($, scope, settings))] : []),
      ...(left === null || commit === null
        ? harm === null
          ? [seen === null || commit === null ? texts.all : texts.allSince(seen, commit)]
          : [texts.oneHarm(harm, span?.paths.some(isTest) === true), ...(seen === null || commit === null ? [] : [texts.harmSince(seen, commit)])]
        : harm === null ? [texts.changed(left.seen, commit)] : [texts.oneHarm(harm, false), texts.changedOfHarm(left.seen)]),
      texts.answer(browser?.kind === 'found' ? browser.browser.path : null),
    ]
    const text = `${parts.join('\n\n')}\n`
    const unwritten = endUnwritten(await writeText($, scope, briefFile(folder, name), text))
    if (unwritten !== null) throw new Error(unwritten.text)
    return {
      text,
      errand,
      commit: isInCommit ? commit : null,
      grown: size > mostLines ? checkTexts.grown(size, checked !== null) : null,
    }
  })
}

/**
 * The commit somebody who checked looked at in a round: at first that of the order, and later the one that the message names:
 * of several where the branch stands, or else the last. Where it names none, the newest there was as it went out, since what
 * was committed while they looked was never shown to them. `null` where the result is in no commit.
 */
export async function commitOfRound($: EngineInterface, { place }: Scope, folder: string, name: string, round: number): Promise<string | null> {
  const record = await readJson($, recordFile(folder, name), asHelper)
  const ordered = record.kind === 'found' ? (record.value.reads ?? null) : null
  if (round === 1 || ordered === null) return ordered
  const messages = await readText($, messagesFile(folder, name))
  const last = messages.kind === 'found' ? messagesOf(messages.value).at(-1) : undefined
  const [head, ...named] = await Promise.all(['HEAD', ...(last?.text.match(/\b[0-9a-f]{7,40}\b/g) ?? [])].map((one) => commitAt($, place.workspace, one)))
  const known = named.filter((commit) => commit !== null)
  if (known.length > 0 || last === undefined) return (known.includes(head ?? '') ? head : known.at(-1)) ?? head ?? null
  const since = await ask($, place.workspace, ['log', '--format=%cI %H', `${ordered}..HEAD`])
  const sent = Date.parse(last.at)
  const made = since.split('\n').map((line) => line.split(' ')).find(([at = '']) => Date.parse(at) <= sent)
  return made?.[1] ?? ordered
}

/** Two commits, between which something was changed. */
export interface Span {
  readonly base: string
  readonly commit: string
}

/**
 * The paths a span changes, and how many lines, with those of a new file. A file that was only moved counts none, and
 * `hasUncounted` is whether one changed in which Git counts no lines, such as a workbook.
 */
export async function spanOf(
  $: EngineInterface,
  folder: string,
  { base, commit }: Span,
): Promise<{ readonly paths: readonly string[]; readonly changedLines: number; readonly hasUncounted: boolean }> {
  const counting = ['diff', '--numstat', base, commit]
  const [changed, counts] = await Promise.all([
    changedPaths($, folder, base, commit),
    ask($, folder, counting),
  ])
  return { paths: changed, changedLines: countLines(counts), hasUncounted: /^-\t-\t/m.test(counts) }
}
