// Opens a work: a new one, one that ended and gets a later wish or its next stage, a wish on the way, or one that goes on in
// this conversation. Only the last leaves `wishAt`, `from` and the level as they are.
import type { EngineInterface } from 'claude-code'
import type { Said } from '../../types/index.d.ts'
import { isAtWish, looksAtWish, reportsOf, unreadShares, wholeLooks } from '../core/check.ts'
import { numberedName, refuseName } from '../core/names.ts'
import type { Answer, ToolForm } from '../core/types.ts'
import { answersFile, type Check, holderOf, type Level, type Work } from '../core/work.ts'
import { findChecking } from '../io/agents.ts'
import { branchOf, checkedOut, isBranch, placeWork } from '../io/branches.ts'
import { callForAll, callToCheck, sayLook } from '../io/check-call.ts'
import { askCredits } from '../io/credits.ts'
import { excludeCopies } from '../io/exclude-line.ts'
import { judgeFolder } from '../io/folder.ts'
import { commitAt } from '../io/git.ts'
import { setUpGit } from '../io/git-setup.ts'
import { settleLooks } from '../io/looks.ts'
import { writeSaidBefore } from '../io/said.ts'
import { findFolder, readTime } from '../io/scope.ts'
import { readSettings } from '../io/settings.ts'
import { addLines, FileTrouble, findLastWork, readWork, takeFolder, takeWork, workFolder } from '../io/store.ts'
import { readWeek } from '../io/usage.ts'
import { maskWords } from '../io/words.ts'
import { awayTexts } from '../text/away.ts'
import { checkTexts } from '../text/check.ts'
import { workTexts } from '../text/work.ts'
import { sayUnasked } from './gate.ts'

export const openForm: ToolForm = {
  name: 'open',
  summary: 'Opens a work, goes on with one, or takes a further wish into it',
  input: {
    type: 'object',
    properties: {
      work: {
        type: 'string',
        minLength: 1,
        description: 'Its name: one to three words in lower-case letters and digits, joined by hyphens.',
      },
      kind: {
        enum: ['build', 'question'],
        description: 'A review or an answer, which changes nothing, is `question`. Without it, what the work was, and `build` for a new one.',
      },
      way: {
        enum: ['simple', 'thorough'],
        description: 'The level it is checked at. Without it, the one the person set, or else simple; a wish keeps that of its work.',
      },
      unchecked: {
        type: 'boolean',
        description:
          'True where only a few words or a single thing of the look change, and no number that something reckons with, so that nobody checks this wish.',
      },
      wish: { type: 'boolean', description: 'True where they want something new in a work that is open.' },
      agreed: {
        type: 'string',
        minLength: 1,
        description:
          'What is not written down by itself, whole: what they wrote before they typed the start and still want, in their own words, and what they said yes to and did not write, such as a plan or the list of parts. Also in a work that is open.',
      },
      notSynced: { type: 'boolean', description: 'True once they said that no service syncs this folder.' },
    },
    required: ['work'],
    additionalProperties: false,
  },
}

export interface OpenInput {
  readonly work: string
  readonly kind?: Work['kind']
  readonly way?: 'simple' | 'thorough'
  readonly unchecked?: boolean
  readonly wish?: boolean
  readonly agreed?: string
  readonly notSynced?: boolean
}

const refuse = (text: string): Answer => ({ isDone: false, text })

export async function open($: EngineInterface, input: OpenInput): Promise<Answer> {
  const misnamed = refuseName(input.work)
  if (misnamed !== null) return refuse(misnamed)
  const folder = await findFolder($)
  const { name, old } = await findMeant($, input.work, folder)
  const isOpen = old?.endedAt === null
  // What was built stays to be checked, also where they ask something on the way.
  const kind = isOpen && old.kind === 'build' ? 'build' : (input.kind ?? old?.kind ?? 'build')
  const said: (string | null)[] = []
  if (kind === 'build') {
    const stand = await judgeFolder($, folder, input.notSynced)
    if (stand.kind === 'refused' || stand.kind === 'unsettled') return refuse(stand.why)
    if (stand.kind === 'needsGit') {
      const made = await setUpGit($, folder)
      if (!made.isDone) return refuse(made.why)
      said.push(...made.said)
    }
  }
  await excludeCopies($, folder)

  const now = await readTime($)
  const own = await $.session.id()
  const { values } = await readSettings($, folder, old)
  const set = values.thoroughness === 'thorough' ? 'thorough' : 'simple'
  const here = await checkedOut($, folder)
  const week = await readWeek($)
  // The end of a work ends no absence.
  const awaySince = (await findLastWork($))?.awaySince ?? null
  if (old !== null) await settleLooks($, old)
  // The looks of a review say nothing of what is built behind it.
  const isFirstBuilt = kind === 'build' && old?.kind !== 'build'
  const isWish = isOpen && (input.wish === true || isFirstBuilt)
  const begins = isFirstBuilt ? 'new' : isOpen ? 'no' : 'again'
  // The branch of the work itself, on which a later wish finds the folder, is none that it goes back to.
  const stoodOn = old !== null && (begins === 'no' || here === branchOf(old)) ? old.stoodOn : here
  const place = kind === 'build' ? await placeWork($, { folder, name, stoodOn, branch: old?.branch ?? null }, begins) : null
  const start = { from: place?.from ?? (await commitAt($, folder, 'HEAD')), stoodOn, branch: place?.branch ?? null }
  const work = await takeWork($, name, (was) => {
    const taken = { kind, workedAt: now, stoppedAt: null, ...(was !== null && holderOf(was) === own ? {} : { title: null }) }
    if (was?.endedAt === null)
      return { ...was, ...taken, ...(isWish ? takeWish(was, kind, input, set, now) : {}), ...(begins === 'no' ? {} : start) }
    const begun = {
      ...taken,
      ...start,
      level: levelOf(input, set),
      wishAt: now,
      isStage: was !== null && was.nextStage !== null,
      // What they said for the work alone ends with it, and a next stage is the same work.
      settings: was !== null && was.nextStage !== null ? was.settings : {},
      awaySince,
      told: [],
      mayUseCredits: null,
      weekAt: week.kind === 'read' ? week.percent : null,
      endedAt: null,
      nextStage: null,
      leftToDo: null,
    }
    if (was !== null) return { ...was, ...begun }
    const unlooked = { checks: [], gateAt: null, gateSeconds: null }
    return { format: 2, name, folder, conversations: [], gaveWayTo: null, title: null, ...unlooked, ...begun }
  })
  if (kind === 'build') await takeFolder($, folder, name)
  await writeSaidBefore($, name)
  const path = answersFile(await workFolder($, name))
  if (input.agreed !== undefined) {
    const line: Said = { at: now, by: 'agreed', key: null, question: null, words: (await maskWords($, input.agreed)).text }
    await addLines($, path, [line])
  }
  if (old?.stoppedAt != null) $.ui.log(workTexts.goesOnShown, { to: 'transcript' })
  if (old === null) {
    const { value: mode = '' } = await $.state.get({ plugin: 'engine', key: 'mode' })
    $.ui.log(workTexts.begins(mode === 'default' || mode === 'acceptEdits'), { to: 'transcript' })
  }
  const checking = await findChecking($, work.checks)
  const isChecking = checking.some(({ errand }) => errand === 'all')
  // A check that is still to go out covers such a wish too.
  const isUnseen = levelOf(input, set) === 'unchecked' && (isChecking || looksAtWish(work).length > 0)
  const isTakenOver = old !== null && holderOf(old) !== own
  said.push(
    isOpen
      ? isWish
        ? workTexts.wishTaken(name, isUnseen ? 'unchecked' : work.level)
        : workTexts.goesOn(name)
      : workTexts.opened(name, work.level),
    name === input.work ? null : workTexts.nameTaken(input.work, name),
    workTexts.answers(path),
    place === null ? workTexts.needsBuild : place.said,
    await askCredits($, work),
    ...(kind === 'question' ? await sayReview($, work, checking, isWish && levelOf(input, set) !== 'unchecked') : [isChecking ? checkTexts.isChecking : await sayCheck($, work)]),
    kind === 'build' ? await sayUnasked($, work) : null,
    isTakenOver && work.awaySince !== null ? awayTexts.forClaude(work.awaySince) : null,
  )
  return { isDone: true, text: said.filter((one) => one !== null).join('\n') }
}

const levels: readonly Level[] = ['unchecked', 'simple', 'thorough']
const higherOf = (one: Level, other: Level): Level => (levels.indexOf(one) < levels.indexOf(other) ? other : one)

/** The level of a new work or a later wish. `set` is the person's own. */
function levelOf({ way, unchecked }: OpenInput, set: Level): Level {
  return unchecked === true && way !== 'thorough' && set !== 'thorough' ? 'unchecked' : (way ?? set)
}

/**
 * What a wish on the way changes. One that nobody checks changes nothing, so that what was due before it stays due. The state
 * before stays until somebody has looked at all of it, and is then that look's commit (`settleLooks` moves it for a look that
 * ends behind the wish). What still has to be looked at keeps its level, also where the wish alone would need less.
 */
function takeWish(work: Work, kind: Work['kind'], input: OpenInput, set: Level, now: string): Partial<Work> {
  const wanted = levelOf(input, set)
  if (wanted === 'unchecked' && work.kind === kind) return {}
  const seen = looksAtWish(work).at(-1)
  const isFree = work.kind === 'question' || seen !== undefined
  const isGiven = input.way !== undefined || wanted === 'unchecked'
  const level = isFree && isGiven ? wanted : higherOf(work.level, wanted)
  // In a review it adds to what is read.
  if (kind === 'question') return { level }
  return { wishAt: now, isStage: work.isStage && seen === undefined, from: seen?.commit ?? work.from, level }
}

/**
 * The work that a name means here, or the first name for a new one that no work and no branch has, since its branch gets the
 * same. One that ended is meant where a stage of it waits or this conversation had it: nobody else has seen it, and its checker
 * would take last month's wishes for those of today.
 */
async function findMeant(
  $: EngineInterface,
  wanted: string,
  folder: string,
): Promise<{ readonly name: string; readonly old: Work | null }> {
  const own = await $.session.id()
  for (let number = 1; ; number += 1) {
    const name = numberedName(wanted, number)
    const read = await readWork($, name)
    if (read.kind === 'unreadable') throw new FileTrouble(read.why)
    if (read.kind === 'missing') {
      if (await isBranch($, folder, name)) continue
      return { name, old: null }
    }
    const { folder: its, endedAt, nextStage, conversations } = read.value
    if (its === folder && (endedAt === null || nextStage !== null || conversations.includes(own))) return { name, old: read.value }
  }
}

/**
 * What of a review is still to be read, by whom, and what was found so far. `checking` are the agents at work, and `isMore` is
 * whether a wish wants more of it read.
 */
async function sayReview($: EngineInterface, work: Work, checking: readonly Check[], isMore: boolean): Promise<readonly string[]> {
  const unread = unreadShares(work, checking)
  const call = await callToCheck($, work, undefined)
  const reports = reportsOf(await workFolder($, work.name), work.checks, (look) => isAtWish(work, look))
  const isNew = work.level !== 'unchecked' && (isMore || !work.checks.some(({ looks }) => looks.some(({ askedAt }) => askedAt >= work.wishAt)))
  return [
    ...(unread.length === 0 ? [] : [checkTexts.unreadShares(unread), checkTexts.giveAgain(call)]),
    ...(isNew ? [checkTexts.callForReview(call)] : []),
    ...(checking.length === 0 ? [] : [checkTexts.isChecking]),
    ...(reports.length === 0 ? [] : [workTexts.wasReviewed(reports)]),
  ]
}

/**
 * Who checks what is built next: a new agent, or one who knows the work, by a message. Before that stands what was found on the
 * way, such as by whoever read how it is made: a conversation that takes the work over has not seen it.
 */
async function sayCheck($: EngineInterface, work: Work): Promise<string | null> {
  if (work.level === 'unchecked') return null
  const folder = await workFolder($, work.name)
  if (looksAtWish(work).length > 0) return workTexts.wasChecked(reportsOf(folder, work.checks))
  const found = reportsOf(folder, work.checks, (look) => isAtWish(work, look))
  const last = wholeLooks(work).at(-1)
  // A stage is far larger than a wish that somebody who knows the work looks at.
  const isWhole = last === undefined || work.isStage
  const next = isWhole ? checkTexts.makeCall(await callForAll($, work, work.from)) : await sayLook($, work, last.agentId)
  return found.length === 0 ? next : `${workTexts.wasFound(found)}\n${next}`
}
