// The ask tool: a dialog that waits for the person, and what they answered in it.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { workFile, workFolder } from '../core/paths.ts'
import { asWork } from '../core/records.ts'
import type { GoingOn, Scope } from '../core/types.ts'
import { countsAsTyped, look } from '../io/holder.ts'
import { asDialogRuling, type DialogAnswer, keepAnswers } from '../io/kept-answers.ts'
import { closeByRuling, leaveUnanswered, matchQuestion, type PersonQuestion, readForPerson } from '../io/questions.ts'
import { recordRulings } from '../io/rulings.ts'
import { readJson } from '../io/store.ts'
import { maskWords } from '../io/words.ts'
import { withContext } from '../ops/do.ts'
import { dialogSteps, dialogTexts } from '../text/dialog.ts'
import { holdAsk } from './away.ts'
import { workToLose } from './holder.ts'
import { ownPlugin } from './messages.ts'
import { makeScope } from './session.ts'
import { askPart } from './turn.ts'

/**
 * The answer to a call of the ask tool: a refusal while the person is away, and otherwise the dialog's own, with a
 * sentence beside it where something could not be written. A dialog that orchestra opens from a handler comes through here
 * too, as `origin` names it. One it opens from a timer reaches no hook at all, so code that would do so asks by itself
 * whether the person is away.
 *
 * What the person answers is recorded in the work, or kept for the one a typed `start` is about to open. That holds for a
 * dialog the model asked for, whose origin is `engine`, and not for the set-up's questions.
 */
export async function answerAsk<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  run: GoingOn<E, ToolCallResult>,
  origin: { readonly plugin: string },
): Promise<ToolCallResult> {
  // The state is asked before any file, so that a plain chat costs none.
  let scope: Scope | null = null
  if ((await workToLose($)) !== null) {
    scope = await makeScope($, run)
    run.know(scope)
    const deny = await holdAsk($, scope, e, ownPlugin.test(origin.plugin))
    if (deny !== null) return { deny }
  }
  const result = await run.goOn(e)
  const { value: isSetUp = false } = await $.state.get({ plugin: 'orchestra', key: 'setUpOpen' })
  if (origin.plugin !== 'engine' || isSetUp) return result
  const isStarting = await countsAsTyped($, null, 'begin')
  const dialog = isStarting || scope !== null ? readDialog(e, result) : null
  if (dialog === null) return result
  if (scope === null) {
    scope = await makeScope($, run)
    run.know(scope)
  }
  const told = isStarting
    ? await keepAnswers($, scope, dialog.answered)
    : await recordDialog($, scope, run.signal, dialog)
  return withContext(result, told)
}

interface Dialog {
  readonly answered: readonly DialogAnswer[]
  readonly open: readonly PersonQuestion[]
}

/**
 * The fields of the ask tool that are read, as Claude Code checks and gives them:
 * https://code.claude.com/docs/en/agent-sdk/typescript, "AskUserQuestion". What each answer looks like is recorded in
 * checks/payloads/.
 */
interface Asked {
  readonly questions: readonly { readonly question: string; readonly options: readonly { readonly label: string }[] }[]
}
interface Answered {
  readonly answers?: Readonly<Record<string, string>>
  readonly annotations?: Readonly<Record<string, { readonly notes?: string; readonly unanswered?: string }>>
  /** One reply to the whole dialog, in place of the answers. */
  readonly response?: string
  /** The dialog closed by itself after this time, and what was picked until then nobody sent. */
  readonly afkTimeoutMs?: number
}

/** What a client that sends no mark writes in the place of an answer to a question that was skipped. */
const skipped = '[No preference]'

/** Claude Code refused the call for its form, so no dialog came up. A terminal's refusal of a `preview` has the prefix. */
const refusedForm = /^(?:Error: )?InputValidationError:/

/** What came of the dialog, or `null` where none was drawn. One that the person closed left each question unanswered. */
function readDialog(e: ToolCallInput, { deny, isError, result }: ToolCallResult): Dialog | null {
  if (deny !== undefined || (isError === true && refusedForm.test(String(result)))) return null
  const { answers = {}, annotations = {}, response, afkTimeoutMs } = isError === true ? {} : (result as Answered)
  const answered: DialogAnswer[] = []
  const open: PersonQuestion[] = []
  for (const { question, options } of (e as unknown as Asked).questions) {
    const labels = options.map(({ label }) => label)
    const recommended = labels.find((label) => /\(recommended\)/i.test(label)) ?? null
    const { notes = null, unanswered } = annotations[question] ?? {}
    const asked = { question, options: labels, recommended }
    const answer = afkTimeoutMs === undefined && unanswered === undefined ? answers[question] : undefined
    if (answer === undefined || answer === skipped) open.push({ ...asked, note: response ?? notes })
    else answered.push({ ...asked, answer, note: notes })
  }
  return { answered, open }
}

/** Records the answers in the work this conversation holds, and gives the sentences for the model. */
async function recordDialog(
  $: EngineInterface,
  scope: Scope,
  signal: AbortSignal,
  { answered, open }: Dialog,
): Promise<readonly string[]> {
  if (!(await takesAnswers($, scope))) return []
  const ask = { event: 'tool.call', signal }
  const told: string[] = []
  let numbers: readonly number[] = []
  if (answered.length > 0) {
    const recorded = await askPart($, ask, dialogSteps.record, () =>
      recordRulings($, scope, answered.map(asDialogRuling)),
    )
    if (recorded?.kind !== 'recorded') told.push(dialogTexts.unrecorded)
    else {
      numbers = recorded.numbers
      if (recorded.masked.length > 0) told.push(dialogTexts.notKept)
    }
  }
  const rulings = numbers.map((ruling, place) => ({ question: answered[place]?.question ?? '', ruling }))
  const said = await askPart($, ask, dialogSteps.questions, () => updateQuestions($, scope, rulings, open))
  return [...told, ...(said ?? [dialogTexts.questions])]
}

/**
 * Whether what is answered now belongs to a work: not where another conversation has taken the folder, and not once the
 * work has ended. Where a file cannot be read the answer is one that could not be recorded.
 */
async function takesAnswers($: EngineInterface, scope: Scope): Promise<boolean> {
  const standing = await look($, scope)
  if (standing.kind !== 'holds') return standing.kind === 'unknown'
  const work = await readJson($, workFile(workFolder(scope.place.roots, standing.held.work)), asWork)
  return work.kind === 'unreadable' || (work.kind === 'found' && work.value.end === null)
}

/** Closes each open question that was answered, with its ruling, and leaves each unanswered one open. */
async function updateQuestions(
  $: EngineInterface,
  scope: Scope,
  answered: readonly { readonly question: string; readonly ruling: number }[],
  open: readonly PersonQuestion[],
): Promise<readonly string[]> {
  const told: string[] = []
  const { items } = await readForPerson($, scope)
  const closes: { id: string; ruling: number }[] = []
  for (const { question, ruling } of answered) {
    // An entry holds its question without the secrets.
    const entry = matchQuestion(items, (await maskWords($, scope, question)).text)
    if (entry !== null) closes.push({ id: entry.id, ruling })
  }
  if (closes.length > 0 && (await closeByRuling($, scope, closes))?.kind !== 'written') told.push(dialogTexts.questions)
  for (const question of open) {
    const left = await leaveUnanswered($, scope, question)
    if (left?.kind !== 'opened') told.push(dialogTexts.questions)
    else if (left.isMasked) told.push(dialogTexts.notKept)
  }
  return told
}
