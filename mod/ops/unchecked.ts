import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { workFile, workFolder } from '../core/paths.ts'
import { asWork, type Work } from '../core/records.ts'
import type { Call, Operation, Outcome } from '../core/types.ts'
import { look } from '../io/holder.ts'
import { logLine } from '../io/log.ts'
import { readJson } from '../io/store.ts'
import { endUnwritten, nameFile } from '../io/work.ts'
import { statusTexts } from '../text/status.ts'

export function unchecked($: EngineInterface): Operation {
  return {
    name: 'unchecked',
    summary: 'Turns refusals by rule into log lines for this session, or lets the rules refuse again',
    input: {
      type: 'object',
      properties: {
        state: {
          enum: ['on', 'off'],
          default: 'on',
          description:
            'With on a refusal by rule is only a line in the log; with off the rules refuse again. Without it, on.',
        },
      },
      additionalProperties: false,
    },
    callers: ['person'],
    changes: 'the work',
    handler: (call) => runUnchecked($, call),
    byHand: [
      'There is no way by hand, since the setting stands in no file. /orchestra:do override passes one refusal.',
    ],
  }
}

async function runUnchecked($: EngineInterface, call: Call): Promise<Outcome> {
  const noSession: Outcome = { kind: 'failed', text: statusTexts.noSession }
  // The dispatch has taken the folder, unless no work stands there.
  const standing = await look($, call)
  if (standing.kind !== 'holds') return noSession
  const work = await readJson($, workFile(workFolder(call.place.roots, standing.held.work)), asWork)
  if (work.kind === 'unreadable') return { kind: 'failed', text: nameFile(work.file) }
  const session = work.kind === 'found' ? findOpenSession(work.value) : null
  if (session === null) return noSession

  const state = call.input.state === 'off' ? 'off' : 'on'
  await $.state.set({ plugin: 'orchestra', key: 'uncheckedSession' }, state === 'on' ? session.name : null)
  const switched = statusTexts.unchecked[state](session.name)
  const unlogged = endUnwritten(await logLine($, call, 'unchecked', { state }))
  return unlogged === null ? { kind: 'ran', text: switched } : { ...unlogged, text: `${switched}\n\n${unlogged.text}` }
}

/**
 * Whether the person has switched the refusals off in the session of this work that has no end. The switch stands in the
 * state alone, since a model can write a file.
 */
export async function isUnchecked($: EngineInterface, work: Work): Promise<boolean> {
  const { value: switched = null } = await $.state.get({ plugin: 'orchestra', key: 'uncheckedSession' })
  return switched !== null && findOpenSession(work)?.name === switched
}
