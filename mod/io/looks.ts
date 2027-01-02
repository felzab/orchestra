// Which looks at a work are answered, by Claude Code's own list of its agents.
import type { EngineInterface } from 'claude-code'
import { changeLastLooks, holderOf, type Look, type Work } from '../core/work.ts'
import { checkTexts } from '../text/check.ts'
import { hasEnded } from './agents.ts'
import { isWithin } from './git.ts'
import { readTime } from './scope.ts'
import { changeLooks } from './store.ts'
import { tellModel } from './tell-model.ts'

/** The agents that have answered in this process. */
const answered = new Set<string>()
export function noteAnswer(agentId: string): void {
  answered.add(agentId)
}

/**
 * Writes `answeredAt` into each look whose agent gave an answer and has ended, and gives the record as it stands then. An answer
 * alone says nothing: one that waits for its own tests has answered too, and is listed as `waiting`. Claude Code takes an agent
 * off its list about a minute after its end, so one that answered here and is gone has ended. One that an earlier process
 * left waiting never did.
 *
 * A look that was asked for before the last wish says nothing of that, but all it looked at needs nobody any more: `from` moves
 * to its commit.
 *
 * Claude is told of what the answer names as not opened, so that somebody reads that too: not while the person's stop stands or
 * once the work is no longer this conversation's, where nothing is to begin and `end` names it.
 */
export async function settleLooks($: EngineInterface, work: Work): Promise<Work> {
  const open = work.checks.filter(({ looks }) => isOpen(looks.at(-1)))
  if (open.length === 0) return work
  const listed = await $.agent.list()
  const ended = open.filter(({ agentId }) => {
    const agent = listed.find(({ id }) => id === agentId)
    return agent === undefined ? answered.has(agentId) : hasEnded(agent.status)
  })
  if (ended.length === 0) return work
  const answeredAt = await readTime($)
  const from = await findFrom($, work, ended)
  const hasEndedNow = (id: string, last: Look): boolean => isOpen(last) && ended.some(({ agentId }) => agentId === id)
  const written = await changeLooks($, work.name, ({ checks }) => ({
    ...(from === work.from ? {} : { from }),
    checks: changeLastLooks(checks, hasEndedNow, { answeredAt }),
  }))
  if (work.stoppedAt !== null || holderOf(work) !== (await $.session.id())) return written ?? work
  for (const { agentId, looks } of ended) {
    const files = looks.at(-1)?.notOpened ?? null
    if (files !== null) await tellModel($, checkTexts.notOpened(agentId, files))
  }
  return written ?? work
}

/** The commit behind which nobody has looked at all of the work, once these checks have ended. */
async function findFrom($: EngineInterface, { folder, wishAt, from }: Work, ended: Work['checks']): Promise<string | null> {
  let found = from
  for (const { errand, looks } of ended) {
    const { askedAt = wishAt, commit = null } = looks.at(-1) ?? {}
    if (errand !== 'all' || askedAt >= wishAt || commit === null) continue
    // It never moves back: one that was asked for earlier can end later, and a review can end behind the start of what is built.
    const isLater = found === null || (await isWithin($, folder, found, commit))
    if (isLater) found = commit
  }
  return found
}

const isOpen = (look: Look | undefined): boolean =>
  look?.status === 'completed' && look.answeredAt === null
