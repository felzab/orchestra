// The tools of orchestra's operations, called by the coordinator or by an agent.
//
// They are answered at `tool.call`, ahead of the permission check: answered at `tool.run`, Claude Code would ask the
// person about each call in most modes (docs/platform.md, D14).
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import type { JsonObject } from '../core/types.ts'
import { answerCall, type Run } from '../ops/do.ts'
import { findOperation, makeRegistry } from '../ops/registry.ts'
import { operationOf } from '../ops/sections.ts'

/** The answer, or `null` for a tool of another server, which may bear the name `orchestra` too. */
export async function answerTool($: EngineInterface, e: ToolCallInput, run: Run): Promise<ToolCallResult | null> {
  const registry = makeRegistry($)
  if (findOperation(registry, operationOf(e.tool)) === null) return null
  const { agentId = null } = e
  const incoming = {
    operation: operationOf(e.tool),
    input: fieldsOf(e),
    caller: agentId === null ? ('coordinator' as const) : ('agent' as const),
    agentId,
    origin: null,
  }
  const { text, exitCode } = await answerCall($, registry, incoming, run)
  // A denial is the one answer of a hook's that reaches the model as an error.
  return exitCode === 0 ? { result: text } : { deny: text }
}

/** What Claude Code sets beside the fields of a call. */
const reserved = ['tool', 'tool_use_id', 'agentId', 'consent', 'requestMeta']

const fieldsOf = (e: ToolCallInput): JsonObject =>
  Object.fromEntries(Object.entries(e).filter(([name]) => !reserved.includes(name))) as JsonObject
