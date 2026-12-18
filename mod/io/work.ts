// The reading of one work, and how a call on one ends where something does not go through.
import type { EngineInterface } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { hasNotReported } from '../core/holder.ts'
import { isSessionName } from '../core/names.ts'
import { agentsFolder, logFolder, planFile, workFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asPlan, type LogLine, type PlannedSession, type Work } from '../core/records.ts'
import type { Outcome, Scope, Unreadable, Written } from '../core/types.ts'
import { storeTexts } from '../text/store.ts'
import { workTexts } from '../text/work.ts'
import type { Settled } from './holder.ts'
import { readEntries, readJson, readLines } from './store.ts'

/** What the files of a work's folder say of it. */
export interface WorkState {
  readonly work: Work
  /** The last line of its log, or `null` where none can be read. */
  readonly lastLine: LogLine | null
  /** The next session of the plan that was not opened yet, or `null`. */
  readonly next: PlannedSession | null
  /** The helpers of its last session that have not reported. */
  readonly helpers: readonly string[]
  readonly unreadable: readonly Unreadable[]
}

export async function readState($: EngineInterface, scope: Scope, work: Work): Promise<WorkState> {
  const folder = workFolder(scope.place.roots, work.name)
  const [plan, lines, agents] = await Promise.all([
    readJson($, planFile(folder), asPlan),
    readLines($, logFolder(folder), asLogLine, 1),
    readEntries($, agentsFolder(folder), asHelper),
  ])
  const isOpened = (name: string): boolean => work.sessions.some((session) => session.name === name)
  // A name of another form is no session of this work, and it could word a line of orchestra's own.
  const planned = plan.kind === 'found' ? plan.value.sessions.filter(({ name }) => isSessionName(work.name, name)) : []
  const last = work.sessions.at(-1)
  return {
    work,
    lastLine: lines.items.at(-1) ?? null,
    next: planned.find(({ name, state }) => state === 'planned' && !isOpened(name)) ?? null,
    helpers: agents.items
      .map(({ value }) => value)
      .filter((helper) => helper.session === last?.name && hasNotReported(helper))
      .map(({ name }) => name),
    unreadable: [...(plan.kind === 'unreadable' ? [plan.file] : []), ...lines.unreadable, ...agents.unreadable],
  }
}

/** One line on a work: its last session, and when and in which conversation it was last worked on. */
export function describeWork({ work, lastLine }: WorkState, { place }: Scope): string {
  const last = work.sessions.at(-1)
  if (last === undefined) return workTexts.workWithoutSession(work.name, work.kind)
  const conversations = work.sessions.flatMap((session) => session.conversations)
  // Without a log the record itself says when the last conversation came to the work.
  const latest = last.conversations.at(-1)
  const id = lastLine?.conversation ?? latest?.id
  return workTexts.work({
    work: work.name,
    kind: work.kind,
    session: last.name,
    way: last.way,
    isOpen: last.end === null,
    at: lastLine?.at ?? latest?.since ?? last.start,
    isHere: id === place.conversation,
    title: conversations.findLast((one) => one.id === id)?.title ?? null,
  })
}

// How a call ends

type Ran = Outcome & { kind: 'ran' }
type Failed = Outcome & { kind: 'failed' }

export const ran = (said: readonly (string | null)[]): Ran => ({
  kind: 'ran',
  text: said.filter((text) => text !== null && text !== '').join('\n\n'),
})

/** Whether the folder lies on a network location, where orchestra does not work. No local path is spelled so. */
export const isOnNetwork = ({ place }: Scope): boolean => place.workspace.startsWith('//')

export const endOnNetwork: Outcome = { kind: 'failed', text: workTexts.onNetwork }

/** A refusal that nothing passes. */
export function refuse(reason: string): Outcome & { kind: 'refused' } {
  return { kind: 'refused', refusal: { reason, instead: null, isPassable: false } }
}

/** The sentence on a file that cannot be read. For one a later orchestra wrote, its form gives the whole of it. */
export function nameFile({ path, line, cause, reason }: Unreadable): string {
  return cause === 'newer' ? reason : workTexts.unreadable(path, line, reason) + workTexts.afterUnreadable(cause)
}

/**
 * How a call ends on a file that cannot be read. The dispatch enters a refusal in the work's log, so two causes are none:
 * no file of a work that a later orchestra wrote may change, and one that did not come back would be waited for once more.
 */
export function endUnreadable(file: Unreadable): Outcome {
  return file.cause === 'newer' || file.cause === 'slow'
    ? { kind: 'failed', text: nameFile(file) }
    : refuse(nameFile(file))
}

/** How a call ends whose folder is not free for it. */
export function endUnsettled(settled: Exclude<Settled, { kind: 'free' }>): Outcome {
  return settled.kind === 'no'
    ? { kind: 'failed', text: settled.answer }
    : { kind: 'refused', refusal: refusalOf(settled) }
}

const refusalOf = ({ refusal }: Settled & { kind: 'declined' }) => ({ ...refusal, isPassable: false }) as const

/** How a call ends that could not take the folder, or `null` where it did. Nothing was changed then, now or later. */
export function endUntaken(taken: Written): Failed | null {
  return taken.kind === 'held' ? { kind: 'failed', text: workTexts.notTaken(taken.path) } : endUnwritten(taken)
}

/** How a call ends whose write did not go through, or `null` where it did or there was nothing to write. */
export function endUnwritten(written: Written | null): Failed | null {
  switch (written?.kind) {
    case undefined:
    case 'written':
      return null
    case 'held':
      return { kind: 'failed', text: storeTexts.held(written.path) }
    case 'stopped':
      return { kind: 'failed', text: workTexts.stopped }
    case 'unreadable':
      return { kind: 'failed', text: nameFile(written.file) }
  }
}

/** Runs one step of an operation, so that a fault in it names the step. */
export async function step<T>(name: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    throw new StepFailed(name, error)
  }
}
