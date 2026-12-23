// The end of a tree as Claude Code sees it: whether it takes the tree away once the agent in it has ended.
import type { EngineInterface, VcsReleaseInput, VcsReleaseResult } from 'claude-code'
import { isUnderWay } from '../core/forecast.ts'
import { workFolder } from '../core/paths.ts'
import { asHelper, type Started } from '../core/records.ts'
import type { GoingOn, Scope } from '../core/types.ts'
import { findStarted, recordFile } from '../io/agents.ts'
import { findLiveSession } from '../io/holder.ts'
import { readJson } from '../io/store.ts'
import { releaseTexts } from '../text/release.ts'
import { makeScope } from './session.ts'

/**
 * Keeps the unused tree of an agent of orchestra's while a session is live, since a message to an agent whose tree is
 * gone sets it to work in the session's checkout. The tree of an agent that was cut short stays after that too, since
 * Git names no file that it ignores. Every other tree is Claude Code's to take away.
 */
export async function answerRelease(
  $: EngineInterface,
  e: VcsReleaseInput,
  run: GoingOn<VcsReleaseInput, VcsReleaseResult>,
): Promise<VcsReleaseResult> {
  const { agentId } = e
  // The state is asked before any file, so that a plain chat costs none.
  const { value: heldWork = null } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
  if (agentId === undefined || heldWork === null) return run.goOn(e)
  const scope = await makeScope($, run)
  run.know(scope)
  const started = await findStarted($, agentId)
  if (started.kind === 'missing') return run.goOn(e)
  // An entry that cannot be read is there all the same, so its agent is orchestra's.
  const isCutShort = started.kind === 'unreadable' || (await wasCutShort($, scope, started.value))
  return isCutShort || (await findLiveSession($, scope)) !== null ? { kept: releaseTexts.kept } : run.goOn(e)
}

/** Whether the agent was stopped or its record names no end. One whose record cannot be read may have been. */
async function wasCutShort($: EngineInterface, scope: Scope, { work, name }: Started): Promise<boolean> {
  const record = await readJson($, recordFile(workFolder(scope.place.roots, work), name), asHelper)
  if (record.kind !== 'found') return record.kind === 'unreadable'
  return record.value.state === 'stopped' || isUnderWay(record.value)
}
