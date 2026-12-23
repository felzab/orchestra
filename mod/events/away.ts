// What the program does by itself while the person is away, and as they are back.
import type { EngineInterface, ToolCallInput } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { logFolder, planFile, workFile, workFolder } from '../core/paths.ts'
import { asLogLine, asPlan, asWork, isOfKind, type LogLine } from '../core/records.ts'
import type { JsonValue, Scope } from '../core/types.ts'
import { findRunning, findStarted } from '../io/agents.ts'
import { readAway, tellWhileAway } from '../io/away.ts'
import { recordFault, showFault } from '../io/fault.ts'
import { type Live, look } from '../io/holder.ts'
import { logLine } from '../io/log.ts'
import { holdForPerson, type PersonQuestion, readForPerson } from '../io/questions.ts'
import { changeJson, readJson, readLines } from '../io/store.ts'
import { holdsWorkBack } from '../io/week-held.ts'
import { maskValue } from '../io/words.ts'
import { endUnwritten } from '../io/work.ts'
import type { Run } from '../ops/do.ts'
import { awaySteps, awayTexts, type RefusedPrompt } from '../text/away.ts'
import { workToLose } from './holder.ts'
import { makeScope } from './session.ts'

/** How many different refused prompts are named as the person is back. The rest is a number. */
const named = 10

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
 * The questions of a call of the ask tool, or `null` where it has not the tool's form, since this runs before Claude Code
 * looks at that: https://code.claude.com/docs/en/agent-sdk/typescript, "AskUserQuestion".
 */
function readQuestions(e: ToolCallInput): readonly PersonQuestion[] | null {
  const { questions } = e as { readonly questions?: unknown }
  if (!Array.isArray(questions)) return null
  const read = (questions as readonly unknown[]).map((one): PersonQuestion | null => {
    const { question, options } = Object(one) as { readonly question?: unknown; readonly options?: unknown }
    if (typeof question !== 'string' || !Array.isArray(options)) return null
    const labels = options.map((option) => String((Object(option) as { readonly label?: unknown }).label))
    const recommended = labels.find((label) => /\(recommended\)/i.test(label)) ?? null
    return { question, options: labels, recommended, note: null }
  })
  return read.includes(null) ? null : read.filter((one) => one !== null)
}

/**
 * Ends being away, and gives what waited, written for the person on one line, or `null` where they were here. What
 * waited is read first, so that nothing is lost where that breaks. It throws where `work.json` cannot be written, and the
 * person then still counts as away. `asksLater` says that no turn of Claude's follows.
 */
export async function endAway($: EngineInterface, scope: Scope, asksLater = false): Promise<string | null> {
  const away = await readAway($, scope)
  const standing = await look($, scope)
  if (away === null || standing.kind !== 'holds') return null
  const folder = workFolder(scope.place.roots, standing.held.work)
  const [asked, log, plan] = await Promise.all([
    readForPerson($, scope),
    readLines($, logFolder(folder), asLogLine),
    readJson($, planFile(folder), asPlan),
  ])
  const since = log.items.filter(({ at }) => Date.parse(at) >= Date.parse(away.since))
  const items = plan.kind === 'found' ? (plan.value.items ?? []) : []
  const landed = since.flatMap((line) => (isOfKind(line, 'landed') && line.item !== null ? [line.item] : []))
  const prompts = countPrompts(since)

  const written = await changeJson($, scope, workFile(folder), asWork, (old) =>
    old === null ? null : { away: undefined },
  )
  const unwritten = endUnwritten(written)
  if (unwritten !== null) throw new Error(unwritten.text)
  await logLine($, scope, 'away', { isOn: false })
  return awayTexts.back({
    questions: asked.items.length,
    asksLater,
    prompts: prompts.slice(0, named),
    morePrompts: prompts.slice(named).length,
    landed: [...new Set(landed)].map((id) => {
      const title = items.find((item) => item.id === id)?.title
      return title === undefined ? id : `${title} (${id})`
    }),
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

/**
 * The refusal of a permission prompt that would wait for nobody, or `null` where it opens. Claude Code raises the event
 * exactly where it is about to ask a person, in every permission mode (docs/platform.md, "The event right before a person
 * is asked"), so what it decides by itself never comes here. The log keeps the call for the person's return.
 */
export async function holdPrompt(
  $: EngineInterface,
  { tool_name: tool, tool_input: input, agent_id: agentId }: PromptOf,
  run: Run,
): Promise<string | null> {
  // The state is asked before any file, so that a plain chat costs none.
  if ((await workToLose($)) === null) return null
  const scope = await makeScope($, run)
  run.know(scope)
  if ((await readAway($, scope)) === null) return null
  const { value } = await maskValue($, scope, aboutOf(input), '')
  const about = typeof value === 'string' ? value : JSON.stringify(value)
  const agent = agentId === undefined ? null : await nameOf($, agentId)
  const logged = await logLine($, scope, 'heldPrompt', { tool, about, agent })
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

/** The agent's name, or its id where it is none of orchestra's. */
async function nameOf($: EngineInterface, agentId: string): Promise<string> {
  const started = await findStarted($, agentId)
  return started.kind === 'found' ? started.value.name : agentId
}

/**
 * Notifies a person who is away, once in an absence, that nothing goes on without them. It is asked at a turn's end at
 * which nothing is due. Where the week holds work back, the message on the week's stop says so in its place, and an agent
 * whose file cannot be read may still run.
 */
export async function tellNothingRuns($: EngineInterface, scope: Scope, { work, folder }: Live): Promise<void> {
  if ((await readAway($, scope)) === null || (await holdsWorkBack($, scope))) return
  const { agents, unreadable } = await findRunning($, work, folder)
  if (agents.length > 0 || unreadable.length > 0) return
  const { items } = await readForPerson($, scope)
  await tellWhileAway($, scope, 'waits', awayTexts.waits(work, items.length))
}
