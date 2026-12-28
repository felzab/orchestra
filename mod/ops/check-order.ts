// The order of whoever checks a work that has no plan. Nobody calls for it: it is written as the agent goes out, so that it
// names what stands by then.
import type { EngineInterface } from 'claude-code'
import { countLines } from '../core/changed-lines.ts'
import { isLockFile, isTest } from '../core/file-kinds.ts'
import { agentCallOf } from '../core/model.ts'
import { lineOf, readFacts, succeedsIn } from '../core/order.ts'
import { agentsFolder, briefFile, logFolder, messagesFile, planFile, reportPage, reportsFolder, requestFile, rulingsFile, scratchFolder, sessionCacheFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asPlan, asReport, asRuling, type Session } from '../core/records.ts'
import { isChecker, isCheckName, isSimple, type Look, lookOf } from '../core/simple.ts'
import { standingRulings } from '../core/sources.ts'
import type { Scope } from '../core/types.ts'
import { readOrders } from '../io/agents.ts'
import { behindDashes, changedPaths, countByPath } from '../io/changed-count.ts'
import { readSettings, settingsPath } from '../io/config.ts'
import { listStatus } from '../io/commit-own.ts'
import { ask, commitAt, isIn } from '../io/git.ts'
import { historyOf } from '../io/history.ts'
import type { Live } from '../io/holder.ts'
import { messagesOf } from '../io/messages.ts'
import { readEntries, readJson, readLines, readText, writeText } from '../io/store.ts'
import { endUnwritten, step } from '../io/work.ts'
import { mostLines, checkOrderTexts as texts, linesOfLargeCheck, simpleSteps, simpleTexts, headTexts } from '../text/simple.ts'
import { lookForBrowser } from './render.ts'

/**
 * The `Agent` call that sends somebody out to check the work, whose order is written as the call is made. `behind` is a line
 * for that order, which stands behind the prompt as one that Claude writes there does.
 */
export async function callOfCheck($: EngineInterface, scope: Scope, { folder, session }: Pick<Live, 'folder' | 'session'>, name: string, behind: string | null = null): Promise<string> {
  const [{ layers }, history] = await Promise.all([readSettings($, scope), historyOf($, scope.place.workspace)])
  const ordered = { name, job: 'check', item: session.name, path: briefFile(folder, name), hasTree: history.git === 'yes', layers } as const
  const made = agentCallOf(ordered)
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
export const linesBehind = (prompt: string, given: string): string | null => {
  const own = (prompt.startsWith(given) ? prompt.slice(given.length) : prompt).trim()
  return own === '' ? null : own
}

/** Whether an agent of this name goes out to check a work without a plan. */
export async function isCheckOf($: EngineInterface, { folder, kind }: Pick<Live, 'folder' | 'kind'>, name: string): Promise<boolean> {
  if (!isCheckName(name)) return false
  const plan = await readJson($, planFile(folder), asPlan)
  return plan.kind === 'missing' && isSimple({ kind }, null)
}

/** The one harm that the order of this agent is about, or `null` for whoever checks all of it. */
async function harmOf($: EngineInterface, folder: string, name: string): Promise<string | null> {
  const order = await readText($, briefFile(folder, name))
  return order.kind === 'found' ? (texts.harmIn.exec(order.value)?.[1] ?? null) : null
}

/**
 * Whether `end` had this agent sent out for what was built after an earlier check, which its order says, or the one in whose
 * place it stands.
 */
export async function isFurtherCheck($: EngineInterface, folder: string, name: string): Promise<boolean> {
  const { items } = await readOrders($, folder)
  const line = lineOf(items, name)
  return items.some((one) => line.includes(one.name) && texts.isFurther.test(one.text))
}

/** What an agent that checked has reported: the page of each round, and the commit it looked at last, or `null` for none. */
export async function reportedBy($: EngineInterface, folder: string, name: string): Promise<{ readonly pages: readonly string[]; readonly seen: string | null }> {
  const { items } = await readEntries($, reportsFolder(folder), asReport)
  const looks = items.flatMap(({ value }) => ('unstructured' in value && value.name === name ? [lookOf(value)] : [])).sort((one, other) => one.round - other.round)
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
  const all = helpers.items.map(({ value }) => value)
  const checkers = all.filter(isChecker)
  const own = checkers.filter((one) => one.session === session.name).map(({ name }) => name)
  const names = checkers.map(({ name }) => name)
  const inPlace = checkers.filter(({ succeeds = null }) => succeeds !== null).map(({ name }) => name)
  const ofSession = log.items.filter((line) => line.session === session.name)
  const looks = await Promise.all(
    reports.items.flatMap(({ value }): readonly Promise<Asked>[] => {
      const { name, round, at } = value
      const message = ofSession.find((line) => line.kind === 'messaged' && line.agent === name && line.round === round)
      if (!('unstructured' in value) || !(own.includes(name) || (names.includes(name) && message !== undefined))) return []
      const askedAt = message?.at ?? checkers.find((one) => one.name === name)?.dispatchedAt ?? at
      return [harmOf($, folder, name).then((harm) => ({ ...lookOf(value), askedAt, isOneHarm: harm !== null, isAgain: round > 1 || inPlace.includes(name) }))]
    }),
  )
  // Two calls of one message go out within a second, and whoever of them answers first is not the first for that.
  const byName = (one: Asked, other: Asked): number => one.name.localeCompare(other.name, 'en', { numeric: true })
  return {
    looks: looks.sort((one, other) => Date.parse(one.askedAt) - Date.parse(other.askedAt) || byName(one, other) || Date.parse(one.at) - Date.parse(other.at)),
    wishAt: ofSession.findLast((line) => line.kind === 'wentOn' && line.operation === 'open')?.at ?? null,
    checkers,
    lines: log.items,
    /** Whether somebody went out in this session, and not a message alone, also where that one went to somebody in their place. */
    isByNew: own.some((name) => !inPlace.includes(name)),
    all,
    unreadable: [...helpers.unreadable, ...reports.unreadable, ...log.unreadable],
  }
}

/**
 * Which of these paths, seen from the folder, one of these agents was told of, by name or by a folder it lies in: in the
 * lines of its order on where the result is, or in a message. The person's own words tell nobody where to look.
 */
export async function findTold($: EngineInterface, { place: { workspace } }: Pick<Scope, 'place'>, folder: string, names: readonly string[], paths: readonly string[]): Promise<readonly string[]> {
  if (paths.length === 0) return []
  const told = await Promise.all(
    names.map(async (name) => {
      const [order, messages] = await Promise.all([readText($, briefFile(folder, name)), readText($, messagesFile(folder, name))])
      return [...(order.kind === 'found' ? [texts.whereIn(order.value)] : []), ...(messages.kind === 'found' ? messagesOf(messages.value).map(({ text }) => text) : [])]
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

/** Those of these agents that did not go out for one harm alone, so that they know all of the work. */
export async function withoutHarm<T extends { readonly name: string }>($: EngineInterface, folder: string, helpers: readonly T[]): Promise<readonly T[]> {
  const harms = await Promise.all(helpers.map(({ name }) => harmOf($, folder, name)))
  return helpers.filter((_one, index) => harms[index] === null)
}

/**
 * The commit that whoever checked the work last had seen, in whichever session, or `null` where nobody did or no commit held
 * the result. One who had a harm alone has checked nothing whole, so each of the two kinds counts for its own.
 */
async function seenBefore($: EngineInterface, folder: string, isOneHarm: boolean): Promise<string | null> {
  const [helpers, reports] = await Promise.all([readEntries($, agentsFolder(folder), asHelper), readEntries($, reportsFolder(folder), asReport)])
  const checkers = helpers.items.map(({ value }) => value).filter(isChecker)
  const whole = (await withoutHarm($, folder, checkers)).map(({ name }) => name)
  const names = checkers.map(({ name }) => name).filter((name) => whole.includes(name) !== isOneHarm)
  const looks = reports.items.flatMap(({ value }) => ('unstructured' in value && names.includes(value.name) ? [lookOf(value)] : []))
  return looks.sort((one, other) => Date.parse(one.at) - Date.parse(other.at)).findLast(({ commit }) => commit !== null)?.commit ?? null
}

/** What in this file of settings does not count, each in one sentence. */
async function faultsIn($: EngineInterface, scope: Scope, file: string): Promise<readonly string[]> {
  const { refused, ignored } = await readSettings($, scope)
  return [...refused, ...ignored].filter(({ path }) => path === file).map(({ text }) => text)
}

/** What whoever goes out in the place of this agent takes up: its reports, the commit it saw last and the last message to it. */
async function leftBy($: EngineInterface, folder: string, name: string) {
  const [{ pages, seen }, file] = await Promise.all([reportedBy($, folder, name), readText($, messagesFile(folder, name))])
  const message = file.kind === 'found' ? messagesOf(file.value).at(-1)?.text : undefined
  // Without them they would check a part and take it for all.
  if (seen === null || message === undefined) throw new Error(`the report of ${name} or the message to it is gone`)
  return { name, pages, seen, message }
}

/**
 * Writes the order anew at each call, since what was built goes on while a call waits, and gives what the answer to the call
 * says besides. A first check that covers no change, with nothing behind its prompt, gets none, and the answer is `null`.
 * Only for an agent that has not started.
 */
export function writeCheckOrder(
  $: EngineInterface,
  scope: Scope,
  { folder, work, session }: Live,
  { name, notes }: { readonly name: string; readonly notes: string | null },
): Promise<{ readonly grown: string | null } | null> {
  return step(simpleSteps.writeOrder, async () => {
    const { workspace } = scope.place
    const [request, rulings, commit, browser] = await Promise.all([
      readText($, requestFile(folder)),
      readLines($, rulingsFile(folder), asRuling),
      tipOfSession($, workspace, session),
      lookForBrowser($),
    ])
    // An order without their words would have somebody check what nobody asked for.
    if (request.kind !== 'found') throw new Error(request.kind === 'unreadable' ? request.file.cause : request.kind)
    // As with the harm below, a call that waited can come again without the line.
    const old = await readText($, briefFile(folder, name))
    const older = texts.placeBehind.exec(notes ?? '')?.[1] ?? (old.kind === 'found' ? succeedsIn(old.value) : null)
    const own = (notes ?? '').replace(texts.placeBehind, '')
    const [, before = own, given] = texts.harmBehind.exec(own) ?? []
    const where = before.trim()
    // A call that waited can come again without the harm, as past a compaction, and the order it wrote then holds it.
    const harm = given?.replace(/\s+/g, ' ') ?? (await harmOf($, folder, name)) ?? (older === null ? null : await harmOf($, folder, older))
    const left = older === null ? null : await leftBy($, folder, older)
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
    const listed = span?.paths.includes(ownFile) === true && (await $.fs.exists(settings)) ? await listStatus($, workspace, '--', ownFile) : null
    const isRead = listed?.kind === 'done' && listed.changes.length === 0
    // The full path, since a file that is in no commit is missing in the agent's copy.
    const goals = `${workspace}/.claude/orchestra/goals.md`
    const hasGoals = harm === null && (await $.fs.exists(goals))
    const last = isInCommit && left === null ? await seenBefore($, folder, harm !== null) : null
    const seen = last === commit ? null : last
    const checked = (await readLooks($, { folder, session })).looks.findLast(({ isOneHarm }) => !isOneHarm)?.commit ?? null
    const size = isInCommit ? await sizeOf($, workspace, checked ?? base, commit) : 0
    if (checked === null && left === null && span?.paths.length === 0 && where === '') return null
    const isToFollow = size > linesOfLargeCheck && harm === null && left === null && !texts.isFollowing.test(where)
    // The program reads these lines, and the agent's prompt leaves them out.
    const header = [
      ...[headTexts.agent(name), headTexts.job('check'), headTexts.item(session.name, texts.title)],
      ...(session.branch === null || commit === null ? [] : [headTexts.base(session.branch, commit)]),
      ...(isInCommit ? [headTexts.reads(commit)] : []),
      ...(left === null ? [] : [headTexts.succeeds(left.name)]),
    ]
    const parts = [
      header.join('\n'),
      texts.opening(isInCommit ? texts.commit(commit, base) : texts.noCommit(workspace, where !== ''), scratch),
      ...(where === '' ? [] : [where]),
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
    const unwritten = endUnwritten(await writeText($, scope, briefFile(folder, name), `${parts.join('\n\n')}\n`))
    if (unwritten !== null) throw new Error(unwritten.text)
    return { grown: size > mostLines ? simpleTexts.grown(size, checked !== null) : null }
  })
}

/**
 * The commit somebody who checked looked at in a round: at first that of the order, and later the one that the message names:
 * of several where the branch stands, or else the last. Where it names none, the newest there was as it went out, since what
 * was committed while they looked was never shown to them. `null` where the result is in no commit.
 */
export async function commitOfRound($: EngineInterface, { place }: Scope, folder: string, name: string, round: number): Promise<string | null> {
  const order = await readText($, briefFile(folder, name))
  const facts = order.kind === 'found' ? readFacts(order.value, name) : null
  if (round === 1 || facts?.commit == null) return facts?.commit ?? null
  const messages = await readText($, messagesFile(folder, name))
  const last = messages.kind === 'found' ? messagesOf(messages.value).at(-1) : undefined
  const [head, ...named] = await Promise.all(['HEAD', ...(last?.text.match(/\b[0-9a-f]{7,40}\b/g) ?? [])].map((one) => commitAt($, place.workspace, one)))
  const known = named.filter((commit) => commit !== null)
  if (known.length > 0 || last === undefined) return (known.includes(head ?? '') ? head : known.at(-1)) ?? head ?? null
  const since = await ask($, place.workspace, ['log', '--format=%cI %H', `${facts.commit}..HEAD`])
  const sent = Date.parse(last.at)
  const made = since.split('\n').map((line) => line.split(' ')).find(([at = '']) => Date.parse(at) <= sent)
  return made?.[1] ?? facts.commit
}

/** What was changed between two commits, in these paths alone where some are given. */
export interface Span {
  readonly base: string
  readonly commit: string
  readonly paths?: readonly string[]
}

/**
 * The paths a span changes, and how many lines, with those of a new file. A file that was only moved counts none, and
 * `hasUncounted` is whether one changed in which Git counts no lines, such as a workbook.
 */
export async function spanOf(
  $: EngineInterface,
  folder: string,
  { base, commit, paths = [] }: Span,
): Promise<{ readonly paths: readonly string[]; readonly changedLines: number; readonly hasUncounted: boolean }> {
  const counting = ['--literal-pathspecs', 'diff', '--numstat', base, commit, ...behindDashes(paths)]
  const [changed, counts] = await Promise.all([
    changedPaths($, folder, base, commit, paths),
    ask($, folder, counting, 'throws'),
  ])
  return { paths: changed, changedLines: countLines(counts), hasUncounted: /^-\t-\t/m.test(counts) }
}
