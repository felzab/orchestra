// What the program does by itself while the person is away, and as they are back.
import type { EngineInterface, ToolCallInput } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { logFolder, planFile, workFile, workFolder } from '../core/paths.ts'
import { asLogLine, asPlan, asWork, isOfKind, type LogLine, type Started } from '../core/records.ts'
import type { JsonValue, Scope } from '../core/types.ts'
import { findStarted, hasEnded, lookFor } from '../io/agents.ts'
import { readAway, tellWhileAway } from '../io/away.ts'
import { recordFault, showFault } from '../io/fault.ts'
import { type Live, look } from '../io/holder.ts'
import { logLine } from '../io/log.ts'
import { holdForPerson, type PersonQuestion, readForPerson, readQuestions } from '../io/questions.ts'
import { changeJson, readJson, readLines } from '../io/store.ts'
import { holdsWorkBack, readStand } from '../io/week-held.ts'
import { maskValue } from '../io/words.ts'
import { endUnwritten, nameFile } from '../io/work.ts'
import type { Run } from '../ops/do.ts'
import { awaySteps, awayTexts, type RefusedPrompt } from '../text/away.ts'
import { weekStopTexts } from '../text/week-stop.ts'
import { workToLose } from './holder.ts'
import { makeScope } from './session.ts'
import { goesOnByItself } from './week-stop.ts'

/** How many different refused prompts are named as the person is back. The rest is a number. */
const named = 10
/** How much is kept of what a call was about that a person was to allow, such as a mail with its whole text. */
const longest = 500

/**
 * The refusal of a dialog, or `null` where it opens. `isOwn` says that orchestra itself would open it: that call then
 * goes on as where nobody can be asked, and its own answer names what waits. Claude's questions are kept as open ones. One
 * that cannot be written down is refused all the same, since a dialog would hold the conversation until the person is back.
 */
export async function holdAsk(
  $: EngineInterface,
  scope: Scope,
  e: ToolCallInput,
  isOwn: boolean,
): Promise<string | null> {
  if ((await readAway($, scope)) === null) return null
  if (isOwn) return awayTexts.noDialog
  const questions = readQuestions(e)
  // Claude Code refuses such a call for its form, so no dialog opens.
  if (questions === null) return null
  const ids: string[] = []
  const lost: string[] = []
  for (const question of questions) {
    const id = await keep($, scope, question)
    if (id === null) lost.push(question.question)
    else ids.push(id)
  }
  return [
    awayTexts.noDialog,
    ...(ids.length === 0 ? [] : [awayTexts.kept(ids)]),
    ...(lost.length === 0 ? [] : [awayTexts.notKept(lost)]),
  ].join(' ')
}

/** The id of the entry that holds the question now, or `null` where none could be written. It throws nothing. */
async function keep($: EngineInterface, scope: Scope, question: PersonQuestion): Promise<string | null> {
  try {
    const kept = await holdForPerson($, scope, question)
    return kept?.kind === 'opened' ? kept.id : null
  } catch (error) {
    const place = { event: 'tool.call', operation: null, tool: 'AskUserQuestion', agentId: null }
    showFault($, place, await recordFault($, scope, new StepFailed(awaySteps.keep, error), place))
    return null
  }
}

/**
 * Ends being away, and gives what waited, written for the person on one line, or `null` where they were here. It throws
 * where `work.json` cannot be read or written, and the person then still counts as away. Where a file that may hold more
 * of what waited cannot be read, being away ends all the same, since a damaged one would keep them away for good, and the
 * line says so. `asksLater` says that no turn of Claude's follows.
 */
export async function endAway($: EngineInterface, scope: Scope, asksLater = false): Promise<string | null> {
  const standing = await look($, scope)
  if (standing.kind !== 'holds') return null
  const folder = workFolder(scope.place.roots, standing.held.work)
  const record = await readJson($, workFile(folder), asWork)
  if (record.kind === 'unreadable') throw new Error(nameFile(record.file))
  const away = record.kind === 'found' ? record.value.away : undefined
  if (away === undefined) return null
  const [asked, log, plan] = await Promise.all([
    readForPerson($, scope),
    readLines($, logFolder(folder), asLogLine),
    readJson($, planFile(folder), asPlan),
  ])
  const since = log.items.filter(({ at }) => Date.parse(at) >= Date.parse(away.since))
  const items = plan.kind === 'found' ? (plan.value.items ?? []) : []
  // `undo` takes the landing out of the plan's item.
  const isUndone = (id: string): boolean => items.some((item) => item.id === id && item.landed === undefined)
  const landed = since
    .flatMap((line) => (isOfKind(line, 'landed') && line.item !== null ? [line.item] : []))
    .filter((id) => !isUndone(id))
  const prompts = countPrompts(since)

  const written = await changeJson($, scope, workFile(folder), asWork, (old) =>
    old === null ? null : { away: undefined },
  )
  const unwritten = endUnwritten(written)
  if (unwritten !== null) throw new Error(unwritten.text)
  // By now being away has ended, so a line that breaks must not cost the person what waited.
  await logLine($, scope, 'away', { isOn: false }).catch(() => null)
  return awayTexts.back({
    questions: asked.items.length,
    asksLater,
    prompts: prompts.slice(0, named),
    morePrompts: prompts.slice(named).length,
    landed: [...new Set(landed)].map((id) => {
      const title = items.find((item) => item.id === id)?.title
      return title === undefined ? id : `${title} (${id})`
    }),
    isCut: asked.unreadable.length + log.unreadable.length > 0,
  })
}

/** Each different prompt once with how often it was refused, the most frequent first. */
function countPrompts(lines: readonly LogLine[]): readonly RefusedPrompt[] {
  const found = new Map<string, RefusedPrompt>()
  for (const line of lines) {
    if (!isOfKind(line, 'heldPrompt')) continue
    const { tool, about } = line
    const key = JSON.stringify([tool, about])
    found.set(key, { tool, about, count: (found.get(key)?.count ?? 0) + 1 })
  }
  return [...found.values()].sort((one, other) => other.count - one.count)
}

/** What an agent asked the person to allow, and when. */
interface Asked {
  readonly at: number
  readonly tool: string
  readonly about: string
}

/** By agent of orchestra's, the last prompt that went on to the person. The look for agents that give no sign reads it. */
export const lastPrompts = new Map<string, Asked>()

/**
 * The refusal of a permission prompt that would wait for nobody, or `null` where it opens. Claude Code raises the event
 * exactly where it is about to ask a person, in every permission mode (docs/platform.md, "The event right before a person
 * is asked"), so what it decides by itself never comes here. The log keeps the call for the person's return, and
 * `lastPrompts` one of an agent's that opens.
 */
export async function holdPrompt(
  $: EngineInterface,
  { tool_name: tool, tool_input: input, agent_id: agentId }: PromptOf,
  run: Run,
): Promise<string | null> {
  // First of all, since the answer and the agent's next request may come while the files below are read.
  const at = await $.clock.now()
  // The state is asked before any file, so that a plain chat costs none.
  const isHeld = (await workToLose($)) !== null
  if (!isHeld && agentId === undefined) return null
  const started = agentId === undefined ? null : await findStarted($, agentId)
  const agent = started?.kind === 'found' ? started.value : null
  if (!isHeld && agent === null) return null
  const scope = await makeScope($, run)
  run.know(scope)
  const isAway = isHeld
    ? (await readAway($, scope)) !== null
    : agent !== null && (await isAwayFor($, scope, agent))
  if (!isAway && (agentId === undefined || agent === null)) return null
  const { value } = await maskValue($, scope, aboutOf(input), '')
  const whole = typeof value === 'string' ? value : JSON.stringify(value)
  const about = whole.length > longest ? `${whole.slice(0, longest)}…` : whole
  if (!isAway) {
    if (agentId !== undefined) lastPrompts.set(agentId, { at, tool, about })
    return null
  }
  const fields = {
    tool,
    about,
    // Its id where it is none of orchestra's.
    agent: agent?.name ?? agentId ?? null,
  }
  const logged = await logLine($, scope, 'heldPrompt', fields, null, isHeld ? null : (agent?.conversation ?? null))
  return awayTexts.noPrompt(logged?.kind === 'written')
}

interface PromptOf {
  readonly tool_name: string
  readonly tool_input: unknown
  readonly agent_id?: string
}

/** What a call is about: its command, its path or its address where it has one, and else all it was given. */
function aboutOf(input: unknown): JsonValue {
  const fields = Object(input) as Partial<Record<string, unknown>>
  const own = ['command', 'file_path', 'notebook_path', 'path', 'url'].map((name) => fields[name])
  return own.find((value) => typeof value === 'string') ?? ((input ?? null) as JsonValue)
}

/**
 * Whether the person is away for an agent that was sent out before a `/clear`: this conversation then holds no work yet,
 * and the folder's file still names the one before it.
 */
async function isAwayFor($: EngineInterface, scope: Scope, { conversation, work }: Started): Promise<boolean> {
  const standing = await lookFor($, scope, conversation)
  if (standing.kind === 'replaced' || standing.kind === 'unknown') return false
  const record = await readJson($, workFile(workFolder(scope.place.roots, work)), asWork)
  return record.kind === 'found' && record.value.away !== undefined
}

/**
 * Notifies a person who is away, once in an absence, that nothing goes on without them. It is asked at a turn's end at
 * which nothing is due, and at one that broke, where a limit may be why. Claude Code may go on by itself after the
 * five-hour one, so its message leaves the other to come. Where the week holds work back, or its limit broke the turn, the
 * message on the week says so in its place. An agent of another type counts too, since its end begins the next turn.
 */
export async function tellNothingRuns(
  $: EngineInterface,
  scope: Scope,
  { work }: Live,
  isAnswered: boolean,
): Promise<void> {
  const away = await readAway($, scope)
  if (away === null || (await $.agent.list()).some(({ status }) => !hasEnded(status))) return
  const week = await readStand($, scope)
  if (week?.isHeld === true) {
    const isAtLimit = !isAnswered && week.share >= 100
    if (isAtLimit) await tellWhileAway($, scope, 'week', weekStopTexts.phone(work, week, await goesOnByItself($, week)))
    if (isAtLimit || away.told?.includes('week') === true || (await holdsWorkBack($, scope))) return
  }
  const limit = isAnswered
    ? undefined
    : (await $.session.usage()).rateLimits.find(({ kind, percentUsed }) => kind === 'five_hour' && percentUsed >= 100)
  if (limit !== undefined) return tellWhileAway($, scope, 'limit', awayTexts.atLimit(work, limit.resetsAt ?? null))
  const { items } = await readForPerson($, scope)
  await tellWhileAway($, scope, 'waits', awayTexts.waits(work, items.length))
}
