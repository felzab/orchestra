// Counts the person as away, or as back. The button above the message box and the two commands each call one of these, and
// nothing else does: no word of theirs is read for it. What follows from it is done in mod/events/.
import type { EngineInterface } from 'claude-code'
import type { Answer } from '../core/types.ts'
import type { Work } from '../core/work.ts'
import { areAgentsAtWork, findOpenDialogs, noteNews, wordWaiting } from '../io/away.ts'
import { orFault } from '../io/fault.ts'
import { closeQuestions } from '../io/said.ts'
import { readTime } from '../io/scope.ts'
import { changeWork, findLastWork, findOwnWork } from '../io/store.ts'
import { tellModel } from '../io/tell-model.ts'
import { liftHold, readStand } from '../io/usage.ts'
import { awayTexts } from '../text/away.ts'
import { opening } from '../text/week.ts'

/** A press of the button, which acts at once. A command that is typed while Claude works waits for the end of the turn. */
export interface Press {
  /** What stands on the button. */
  readonly label: string
  /** Whether a turn runs. */
  readonly isWorking: boolean
}

const nothingHere: Answer = { isDone: false, text: awayTexts.noWork }

/** The answer to `/orchestra:away`. */
export async function leave($: EngineInterface, press?: Press): Promise<Answer> {
  const work = await findOwnWork($)
  if (work === null) return nothingHere
  const now = await readTime($)
  // An absence that goes on keeps its beginning, so that what came before this call is named at its end too.
  const left = await changeWork($, work.name, ({ awaySince, told }) => ({
    awaySince: awaySince ?? now,
    told: awaySince === null ? told.filter((one) => one === 'phone') : told,
  }))
  if (left === null) return nothingHere
  $.ui.invalidate('ui.render')

  const { value: mode = '' } = await $.state.get({ plugin: 'engine', key: 'mode' })
  const isStopped = left.stoppedAt !== null
  const held = await wordHeld($, left)
  const isLeftAlone = !isStopped && held === null && press?.isWorking !== true && !(await areAgentsAtWork($))
  const isFirst = !left.told.includes('phone')
  await noteNews($, left, isLeftAlone ? ['phone', 'alone'] : ['phone'])
  if (!isLeftAlone) await tell($, awayTexts.hasLeft)
  const said = [
    isStopped ? awayTexts.goesOnStopped : (held ?? awayTexts.goesOn),
    (await hearsPrompts($)) ? awayTexts.held : awayTexts.heldQuestions,
    awayTexts.endsBy,
    isStopped ? null : (awayTexts.modes[mode] ?? null),
    isFirst ? awayTexts.phone[await findWay($)] : null,
  ]
  if (isLeftAlone) submit($, `${awayTexts.hasLeft} ${awayTexts.alone}`, press)
  return { isDone: true, text: said.filter((one) => one !== null).join('\n\n') }
}

/** The answer to `/orchestra:back`, which names what waited. It finds the work also once it has ended. */
export async function comeBack($: EngineInterface, press?: Press): Promise<Answer> {
  const work = await findLastWork($)
  if (work === null) return nothingHere
  const { awaySince } = work
  if (awaySince === null) return { isDone: true, text: awayTexts.notAway }
  const waited = await wordWaiting($, { ...work, awaySince })
  const questions = (await orFault($, { event: 'away' }, () => findOpenDialogs($, work))) ?? []
  await changeWork($, work.name, () => ({ awaySince: null }))
  $.ui.invalidate('ui.render')
  // A question that Claude never read stays open.
  const close = (): Promise<void> => closeQuestions($, questions)
  if (questions.length === 0) await tell($, awayTexts.isBack)
  else if (press?.isWorking === true) await tell($, awayTexts.asksAgain(questions), close)
  else submit($, awayTexts.asksAgain(questions), press, close)
  return { isDone: true, text: [awayTexts.back, ...waited].join('\n\n') }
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
    const { drop } = await $.prompt.submit({ text: `${opening} ${text}`, ...(consent === undefined ? {} : { consent }) })
    if (drop === undefined) await follow?.()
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

/**
 * Whether Claude Code brings permission prompts to orchestra. A prompt of the person's sets both values, the first one also as
 * `null`, so before the first prompt nothing is known, and after it a missing `hearsClassic` says that it does not.
 */
async function hearsPrompts($: EngineInterface): Promise<boolean> {
  const { value: waits } = await $.state.get({ plugin: 'orchestra', key: 'waitsForPerson' })
  const { value: hears = waits === undefined } = await $.state.get({ plugin: 'orchestra', key: 'hearsClassic' })
  return hears
}

async function findWay($: EngineInterface): Promise<'app' | 'terminal' | 'either'> {
  const surfaces = await $.session.surfaces()
  if (surfaces.includes('desktop')) return 'app'
  return surfaces.includes('terminal') ? 'terminal' : 'either'
}
