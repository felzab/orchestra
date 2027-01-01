// Ends a work: what keeps it open, the copies of its checks, the recorded end, and the facts for the closing message.
import type { EngineInterface } from 'claude-code'
import { type Due, isAnswered, isAtWish, isReadSince, looksAtWish, reportsOf, spanOfCheck, unreadShares } from '../core/check.ts'
import { checkType } from '../core/names.ts'
import type { Answer, ToolForm } from '../core/types.ts'
import type { Work } from '../core/work.ts'
import { findRunning } from '../io/agents.ts'
import { findWaitingPage } from '../io/asked.ts'
import { sayEnding, sayReturn, seeBranch } from '../io/branches.ts'
import { readUnchecked, type Unchecked } from '../io/changed-count.ts'
import { callForAll, callInPlace, callToCheck, isToBeReplaced, sayLook } from '../io/check-call.ts'
import { commitAt, looseFiles } from '../io/git.ts'
import { settleLooks } from '../io/looks.ts'
import { removeCopies } from '../io/remove-tree.ts'
import { findOpenQuestions } from '../io/said.ts'
import { findFolder, readTime } from '../io/scope.ts'
import { changeWork, findOwnWork, readWork, workFolder } from '../io/store.ts'
import { readWeek } from '../io/usage.ts'
import { maskWords } from '../io/words.ts'
import { checkTexts } from '../text/check.ts'
import { endTexts } from '../text/end.ts'
import { whyUngated } from './gate.ts'

export const endForm: ToolForm = {
  name: 'end',
  summary: 'Ends the work, once it is checked, and says what the closing message has to name',
  input: {
    type: 'object',
    properties: {
      leftToDo: { type: 'string', minLength: 1, description: 'What the person still has to do, in one sentence.' },
      nextStage: {
        type: 'string',
        minLength: 1,
        description: 'What the next stage builds and what it waits for, in a sentence.',
      },
      endsWork: {
        type: 'string',
        minLength: 1,
        description: "The person's words that the work ends here, though something of it is not done or not checked.",
      },
      work: {
        type: 'string',
        minLength: 1,
        description: 'Only beside endsWork, for a next stage they no longer want: the name of the work that ended before it.',
      },
    },
    additionalProperties: false,
  },
}

export interface EndInput {
  readonly leftToDo?: string
  readonly nextStage?: string
  readonly endsWork?: string
  readonly work?: string
}

/** What of a work was named as opened by nobody: the same call again ends it. */
const named = new Map<string, string>()

const refuse = (text: string): Answer => ({ isDone: false, text })

export async function end($: EngineInterface, { leftToDo, nextStage, endsWork, work: ofStage }: EndInput): Promise<Answer> {
  const held = await findOwnWork($)
  if (ofStage !== undefined && endsWork !== undefined && ofStage !== held?.name) return dropStage($, ofStage)
  if (held === null) return refuse(endTexts.noWork)
  const work = await settleLooks($, held)
  const isByTheirWords = endsWork !== undefined
  const isChecking = (await findRunning($)).some(({ type }) => type === checkType)
  if (isChecking) return refuse(endTexts.stillChecking)
  const unchecked = await readUnchecked($, work)
  if (!isByTheirWords && work.kind === 'build') {
    const bar =
      (await sayReturn($, work)) ??
      (unchecked.due === null
        ? await whyUngated($, work, await commitAt($, work.folder, 'HEAD'))
        : await sayDue($, work, unchecked.due, unchecked))
    if (bar !== null) return refuse(bar)
  }

  const [page, questions] = await Promise.all([findWaitingPage($, work.name), findOpenQuestions($, work.name)])
  const waiting = [...(page === null ? [] : [endTexts.page(page.title, page.at)]), ...questions.flatMap(({ question }) => question ?? [])]

  const unread = unreadShares(work, [])
  const left = work.checks.flatMap((check) => {
    const { agentId, looks } = check
    const files = looks.findLast(isAnswered)?.notOpened ?? null
    // Whoever took its place was told to read them, and names in its own answer what is left.
    const isHandedOn = Boolean(files) && work.checks.some((later) => later.inPlaceOf === agentId && later.looks.some(isAnswered))
    return files === null || isHandedOn || isReadSince(work, check) ? [] : [checkTexts.notOpened(agentId, files)]
  })
  if (unread.length > 0) left.push(checkTexts.unreadShares(unread), checkTexts.giveAgain(await callToCheck($, work, undefined)))
  if (!isByTheirWords && left.length > 0 && named.get(work.name) !== left.join('\n')) {
    named.set(work.name, left.join('\n'))
    return refuse(checkTexts.leftUnread(left))
  }

  // Before the end is recorded: a call that was cut off here is made good by the next one, which finds the work open.
  const loose = await looseFiles($, work.folder)
  const copies = await removeCopies($, work)
  const kept = async (words: string | undefined): Promise<string | null> =>
    words === undefined ? null : (await maskWords($, words)).text
  const fields = {
    endedAt: await readTime($),
    branch: await seeBranch($, work),
    nextStage: await kept(nextStage),
    // No later start would name what they have not answered.
    leftToDo: await kept(waiting.length === 0 ? leftToDo : [leftToDo ?? '', endTexts.unanswered(waiting)].join(' ').trim()),
  }
  if ((await changeWork($, work.name, () => fields)) === null) return refuse(endTexts.takenOver)

  const week = await readWeek($)
  const said = [
    endTexts.ended(work.name),
    ...(await sayChecked($, work, unchecked)),
    ...(unread.length === 0 ? [] : [checkTexts.unreadShares(unread), endTexts.saysUnread]),
    waiting.length === 0 ? null : endTexts.waiting(waiting),
    loose.length === 0 ? null : endTexts.loose(loose),
    // Below the share it began with stands another week.
    week.kind === 'read' && work.weekAt !== null && week.percent >= work.weekAt ? endTexts.ofWeek(week.percent - work.weekAt) : null,
    ...copies,
    work.kind === 'build' ? await sayEnding($, work, isByTheirWords) : null,
    nextStage === undefined ? null : endTexts.stage(work.name),
  ]
  return { isDone: true, text: said.filter((one) => one !== null).join('\n') }
}

/** Takes the next stage of a work that has ended away, which the person no longer wants. */
async function dropStage($: EngineInterface, name: string): Promise<Answer> {
  const read = await readWork($, name)
  const waits = read.kind === 'found' && read.value.endedAt !== null && read.value.nextStage !== null
  if (!waits || read.value.folder !== (await findFolder($))) return refuse(endTexts.noStage(name))
  await changeWork($, name, () => ({ nextStage: null }))
  return { isDone: true, text: endTexts.stageDropped(name) }
}

/** What is still to be checked, with the call or the message that has it checked. */
async function sayDue($: EngineInterface, work: Work, due: Due, { since }: Unchecked): Promise<string> {
  switch (due.kind) {
    case 'all':
      return checkTexts.notChecked(await callForAll($, work, due.from))
    case 'part':
      return checkTexts.partNotChecked(await callToCheck($, work, due.from, [checkTexts.furtherPart]))
    case 'beside':
      return checkTexts.beside[due.harm](
        await callToCheck($, work, spanOfCheck(work)?.from ?? work.from, due.harm === 'own' ? [] : [checkTexts.missingHarm]),
      )
    case 'wish':
      return checkTexts.wishNotSeen(await sayLook($, work, due.agentId))
    case 'correction': {
      const checker = work.checks.find(({ agentId }) => agentId === due.agentId)
      if (checker !== undefined && (await isToBeReplaced($, work, checker))) {
        return checkTexts.correctionInPlace(await callInPlace($, work, checker, false))
      }
      return checkTexts.correctionNotSeen(due.agentId, since === null || since.hasUncounted ? null : since.lines)
    }
  }
}

/** Who checked the last wish, what they found, and what nobody has looked at since. */
async function sayChecked($: EngineInterface, work: Work, { since }: Unchecked): Promise<readonly string[]> {
  if (work.kind === 'question' && looksAtWish(work).length === 0) return []
  const answered = work.checks.filter(({ errand, looks }) => errand !== 'made' && looks.some((look) => isAtWish(work, look)))
  const count = answered.filter(({ errand }) => errand === 'all').length
  const reports = reportsOf(await workFolder($, work.name), answered, (look) => isAtWish(work, look))
  const said = [count === 0 ? endTexts.notChecked : endTexts.checked(count, answered.length - count)]
  if (reports.length > 0) said.push(endTexts.reports(reports, work.kind === 'build'))
  if (since === null) return said
  if (since.files > 0) said.push(endTexts.since(since.hasUncounted ? null : since.lines, since.files, count > 0))
  else if (count > 0) said.push(endTexts.nothingSince)
  return said
}
