// Who checks a work, as Claude Code itself reports it: each start and each answer of the agent `orchestra:check` is written
// down here, so that no word of the conversation's own says that somebody looked.
import type { AgentReportInput, AgentSpawnInput, AgentSpawnResult, EngineInterface, ToolCallInput } from 'claude-code'
import { branchOf } from '../core/agent-tree.ts'
import { uncheckedFrom } from '../core/check.ts'
import { checkType } from '../core/names.ts'
import { type Check, type Look, messageFile, reportFile, type Work } from '../core/work.ts'
import { findAgent } from '../io/agents.ts'
import { callInPlace, isToBeReplaced, orderOf } from '../io/check-call.ts'
import { commitAt } from '../io/git.ts'
import { noteAnswer, settleLooks } from '../io/looks.ts'
import { bringCopy } from '../io/make-tree.ts'
import { readTime } from '../io/scope.ts'
import { changeText, changeWork, findLastWork, findOwnWork, readText, workFolder } from '../io/store.ts'
import { whyHeld } from '../io/week-held.ts'
import { maskWords } from '../io/words.ts'
import { refusalWhileStopped } from '../ops/stop.ts'
import { checkTexts } from '../text/check.ts'

/**
 * The refusal of an `Agent` call that would have a check work among the person's own files, or look at nothing, or `null`:
 * without `isolation` Claude Code asks for no copy, and nothing else shows that one is missing.
 */
export async function refuseCall($: EngineInterface, e: ToolCallInput): Promise<string | null> {
  const { subagent_type: type, isolation, description, prompt, model } = e as Readonly<Record<string, unknown>>
  if (type !== checkType) return null
  const work = await findOwnWork($)
  const head = work === null ? null : await commitAt($, work.folder, 'HEAD')
  if (work === null || head === null) return null
  const from = uncheckedFrom(work)
  const isAsGiven = typeof prompt === 'string' && prompt.trim() === (await orderOf($, work, from))
  if (work.kind === 'build' && head === from && isAsGiven) return checkTexts.nothingToCheck
  if (isolation === 'worktree') return null
  return checkTexts.needsCopy(JSON.stringify({ subagent_type: type, description, prompt, isolation: 'worktree', model }, null, 2))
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
  if (again !== undefined) {
    // The answer to a message puts a new look behind the last one, which has to be told as answered before.
    const { checks } = await settleLooks($, work)
    const asked = checks.find(({ agentId }) => agentId === again)
    const instead = asked === undefined ? null : await sendInPlace($, work, asked, e.prompt)
    if (instead !== null) return { deny: instead }
    // In a review of two commits the agent itself has taken its copy to the later one.
    if (work.kind === 'build') {
      const brought = await bringCopy($, work.folder, again)
      if ('refusal' in brought) return { deny: brought.refusal }
      commit = brought.commit
    }
  }
  const start = startCheck($, work, e, commit, goOn)
  starts.add(start)
  try {
    return await start
  } finally {
    starts.delete(start)
  }
}

/**
 * The call of somebody fresh in place of an agent that costs more to wake, with the message kept for that one, or `null` where
 * the message goes out: also where nothing changed since that agent looked, since it is then a question on what it found.
 */
async function sendInPlace($: EngineInterface, work: Work, check: Check, message: string): Promise<string | null> {
  if (work.kind !== 'build' || check.looks.at(-1)?.commit === (await commitAt($, work.folder, 'HEAD'))) return null
  if (!(await isToBeReplaced($, check))) return null
  const { text } = await maskWords($, message)
  await changeText($, messageFile(await workFolder($, work.name), check.agentId), () => `${text.trim()}\n`)
  const said = checkTexts.rests(check.agentId, await callInPlace($, work, check, true))
  return check.errand === 'harm' ? `${said}\n${checkTexts.sameHarm}` : said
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
  const look: Look = { askedAt, commit, answeredAt: null, status: null, tokens: null }
  const startedIn = await $.session.id()
  await changeWork($, work.name, ({ checks }) => {
    const known = checks.find((one) => one.agentId === agentId)
    const check: Check = known ?? { agentId, ...errandIn(e.prompt, checks), startedIn, looks: [] }
    return { checks: [...checks.filter((one) => one !== known), { ...check, looks: [...check.looks, look] }] }
  })
  return started
}

/** What the lines behind the order of a new agent send it out for. */
function errandIn(prompt: string, checks: readonly Check[]): Pick<Check, 'errand' | 'inPlaceOf'> {
  const errand = /^How is it made\?/m.test(prompt) ? 'made' : /^Make this happen:/m.test(prompt) ? 'harm' : 'all'
  const [, before] = /^This check takes the place of (\S+)\. /m.exec(prompt) ?? []
  return { errand, inPlaceOf: checks.find(({ agentId }) => agentId === before)?.agentId ?? null }
}

/** So Claude Code opens its own note in auto mode where an agent ended without handing its report over. */
const undelivered = 'The subagent ended without delivering a report'

/** Run as an agent answers. Whether it has ended with that, `settleLooks` finds out later: within this event it is still listed as running. */
export async function takeReport($: EngineInterface, { agentId, subagentType, status, text }: AgentReportInput): Promise<void> {
  if (subagentType !== checkType) return
  const find = async () => {
    const work = await findLastWork($)
    const check = work?.checks.find((one) => one.agentId === agentId)
    return work === null || check === undefined ? null : { work, check }
  }
  let found = await find()
  if (found?.check.looks.at(-1)?.status !== null) {
    await Promise.allSettled(starts)
    found = await find()
  }
  if (found === null) return
  const { work, check } = found
  const path = reportFile(await workFolder($, work.name), agentId, check.looks.length)
  const hasText = text.trim() !== '' && !text.startsWith(undelivered)
  if (status === 'completed' && hasText) {
    const { text: words } = await maskWords($, text.trim())
    // Two answers can belong to one look, and the second may be "my report stands".
    await changeText($, path, (old) => {
      const both = [old?.trim() ?? '', words].filter((one) => one !== '').sort((one, other) => other.length - one.length)
      return `${both.join('\n\n---\n\n')}\n`
    })
  }
  // One that a command of its own woke again may have nothing to add to the report it has given, or be stopped then.
  const hasAnswered = (await readText($, path)).kind === 'found'
  const kept = hasAnswered ? 'completed' : status === 'completed' ? 'failed' : status
  // Claude Code takes an agent off its list about a minute after its end, and the figure goes with it.
  const tokens = (await findAgent($, agentId))?.tokenCount || null
  noteAnswer(agentId)
  await changeLook($, work, agentId, () => ({ status: kept, tokens }))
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
