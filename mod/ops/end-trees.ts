// What becomes of the agents' trees as a session ends: which go, which are given up, and which stay and are named.
import type { EngineInterface } from 'claude-code'
import { typeOf } from '../core/jobs.ts'
import { readFacts } from '../core/order.ts'
import { briefFile, logFolder } from '../core/paths.ts'
import { asLogLine, type Helper, isCutShort, isOfKind, type LogLine } from '../core/records.ts'
import type { AgentTree, Call, EndFacts } from '../core/types.ts'
import { hasEnded } from '../io/agents.ts'
import { findGivenUp } from '../io/keep-work.ts'
import { removeTree } from '../io/remove-tree.ts'
import { readLines, readText } from '../io/store.ts'
import { isKeptSince } from '../io/sweep.ts'
import { listTrees } from '../io/unlanded.ts'
import { step } from '../io/work.ts'
import { listBranches } from '../io/workspace.ts'
import { endReason, endSteps, endTexts } from '../text/end.ts'
import { giveUp } from './give-up.ts'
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

/** The tree the agent's record names, or `null` where it never had one. */
const treeIn = ({ agentId = null, tree = null, branch = null }: Helper): AgentTree | null =>
  agentId === null || tree === null || branch === null ? null : { agentId, path: tree, branch, commit: null }

/** What became of the trees: sentences for the front of the answer, and one for each tree that stays. */
interface ClearedTrees {
  readonly said: readonly (string | null)[]
  readonly stays: NonNullable<EndFacts['stays']>
}

/**
 * Removes each tree that holds nothing, gives up what a runner left that was to change nothing, and says what stays. An
 * agent whose record names no tree, as after a kill during its set-up, has it by the log. What the person said to keep
 * stays as it is, also with nothing in it, since Git names no file that it ignores, and so does the tree of an agent that
 * was stopped, that ended with an error before it had reported, or whose record names no end, as one written only after
 * this call. What an agent left that ended with an error is not given up either.
 */
export async function clearTrees(
  $: EngineInterface,
  call: Call,
  open: Open,
  { records, lines }: { readonly records: readonly Helper[]; readonly lines: readonly LogLine[] },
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
    const hasEndedItself = agent !== null && (agent.state === 'reported' || agent.state === 'ended')
    // A removal that had begun, as behind a landing, took its `.git` or the entry in Git's list, and is gone on with.
    if (agent !== null && isCutShort(agent) && givenUp === null && (await isWhole($, call.place.workspace, tree))) {
      stays.push({ agent: agent.name, text: endTexts.stopped(agent.name, tree.path) })
      continue
    }
    const reason = givenUp === null ? 'unused' : 'discarded'
    const removed = await removeTree($, call, tree, reason, givenUp?.stand)
    // It throws nothing itself, also where Claude Code has given up on the call.
    call.signal.throwIfAborted()
    if (removed.kind === 'removed') continue
    // A removal that had begun, now or in an earlier call, found nothing in the tree, so there is nothing to give up.
    const mayGiveUp = hasEndedItself && !removed.isBegun
    if (!mayGiveUp || !(await changesNothing($, open.folder, agent.name))) {
      stays.push({ agent: agent?.name ?? null, text: endTexts.stays(agent?.name ?? null, removed.why) })
      continue
    }
    const giving = { isThrough: false }
    said.push(
      ...(await tried($, call, endSteps.giveUp, async () => {
        const outcome = await giveUp($, call, open, { agent, tree }, endReason(open.session))
        const text = outcome.kind === 'refused' ? outcome.refusal.reason : outcome.text
        const isLeft = outcome.kind === 'failed' && (await isGivenUp($, call, open, { tree, agent }))
        if (isLeft) stays.push({ agent: agent.name, text })
        giving.isThrough = true
        return [endTexts.changedNothing(agent.name), isLeft ? null : text]
      })),
    )
    if (!giving.isThrough) stays.push({ agent: agent.name, text: endTexts.stays(agent.name, removed.why) })
  }
  return { said, stays }
}

/** Whether the copy has its `.git` and Git lists it. Where Git does not say, it counts as listed. */
async function isWhole($: EngineInterface, workspace: string, { agentId, path }: AgentTree): Promise<boolean> {
  if (!(await $.fs.exists(`${path}/.git`))) return false
  const listed = await listTrees($, workspace).catch(() => null)
  return listed === null || listed.some((one) => one.path.endsWith(`/.claude/worktrees/agent-${agentId}`))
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
