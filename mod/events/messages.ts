// The messages between the coordinator and its agents, which go by Claude Code's own `SendMessage`.
//
// An agent of orchestra's asks the coordinator by `SendMessage` to `main`, and its message opens a question that the
// coordinator holds. The coordinator's next message to that agent closes it, once delivered, but for the one `review`
// words for the reading of a fix. Each message of the two stands in `messages/<NAME>.md`. Any other message, as one between two agents, goes on as it came.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { fixReadingOf } from '../core/review-message.ts'
import { timeAt } from '../core/time.ts'
import type { Found, GoingOn, Unreadable, Written } from '../core/types.ts'
import {
  closeQuestions,
  findQuestions,
  findReceiver,
  findSender,
  openQuestion,
  type Party,
  recordMessage,
  recordUndelivered,
  undeliveredLine,
} from '../io/messages.ts'
import { remakeTree } from '../io/tree-fallback.ts'
import { endUnwritten, nameFile } from '../io/work.ts'
import { orderFreshCheck } from '../ops/review-fresh.ts'
import { messageSteps, messageTexts } from '../text/messages.ts'
import { simpleSteps } from '../text/simple.ts'
import { mustStayAsMade } from './dispatch.ts'
import { makeScope } from './session.ts'

/** The address of the main conversation, as `SendMessage` takes it. */
const main = 'main'

/** A field of the call, where it is text. The tool's own schema refuses any other after the hooks. */
const textOf = (value: unknown): string | null => (typeof value === 'string' ? value : null)

/** Why Claude Code did not deliver the message, or `null` where it did: a refusal, an error, or `success: false`. */
function undelivered(answer: ToolCallResult): string | null {
  if (answer.deny !== undefined) return answer.deny
  if (answer.isError === true) return answer.text ?? ''
  const result: unknown = answer.result
  if (typeof result !== 'object' || result === null || !('success' in result) || result.success !== false) return null
  return 'message' in result && typeof result.message === 'string' ? result.message : (answer.text ?? '')
}

/**
 * What did not go as it should, one at most: the first, which is thrown once the message has gone on, so that it is one
 * fault and the person is told once. Nothing that was written is undone.
 */
class Missed {
  first: StepFailed | null = null

  /** A write that did not go through. Where another conversation took the folder or the call ended, nothing is amiss. */
  written(step: string, written: Written | null): void {
    if (written === null || written.kind === 'written' || written.kind === 'stopped') return
    this.first ??= new StepFailed(step, new Error(written.kind))
  }

  unread(step: string, file: Unreadable): void {
    this.first ??= new StepFailed(step, new Error(file.cause))
  }

  /** The answer, or the first thing missed, thrown. */
  answer(answer: ToolCallResult): ToolCallResult {
    if (this.first !== null) throw this.first
    return answer
  }
}

/** The party a lookup found, with what it could not read noted. */
function partyOf(found: Found<Party>, missed: Missed): Party | null {
  if (found.kind === 'unreadable') missed.unread(messageSteps.find, found.file)
  return found.kind === 'found' ? found.value : null
}

/** Orchestra's own plugin as Claude Code names it, with where it came from, as `orchestra@inline`. */
export const ownPlugin = /^orchestra(@|$)/

/**
 * The answer to a `SendMessage` call. Each path that lets the message through calls `goOn` once, after the record and
 * the question are written, so that the question is open before the coordinator can read it. What `goOn` answers decides
 * the rest: a message that was not delivered is noted below its record and closes no question. The program's own send, by
 * which it sends an agent back, comes through here too, as `origin` names it: it is no message of the coordinator's, so
 * it goes straight on, kept in no file and answering no question.
 *
 * Below an agent's question stands what became of it in the ledger, but where a call has to go on as it was made: there the
 * line at the end of the coordinator's turn names the question.
 *
 * A message that would wake whoever checked a work without a plan, where that costs more than a fresh agent, does not go on:
 * its answer gives the call of that agent. It is asked for here and not at the start, before which a copy would be made anew.
 */
export async function answerMessage<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  run: GoingOn<E, ToolCallResult>,
  origin: { readonly plugin: string },
): Promise<ToolCallResult> {
  const call: ToolCallInput = e
  // The hook's matcher lets no other tool through. The test narrows the call to the fields of `SendMessage`.
  if (call.tool !== 'SendMessage' || ownPlugin.test(origin.plugin)) return run.goOn(e)
  const { agentId } = call
  const to = textOf(call.to)
  const text = textOf(call.message) ?? ''
  if (agentId !== undefined && to !== main) return run.goOn(e)
  const scope = await makeScope($, run)
  run.know(scope)
  const missed = new Missed()
  /** The agent's message with these lines below it, where it may be changed. */
  const withLines = async (lines: readonly string[]): Promise<E> =>
    lines.length === 0 || (await mustStayAsMade($)) ? e : { ...e, message: [text, ...lines].join('\n\n') }
  const at = timeAt(await $.clock.now())
  if (agentId !== undefined) {
    const found = await findSender($, scope, agentId)
    const sender = partyOf(found, missed)
    if (sender === null) {
      // A question that no file holds is named to the coordinator, who holds it, rather than lost.
      const reason = found.kind === 'unreadable' ? nameFile(found.file) : null
      return missed.answer(await run.goOn(await withLines(reason === null ? [] : [messageTexts.unrecorded(reason)])))
    }
    const recorded = await recordMessage($, scope, sender, { at, text, isFromAgent: true })
    missed.written(messageSteps.record, recorded.written)
    const opened = await openQuestion($, scope, sender, text)
    const unrecorded = opened === null || opened.kind === 'opened' ? null : endUnwritten(opened)
    if (opened !== null && opened.kind !== 'opened') missed.written(messageSteps.question, opened)
    const added = [
      ...(unrecorded === null ? [] : [messageTexts.unrecorded(unrecorded.text)]),
      ...(opened?.kind === 'opened' ? [messageTexts.entered(opened.id, sender.name)] : []),
    ]
    const answer = await run.goOn(await withLines(added))
    const reason = undelivered(answer)
    if (reason !== null) {
      const line = undeliveredLine(at, reason)
      missed.written(messageSteps.undelivered, await recordUndelivered($, scope, sender, recorded, line))
      if (opened?.kind === 'opened') {
        const closed = await closeQuestions($, scope, sender, [opened.id], { how: 'not sent', evidence: line })
        missed.written(messageSteps.close, closed)
      }
    }
    return missed.answer(answer)
  }
  const found = to === null ? null : await findReceiver($, scope, to)
  const receiver = found === null ? null : partyOf(found, missed)
  if (receiver === null) return missed.answer(await run.goOn(e))
  const recorded = await recordMessage($, scope, receiver, { at, text, isFromAgent: false })
  missed.written(messageSteps.record, recorded.written)
  // Taken before the message goes on, so that a question the agent asks meanwhile is not closed by it. A line that cannot
  // be read may hold another of its questions, which then stays open.
  const open = await findQuestions($, scope, receiver)
  const [shut] = open.unreadable
  if (shut !== undefined) missed.unread(messageSteps.close, shut)
  // The end of a session takes the copy of whoever checked the work, and Claude Code wakes no agent without its copy. A later
  // wish goes to them all the same.
  const { job, tree = null } = receiver.record
  // An answer to a question of its own is for the one who asked.
  if (job === 'check' && recorded.written.kind === 'written' && open.items.length === 0 && shut === undefined) {
    const fresh = await orderFreshCheck($, scope, receiver, text).catch((error: unknown) => {
      missed.first ??= new StepFailed(simpleSteps.giveFresh, error)
      return null
    })
    if (fresh !== null) {
      await recordUndelivered($, scope, receiver, recorded, undeliveredLine(at, fresh.reason))
      return { deny: fresh.text }
    }
  }
  if (job === 'check' && tree !== null) {
    try {
      if (!(await $.fs.exists(`${tree}/.git`))) await remakeTree($, scope, receiver.record)
    } catch (error) {
      missed.first ??= new StepFailed(messageSteps.copy, error)
    }
  }
  const answer = await run.goOn(e)
  const reason = undelivered(answer)
  if (reason === null) {
    // The program words the message that asks for the reading of a fix, and that answers nothing.
    if (fixReadingOf(text) !== null) return missed.answer(answer)
    const answered = { how: 'answered', evidence: messageTexts.answered(at) }
    const named = text.toLowerCase()
    const settled = open.items.filter((id) => !named.includes(messageTexts.staysOpen(id).toLowerCase()))
    const closed = await closeQuestions($, scope, receiver, settled, answered)
    missed.written(messageSteps.close, closed)
  } else {
    const line = undeliveredLine(at, reason)
    missed.written(messageSteps.undelivered, await recordUndelivered($, scope, receiver, recorded, line))
  }
  return missed.answer(answer)
}
