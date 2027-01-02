// The tools of orchestra's.
//
// They are answered at `tool.call`, ahead of the permission check: answered at `tool.run`, Claude Code would ask the person
// about each call in most modes (docs/platform.md, D14).
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { findMisfits } from '../core/schema.ts'
import type { Answer, JsonObject, ToolForm } from '../core/types.ts'
import { orFault, recordFault } from '../io/fault.ts'
import { maskWords } from '../io/words.ts'
import { answers, answersForm } from '../ops/answers.ts'
import { begin, beginForm } from '../ops/begin.ts'
import { config, configForm } from '../ops/config.ts'
import { end, endForm } from '../ops/end.ts'
import { gate, gateForm } from '../ops/gate.ts'
import { issue, issueForm, type IssueInput } from '../ops/issue.ts'
import { open, openForm, type OpenInput } from '../ops/open.ts'
import { show, showForm } from '../ops/show.ts'
import { answersTexts } from '../text/pages.ts'
import { toolTexts } from '../text/tools.ts'
import { goOnBehindThis } from './page-answers.ts'

interface Tool extends ToolForm {
  readonly run: (input: JsonObject) => Promise<Answer>
}

/** In the order in which a work meets them. The fields were held against the form before `run`. */
function toolsOf($: EngineInterface): readonly Tool[] {
  return [
    { ...beginForm, run: (input) => begin($, input) },
    { ...openForm, run: (input) => open($, input as unknown as OpenInput) },
    { ...showForm, run: (input) => showPage($, input) },
    { ...answersForm, run: (input) => answers($, input) },
    { ...gateForm, run: () => gate($) },
    { ...endForm, run: (input) => end($, input) },
    { ...configForm, run: (input) => config($, input) },
    { ...issueForm, run: (input) => issue($, input as unknown as IssueInput) },
  ]
}

/** The page reaches the person with the end of the turn, so where work is left Claude goes on behind it. */
async function showPage($: EngineInterface, { goesOn, ...page }: JsonObject): Promise<Answer> {
  const answer = await show($, page)
  if (answer.isDone && goesOn === true) goOnBehindThis(answersTexts.goOn)
  return answer
}

/** The name of a tool of orchestra's after its prefix. */
export const nameOf = (tool: string): string => tool.replace(/^mcp__orchestra__/, '')

/**
 * Run at each start of a process, though a plain chat is offered none: the first request behind a typed page leaves out the
 * name of a tool that was registered only then. Each is registered by itself, so that a refusal costs that one alone.
 */
export async function registerTools($: EngineInterface): Promise<void> {
  for (const { name, summary, input } of toolsOf($)) {
    await orFault($, { event: 'session.start', tool: name }, () =>
      $.tool.register({ name, description: summary, inputSchema: { ...input } }),
    )
  }
}

/** The answer, or `null` for a tool of another server, which may bear the name `orchestra` too. */
export async function answerTool($: EngineInterface, e: ToolCallInput, signal: AbortSignal): Promise<ToolCallResult | null> {
  const tool = toolsOf($).find(({ name }) => name === nameOf(e.tool))
  if (tool === undefined) return null
  const input = fieldsOf(e)
  // Claude Code holds no call to the form. Each field at fault is named, so that one further call can be right.
  const misfits = findMisfits(tool.input, input)
  if (misfits.length > 0) {
    const { text } = await maskWords($, misfits.join('; '))
    return { deny: toolTexts.malformed(tool.name, text) }
  }
  try {
    const { isDone, text } = await tool.run(input)
    // A denial is the one answer of a hook's that reaches the model as an error.
    return isDone ? { result: text } : { deny: text }
  } catch (error) {
    if (signal.aborted) throw error
    const place = { event: 'tool.call', tool: tool.name, agentId: e.agentId }
    return { deny: toolTexts.broke(tool.name, await recordFault($, place, error)) }
  }
}

/** What Claude Code sets beside the fields of a call. */
const reserved = ['tool', 'tool_use_id', 'agentId', 'consent', 'requestMeta']

const fieldsOf = (e: ToolCallInput): JsonObject =>
  Object.fromEntries(Object.entries(e).filter(([name]) => !reserved.includes(name))) as JsonObject
