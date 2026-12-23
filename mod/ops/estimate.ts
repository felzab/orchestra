// Says when the session is likely to end and what it takes of the week, from measured figures alone.
import type { EngineInterface } from 'claude-code'
import { forecastOf, minutesByJob, pointsForEach, standingSessions } from '../core/forecast.ts'
import { findOpenSession } from '../core/holder.ts'
import { modelOf } from '../core/model.ts'
import { agentsFolder, logFolder, planFile, workFile, workFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asPlan, asWork } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Call, Operation, Outcome } from '../core/types.ts'
import { readSettings } from '../io/config.ts'
import { readHeld } from '../io/holder.ts'
import { readOpen } from '../io/ledger.ts'
import { readEntries, readJson, readLines } from '../io/store.ts'
import { readUsage } from '../io/usage.ts'
import { isWeekHeld } from '../io/week-held.ts'
import { nameFile, ran, refuse } from '../io/work.ts'
import { estimateTexts, type Expected, type Paid } from '../text/estimate.ts'
import { statusTexts } from '../text/status.ts'
import { noteByHand } from '../text/work.ts'

export function estimate($: EngineInterface): Operation {
  return {
    name: 'estimate',
    summary: 'Says when the session is likely to end and what it takes of the week',
    input: {
      type: 'object',
      properties: {
        agents: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            properties: {
              session: { type: 'string', minLength: 1, description: 'The name of a session of the plan.' },
              count: { type: 'integer', minimum: 0, description: 'How many agents you expect in it.' },
            },
            required: ['session', 'count'],
            additionalProperties: false,
          },
          description:
            'For the approval of a plan and for a specification: how many agents you expect in each session. ' +
            'The answer then gives their share of the week in place of the forecast for the session at hand.',
        },
      },
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'nothing',
    handler: (call) => runEstimate($, call),
    byHand: ['Say that there is no computed forecast, and give no figure from memory.', noteByHand],
  }
}

/** It reads the work that stands in the folder, whichever conversation holds it, since it changes nothing. */
async function runEstimate($: EngineInterface, call: Call): Promise<Outcome> {
  const failed = (text: string): Outcome => ({ kind: 'failed', text })
  const held = await readHeld($, call)
  if (held.kind === 'unreadable') return failed(nameFile(held.file))
  if (held.kind === 'missing') return failed(statusTexts.noWork)
  const folder = workFolder(call.place.roots, held.value.work)
  const [work, plan, agents, log, ledger] = await Promise.all([
    readJson($, workFile(folder), asWork),
    readJson($, planFile(folder), asPlan),
    readEntries($, agentsFolder(folder), asHelper),
    readLines($, logFolder(folder), asLogLine),
    readOpen($, call, held.value.work),
  ])
  // A figure from half of the records would be a wrong one.
  const unread = [work, plan].flatMap((one) => (one.kind === 'unreadable' ? [one.file] : []))
  const files = [...unread, ...agents.unreadable, ...log.unreadable, ...ledger.unreadable]
  if (files.length > 0) return failed(files.map(nameFile).join('\n'))
  if (work.kind !== 'found' || work.value.end !== null) return failed(statusTexts.noWork)

  const planned = plan.kind === 'found' ? plan.value : null
  const lines = log.items
  const paid = async (): Promise<Paid> => {
    const week = await readUsage($)
    if (week.kind !== 'noWeeklyWindow') return { kind: 'share', points: pointsForEach(lines) }
    return { kind: 'use', model: modelOf((await readSettings($, call)).layers).model }
  }

  // The dispatch has held the field to its schema.
  const expected = call.input.agents as unknown as readonly Expected[] | undefined
  if (expected !== undefined) {
    const known = standingSessions(planned).map(({ name }) => name)
    const strange = expected.map(({ session }) => session).filter((name) => !known.includes(name))
    if (strange.length > 0) return refuse(estimateTexts.unknownSession(strange, known))
    return ran([estimateTexts.expected(expected, await paid())])
  }

  const session = findOpenSession(work.value)
  if (session === null) return ran([estimateTexts.noSession])
  const helpers = agents.items.map(({ value }) => value)
  const now = await $.clock.now()
  const forecast = forecastOf(
    { kind: work.value.kind, plan: planned, session, helpers },
    minutesByJob(helpers, lines, session.name),
    now,
  )
  if (forecast === null) return ran([estimateTexts.noItem])
  const { toCome, isDone, minutes, unmeasured } = forecast
  const unit = await paid()
  const count = toCome.length === 0 ? estimateTexts.lastOnes : estimateTexts.toCome(toCome, unit)
  // The level calls for no repair, so one that a stop holds back is found in the ledger alone.
  const isWaiting = ledger.items.some(
    ({ kind, trigger = '' }) => (kind === 'dispatch' || kind === 'message') && ['go-on', 'reset', 'slot'].includes(trigger),
  )
  const isStopped = session.stoppedAt !== null
  const isHeld = (toCome.length > 0 || isWaiting) && (isStopped || (await isWeekHeld($, call)))
  if (isHeld && toCome.length === 0) return ran([estimateTexts.held(null, isStopped)])
  if (isDone) return ran([estimateTexts.nothingLeft])
  // What a stop holds back has no time where only those at work now were measured.
  if (minutes === null || (isHeld && toCome.every((job) => unmeasured.includes(job)))) {
    // Where nothing at all was measured, no count stands beside the sentence, or it would read as one.
    const isMeasured = unit.kind === 'share' && unit.points !== null
    return ran([isHeld ? estimateTexts.noEndNow(isStopped) : null, estimateTexts.notMeasured(unmeasured), isMeasured ? count : null])
  }
  const whole = Math.ceil(minutes)
  if (isHeld) return ran([estimateTexts.held(whole, isStopped, unmeasured), count])
  return ran([estimateTexts.ends(timeAt(now + whole * 60_000), whole, unmeasured), count])
}
