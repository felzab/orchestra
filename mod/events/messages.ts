// The messages between the coordinator and its agents, which go by Claude Code's own `SendMessage`.
//
// An agent of orchestra's speaks to the coordinator alone, by `SendMessage` to `main`, and its message opens a question
// that the coordinator holds. The coordinator's next message to that agent closes it, once delivered. Each message of the
// two stands in `messages/<NAME>.md`. A message no agent of orchestra's sends or receives goes on as it came.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { timeAt } from '../core/time.ts'
import type { Found, GoingOn, Unreadable, Written } from '../core/types.ts'
import { findStarted } from '../io/agents.ts'
import {
  closeQuestions,
  findQuestions,
  findReceiver,
  findSender,
  hasRef,
  listedAs,
  openQuestion,
  type Party,
  recordMessage,
  recordUndelivered,
  undeliveredLine,
} from '../io/messages.ts'
import { endUnwritten, nameFile } from '../io/work.ts'
import { messageSteps, messageTexts } from '../text/messages.ts'
import { isOffered } from './offer.ts'
import { makeScope, scopeFor } from './session.ts'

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

/** Orchestra's own plugin, as `next.origin.plugin` names the plugin whose call a hook sees (the pattern `own` of mod/index.ts). */
const orchestra = /^orchestra(@|$)/

/**
 * The answer to a `SendMessage` call. Each path that lets the message through calls `goOn` once, after the record and
 * the question are written, so that the question is open before the coordinator can read it. A refusal comes before
 * `goOn` and never calls it. What `goOn` answers decides the rest: a message that was not delivered is noted below its
 * record and closes no question. The program's own send, by which it sends an agent back, comes through here too, as
 * `origin` names it: it is no message of the coordinator's, so it goes straight on, kept in no file and answering no
 * question.
 */
export async function answerMessage<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  run: GoingOn<E, ToolCallResult>,
  origin: { readonly plugin: string },
): Promise<ToolCallResult> {
  const call: ToolCallInput = e
  // The hook's matcher lets no other tool through. The test narrows the call to the fields of `SendMessage`.
  if (call.tool !== 'SendMessage' || orchestra.test(origin.plugin)) return run.goOn(e)
  const { agentId } = call
  const to = textOf(call.to)
  const text = textOf(call.message) ?? ''
  const listed = agentId === undefined ? null : await listedAs($, agentId)
  if (listed === 'other') return run.goOn(e)
  // For an agent Claude Code lists, the one channel reads no file, so that none that cannot be read opens it.
  if (listed === 'own' && to !== main) return { deny: messageTexts.oneChannel }
  const scope = await makeScope($, run)
  run.know(scope)
  const missed = new Missed()
  const at = timeAt(await $.clock.now())
  if (agentId !== undefined) {
    // An agent the list does not name is orchestra's where its spawn noted it, whichever work this conversation holds,
    // since the refusal writes nothing.
    if (to !== main) {
      const started = await findStarted($, agentId)
      if (started.kind === 'unreadable') missed.unread(messageSteps.find, started.file)
      return started.kind === 'found' ? { deny: messageTexts.oneChannel } : missed.answer(await run.goOn(e))
    }
    const found = await findSender($, scope, agentId)
    const sender = partyOf(found, missed)
    if (sender === null) {
      // A question that no file holds is named to the coordinator, who holds it, rather than lost.
      const reason = found.kind === 'unreadable' ? nameFile(found.file) : null
      const noted = reason === null ? e : { ...e, message: `${text}\n\n${messageTexts.unrecorded(reason)}` }
      return missed.answer(await run.goOn(noted))
    }
    // Written for the conversation that sent the agent out, so that a work another one took since takes nothing.
    const own = scopeFor($, scope, sender.conversation)
    const recorded = await recordMessage($, own, sender, { at, text, isFromAgent: true })
    missed.written(messageSteps.record, recorded.written)
    const opened = await openQuestion($, own, sender, text)
    const unrecorded = opened === null || opened.kind === 'opened' ? null : endUnwritten(opened)
    if (opened !== null && opened.kind !== 'opened') missed.written(messageSteps.question, opened)
    const noted = unrecorded === null ? e : { ...e, message: `${text}\n\n${messageTexts.unrecorded(unrecorded.text)}` }
    const answer = await run.goOn(noted)
    const reason = undelivered(answer)
    if (reason !== null) {
      const line = undeliveredLine(at, reason)
      missed.written(messageSteps.undelivered, await recordUndelivered($, own, sender, recorded, line))
      if (opened?.kind === 'opened') {
        const closed = await closeQuestions($, own, sender, [opened.id], { how: 'not sent', evidence: line })
        missed.written(messageSteps.close, closed)
      }
    }
    return missed.answer(answer)
  }
  const found = to === null ? null : await findReceiver($, scope, to)
  const receiver = found === null ? null : partyOf(found, missed)
  if (receiver === null) {
    const answer = await run.goOn(e)
    // Nothing tells which agent a ref names, so no question is closed by it: the coordinator closes one it answers.
    // A plain chat is told nothing, since no handler changes a call there (REQ-2070).
    const isByRef = to !== null && hasRef(to) && answer.deny === undefined && (await isOffered($))
    return missed.answer(isByRef ? { ...answer, context: [...(answer.context ?? []), messageTexts.byRef] } : answer)
  }
  const own = scopeFor($, scope, receiver.conversation)
  const recorded = await recordMessage($, own, receiver, { at, text, isFromAgent: false })
  missed.written(messageSteps.record, recorded.written)
  // Taken before the message goes on, so that a question the agent asks meanwhile is not closed by it. A line that cannot
  // be read may hold another of its questions, which then stays open.
  const open = await findQuestions($, own, receiver)
  const [shut] = open.unreadable
  if (shut !== undefined) missed.unread(messageSteps.close, shut)
  const answer = await run.goOn(e)
  const reason = undelivered(answer)
  if (reason === null) {
    const answered = { how: 'answered', evidence: messageTexts.answered(at) }
    const closed = await closeQuestions($, own, receiver, open.items, answered)
    missed.written(messageSteps.close, closed)
  } else {
    const line = undeliveredLine(at, reason)
    missed.written(messageSteps.undelivered, await recordUndelivered($, own, receiver, recorded, line))
  }
  return missed.answer(answer)
}
