// Notes that the person is away, or that they are back. What follows from it is done in mod/events/away.ts.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { logFolder, workFile, workFolder } from '../core/paths.ts'
import { asLogLine, asWork, isOfKind } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Call, JsonObject, Operation, Outcome } from '../core/types.ts'
import { endAway } from '../events/away.ts'
import { untilReset } from '../events/week-stop.ts'
import { look } from '../io/holder.ts'
import { logLine } from '../io/log.ts'
import { changeJson, readJson, readLines } from '../io/store.ts'
import { readStand } from '../io/week-held.ts'
import { endUnreadable, endUnwritten, ran, step } from '../io/work.ts'
import { findWay } from './end-simple.ts'
import { awaySteps, awayTexts } from '../text/away.ts'
import { noteByHand } from '../text/work.ts'

type Given = JsonObject & { readonly state: 'on' | 'off'; readonly words?: string }

export function away($: EngineInterface): Operation {
  return {
    name: 'away',
    summary: 'Notes that the person is away, or that they are back',
    input: {
      type: 'object',
      properties: {
        state: { enum: ['on', 'off'], description: awayTexts.state },
        words: { type: 'string', description: awayTexts.words },
      },
      required: ['state'],
      additionalProperties: false,
    },
    findMisfit: (input) => {
      const { state, words = '' } = input as Given
      return state === 'on' && words.trim() === '' ? awayTexts.noWords : null
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runAway($, call),
    byHand: [
      'As the person leaves: open no dialog, keep each question to them in your reply, and leave a call that asks for their permission until they are back.',
      `As they write again: say that they count as back and name what waited. Where work.json in the work's folder still holds the field away, take it out.`,
      noteByHand,
    ],
  }
}

async function runAway($: EngineInterface, call: Call): Promise<Outcome> {
  const { state } = call.input as Given
  // No turn of Claude's follows what the person typed, and nothing stands between its answer and them.
  const isTyped = call.caller === 'person'
  const noWork = ran([awayTexts.noWork, isTyped ? null : awayTexts.onceOpen]).text
  const none: Outcome = state === 'on' ? { kind: 'failed', text: noWork } : ran([awayTexts.notAway])
  const standing = await look($, call)
  if (standing.kind !== 'holds') return none
  const folder = workFolder(call.place.roots, standing.held.work)
  const record = await step(awaySteps.readWork, () => readJson($, workFile(folder), asWork))
  if (record.kind === 'unreadable') return endUnreadable(record.file)
  if (state === 'off') {
    const back = await step(awaySteps.endAway, () => endAway($, call, isTyped))
    return ran(back === null ? [awayTexts.notAway] : [isTyped ? null : awayTexts.tell, back])
  }
  if (record.kind === 'missing' || record.value.end !== null) return none

  const { value: mode } = await $.state.get({ plugin: 'engine', key: 'mode' })
  // A prompt of the person's sets both, the second as `null`, and a typed command raises none. So before the first prompt
  // nothing is known, and after it a missing `hearsClassic` says that Claude Code passes orchestra over.
  const { value: waits } = await $.state.get({ plugin: 'orchestra', key: 'waitsForPerson' })
  const isUnknown = isTyped && waits === undefined
  const { value: hearsPrompts = isUnknown } = await $.state.get({ plugin: 'orchestra', key: 'hearsClassic' })
  const { items } = await readLines($, logFolder(folder), asLogLine)
  const isFirst = !items.some((line) => isOfKind(line, 'away') && line.isOn)
  const now = timeAt(await $.clock.now())
  // An absence that goes on keeps its beginning, so that what came before this call is named at its end too.
  const written = await step(awaySteps.write, () =>
    changeJson($, call, workFile(folder), asWork, (old) =>
      old === null ? null : { away: { since: now, ...old.away } },
    ),
  )
  const unwritten = endUnwritten(written)
  if (unwritten !== null) return unwritten
  const unlogged = endUnwritten(await logLine($, call, 'away', { isOn: true }))
  const session = findOpenSession(record.value)
  const runs = session !== null && session.stoppedAt === null
  const plainly = session?.branch === null ? awayTexts.goesOnKept : awayTexts.goesOn
  const week = await readWeek($, call)
  const stands = session === null ? awayTexts.goesOnBetween : awayTexts.goesOnStopped
  return ran([
    isTyped ? null : awayTexts.tell,
    runs ? (week ?? plainly) : stands,
    hearsPrompts ? awayTexts.held : awayTexts.heldQuestions,
    awayTexts.endsBy,
    runs ? (awayTexts.modes[mode ?? ''] ?? null) : null,
    isFirst && session !== null ? awayTexts.phone[await findWay($)] : null,
    unlogged?.text ?? null,
    isTyped ? null : awayTexts.stillHere,
  ])
}

/** What is said at the weekly stop, or `null`. Once the week has begun anew, the person's leaving is their word to go on. */
async function readWeek($: EngineInterface, call: Call): Promise<string | null> {
  const stand = await readStand($, call)
  if (stand?.isHeld !== true || stand.share < stand.stop) return null
  const { resetsAt, continueAfterReset } = stand
  return awayTexts.goesOnHeld(resetsAt, continueAfterReset && (await untilReset($, resetsAt)) !== null)
}
