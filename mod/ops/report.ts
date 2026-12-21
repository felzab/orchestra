// The tool by which an agent of orchestra's files its result: the call is checked against the agent's own order, and the
// report and its page are stored in the agent's work under its name and round.
//
// The call names nobody. Who calls is the agent of the call's id, as the index its spawn wrote says, so an agent files for
// itself alone. The report goes into the work that index names, which the conversation that sent the agent out holds, so
// the call takes no folder; each write asks what bars it, as every write into a work does.
import type { EngineInterface } from 'claude-code'
import { planFile, reportFile, reportPage, workFolder } from '../core/paths.ts'
import { asHelper, asPlan, type Plan } from '../core/records.ts'
import { checkReport, renderReport, reportInput } from '../core/report.ts'
import { timeAt } from '../core/time.ts'
import type { Call, Operation, Outcome } from '../core/types.ts'
import { scopeFor } from '../events/session.ts'
import { findStarted, recordFile } from '../io/agents.ts'
import { readJson, writeJson, writeText } from '../io/store.ts'
import { endUnreadable, endUnwritten, ran, refuse, step } from '../io/work.ts'
import { maskValue } from '../io/words.ts'
import { planTexts } from '../text/plan.ts'
import { reportSteps, reportTexts } from '../text/report.ts'
import { secretStrings } from '../text/secrets.ts'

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
      'End your turn with your report as your final text, each field of the report under a heading of its own: status, summary, done, requirements, findings, questions, notVerified, wrongInBrief and besides, and for a writer notTested and riskiestLine.',
      'Write no file under reports/ yourself: orchestra or the coordinator files that text.',
    ],
  }
}

/** The requirement ids the order of an item names, in the plan's order, as the order lists them. */
export function idsOf(plan: Plan | null, item: string | null): readonly string[] {
  const planned = plan?.items?.find(({ id }) => id === item)
  return (plan?.requirements ?? []).map(({ id }) => id).filter((id) => planned?.requirements.includes(id) ?? false)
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
  // Each write asks what bars it for the conversation that sent the agent out, as every writer for an agent does, so that
  // a report after a clear lands in no work another conversation has taken since.
  const own = scopeFor($, call, conversation)
  const folder = workFolder(call.place.roots, work)
  const record = await step(reportSteps.readRecord, () => readJson($, recordFile(folder, name), asHelper))
  if (record.kind === 'unreadable') return endUnreadable(record.file)
  if (record.kind === 'missing') return refuse(reportTexts.noRecord(name, work))
  const { rounds: round = 1, item = null } = record.value
  const plan = await step(reportSteps.readPlan, () => readJson($, planFile(folder), asPlan))
  if (plan.kind === 'unreadable') return endUnreadable(plan.file)

  // The report is a file the coordinator reads and its page is shown, so a secret in it is not kept, as in a plan.
  const masked = await step(reportSteps.maskTexts, () => maskValue($, call, call.input, ''))
  const told = [
    masked.fields.length === 0 ? null : `${secretStrings.notKept} ${planTexts.maskedIn(masked.fields)}`,
    masked.fault,
  ]
  const at = timeAt(await $.clock.now())
  const ids = idsOf(plan.kind === 'found' ? plan.value : null, item)
  const checked = checkReport(masked.value, { name, round, at, isWriter: type === 'orchestra:writer', ids })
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
  return ran([reportTexts.stored(round, page), ...told])
}
