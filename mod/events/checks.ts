// Who checks a work, as Claude Code itself reports it: each start and each answer of the agent `orchestra:check` is written
// down here, so that no word of the conversation's own says that somebody looked.
import type { AgentReportInput, AgentSpawnInput, AgentSpawnResult, EngineInterface, ToolCallInput } from 'claude-code'
import { branchOf } from '../core/agent-tree.ts'
import { errandLines, leftBehind, linesOfLargeCheck, looksAtWish, olderIn, placeLine, uncheckedFrom, unreadFrom } from '../core/check.ts'
import { checkType } from '../core/names.ts'
import { changeLastLooks, type Check, type Look, messageFile, reportFile, type Work } from '../core/work.ts'
import { findAgent } from '../io/agents.ts'
import { sayReturn } from '../io/branches.ts'
import { countChanges } from '../io/changed-count.ts'
import { callInPlace, callToCheck, isToBeReplaced, orderOf } from '../io/check-call.ts'
import { commitAt } from '../io/git.ts'
import { noteAnswer, settleLooks } from '../io/looks.ts'
import { bringCopy } from '../io/make-tree.ts'
import { readTime } from '../io/scope.ts'
import { changeLooks, changeText, changeWork, findOwnWork, readText, readWorks, workFolder } from '../io/store.ts'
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
  const left = await sayReturn($, work)
  if (left !== null) return left
  if (work.kind === 'build' && head === from && isAsGiven) return checkTexts.nothingToCheck
  if (isolation === 'worktree') return typeof prompt === 'string' ? holdUnread($, work, prompt) : null
  return checkTexts.needsCopy(JSON.stringify({ subagent_type: type, description, prompt, isolation: 'worktree', model }, null, 2))
}

/** Each call that was held back, by its work, its wish and what it is sent for: made again it goes out. */
const held = new Set<string>()

/** Why the first check of a large work waits, once: nobody has read how it is made, and what that brings has to be checked too. */
async function holdUnread($: EngineInterface, work: Work, prompt: string): Promise<string | null> {
  const { errand } = errandIn(prompt, work.checks)
  const key = [work.name, work.wishAt, errand].join(' ')
  if (work.kind !== 'build' || errand === 'made' || looksAtWish(work).length > 0 || held.has(key)) return null
  const start = olderIn(prompt) ?? work.from
  const unread = await countChanges($, work.folder, unreadFrom(work, start), 'HEAD')
  if (unread === null || unread.lines <= linesOfLargeCheck) return null
  held.add(key)
  return checkTexts.unread(await callToCheck($, work, start, [errandLines.made]))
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
    if (isCheck) await changeLook($, work, again, { answeredAt: null, status: null })
    return goOn(e)
  }
  const bar = (await refusalWhileStopped($)) ?? (await whyHeld($, work, isCheck ? 'check' : 'agent'))
  if (bar !== null) return { deny: bar }
  if (!isCheck) return goOn(e)

  let commit: string | null = null
  if (again !== undefined) {
    const left = await sayReturn($, work)
    if (left !== null) return { deny: left }
    // The answer to a message puts a new look behind the last one, which has to be told as answered before.
    const { checks } = await settleLooks($, work)
    const asked = checks.find(({ agentId }) => agentId === again)
    if (asked !== undefined && (await goesInstead($, work, asked))) return { deny: await wordInstead($, work, asked, e.prompt) }
    // In a review of two commits the agent itself has taken its copy to the later one.
    if (work.kind === 'build') {
      const brought = await bringCopy($, work.folder, again)
      if ('refusal' in brought) {
        // What it was asked is how the work is made, and somebody in its place would count as one who checked it.
        const isAlone = asked === undefined || asked.errand === 'made'
        return { deny: isAlone ? brought.refusal : await wordInstead($, work, asked, e.prompt) }
      }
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
 * Whether somebody fresh goes out in place of an agent that gets a message. Where nothing changed since that agent looked, the
 * message is a question on what it found.
 */
async function goesInstead($: EngineInterface, work: Work, check: Check): Promise<boolean> {
  if (work.kind !== 'build' || check.looks.at(-1)?.commit === (await commitAt($, work.folder, 'HEAD'))) return false
  return isToBeReplaced($, work, check)
}

/** The call of somebody fresh in place of an agent that has checked, with the message kept for that one. */
async function wordInstead($: EngineInterface, work: Work, check: Check, message: string): Promise<string> {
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
  const look: Look = { askedAt, commit, answeredAt: null, status: null, tokens: null, notOpened: null }
  const startedIn = await $.session.id()
  const share = work.kind === 'build' ? null : (await maskWords($, e.prompt.replace(await orderOf($, work), '').trim())).text
  await changeWork($, work.name, ({ checks }) => {
    const known = checks.find((one) => one.agentId === agentId)
    const check: Check = known ?? { agentId, ...errandIn(e.prompt, checks), share, startedIn, looks: [] }
    return { checks: [...checks.filter((one) => one !== known), { ...check, looks: [...check.looks, look] }] }
  })
  return started
}

/**
 * What the lines behind the order of a new agent send it out for. The fixed sentence of one harm counts wherever it stands, as
 * behind a remark on a later stage.
 */
function errandIn(prompt: string, checks: readonly Check[]): Pick<Check, 'errand' | 'olderFrom' | 'inPlaceOf'> {
  const lines = prompt.split('\n')
  const holds = (opening: string): boolean => lines.some((line) => line.startsWith(opening))
  const errand = holds(errandLines.made) ? 'made' : holds(errandLines.harm) || prompt.includes(checkTexts.missingHarm) ? 'harm' : 'all'
  return { errand, olderFrom: olderIn(prompt), inPlaceOf: checks.find(({ agentId }) => holds(placeLine(agentId)))?.agentId ?? null }
}

/** So Claude Code opens its own note in auto mode where an agent ended without handing its report over. */
const undelivered = 'The subagent ended without delivering a report'

/** Run as an agent answers. Whether it has ended with that, `settleLooks` finds out later: within this event it is still listed as running. */
export async function takeReport($: EngineInterface, { agentId, subagentType, status, text }: AgentReportInput): Promise<void> {
  if (subagentType !== checkType) return
  // Another work may have been opened here since it went out, and this one may have given way or gone on elsewhere.
  const find = async () => {
    for (const work of (await readWorks($)).works) {
      const check = work.checks.find((one) => one.agentId === agentId)
      if (check !== undefined) return { work, check }
    }
    return null
  }
  let found = await find()
  if (found?.check.looks.at(-1)?.status !== null) {
    await Promise.allSettled(starts)
    found = await find()
  }
  if (found === null) return
  const { work, check } = found
  const path = reportFile(await workFolder($, work.name), agentId, check.looks.length)
  const isSecond = (await readText($, path)).kind === 'found'
  const isAnswer = status === 'completed' && text.trim() !== '' && !text.startsWith(undelivered)
  let left: Partial<Look> = {}
  if (isAnswer) {
    const { text: words } = await maskWords($, text.trim())
    left = { notOpened: leftBehind(check, words, isSecond) }
    // Two answers can belong to one look, and the second may be "my report stands".
    await changeText($, path, (old) => {
      const both = [old?.trim() ?? '', words].filter((one) => one !== '').sort((one, other) => other.length - one.length)
      return `${both.join('\n\n---\n\n')}\n`
    })
  }
  // One that a command of its own woke again may have nothing to add to the report it has given, or be stopped then.
  const kept = isSecond || isAnswer ? 'completed' : status === 'completed' ? 'failed' : status
  // Claude Code takes an agent off its list about a minute after its end, and the figure goes with it.
  const tokens = (await findAgent($, agentId))?.tokenCount || null
  noteAnswer(agentId)
  await changeLook($, work, agentId, { status: kept, tokens, ...left })
}

/** Changes the last look of an agent, where the work has one of it. */
async function changeLook($: EngineInterface, work: Work, agentId: string, change: Partial<Look>): Promise<void> {
  await changeLooks($, work.name, ({ checks }) => ({ checks: changeLastLooks(checks, (id) => id === agentId, change) }))
}
