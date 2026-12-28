// The order of whoever checks a work. Nobody calls for it: it is written as the agent goes out, so that it
// names what stands by then.
import type { EngineInterface } from 'claude-code'
import { isTest } from '../core/file-kinds.ts'
import { checkCallOf } from '../core/model.ts'
import { briefFile, reportPage, requestFile, rulingsFile, scratchFolder, sessionCacheFolder } from '../core/paths.ts'
import { asHelper, asRuling, type Errand, type Helper, openEntries } from '../core/records.ts'
import { hasOneHarm, linesOfLargeCheck, lookOf, mostLines, wholeLooks } from '../core/check.ts'
import { standingRulings } from '../core/sources.ts'
import type { Scope } from '../core/types.ts'
import { recordFile, runs } from '../io/agents.ts'
import type { Live } from '../io/at-hand.ts'
import { readSettings, settingsPath } from '../io/config.ts'
import { eachFile, listStatus } from '../io/commit-own.ts'
import { ask, commitAt } from '../io/git.ts'
import { historyOf } from '../io/history.ts'
import { messagesTo } from '../io/messages.ts'
import { readJson, readLines, readText, writeText } from '../io/store.ts'
import { endUnwritten, step } from '../io/work.ts'
import { checkOrderTexts as texts, checkSteps, checkTexts, errandIn, namesKept } from '../text/check.ts'
import { dispatchTexts } from '../text/dispatch.ts'
import { type Progress, progressOf } from './progress.ts'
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

/** What the coordinator wrote behind the prompt it was given or the one of a call that waited, or all it wrote where neither opens it. */
export function linesBehind(prompt: string, given: string): string {
  const opening = [given, dispatchTexts.again].find((one) => prompt.startsWith(one)) ?? ''
  return prompt.slice(opening.length).trim()
}

/** What an agent that checked has reported: the page of each round, and the commit it looked at last, or `null` for none. */
export async function reportedBy({ folder, files }: Progress, name: string): Promise<{ readonly pages: readonly string[]; readonly seen: string | null }> {
  const { items } = await files.reports()
  const looks = items.flatMap(({ value }) => (value.name === name ? [lookOf(value)] : [])).sort((one, other) => one.round - other.round)
  return { pages: looks.map(({ round }) => reportPage(folder, name, round)), seen: looks.at(-1)?.commit ?? null }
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
      return [errand?.where ?? '', ...[...own, ...left.slice(-1)].map(({ text }) => text)]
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
async function seenBefore({ files, checked }: Progress, isOneHarm: boolean): Promise<string | null> {
  const [{ checkers }, reports] = await Promise.all([checked(), files.reports()])
  const names = checkers.flatMap((one) => (hasOneHarm(one) === isOneHarm ? [one.name] : []))
  const looks = reports.items.flatMap(({ value }) => (names.includes(value.name) ? [lookOf(value)] : []))
  return looks.sort((one, other) => Date.parse(one.at) - Date.parse(other.at)).findLast(({ commit }) => commit !== null)?.commit ?? null
}

/** What whoever goes out to check is to do. `seen` is the commit up to which somebody looked for the same, or `null`. */
function taskOf(
  { harm }: Errand,
  { left, seen, commit, hasTests }: { readonly left: Awaited<ReturnType<typeof leftBy>> | null; readonly seen: string | null; readonly commit: string | null; readonly hasTests: boolean },
): readonly string[] {
  if (left !== null && commit !== null) return harm === null ? [texts.changed(left.seen, commit)] : [texts.oneHarm(harm, false), texts.changedOfHarm(left.seen)]
  const isSeen = seen !== null && commit !== null
  if (harm === null) return [isSeen ? texts.allSince(seen, commit) : texts.all]
  return [texts.oneHarm(harm, hasTests), ...(isSeen ? [texts.harmSince(seen, commit)] : [])]
}

/** What in this file of settings does not count, each in one sentence. */
async function faultsIn($: EngineInterface, scope: Scope, file: string): Promise<readonly string[]> {
  const { refused, ignored } = await readSettings($, scope)
  return [...refused, ...ignored].filter(({ path }) => path === file).map(({ text }) => text)
}

/** What whoever goes out in the place of this agent takes up: its reports, the commit it saw last and the last message to it. */
async function leftBy($: EngineInterface, progress: Progress, name: string) {
  const [{ pages, seen }, messages] = await Promise.all([reportedBy(progress, name), messagesTo($, progress.folder, name)])
  const message = messages.at(-1)?.text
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
  /** Why it is not to go out before somebody has read how the work is made, or `null`. */
  readonly unread: string | null
  /** What the answer to the call says besides, or `null` for nothing. */
  readonly grown: string | null
}

/**
 * What the agent of this name goes out for. A call that waited can come again without the lines behind its prompt, as past a
 * compaction, and its entry in the ledger holds them; one that says itself what it is for goes by that alone. Whoever takes
 * another's place takes over its harm and what it was asked about too. Whoever reads how the work is made has nothing of a
 * check.
 */
async function errandOf({ files }: Progress, name: string, behind: string): Promise<Errand> {
  const given = errandIn(behind)
  const [ledger, agents] = await Promise.all([files.ledger(), files.agents()])
  const waited = openEntries(ledger.items).findLast((entry) => entry.kind === 'dispatch' && entry.agent === name)?.errand
  const where = given.where || (waited?.where ?? '')
  const saysWhat = [given.harm, given.asks, given.further, given.succeeds].some((one) => one !== null)
  const { harm, asks, further, succeeds } = saysWhat ? given : (waited ?? given)
  if (asks !== null) return { where, harm: null, asks, further: null, succeeds: null }
  const older = agents.items.find(({ value }) => value.name === succeeds)?.value.errand
  return {
    where,
    harm: harm ?? older?.harm ?? null,
    asks,
    further: further ?? older?.further ?? null,
    succeeds,
  }
}

/**
 * Why a large check of this session waits, or `null` once somebody has answered on how the work is made since the last check of
 * all, from which its lines are counted. Where another check of all went out since, as past this refusal, nothing holds the
 * others.
 */
async function whyUnread($: EngineInterface, { session, checked }: Progress): Promise<string | null> {
  const { looks, checkers, readers, read } = await checked()
  const last = wholeLooks(looks).at(-1)
  const isSince = (at = ''): boolean => last === undefined || Date.parse(at) > Date.parse(last.askedAt)
  const isOwn = (one: Helper): boolean => one.session === session.name
  if ((read !== null && isSince(read.at)) || checkers.some((one) => isOwn(one) && !hasOneHarm(one) && isSince(one.dispatchedAt))) return null
  const atWork = await Promise.all(readers.filter(isOwn).map(async (one) => ((await runs($, one)) ? [one.name] : [])))
  return checkTexts.unread(atWork.flat()[0] ?? null)
}

/**
 * Writes the order anew at each call, since what was built goes on while a call waits. A first check that covers no change,
 * with nothing behind its prompt, gets none, and the answer is `null`: whoever reads how the work is made then reads all of
 * it. Only for an agent that has not started.
 */
export function writeCheckOrder(
  $: EngineInterface,
  scope: Scope,
  live: Live,
  { name, behind }: { readonly name: string; readonly behind: string },
): Promise<CheckOrder | null> {
  return step(checkSteps.writeOrder, async () => {
    const { workspace } = scope.place
    const { folder, work, session } = live
    const progress = progressOf($, workspace, live)
    const [request, rulings, commit, browser] = await Promise.all([
      readText($, requestFile(folder)),
      readLines($, rulingsFile(folder), asRuling),
      progress.tip(),
      lookForBrowser($),
    ])
    // An order without their words would have somebody check what nobody asked for.
    if (request.kind !== 'found') throw new Error(request.kind === 'unreadable' ? request.file.cause : request.kind)
    const errand = await errandOf(progress, name, behind)
    const { where, harm, succeeds } = errand
    const isToRead = errand.asks !== null
    const left = succeeds === null ? null : await leftBy($, progress, succeeds)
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
    const span = isInCommit ? await progress.changes(base, commit) : null
    const settings = settingsPath(scope, 'project')
    const ownFile = settings.slice(workspace.length + 1)
    // The program reads the file as it lies in the folder, so its word counts for the commit only where the two are one.
    const listed = span?.paths.includes(ownFile) === true && (await $.fs.exists(settings)) ? await listStatus($, workspace, [...eachFile, '--', ownFile]) : null
    const isRead = listed?.kind === 'done' && listed.changes.length === 0
    // The full path, since a file that is in no commit is missing in the agent's copy.
    const goals = `${workspace}/.claude/orchestra/goals.md`
    const hasGoals = harm === null && (await $.fs.exists(goals))
    const last = isInCommit && left === null ? await seenBefore(progress, harm !== null) : null
    const seen = last === commit ? null : last
    const checked = wholeLooks((await progress.checked()).looks).at(-1)?.commit ?? null
    // What a check has to look at.
    const size = isInCommit && !isToRead ? (await progress.changes(checked ?? base, commit)).size : 0
    if (!isToRead && checked === null && left === null && span?.paths.length === 0 && where === '') return null
    const isToFollow = (size > linesOfLargeCheck || namesKept(where)) && harm === null && left === null
    const browserPath = browser?.kind === 'found' ? browser.browser.path : null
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
      ...(isToRead ? [texts.howMade, texts.closing(browserPath)] : [...taskOf(errand, { left, seen, commit, hasTests: span?.paths.some(isTest) === true }), texts.answer(browserPath)]),
    ]
    const text = `${parts.join('\n\n')}\n`
    const unwritten = endUnwritten(await writeText($, scope, briefFile(folder, name), text))
    if (unwritten !== null) throw new Error(unwritten.text)
    return {
      text,
      errand,
      commit: isInCommit ? commit : null,
      unread: size > linesOfLargeCheck && left === null ? await whyUnread($, progress) : null,
      grown: size > mostLines ? checkTexts.grown(size, checked !== null) : null,
    }
  })
}

/** Each hash in a text, whole or as short as Git prints one, which are seven signs at least. */
const hashesIn = (text: string): readonly string[] => text.match(/\b[0-9a-f]{7,40}\b/g) ?? []

/**
 * The commit somebody who checked looked at in a round: at first that of the order, and later the one that the message names:
 * of several where the branch stands, or else the last. Where it names none, the newest there was as it went out, since what
 * was committed while they looked was never shown to them. `null` where the result is in no commit.
 */
export async function commitOfRound($: EngineInterface, { place }: Scope, folder: string, name: string, round: number): Promise<string | null> {
  const record = await readJson($, recordFile(folder, name), asHelper)
  const ordered = record.kind === 'found' ? (record.value.reads ?? null) : null
  if (round === 1 || ordered === null) return ordered
  const last = (await messagesTo($, folder, name)).at(-1)
  const [head, ...named] = await Promise.all(['HEAD', ...hashesIn(last?.text ?? '')].map((one) => commitAt($, place.workspace, one)))
  const known = named.filter((commit) => commit !== null)
  if (known.length > 0 || last === undefined) return (known.includes(head ?? '') ? head : known.at(-1)) ?? head ?? null
  const since = await ask($, place.workspace, ['log', '--format=%cI %H', `${ordered}..HEAD`])
  const sent = Date.parse(last.at)
  const made = since.split('\n').map((line) => line.split(' ')).find(([at = '']) => Date.parse(at) <= sent)
  return made?.[1] ?? ordered
}

/** Each hash of a commit that an agent was given, letter for letter, in its order or in a message to it. */
export async function commitsGivenTo($: EngineInterface, folder: string, name: string): Promise<readonly string[]> {
  const [order, messages] = await Promise.all([readText($, briefFile(folder, name)), messagesTo($, folder, name)])
  return [...(order.kind === 'found' ? [order.value] : []), ...messages.map(({ text }) => text)].flatMap(hashesIn)
}
