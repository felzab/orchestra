// Writes down what the person types and answers, from a typed start to the end of the work.
import type { EngineInterface, PromptSubmitInput, ToolCallInput, ToolCallResult } from 'claude-code'
import { orFault } from '../io/fault.ts'
import { beginWords, keepsWords, keepWords, type Words } from '../io/said.ts'
import { saidTexts } from '../text/answers.ts'
import { readQuestions, refuseDialog } from './away.ts'

/** Whether a prompt is the person's own. A run without a screen, as `claude -p`, gives the words of whoever started it as `sdk`. */
export const isTheirs = ({ kind }: PromptSubmitInput['origin']): boolean => ['composer', 'bridge', 'sdk'].includes(kind)

/** Run at each prompt: the person's own goes into `answers.jsonl`, or without an open work into `saidBefore`. */
export async function noteWords($: EngineInterface, { text, origin, isMeta }: PromptSubmitInput): Promise<void> {
  if (isMeta === true || !isTheirs(origin)) return
  const start = /^\s*\/orchestra:start(?:\s|$)/.exec(text)
  if (start !== null) await beginWords($)
  else if (!(await keepsWords($))) return
  const words = text.slice(start?.[0].length ?? 0).trim()
  if (words === '') return
  const rows = await $.session.messages({ last: 40 })
  const reply = Array.isArray(rows) ? rows.findLast(({ role, text: said }) => role === 'assistant' && said.trim() !== '') : undefined
  const question = reply === undefined ? null : lastLines(reply.text.trim())
  await keepWords($, [{ by: 'prompt', question, words: cutPaste(words) }], start !== null)
}

/** The end of a reply, where what the person answers mostly stands: whole lines of at most a thousand characters. */
function lastLines(reply: string): string {
  const end = reply.slice(-1000)
  return end.length === reply.length ? reply : end.slice(end.indexOf('\n') + 1)
}

/** The most that is kept of a prompt, in characters. What they typed stands before a paste or behind it, so both ends are kept. */
const longest = 30_000
const ofEnd = 5_000

const cutPaste = (words: string): string =>
  words.length <= longest
    ? words
    : `${words.slice(0, longest - ofEnd)}\n${saidTexts.cut(words.length - longest)}\n${words.slice(-ofEnd)}`

/**
 * The result of a dialog, which `goOn` opens once, after each question with its answer was written down. While the person is away
 * none opens. `opener` is the plugin that opened it: orchestra's own dialogs come through here too, and are no question of Claude's.
 */
export async function takeDialog<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  goOn: (e: E) => Promise<ToolCallResult>,
  opener: string,
): Promise<ToolCallResult> {
  const isOfClaude = opener === 'engine'
  const deny = await refuseDialog($, e, isOfClaude)
  if (deny !== null) return { deny }
  const result = await goOn(e)
  if (!isOfClaude) return result
  // A dialog that the person closes ends the turn in a terminal. Claude Code then cuts short what this handler still does, and
  // not what a timer started.
  if (result.isError === true) $.clock.after(0, () => void noteDialog($, e, result))
  else await noteDialog($, e, result)
  return result
}

/** It throws nothing, so that the answer reaches Claude whatever becomes of its record. */
async function noteDialog($: EngineInterface, e: ToolCallInput, result: ToolCallResult): Promise<void> {
  await orFault($, { event: 'tool.call', agentId: e.agentId }, () => keepWords($, readDialog(e, result)))
}

/**
 * The fields of the ask tool's result that are read, as Claude Code gives them:
 * https://code.claude.com/docs/en/agent-sdk/typescript, "AskUserQuestion".
 */
interface AskResult {
  /** Several picks are a list in the desktop app, and in a terminal one string, with quotation marks around a pick that holds a comma. */
  readonly answers?: Readonly<Partial<Record<string, string | readonly string[]>>>
  readonly annotations?: Readonly<Partial<Record<string, { readonly notes?: string; readonly unanswered?: string }>>>
  /** One reply to the whole dialog, in place of the answers. */
  readonly response?: string
  /** The dialog closed by itself after this time, and what was picked until then nobody sent. */
  readonly afkTimeoutMs?: number
}

/** What a client that sends no mark writes in the place of an answer to a question that was skipped. */
const skipped = '[No preference]'
/** Claude Code refused the call for its form, so no dialog came up. A terminal's refusal of a `preview` has the prefix. */
const refusedForm = /^(?:Error: )?InputValidationError:/
/** So opens the refusal in don't-ask mode, which keeps the dialog from being drawn. */
const refusedUnseen = /^Error: Permission to use AskUserQuestion has been denied/

/**
 * Each question of a dialog with what came of it, and none where Claude puts it again at once or another plugin refused it. One
 * that nobody saw stays open.
 */
function readDialog(e: ToolCallInput, { deny, isError, result }: ToolCallResult): readonly Words[] {
  if (deny !== undefined || (isError === true && refusedForm.test(String(result)))) return []
  const { answers = {}, annotations = {}, response, afkTimeoutMs } = isError === true ? {} : (Object(result) as AskResult)
  const isUnseen = afkTimeoutMs !== undefined || (isError === true && refusedUnseen.test(String(result)))
  return (readQuestions(e) ?? []).map((asked) => {
    const { by, question } = asked
    const { notes, unanswered } = annotations[question ?? ''] ?? {}
    const given = answers[question ?? ''] ?? ''
    const picked = typeof given === 'string' ? given : given.map((one) => (one.includes(',') ? `"${one}"` : one)).join(', ')
    const answer = isUnseen || unanswered !== undefined || picked === skipped ? '' : picked
    const words = [answer, notes, response].flatMap((one) => (one === undefined || one.trim() === '' ? [] : [one.trim()]))
    return isUnseen && words.length === 0 ? asked : { by, question, words: words.join('\n') }
  })
}
