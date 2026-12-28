// What becomes of the agents' trees as a session ends.
import type { EngineInterface } from 'claude-code'
import { isChecker } from '../core/check.ts'
import { type Helper, isOfKind, type LogLine } from '../core/records.ts'
import type { AgentTree, Call, EndFacts } from '../core/types.ts'
import { hasEnded } from '../io/agents.ts'
import { removeTree } from '../io/remove-tree.ts'
import { findStanding, treeIn } from '../io/tree-record.ts'
import { step } from '../io/work.ts'
import { endTexts } from '../text/end.ts'
import { tellFault } from './sections.ts'

/**
 * What a step says. Where it breaks, the sentence on the fault stands in its place, since the session ends all the same.
 */
export async function tried(
  $: EngineInterface,
  call: Call,
  name: string,
  run: () => Promise<readonly (string | null)[]>,
): Promise<readonly (string | null)[]> {
  try {
    return await step(name, run)
  } catch (error) {
    if (call.signal.aborted) throw error
    return [await tellFault($, call, error, call, 'end')]
  }
}

/**
 * Removes the tree of each agent that checked, and gives a sentence on each that stays. One that the log alone names is
 * named and left: orchestra made it for an agent of the person's or of Claude's, which may have built something there, or
 * was ended before the agent had a record. That of an agent that built, as an earlier version sent one out, is no concern
 * of an end: the next start names it.
 */
export async function clearTrees(
  $: EngineInterface,
  call: Call,
  { records, lines }: { readonly records: readonly Helper[]; readonly lines: readonly LogLine[] },
): Promise<NonNullable<EndFacts['stays']>> {
  // An agent of another type runs on beside the end, and its tree with it.
  const listed = (await $.agent.list()).filter(({ status }) => !hasEnded(status))
  const passed = new Set([...records.map(({ agentId }) => agentId), ...listed.map(({ id }) => id)])
  // Of several lines on one agent the last counts.
  const noted = new Map(lines.flatMap((line) => (isOfKind(line, 'treeMade') ? [[line.agentId, line] as const] : [])))
  const known = records.filter(isChecker).flatMap((agent): { readonly agent: string | null; readonly tree: AgentTree }[] => {
    const tree = treeIn(agent)
    return tree === null ? [] : [{ agent: agent.name, tree }]
  })
  const logged = [...noted.values()].filter(({ agentId, isOurs }) => isOurs && !passed.has(agentId)).map((tree) => ({ agent: null, tree }))

  const stays: { readonly agent: string | null; readonly text: string }[] = []
  for (const { agent, tree } of await findStanding($, call.place.workspace, [...known, ...logged])) {
    const why = agent === null ? endTexts.ofNobody(tree.path, tree.branch) : await removeTree($, call, tree)
    // It throws nothing itself, also where Claude Code has given up on the call.
    call.signal.throwIfAborted()
    if (why !== null) stays.push({ agent, text: endTexts.stays(agent, why) })
  }
  return stays
}
