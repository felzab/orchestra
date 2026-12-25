// The tool by which an agent of orchestra's files its result: the call is checked against the agent's own order, and the
// report and its page are stored in the agent's work under its name and round.
//
// The call names nobody. Who calls is the agent of the call's id, as the index its spawn wrote says, so an agent files for
// itself alone. The report goes into the work that index names, which the conversation that sent the agent out holds, so
// the call takes no folder; each write asks what bars it, as every write into a work does.
import type { EngineInterface } from 'claude-code'
import { readFacts } from '../core/order.ts'
import { briefFile, logFolder, messagesFile, planFile, reportFile, reportPage, workFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asPlan, asReport, isOfKind } from '../core/records.ts'
import { checkReport, renderReport, reportInput } from '../core/report.ts'
import type { FixReading } from '../core/review-message.ts'
import { timeAt } from '../core/time.ts'
import type { Call, Found, Operation, Outcome } from '../core/types.ts'
import { stepBack } from '../events/holder.ts'
import { stopMoved } from '../events/search-limit.ts'
import { scopeFor } from '../events/session.ts'
import { findStarted, lookFor, recordFile } from '../io/agents.ts'
import { newestFixReading } from '../io/messages.ts'
import { readJson, readLines, readText, writeJson, writeText } from '../io/store.ts'
import { endUnreadable, endUnwritten, ran, refuse, step } from '../io/work.ts'
import { maskValue } from '../io/words.ts'
import { planTexts } from '../text/plan.ts'
import { reportSteps, reportTexts } from '../text/report.ts'
import { secretStrings } from '../text/secrets.ts'
import { takeoverStrings } from '../text/takeover.ts'
import { watchTexts } from '../text/watch.ts'

export function report($: EngineInterface): Operation {
  return {
    name: 'report',
    summary:
      'Files your report: once at the end of each round, and again in the same round to replace a call that was refused or wrong',
    input: reportInput,
    // `checkReport` names each misfit of the schema beside its own faults, so that one further call can be right.
    namesMisfits: true,
    callers: ['agent'],
    changes: 'outside the work',
    handler: (call) => runMarked($, call),
    byHand: [
      'End your turn with your report as your final text, each field of the report under a heading of its own: status, summary, done, requirements, findings, questions, notVerified, wrongInBrief and besides, and for a writer notTested, riskiestLine and checks. A reader adds evidenceHolds at the stage slice and unread at the stages whole and final, the job check-finding verdicts, and who was asked to read a fix reread.',
      'Write no file under reports/ yourself: orchestra or the coordinator files that text.',
    ],
  }
}

/**
 * Sets or clears the mark that a call of `report` by this agent broke in its present round, by which the end of its run
 * files its last text as it stands and does not send it back.
 */
export async function markReportFault($: EngineInterface, agentId: string, isFaulted: boolean): Promise<void> {
  await $.state.set({ plugin: 'orchestra', key: 'reportFaulted', id: agentId }, isFaulted)
}

/** Whether a call of `report` by this agent broke in its present round. */
export async function hasReportFault($: EngineInterface, agentId: string): Promise<boolean> {
  const { value = false } = await $.state.get({ plugin: 'orchestra', key: 'reportFaulted', id: agentId })
  return value
}

/** The call, which marks the agent where it breaks and throws the same error on, so that the fault is recorded as ever. */
async function runMarked($: EngineInterface, call: Call): Promise<Outcome> {
  try {
    return await runReport($, call)
  } catch (error) {
    // A mark that cannot be set leaves the end to send the agent back, and the fault is thrown on as it came.
    if (call.agentId !== null) await markReportFault($, call.agentId, true).catch(() => undefined)
    throw error
  }
}

async function runReport($: EngineInterface, call: Call): Promise<Outcome> {
  // Only an agent may call, and an agent's call carries its id.
  const { agentId } = call
  if (agentId === null) return refuse(reportTexts.notOurs)
  const started = await step(reportSteps.findAgent, () => findStarted($, agentId))
  if (started.kind === 'unreadable') return endUnreadable(started.file)
  if (started.kind === 'missing') return refuse(reportTexts.notOurs)
  const { work, name, type, conversation } = started.value
  const standing = await step(reportSteps.findAgent, () => lookFor($, call, conversation))
  if (standing.kind === 'replaced' && standing.by !== null) {
    // The conversation that sent it out may have no turn of its own any more, so its agents look for it.
    await step(reportSteps.findAgent, () => stepBack($, call))
    return refuse(takeoverStrings.noEdit)
  }
  // Each write asks what bars it for the conversation that sent the agent out, as every writer for an agent does, so that
  // a report after a clear lands in no work another conversation has taken since.
  const own = scopeFor($, call, conversation)
  const folder = workFolder(call.place.roots, work)
  const record = await step(reportSteps.readRecord, () => readJson($, recordFile(folder, name), asHelper))
  if (record.kind === 'unreadable') return endUnreadable(record.file)
  if (record.kind === 'missing') return refuse(reportTexts.noRecord(name, work))
  const { rounds: round = 1 } = record.value
  // The order the agent was given and not the plan, which may have moved a requirement since. Where it is gone, what it
  // asks for is taken as given, so that no agent is kept from filing its report.
  const [brief, plan] = await step(reportSteps.readOrder, () =>
    Promise.all([readText($, briefFile(folder, name)), readJson($, planFile(folder), asPlan)]),
  )
  // Without either the report would be stored with no commit or the wrong one.
  if (brief.kind === 'unreadable') return endUnreadable(brief.file)
  const order = brief.kind === 'found' ? readFacts(brief.value, name) : null
  const fix = await step(reportSteps.readFix, () => findFix($, folder, name, round))
  if (fix.kind === 'unreadable') return endUnreadable(fix.file)

  // The report is a file the coordinator reads and its page is shown, so a secret in it is not kept, as in a plan.
  const masked = await step(reportSteps.maskTexts, () => maskValue($, call, call.input, ''))
  const told = [
    masked.fields.length === 0 ? null : `${secretStrings.notKept} ${planTexts.maskedIn(masked.fields)}`,
    masked.fault,
  ]
  const at = timeAt(await $.clock.now())
  const checked = checkReport(masked.value, {
    ...{ name, round, at, isWriter: type === 'orchestra:writer', order },
    fix: fix.kind === 'found' ? fix.value : null,
    plan: plan.kind === 'found' ? plan.value : null,
  })
  // Not a refusal by rule: the agent mends the fields and calls again.
  if (checked.kind === 'refused') return { kind: 'failed', text: reportTexts.notFiled(checked.faults) }
  // Each written whole, so a later call of the round replaces both.
  const data = reportFile(folder, name, round)
  const filed = await step(reportSteps.writeReport, () => writeJson($, own, data, checked.report))
  // The agent may end its turn with the report as its text now, so it hears of the secret all the same, as in a plan.
  const unfiled = endUnwritten(filed)
  if (unfiled !== null) return { ...unfiled, text: ran([unfiled.text, ...told]).text }
  const page = reportPage(folder, name, round)
  const shown = await step(reportSteps.writePage, () => writeText($, own, page, renderReport(checked.report)))
  const unshown = endUnwritten(shown)
  if (unshown !== null) return { ...unshown, text: ran([unshown.text, ...told]).text }
  const count = await step(watchTexts.stopMoved, () => stopMoved($, agentId))
  return ran([reportTexts.stored(round, page), count === 0 ? null : watchTexts.stopped(count), ...told])
}

/**
 * The fix this agent was asked to read since the last report of an earlier round. The present round's own is passed over,
 * since a further call replaces it, and so is one that leaves the reading owed: the last text of a round that ended without
 * the call, and a report that was sent back.
 */
async function findFix($: EngineInterface, folder: string, name: string, round: number): Promise<Found<FixReading>> {
  const messages = await readText($, messagesFile(folder, name))
  if (messages.kind !== 'found') return messages
  // Most agents are asked for none, and then no older file of theirs has to be read.
  if (newestFixReading(messages.value, null) === null) return { kind: 'missing' }
  const { items: lines, unreadable } = await readLines($, logFolder(folder), asLogLine)
  // It may hold that a report was sent back. A damaged line passes, as for `undo`.
  const shut = unreadable.find(({ cause }) => cause !== 'broken')
  if (shut !== undefined) return { kind: 'unreadable', file: shut }
  const judged = new Map(
    lines.flatMap((line) => (isOfKind(line, 'judged') && line.agent === name ? [[line.round, line.verdict]] : [])),
  )
  let since: string | null = null
  for (let one = round - 1; one > 0 && since === null; one -= 1) {
    if (judged.get(one) === 'sent-back') continue
    const earlier = await readJson($, reportFile(folder, name, one), asReport)
    if (earlier.kind === 'unreadable') return earlier
    if (earlier.kind === 'found' && !('unstructured' in earlier.value)) since = earlier.value.at
  }
  const fix = newestFixReading(messages.value, since)
  return fix === null ? { kind: 'missing' } : { kind: 'found', value: fix }
}
