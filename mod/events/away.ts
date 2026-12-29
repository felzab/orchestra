// What the program does by itself while the person is away.
import type { EngineInterface, ToolCallInput, TurnCompleteInput } from 'claude-code'
import { areAgentsAtWork, findAwayWork, noteNews, noteRefused, notify } from '../io/away.ts'
import { orFault } from '../io/fault.ts'
import { findOpenQuestions, keepWords, type Words } from '../io/said.ts'
import { readStand } from '../io/usage.ts'
import { maskWords } from '../io/words.ts'
import { awayTexts } from '../text/away.ts'
import { opening, weekTexts } from '../text/week.ts'

/**
 * The refusal of a dialog, or `null` where it opens. Claude's questions are kept as open ones. A dialog of orchestra's own then
 * goes on as where nobody can be asked, and its own answer names what waits. One whose questions cannot be written down is
 * refused all the same, since it would hold the conversation until the person is back.
 */
export async function refuseDialog($: EngineInterface, e: ToolCallInput, isOfClaude: boolean): Promise<string | null> {
  if ((await findAwayWork($)) === null) return null
  if (!isOfClaude) return awayTexts.noDialog
  const questions = readQuestions(e)
  // Claude Code refuses such a call for its form, so no dialog opens.
  if (questions === null) return null
  const isKept = await orFault($, { event: 'tool.call', agentId: e.agentId }, async () => {
    await keepWords($, questions)
    return true
  })
  return `${awayTexts.noDialog} ${isKept === true ? awayTexts.kept : awayTexts.notKept}`
}

/**
 * The questions of a call of the ask tool as open ones, or `null` where the call has not the tool's form:
 * https://code.claude.com/docs/en/agent-sdk/typescript, "AskUserQuestion".
 */
export function readQuestions(e: ToolCallInput): readonly Words[] | null {
  const { questions } = e as { readonly questions?: unknown }
  if (!Array.isArray(questions)) return null
  const read = (questions as readonly unknown[]).map((one): Words | null => {
    const { question, options } = Object(one) as { readonly question?: unknown; readonly options?: unknown }
    if (typeof question !== 'string' || !Array.isArray(options)) return null
    const offered = options.map((option) => {
      const { label, description, preview } = Object(option) as Readonly<Partial<Record<string, unknown>>>
      return [label, description, preview].filter((text) => typeof text === 'string' && text !== '').join(': ')
    })
    return { by: 'dialog', question, words: null, options: offered }
  })
  return read.includes(null) ? null : read.filter((one) => one !== null)
}

/** How much is kept of what a call was about, such as a mail with its whole text. */
const longest = 500

/**
 * The refusal of a permission prompt that would wait for nobody, or `null` where it opens. Claude Code raises the event exactly
 * where it is about to ask a person, in every permission mode (docs/platform.md, "The event right before a person is asked").
 */
export async function refusePermission(
  $: EngineInterface,
  { tool_name: tool, tool_input: input, agent_id: agentId }: { readonly tool_name: string; readonly tool_input: unknown; readonly agent_id?: string },
): Promise<string | null> {
  const work = await findAwayWork($)
  if (work === null) return null
  const isListed = await orFault($, { event: 'classic.PermissionRequest', agentId }, async () => {
    const { text } = await maskWords($, aboutOf(input))
    await noteRefused($, work, { tool, about: text.length > longest ? `${text.slice(0, longest)}…` : text })
    return true
  })
  return awayTexts.noPrompt(isListed === true)
}

/** What a call is about: its command, its path or its address where it has one, and else all it was given. */
function aboutOf(input: unknown): string {
  const fields = Object(input) as Partial<Record<string, unknown>>
  const own = ['command', 'file_path', 'notebook_path', 'path', 'url'].map((name) => fields[name])
  return own.find((value) => typeof value === 'string') ?? JSON.stringify(input ?? null)
}

/** What Claude reads beside a prompt of the person's, that they still count as away, or `null`. */
export async function remindAway($: EngineInterface): Promise<string | null> {
  const work = await findAwayWork($)
  return work === null ? null : awayTexts.forClaude(work.awaySince)
}

/**
 * Run at the end of each turn, where the person is away and nothing runs any more. A work that lies still is taken up again, once
 * for each time they leave. After that, and where the week or an ended work leaves nothing to take up, they hear on their phone
 * why nothing goes on, once for each reason. Behind a turn that somebody stopped, and behind the person's own stop, nothing comes.
 */
export async function tellNothingRuns($: EngineInterface, { agentId, reason }: TurnCompleteInput): Promise<void> {
  if (agentId !== undefined || reason === 'aborted') return
  const work = await findAwayWork($)
  if (work === null || work.stoppedAt !== null) return
  if (await areAgentsAtWork($)) return
  if (work.endedAt !== null) return notify($, work, 'ended', awayTexts.ended(work.name))
  const stand = await readStand($, work)
  if (stand?.isHeld === true) return notify($, work, 'week', weekTexts.phone(work.name, stand))
  // At the five-hour limit Claude Code may go on by itself after the reset.
  const limit =
    reason === 'answer'
      ? undefined
      : (await $.session.usage()).rateLimits.find(({ kind, percentUsed }) => kind === 'five_hour' && percentUsed >= 100)
  if (limit !== undefined) return notify($, work, 'limit', awayTexts.atLimit(work.name, limit.resetsAt ?? null))
  if (reason === 'answer' && !work.told.includes('alone')) {
    await noteNews($, work, ['alone'])
    // Not awaited: the answer comes as the new turn starts, and this handler would stay open until then.
    // https://code.claude.com/docs/en/plugins/mods/api, "Start a turn from a background job"
    void orFault($, { event: 'turn.complete' }, () => $.prompt.submit({ text: `${opening} ${awayTexts.alone}` }))
    return
  }
  return notify($, work, 'waits', awayTexts.waits(work.name, (await findOpenQuestions($, work.name)).length))
}
