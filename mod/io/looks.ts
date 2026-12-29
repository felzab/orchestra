// Which looks at a work are answered, by Claude Code's own list of its agents.
import type { EngineInterface } from 'claude-code'
import type { Work } from '../core/work.ts'
import { hasEnded } from './agents.ts'
import { readTime } from './scope.ts'
import { changeWork } from './store.ts'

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
 */
export async function settleLooks($: EngineInterface, work: Work): Promise<Work> {
  const open = work.checks.filter(({ looks }) => isOpen(looks.at(-1)))
  if (open.length === 0) return work
  const listed = await $.agent.list()
  const ended = open
    .map(({ agentId }) => agentId)
    .filter((agentId) => {
      const agent = listed.find(({ id }) => id === agentId)
      return agent === undefined ? answered.has(agentId) : hasEnded(agent.status)
    })
  if (ended.length === 0) return work
  const answeredAt = await readTime($)
  const written = await changeWork($, work.name, ({ checks }) => ({
    checks: checks.map((check) => {
      const last = check.looks.at(-1)
      if (last === undefined || !isOpen(last) || !ended.includes(check.agentId)) return check
      return { ...check, looks: [...check.looks.slice(0, -1), { ...last, answeredAt }] }
    }),
  }))
  return written ?? work
}

const isOpen = (look: Work['checks'][number]['looks'][number] | undefined): boolean =>
  look?.status === 'completed' && look.answeredAt === null
