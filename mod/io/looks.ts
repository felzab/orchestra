// Which looks at a work are answered, by Claude Code's own list of its agents.
import type { EngineInterface } from 'claude-code'
import { notOpenedIn } from '../core/check.ts'
import { changeLastLooks, type Check, type Look, reportFile, type Work } from '../core/work.ts'
import { checkTexts } from '../text/check.ts'
import { hasEnded } from './agents.ts'
import { git } from './git.ts'
import { readTime } from './scope.ts'
import { changeWork, readText, workFolder } from './store.ts'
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
 * What the answer names as not opened is kept in the look, and Claude is told of it, so that somebody reads that too.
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
  const isEnded = (id: string, last: Look): boolean => isOpen(last) && ended.some(({ agentId }) => agentId === id)
  const from = await findFrom($, work, ended)
  const left = new Map<string, string | null>()
  for (const check of ended) left.set(check.agentId, await findNotOpened($, work, check))
  const written = await changeWork($, work.name, ({ checks }) => ({
    ...(from === work.from ? {} : { from }),
    checks: ended.reduce<Work['checks']>(
      (all, { agentId }) =>
        changeLastLooks(all, (id, last) => id === agentId && isEnded(id, last), { answeredAt, notOpened: left.get(agentId) ?? null }),
      checks,
    ),
  }))
  for (const [agentId, files] of left) if (files !== null) await tellModel($, checkTexts.notOpened(agentId, files))
  return written ?? work
}

/**
 * What an agent left unopened, by the last line of its answer. Whoever had left nothing before may answer a further message
 * without that line.
 */
async function findNotOpened($: EngineInterface, { name }: Work, { agentId, errand, looks }: Check): Promise<string | null> {
  if (errand === 'harm') return null
  const report = await readText($, reportFile(await workFolder($, name), agentId, looks.length))
  const files = notOpenedIn(report.kind === 'found' ? report.value : '')
  return files === '' && looks.length > 1 && looks.at(-2)?.notOpened === null ? null : files
}

/** The commit behind which nobody has looked at all of the work, once these checks have ended. */
async function findFrom($: EngineInterface, { folder, wishAt, from }: Work, ended: Work['checks']): Promise<string | null> {
  let found = from
  for (const { errand, looks } of ended) {
    const { askedAt = wishAt, commit = null } = looks.at(-1) ?? {}
    if (errand !== 'all' || askedAt >= wishAt || commit === null) continue
    // It never moves back: one that was asked for earlier can end later, and a review can end behind the start of what is built.
    const isLater = found === null || (await git($, folder, ['merge-base', '--is-ancestor', found, commit])).kind === 'done'
    if (isLater) found = commit
  }
  return found
}

const isOpen = (look: Look | undefined): boolean =>
  look?.status === 'completed' && look.answeredAt === null
