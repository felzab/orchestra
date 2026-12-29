// Who checks a work, as Claude Code itself reports it: each start and each answer of the agent `orchestra:check` is written
// down here, so that no word of the conversation's own says that somebody looked.
import type { AgentReportInput, AgentSpawnInput, AgentSpawnResult, EngineInterface, ToolCallInput } from 'claude-code'
import { branchOf } from '../core/agent-tree.ts'
import { checkType } from '../core/names.ts'
import { type Check, type Look, reportFile, type Work } from '../core/work.ts'
import { commitAt } from '../io/git.ts'
import { bringCopy } from '../io/make-tree.ts'
import { readTime } from '../io/scope.ts'
import { changeText, changeWork, findLastWork, findOwnWork, workFolder } from '../io/store.ts'
import { whyHeld } from '../io/week-held.ts'
import { maskWords } from '../io/words.ts'
import { refusalWhileStopped } from '../ops/stop.ts'
import { checkTexts } from '../text/check.ts'

/**
 * The refusal of an `Agent` call that would have a check work among the person's own files, or `null`: without `isolation`
 * Claude Code asks for no copy, and nothing else shows that one is missing.
 */
export async function refuseCall($: EngineInterface, e: ToolCallInput): Promise<string | null> {
  const { subagent_type: type, isolation } = e as { readonly subagent_type?: unknown; readonly isolation?: unknown }
  if (type !== checkType || isolation === 'worktree') return null
  const work = await findOwnWork($)
  return work === null || (await commitAt($, work.folder, 'HEAD')) === null ? null : checkTexts.needsCopy
}

/**
 * Run as an agent starts, or starts again: behind a message, or as a command of its own ends, which has no `tool_use_id`. Such a
 * wake opens the last look again and adds none.
 */
export async function sendAgent(
  $: EngineInterface,
  e: AgentSpawnInput,
  goOn: (e: AgentSpawnInput) => Promise<AgentSpawnResult>,
): Promise<AgentSpawnResult> {
  const work = await findOwnWork($)
  if (work === null) return goOn(e)
  const isCheck = e.subagentType === checkType
  const again = e.resume?.agentId
  if (again !== undefined && e.tool_use_id === '') {
    if (isCheck) await changeLook($, work, again, () => ({ answeredAt: null, status: null }))
    return goOn(e)
  }
  const bar = (await refusalWhileStopped($)) ?? (await whyHeld($, work, isCheck ? 'check' : 'agent'))
  if (bar !== null) return { deny: bar }
  if (!isCheck) return goOn(e)

  let commit: string | null = null
  // In a review of two commits the agent itself has taken its copy to the later one.
  if (again !== undefined && work.kind === 'build') {
    const brought = await bringCopy($, work.folder, again)
    if ('refusal' in brought) return { deny: brought.refusal }
    commit = brought.commit
  }
  const start = startCheck($, work, e, commit, goOn)
  starts.add(start)
  try {
    return await start
  } finally {
    starts.delete(start)
  }
}

/** The starts of checks that are on their way, for which an answer waits: a quick agent's can come before its look is written down. */
const starts = new Set<Promise<unknown>>()

/** `brought` is the commit its copy was brought to, or `null` for a new agent. */
async function startCheck(
  $: EngineInterface,
  work: Work,
  e: AgentSpawnInput,
  brought: string | null,
  goOn: (e: AgentSpawnInput) => Promise<AgentSpawnResult>,
): Promise<AgentSpawnResult> {
  const askedAt = await readTime($)
  const started = await goOn(e)
  const { agentId } = started
  if (agentId === undefined) return started
  // The branch of a new copy stands where `makeCopy` began it, also once the agent has moved on.
  const commit = brought ?? (await commitAt($, work.folder, `refs/heads/${branchOf(agentId)}`))
  const look: Look = { askedAt, commit, answeredAt: null, status: null }
  await changeWork($, work.name, ({ checks }) => {
    const known = checks.find((one) => one.agentId === agentId)
    const check: Check = known ?? { agentId, errand: errandIn(e.prompt), inPlaceOf: null, looks: [] }
    return { checks: [...checks.filter((one) => one !== known), { ...check, looks: [...check.looks, look] }] }
  })
  return started
}

const errandIn = (prompt: string): Check['errand'] =>
  /^How is it made\?/m.test(prompt) ? 'made' : /^Make this happen:/m.test(prompt) ? 'harm' : 'all'

/** So Claude Code opens its own note in auto mode where an agent ended without handing its report over. */
const undelivered = 'The subagent ended without delivering a report'

/** Run as an agent answers. Whether it has ended with that, `settleLooks` finds out later: within this event it is still listed as running. */
export async function takeReport($: EngineInterface, { agentId, subagentType, status, text }: AgentReportInput): Promise<void> {
  if (subagentType !== checkType) return
  await Promise.allSettled(starts)
  const work = await findLastWork($)
  const check = work?.checks.find((one) => one.agentId === agentId)
  if (work === null || check === undefined) return
  const hasAnswered = status === 'completed' && text.trim() !== '' && !text.startsWith(undelivered)
  if (hasAnswered) {
    const { text: words } = await maskWords($, text.trim())
    const path = reportFile(await workFolder($, work.name), agentId, check.looks.length)
    // Two answers can belong to one look, and the second may be "my report stands".
    await changeText($, path, (old) => {
      const both = [old?.trim() ?? '', words].filter((one) => one !== '').sort((one, other) => other.length - one.length)
      return `${both.join('\n\n---\n\n')}\n`
    })
  }
  await changeLook($, work, agentId, () => ({ status: hasAnswered ? 'completed' : status === 'completed' ? 'failed' : status }))
}

/** Changes the last look of an agent, where the work has one of it. */
async function changeLook($: EngineInterface, work: Work, agentId: string, change: () => Partial<Look>): Promise<void> {
  await changeWork($, work.name, ({ checks }) => ({
    checks: checks.map((one) => {
      const last = one.looks.at(-1)
      return one.agentId !== agentId || last === undefined
        ? one
        : { ...one, looks: [...one.looks.slice(0, -1), { ...last, ...change() }] }
    }),
  }))
}
