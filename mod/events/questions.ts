// The ask tool: a dialog that waits for the person, and what they answered in it.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { rulingsFile, workFolder } from '../core/paths.ts'
import { matchQuestion } from '../core/questions.ts'
import { asRuling } from '../core/records.ts'
import { unmarkedFor } from '../core/standing-answers.ts'
import type { GoingOn, Run, Scope } from '../core/types.ts'
import { readAtHand } from '../io/at-hand.ts'
import { orFault } from '../io/fault.ts'
import { countsAsTyped, look } from '../io/holder.ts'
import { asDialogRuling, type DialogAnswer, keepAnswers } from '../io/kept-answers.ts'
import {
  type Answered,
  closeByRuling,
  holdForPerson,
  leaveUnanswered,
  type PersonQuestion,
  readForPerson,
  readQuestions,
} from '../io/questions.ts'
import { type NewRuling, recordRulings } from '../io/rulings.ts'
import { makeScope } from '../io/scope.ts'
import { readLines } from '../io/store.ts'
import { maskWords } from '../io/words.ts'
import { withContext } from '../ops/do.ts'
import { dialogSteps, dialogTexts } from '../text/dialog.ts'
import { holdAsk } from './away.ts'
import { workToLose } from './holder.ts'
import { ownPlugin } from '../core/names.ts'

/**
 * The answer to a call of the ask tool: a refusal while the person is away, and otherwise the dialog's own. Beside it stands
 * under which number each answer was recorded, or what could not be written. A dialog that orchestra opens from a
 * handler comes through here too, as `origin` names it. One it opens from a timer reaches no hook at all, so code that
 * would do so asks by itself whether the person is away.
 */
export async function answerAsk<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  run: GoingOn<E, ToolCallResult>,
  origin: { readonly plugin: string },
): Promise<ToolCallResult> {
  // The state is asked before any file, so that a plain chat costs none.
  if ((await workToLose($)) !== null) {
    const scope = await makeScope($, run)
    run.know(scope)
    const deny = await holdAsk($, scope, e, ownPlugin.test(origin.plugin))
    if (deny !== null) return { deny }
  }
  const result = await run.goOn(e)
  if (origin.plugin !== 'engine') return result
  if (!run.signal.aborted) return withContext(result, await takeDialog($, e, result, run))
  // Escape in a dialog ends the turn. Claude Code then cuts short what this handler still does, and not what a timer
  // started. Nobody waits for the sentences.
  const later = { ...run, signal: new AbortController().signal, budget: { remainingMs: run.budget.remainingMs } }
  $.clock.after(0, () => {
    const ask = { event: 'tool.call', signal: later.signal }
    void orFault($, ask, dialogSteps.take, () => takeDialog($, e, result, later))
  })
  return result
}

/**
 * Records what came of a dialog the model asked for in the work, or keeps the answers for the work a typed `start` is
 * about to open, and gives the sentences for the model. What the person answers the set-up is no part of a work.
 */
async function takeDialog(
  $: EngineInterface,
  e: ToolCallInput,
  result: ToolCallResult,
  run: Run,
): Promise<readonly string[]> {
  const { value: isSetUp = false } = await $.state.get({ plugin: 'orchestra', key: 'setUpOpen' })
  const isStarting = await countsAsTyped($, null, 'begin')
  if (!isSetUp && !isStarting && (await workToLose($)) === null) return []
  const dialog = readDialog(e, result)
  if (dialog === null) return []
  if (isSetUp) {
    // `config` sets it again for a second dialog, so any other dialog of the same turn is the work's.
    if (dialog.wasDrawn) await $.state.set({ plugin: 'orchestra', key: 'setUpOpen' }, false)
    return []
  }
  const scope = await makeScope($, run)
  run.know(scope)
  return isStarting ? keepAnswers($, scope, dialog.answered) : recordDialog($, scope, dialog)
}

interface Dialog {
  /** Whether the person saw it. */
  readonly wasDrawn: boolean
  readonly answered: readonly DialogAnswer[]
  readonly open: readonly PersonQuestion[]
}

/**
 * The fields of the ask tool's result that are read, as Claude Code gives them:
 * https://code.claude.com/docs/en/agent-sdk/typescript, "AskUserQuestion".
 */
interface AskResult {
  /** Several picks are one string in a terminal, and in the desktop app a list. */
  readonly answers?: Readonly<Record<string, string | readonly string[]>>
  readonly annotations?: Readonly<Record<string, { readonly notes?: string; readonly unanswered?: string }>>
  /** One reply to the whole dialog, in place of the answers. */
  readonly response?: string
  /** The dialog closed by itself after this time, and what was picked until then nobody sent. */
  readonly afkTimeoutMs?: number
}

/** What a client that sends no mark writes in the place of an answer to a question that was skipped. */
const skipped = '[No preference]'

/** Several picks in one string, as a terminal gives them: a part that holds a comma stands in quotation marks. */
const inOneString = (given: string | readonly string[]): string =>
  typeof given === 'string' ? given : given.map((part) => (part.includes(',') ? `"${part}"` : part)).join(', ')

/** Claude Code refused the call for its form, so no dialog came up. A terminal's refusal of a `preview` has the prefix. */
const refusedForm = /^(?:Error: )?InputValidationError:/

/** So opens the refusal in don't-ask mode, behind which the model does not ask again. */
const refusedUnseen = /^Error: Permission to use AskUserQuestion has been denied/

/**
 * What came of the call, or `null` where there is nothing to keep, since the model puts the question again at once or
 * another plugin refused it. A dialog that the person closed left each of its questions unanswered, and so did one that
 * don't-ask mode kept from being drawn.
 */
function readDialog(e: ToolCallInput, { deny, isError, result }: ToolCallResult): Dialog | null {
  if (deny !== undefined || (isError === true && refusedForm.test(String(result)))) return null
  const { answers = {}, annotations = {}, response, afkTimeoutMs } = isError === true ? {} : (result as AskResult)
  const answered: DialogAnswer[] = []
  const open: PersonQuestion[] = []
  for (const { meanings, ...asked } of readQuestions(e) ?? []) {
    const { question } = asked
    const { notes = null, unanswered } = annotations[question] ?? {}
    const answer = afkTimeoutMs === undefined && unanswered === undefined ? inOneString(answers[question] ?? '') : ''
    // The person wrote nothing where all is blank.
    if (answer.trim() === '' || answer === skipped) {
      const words = [notes, response].filter((one) => typeof one === 'string')
      open.push({ ...asked, meanings, note: words.length === 0 ? null : words.join('\n') })
    }
    else answered.push({ ...asked, options: [...asked.options], answer, note: notes })
  }
  return { wasDrawn: isError !== true || !refusedUnseen.test(String(result)), answered, open }
}

/** Records the answers in the work this conversation holds, and gives the sentences for the model. */
async function recordDialog(
  $: EngineInterface,
  scope: Scope,
  { wasDrawn, answered, open }: Dialog,
): Promise<readonly string[]> {
  if (!(await takesAnswers($, scope))) return []
  const ask = { event: 'tool.call', signal: scope.signal }
  const told: string[] = []
  let numbers: readonly number[] = []
  if (answered.length > 0) {
    const recorded = await orFault($, ask, dialogSteps.record, async () =>
      recordRulings($, scope, await toRulings($, scope, answered)),
    )
    if (recorded?.kind !== 'recorded') told.push(dialogTexts.unrecorded)
    else {
      numbers = recorded.numbers
      told.push(dialogTexts.recorded(numbers))
      if (recorded.masked.length > 0) told.push(dialogTexts.notKept)
    }
  }
  const rulings = answered.flatMap(({ question }, place) => {
    const ruling = numbers[place]
    return ruling === undefined ? [] : [{ question, ruling }]
  })
  const said = await orFault($, ask, dialogSteps.questions, () => updateQuestions($, scope, rulings, open, wasDrawn))
  return [...told, ...(said ?? [dialogTexts.questions(numbers)])]
}

/** The answers as rulings, each in the place of the recommendation of a page that it answers anew. */
async function toRulings(
  $: EngineInterface,
  scope: Scope,
  answered: readonly DialogAnswer[],
): Promise<readonly NewRuling[]> {
  const rulings = answered.map(asDialogRuling)
  const standing = await look($, scope)
  if (standing.kind !== 'holds') return rulings
  const { items } = await readLines($, rulingsFile(workFolder(scope.place.roots, standing.held.work)), asRuling)
  return Promise.all(
    rulings.map(async (one) => ({
      ...one,
      replaces: unmarkedFor((await maskWords($, scope, one.question ?? '')).text, items),
    })),
  )
}

/**
 * Whether what is answered now belongs to a work: not where another conversation has taken the folder, and not once the
 * work has ended. Where a file cannot be read, or the work's record is still to be written, the answer is one that could
 * not be recorded.
 */
async function takesAnswers($: EngineInterface, scope: Scope): Promise<boolean> {
  const found = await readAtHand($, scope)
  if (found.kind === 'found') return found.work.end === null
  return found.kind === 'missing' || found.kind === 'unreadable'
}

/**
 * Closes each open question that was answered, with its ruling, and leaves each unanswered one open, as put to the person only
 * where the dialog was drawn.
 */
async function updateQuestions(
  $: EngineInterface,
  scope: Scope,
  answered: readonly { readonly question: string; readonly ruling: number }[],
  open: readonly PersonQuestion[],
  wasDrawn: boolean,
): Promise<readonly string[]> {
  const told: string[] = []
  const missed = dialogTexts.questions(answered.map(({ ruling }) => ruling))
  const { items, unreadable } = await readForPerson($, scope)
  // The entry may stand in a file that did not open. One damaged line would raise the sentence at every dialog.
  if (answered.length > 0 && unreadable.some(({ line }) => line === null)) told.push(missed)
  const closes: Answered[] = []
  for (const { question, ruling } of answered) {
    // An entry holds its question without the secrets.
    const entry = matchQuestion(items, (await maskWords($, scope, question)).text)
    if (entry !== null) closes.push({ id: entry.id, ruling })
  }
  if (closes.length > 0 && (await closeByRuling($, scope, closes))?.kind !== 'written') told.push(missed)
  for (const question of open) {
    const left = wasDrawn ? await leaveUnanswered($, scope, question) : await holdForPerson($, scope, question)
    if (left?.kind !== 'opened') told.push(missed)
    else if (left.isMasked) told.push(dialogTexts.notKept)
  }
  return told
}
