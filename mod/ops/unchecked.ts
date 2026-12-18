import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { workFile, workFolder } from '../core/paths.ts'
import { asWork } from '../core/records.ts'
import type { Call, Operation, Outcome } from '../core/types.ts'
import { look } from '../io/holder.ts'
import { logLine } from '../io/log.ts'
import { changeJson, readJson } from '../io/store.ts'
import { commandStrings } from '../text/commands.ts'
import { statusTexts } from '../text/status.ts'
import { storeTexts } from '../text/store.ts'

export function unchecked($: EngineInterface): Operation {
  return {
    name: 'unchecked',
    summary: 'Turns refusals by rule into log lines for this session',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['person'],
    changes: 'the work',
    handler: (call) => runUnchecked($, call),
    byHand: ['This is never done by Claude. The person sets the field unchecked of the session in work.json to true.'],
  }
}

function runUnchecked($: EngineInterface, call: Call): Promise<Outcome> {
  return switchChecks($, call, 'unchecked')
}

/** Sets what the open session's record says of the rules, which the dispatch reads before it refuses. */
export async function switchChecks($: EngineInterface, call: Call, kind: 'unchecked' | 'checked'): Promise<Outcome> {
  const noSession: Outcome = { kind: 'failed', text: statusTexts.noSession }
  // The dispatch has taken the folder, unless no work stands there.
  const standing = await look($, call)
  if (standing.kind !== 'holds') return noSession
  const path = workFile(workFolder(call.place.roots, standing.held.work))
  const work = await readJson($, path, asWork)
  if (work.kind === 'unreadable') {
    return { kind: 'failed', text: commandStrings.folderUnreadable(work.file.path, work.file.reason) }
  }
  const session = work.kind === 'found' ? findOpenSession(work.value) : null
  if (session === null) return noSession

  const unchecked = kind === 'unchecked'
  const written = await changeJson($, call, path, asWork, (old) =>
    old === null
      ? null
      : { sessions: old.sessions.map((one) => (one.name === session.name ? { ...one, unchecked } : one)) },
  )
  switch (written.kind) {
    case 'written':
      await logLine($, call, kind, {})
      return { kind: 'ran', text: statusTexts[kind](session.name) }
    case 'held':
      return { kind: 'failed', text: storeTexts.held(written.path) }
    case 'stopped':
      return { kind: 'failed', text: commandStrings.folderLost }
    case 'unreadable':
      return { kind: 'failed', text: commandStrings.folderUnreadable(written.file.path, written.file.reason) }
  }
}
