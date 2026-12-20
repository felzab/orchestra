// The messages between the coordinator and its agents, which go by Claude Code's own `SendMessage`.
//
// An agent of orchestra's speaks to the coordinator alone, by `SendMessage` to `main`, and its message opens a question
// that the coordinator holds. The coordinator's next message to that agent closes it. Each message of the two stands in
// `messages/<NAME>.md`. A message no agent of orchestra's sends or receives goes on as it came.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { timeAt } from '../core/time.ts'
import type { GoingOn } from '../core/types.ts'
import { closeQuestions, findAgent, openQuestion, recordMessage } from '../io/messages.ts'
import { endUnwritten } from '../io/work.ts'
import { messageTexts } from '../text/messages.ts'
import { makeScope } from './session.ts'

/** The address of the main conversation, as `SendMessage` takes it. */
const main = 'main'

/** A field of the call, where it is text. The tool's own schema refuses any other after the hooks. */
const textOf = (value: unknown): string | null => (typeof value === 'string' ? value : null)

/**
 * The answer to a `SendMessage` call. Each path that lets the message through ends in one call of `goOn`, after
 * everything is written, so that the question is open before the coordinator can read it and closed before the agent
 * can answer. A refusal comes before `goOn` and never calls it.
 */
export async function answerMessage<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  run: GoingOn<E, ToolCallResult>,
): Promise<ToolCallResult> {
  const call: ToolCallInput = e
  // The hook's matcher lets no other tool through. The test narrows the call to the fields of `SendMessage`.
  if (call.tool !== 'SendMessage') return run.goOn(e)
  const scope = await makeScope($, run)
  run.know(scope)
  const { agentId } = call
  const to = textOf(call.to)
  const text = textOf(call.message) ?? ''
  if (agentId !== undefined) {
    const sender = await findAgent($, scope, (record) => record.agentId === agentId)
    if (sender === null) return run.goOn(e)
    if (to !== main) return { deny: messageTexts.oneChannel }
    const at = timeAt(await $.clock.now())
    await recordMessage($, scope, sender, { at, text, isFromAgent: true })
    const opened = await openQuestion($, scope, sender.name, text)
    // A question the ledger did not take is named to the coordinator, who holds it, rather than lost.
    const unrecorded = opened === null || opened.kind === 'opened' ? null : endUnwritten(opened)
    if (unrecorded === null) return run.goOn(e)
    return run.goOn({ ...e, message: `${text}\n\n${messageTexts.unrecorded(unrecorded.text)}` })
  }
  const receiver =
    to === null ? null : await findAgent($, scope, (record) => [record.name, record.agentId].includes(to))
  if (receiver === null) return run.goOn(e)
  const at = timeAt(await $.clock.now())
  await recordMessage($, scope, receiver, { at, text, isFromAgent: false })
  await closeQuestions($, scope, receiver.name, 'answered', messageTexts.answered(at))
  return run.goOn(e)
}
