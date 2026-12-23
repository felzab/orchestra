// What becomes of the agents' trees as a session ends: which go, which are given up, and which stay and are named.
import type { EngineInterface } from 'claude-code'
import { typeOf } from '../core/jobs.ts'
import { readFacts } from '../core/order.ts'
import { briefFile, logFolder } from '../core/paths.ts'
import { asLogLine, type Helper, isOfKind, type LogLine } from '../core/records.ts'
import type { AgentTree, Call, EndFacts } from '../core/types.ts'
import { hasEnded, isUnderWay } from '../io/agents.ts'
import { findGivenUp } from '../io/keep-work.ts'
import { removeTree } from '../io/remove-tree.ts'
import { readLines, readText } from '../io/store.ts'
import { isKeptSince } from '../io/sweep.ts'
import { step } from '../io/work.ts'
import { listBranches } from '../io/workspace.ts'
import { askAboutAgents, endPartTexts } from '../text/end-parts.ts'
import { endReason, endSteps, endTexts } from '../text/end.ts'
import { giveUp, treeIn } from './discard.ts'
import { tellFault } from './sections.ts'

/** The session that ends, by the name of its work and its own, and the work's folder. */
export interface Open {
  readonly work: string
  readonly session: string
  readonly folder: string
}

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

/** A tree that may stand, and the agent whose record names it, or `null` where the log alone does. */
interface Left {
  readonly tree: AgentTree
  readonly agent: Helper | null
}

/**
 * The ids of the agents that the person stopped to end their session, this one or an earlier one of the work. The log
 * holds that answer, in this call and in a later one that reaches the end. An agent that was done before the answer came has a record that says so, while the
 * record of a stopped one may be written only after this call. `answers` are those of this call, which a log that is held
 * does not get.
 */
export function findStopped(
  records: readonly Helper[],
  lines: readonly LogLine[],
  session: string,
  answers: readonly string[],
): ReadonlySet<string> {
  const isAnswer = (line: LogLine): boolean =>
    isOfKind(line, 'ending') && line.step === askAboutAgents && line.words === endPartTexts.stop
  const ended = new Set(lines.filter(isAnswer).map((line) => line.session))
  if (answers.includes(endPartTexts.stop)) ended.add(session)
  const stopped = records.filter((one) => ended.has(one.session) && (one.state === 'stopped' || isUnderWay(one)))
  return new Set(stopped.flatMap(({ agentId = null }) => (agentId === null ? [] : [agentId])))
}

/** What became of the trees: sentences for the front of the answer, and one for each tree that stays. */
interface ClearedTrees {
  readonly said: readonly (string | null)[]
  readonly stays: NonNullable<EndFacts['stays']>
}

/**
 * Removes each tree that holds nothing, gives up what a runner left that was to change nothing, and says what stays. An
 * agent whose record names no tree, as after a kill during its set-up, has it by the log. What the person said to keep
 * stays as it is, also with nothing in it, since Git names no file that it ignores, and so does the tree of an agent that
 * was stopped for an end. What any agent left that did not end by itself is never given up.
 */
export async function clearTrees(
  $: EngineInterface,
  call: Call,
  open: Open,
  {
    records,
    lines,
    stopped,
  }: {
    readonly records: readonly Helper[]
    readonly lines: readonly LogLine[]
    readonly stopped: ReadonlySet<string>
  },
): Promise<ClearedTrees> {
  const recorded = records.flatMap((agent): Left[] => {
    const tree = treeIn(agent)
    return tree === null ? [] : [{ agent, tree }]
  })
  // An agent of another type runs on beside the end, and its tree with it.
  const listed = (await $.agent.list()).filter(({ status }) => !hasEnded(status))
  const passed = new Set([...recorded.map(({ tree }) => tree.agentId), ...listed.map(({ id }) => id)])
  // Of several lines on one agent the last counts.
  const noted = new Map(
    lines.flatMap((line) => (isOfKind(line, 'treeMade') ? [[line.agentId, line] as const] : [])),
  )
  const logged = [...noted.values()]
    .filter(({ agentId, isOurs }) => isOurs && !passed.has(agentId))
    .map(({ agentId, path, branch, commit }): Left => ({ agent: null, tree: { agentId, path, branch, commit } }))

  const said: (string | null)[] = []
  const stays: { readonly agent: string | null; readonly text: string }[] = []
  for (const { tree, agent } of await findStanding($, call.place.workspace, [...recorded, ...logged])) {
    // A branch that was kept then stays for its days, and nobody has to hear of it again.
    const givenUp =
      agent === null
        ? null
        : await findGivenUp($, call, tree, {
            name: agent.name,
            lines: lines.filter(({ at }) => !isKeptSince(agent, at)),
          })
    if (agent?.keptAt !== undefined && givenUp === null) {
      const path = (await $.fs.exists(tree.path)) ? tree.path : null
      stays.push({ agent: agent.name, text: endTexts.kept(agent.name, tree.branch, path) })
      continue
    }
    if (agent !== null && givenUp === null && stopped.has(tree.agentId) && (await $.fs.exists(tree.path))) {
      stays.push({ agent: agent.name, text: endTexts.stopped(agent.name, tree.path) })
      continue
    }
    const reason = givenUp === null ? 'unused' : 'discarded'
    const removed = await removeTree($, call, tree, reason, givenUp?.stand)
    // It throws nothing itself, also where Claude Code has given up on the call.
    call.signal.throwIfAborted()
    if (removed.kind === 'removed') continue
    // A removal that had begun, now or in an earlier call, found nothing in the tree, so there is nothing to give up.
    const mayGiveUp = agent !== null && agent.state !== 'stopped' && !isUnderWay(agent) && !removed.isBegun
    if (!mayGiveUp || !(await changesNothing($, open.folder, agent.name))) {
      stays.push({ agent: agent?.name ?? null, text: endTexts.stays(agent?.name ?? null, removed.why) })
      continue
    }
    said.push(
      ...(await tried($, call, endSteps.giveUp, async () => {
        const outcome = await giveUp($, call, open, agent.name, endReason(open.session))
        const text = outcome.kind === 'refused' ? outcome.refusal.reason : outcome.text
        const isLeft = outcome.kind === 'failed' && (await isGivenUp($, call, open, { tree, agent }))
        if (isLeft) stays.push({ agent: agent.name, text })
        return [endTexts.changedNothing(agent.name), isLeft ? null : text]
      })),
    )
  }
  return { said, stays }
}

/** Whether the agent's work counts as given up by now, so that a tree that still stands is all that is left of it. */
async function isGivenUp(
  $: EngineInterface,
  call: Call,
  open: Open,
  { tree, agent }: { readonly tree: AgentTree; readonly agent: Helper },
): Promise<boolean> {
  const { items: lines } = await readLines($, logFolder(open.folder), asLogLine)
  return (await findGivenUp($, call, tree, { name: agent.name, lines })) !== null
}

/**
 * Those of which the folder or the branch still stands. `removeTree` asks git six times and more, and most agents a work
 * ever had lost both long ago, so one look at all branches comes first. Where git refuses it or
 * does not answer, each may stand.
 */
async function findStanding($: EngineInterface, workspace: string, left: readonly Left[]): Promise<readonly Left[]> {
  const listed = await listBranches($, workspace).catch(() => null)
  const standing: Left[] = []
  for (const one of left) {
    const { path, branch } = one.tree
    const isKnown = listed !== null && listed.gitRefusal === null
    if (!isKnown || listed.branches.includes(branch) || (await $.fs.exists(path))) standing.push(one)
  }
  return standing
}

/** Whether the agent is a runner whose order names no path to change. One whose order cannot be read may have one. */
async function changesNothing($: EngineInterface, folder: string, name: string): Promise<boolean> {
  const order = await readText($, briefFile(folder, name))
  const facts = order.kind === 'found' ? readFacts(order.value, name) : null
  return facts !== null && typeOf(facts.job) === 'runner' && facts.paths.length === 0
}
