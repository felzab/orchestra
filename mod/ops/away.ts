// Counts the person as away, or as back. The button above the message box and the two commands each call one of these, and
// nothing else does: no word of theirs is read for it. What follows from it is done in mod/events/.
import type { EngineInterface } from 'claude-code'
import type { Answer } from '../core/types.ts'
import { holderOf, type Work } from '../core/work.ts'
import { findRunning } from '../io/agents.ts'
import { findFullWindow, goOnBy, noteNews, readOpenQuestions, wordWaiting } from '../io/away.ts'
import { orFault } from '../io/fault.ts'
import { closeQuestions } from '../io/said.ts'
import { readTime } from '../io/scope.ts'
import { changeWork, findLastWork, findOwnWork, readWorks } from '../io/store.ts'
import { tellModel } from '../io/tell-model.ts'
import { liftHold, readStand } from '../io/usage.ts'
import { awayTexts } from '../text/away.ts'
import { weekTexts } from '../text/week.ts'

/** A press of the button, which acts at once. A command that is typed while Claude works waits for the end of the turn. */
export interface Press {
  /** What stands on the button. */
  readonly label: string
  /** Whether a turn runs. */
  readonly isWorking: boolean
}

/** `words` are what they typed behind the command, here and below. */
const nothingHere = (words: string): Answer => ({
  isDone: false,
  text: words === '' ? awayTexts.noWork : `${awayTexts.noWork} ${awayTexts.unread}`,
})

/** The answer to `/orchestra:away`. */
export async function leave($: EngineInterface, press?: Press, words = ''): Promise<Answer> {
  const work = await findOwnWork($)
  if (work === null) return nothingHere(words)
  const now = await readTime($)
  // An absence that goes on keeps its beginning, so that what came before this call is named at its end too.
  const left = await changeWork($, work.name, ({ awaySince, told }) => ({
    awaySince: awaySince ?? now,
    told: awaySince === null ? told.filter((one) => one === 'phone') : told,
  }))
  if (left === null) return nothingHere(words)
  $.ui.invalidate('ui.render')

  const { value: mode = '' } = await $.state.get({ plugin: 'engine', key: 'mode' })
  const { value: hearsPrompts = true } = await $.state.get({ plugin: 'orchestra', key: 'hearsClassic' })
  const isStopped = left.stoppedAt !== null
  const held = await wordHeld($, left)
  const isLeftAlone = !isStopped && held === null && press?.isWorking !== true && (await findRunning($)).length === 0
  const isFirst = !left.told.includes('phone')
  await noteNews($, left, isLeftAlone ? ['phone', 'alone'] : ['phone'])
  // Words of theirs begin a turn, as a message does.
  const isPrompted = isLeftAlone || words !== ''
  if (!isPrompted) await tell($, awayTexts.hasLeft)
  const said = [
    isStopped ? awayTexts.goesOnStopped : (held ?? awayTexts.goesOn),
    hearsPrompts ? awayTexts.held : awayTexts.heldQuestions,
    awayTexts.endsBy,
    isStopped ? null : (awayTexts.modes[mode] ?? null),
    isFirst ? awayTexts.phone[await findWay($)] : null,
  ]
  if (isPrompted) submit($, [awayTexts.hasLeft, ...(isLeftAlone ? [awayTexts.alone] : []), ...typed(words)].join(' '), press)
  return { isDone: true, text: said.filter((one) => one !== null).join('\n\n') }
}

/** The answer to `/orchestra:back`, which names what waited. It finds the work also once it has ended. */
export async function comeBack($: EngineInterface, press?: Press, words = ''): Promise<Answer> {
  const work = await findLastWork($)
  if (work === null) return nothingHere(words)
  // As a message of theirs, it is their word to go on in a new week.
  if (words !== '') await liftHold($)
  const { awaySince } = work
  if (awaySince === null) {
    if (words !== '') submit($, awayTexts.typed(words), press)
    return { isDone: true, text: awayTexts.notAway }
  }
  const questions = await readOpenQuestions($, work)
  const waited = await wordWaiting($, { ...work, awaySince }, questions)
  // A work that was opened while they were away has it from the one before.
  const own = await $.session.id()
  for (const one of (await readWorks($)).works) {
    if (one.awaySince !== null && holderOf(one) === own) await changeWork($, one.name, () => ({ awaySince: null }))
  }
  $.ui.invalidate('ui.render')
  // A question that Claude never read stays open.
  const close = questions.length === 0 ? undefined : (): Promise<void> => closeQuestions($, questions)
  const text = [questions.length === 0 ? awayTexts.isBack : awayTexts.asksAgain(questions), ...typed(words)].join('\n')
  const isPrompted = press?.isWorking !== true && (questions.length > 0 || words !== '')
  const quiet = isPrompted || press?.isWorking === true ? null : await wordQuiet($, work)
  if (isPrompted) submit($, text, press, close)
  else await tell($, text, close)
  return { isDone: true, text: [awayTexts.back, ...waited, ...(quiet === null ? [] : [quiet])].join('\n\n') }
}

const typed = (words: string): readonly string[] => (words === '' ? [] : [awayTexts.typed(words)])

/** Why nothing goes on without a message of theirs, where no turn runs or begins, or `null`. */
async function wordQuiet($: EngineInterface, work: Work): Promise<string | null> {
  if (work.endedAt !== null || work.stoppedAt !== null || (await findRunning($)).length > 0) return null
  const stand = await readStand($, work)
  if (stand?.isHeld === true) return weekTexts.phone(work.name, stand)
  return (await findFullWindow($)) === undefined ? awayTexts.nothingRuns : awayTexts.atLimit(work.name, undefined)
}

/**
 * Adds a line that Claude reads with its next request, also within a turn that runs. The record is written by now, and holds what
 * waits also where this breaks. `follow` runs once Claude has the text, here and in `submit`.
 */
async function tell($: EngineInterface, text: string, follow?: () => Promise<void>): Promise<void> {
  await orFault($, { event: 'session.append' }, async () => {
    await tellModel($, text)
    await follow?.()
  })
}

/**
 * Begins a turn with this text, as the last step of an answer. Behind a turn that the person stopped Claude Code drops a prompt
 * that does not name their press. It refuses one while the handler of a command still runs, "it would wait on the turn this hook
 * is holding", and the timer fires before the next answer of Claude Code's to that handler.
 */
function submit($: EngineInterface, text: string, press: Press | undefined, follow?: () => Promise<void>): void {
  if (press !== undefined) void send($, text, press.label, follow)
  else
    $.clock.after(0, () => {
      void send($, text, undefined, follow)
    })
}

async function send($: EngineInterface, text: string, consent: string | undefined, follow?: () => Promise<void>): Promise<void> {
  await orFault($, { event: 'prompt.submit' }, async () => {
    if (await goOnBy($, text, consent)) await follow?.()
  })
}

/**
 * What is said where the week holds the work, or `null`. Once the week has begun anew, the person's leaving is their word to go
 * on, as a message of theirs is.
 */
async function wordHeld($: EngineInterface, work: Work): Promise<string | null> {
  const stand = await readStand($, work)
  if (stand?.isHeld !== true) return null
  if (stand.share < stand.stop) {
    await liftHold($)
    return null
  }
  return awayTexts.goesOnHeld(stand.resetsAt, stand.continueAfterReset && stand.untilReset !== null)
}

async function findWay($: EngineInterface): Promise<'app' | 'terminal' | 'either'> {
  const surfaces = await $.session.surfaces()
  if (surfaces.includes('desktop')) return 'app'
  return surfaces.includes('terminal') ? 'terminal' : 'either'
}
