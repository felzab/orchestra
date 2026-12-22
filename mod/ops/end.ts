// Ends the session: what it no longer needs goes, and its record says when it ended.
//
// The trees go first, while the session is open, since whether one may go is asked of the open session's branch. The
// session's own branch and the working files go last, since both stay for as long as the record names no end.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { typeOf } from '../core/jobs.ts'
import { readFacts } from '../core/order.ts'
import { agentsFolder, briefFile, logFolder, planFile, workFile, workFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asPlan, asWork, isOfKind, type Helper, type LogLine } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { AgentTree, Call, Operation, Outcome } from '../core/types.ts'
import { setOffered } from '../events/offer.ts'
import { findRunning, hasEnded, runs } from '../io/agents.ts'
import { git } from '../io/git.ts'
import { look } from '../io/holder.ts'
import { removeTree } from '../io/remove-tree.ts'
import { changeJson, readEntries, readJson, readLines, readText } from '../io/store.ts'
import { sweep } from '../io/sweep.ts'
import { endUnwritten, nameFile, ran, step } from '../io/work.ts'
import { listBranches } from '../io/workspace.ts'
import { endReason, endSteps, endTexts } from '../text/end.ts'
import { noteByHand } from '../text/work.ts'
import { giveUp } from './discard.ts'
import { tellFault } from './sections.ts'

export function end($: EngineInterface): Operation {
  return {
    name: 'end',
    summary: 'Ends the session and removes what it no longer needs',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runEnd($, call),
    byHand: [
      "Name each agent's tree that stands, and leave it.",
      "In work.json write the time into the session's end.",
      'Where plan.json names the session, set its state there to "ended".',
      'Leave the working files in place, and name them for the person.',
      noteByHand,
    ],
  }
}

/** The open session, by the name of its work and its own, and the work's folder. */
interface Open {
  readonly work: string
  readonly session: string
  readonly folder: string
}

const failed = (text: string): Outcome => ({ kind: 'failed', text })

async function runEnd($: EngineInterface, call: Call): Promise<Outcome> {
  const standing = await look($, call)
  if (standing.kind !== 'holds') return failed(endTexts.noSession)
  const { work } = standing.held
  const folder = workFolder(call.place.roots, work)
  const record = await readJson($, workFile(folder), asWork)
  if (record.kind === 'unreadable') return failed(nameFile(record.file))
  const last = record.kind === 'found' ? record.value.sessions.at(-1) : undefined
  if (record.kind === 'missing' || last === undefined) return failed(endTexts.noSession)
  const session = findOpenSession(record.value)?.name
  if (session === undefined) {
    // The call before it may have been cut short, or could not write the plan.
    const { isChanged, why } = await endInPlan($, call, folder, last.name)
    const plan = why === null ? endTexts.plan(isChanged) : endTexts.notInPlan(why)
    return failed(`${endTexts.endedAlready(last.name)} ${plan}`)
  }
  const open: Open = { work, session, folder }

  const agents = await readEntries($, agentsFolder(folder), asHelper)
  const records = agents.items.map(({ value }) => value)
  const running = await findRunning($, work, folder)
  const names = new Set(running.agents.map(({ name }) => name))
  for (const one of records) if (await runs($, one)) names.add(one.name)
  const files = new Set([...agents.unreadable, ...running.unreadable].map(nameFile))
  const bars = [...files].map((told) => endTexts.notKnown(session, told))
  if (names.size > 0) bars.unshift(endTexts.running(session, [...names]))
  if (bars.length > 0) return failed(ran(bars).text)

  const said = await clearTrees($, call, open, records)
  const at = timeAt(await $.clock.now())
  const unended = endUnwritten(
    await changeJson($, call, workFile(folder), asWork, (old) =>
      old === null ? null : { sessions: old.sessions.map((one) => (one.name === session ? { ...one, end: at } : one)) },
    ),
  )
  if (unended !== null) return failed(ran([endTexts.notEnded(session, unended.text), ...said]).text)
  await setOffered($, false)

  const { why } = await endInPlan($, call, folder, session)
  const { text } = ran([
    endTexts.ended(session),
    ...said,
    why === null ? null : endTexts.notInPlan(why),
    // It deletes the session's own branch too, where that is merged.
    ...(await tried($, call, endSteps.sweep, () => sweep($, call))),
  ])
  return { kind: why === null ? 'ran' : 'failed', text }
}

/** Sets the state of a planned session to `ended`, and says whether that changed the plan and why it could not. */
async function endInPlan(
  $: EngineInterface,
  call: Call,
  folder: string,
  session: string,
): Promise<{ readonly isChanged: boolean; readonly why: string | null }> {
  let isChanged = false
  const written = await changeJson($, call, planFile(folder), asPlan, (old) => {
    isChanged = old?.sessions.some(({ name, state }) => name === session && state !== 'ended') === true
    return old === null || !isChanged
      ? null
      : { sessions: old.sessions.map((one) => (one.name === session ? { ...one, state: 'ended' } : one)) }
  })
  return { isChanged, why: endUnwritten(written)?.text ?? null }
}

/**
 * What a step says. Where it breaks, the sentence on the fault stands in its place behind `ahead`, which says what stays
 * then, since the session ends all the same.
 */
async function tried(
  $: EngineInterface,
  call: Call,
  name: string,
  run: () => Promise<readonly string[]>,
  ahead: readonly string[] = [],
): Promise<readonly string[]> {
  try {
    return await step(name, run)
  } catch (error) {
    if (call.signal.aborted) throw error
    return [...ahead, await tellFault($, call, error, call, 'end')]
  }
}

/** A tree that may stand, and the agent whose record names it, or `null` where the log alone does. */
interface Left {
  readonly tree: AgentTree
  readonly agent: Helper | null
}

/**
 * Removes each tree that holds nothing, gives up what a runner left that was to change nothing, and says what stays. An
 * agent whose record names no tree, as after a kill during its set-up, has it by the log.
 */
async function clearTrees(
  $: EngineInterface,
  call: Call,
  open: Open,
  records: readonly Helper[],
): Promise<readonly string[]> {
  const { items: lines, unreadable } = await readLines($, logFolder(open.folder), asLogLine)
  const recorded = records.flatMap((agent): Left[] => {
    const { agentId = null, tree: path = null, branch = null } = agent
    return agentId === null || path === null || branch === null
      ? []
      : [{ agent, tree: { agentId, path, branch, commit: null } }]
  })
  // An agent of another type runs on beside the end, and its tree with it.
  const listed = (await $.agent.list()).filter(({ status }) => !hasEnded(status))
  const passed = new Set([...recorded.map(({ tree }) => tree.agentId), ...listed.map(({ id }) => id)])
  // Of several lines on one agent the last counts.
  const noted = new Map(lines.flatMap((line) => (isOfKind(line, 'treeMade') ? [[line.agentId, line] as const] : [])))
  const logged = [...noted.values()]
    .filter(({ agentId, isOurs }) => isOurs && !passed.has(agentId))
    .map(({ agentId, path, branch, commit }): Left => ({ agent: null, tree: { agentId, path, branch, commit } }))

  // A tree that such a file names may stand unseen.
  const said = unreadable.map(nameFile)
  for (const { tree, agent } of await findStanding($, call.place.workspace, [...recorded, ...logged])) {
    const isGivenUp = agent !== null && (await wasGivenUp($, call, lines, agent.name))
    const removed = await removeTree($, call, tree, isGivenUp ? 'discarded' : 'unused')
    // It throws nothing itself, also where Claude Code has given up on the call.
    call.signal.throwIfAborted()
    if (removed.kind === 'removed') continue
    const stays = agent === null ? removed.why : endTexts.stays(agent.name, removed.why)
    // A removal that had begun found nothing in the tree, so there is nothing to give up.
    if (agent === null || removed.isBegun || !(await changesNothing($, open.folder, agent.name))) said.push(stays)
    else said.push(...(await tried($, call, endSteps.giveUp, () => giveUpFor($, call, open, agent.name), [stays])))
  }
  return said
}

/**
 * Those of which the folder or the branch still stands. `removeTree` asks git six times and more, and most agents a work
 * ever had lost both long ago, so one look at all branches comes first. Where git refuses it, each may stand.
 */
async function findStanding($: EngineInterface, workspace: string, left: readonly Left[]): Promise<readonly Left[]> {
  const { branches, gitRefusal } = await listBranches($, workspace)
  const standing: Left[] = []
  for (const one of left) {
    const { path, branch } = one.tree
    if (gitRefusal !== null || branches.includes(branch) || (await $.fs.exists(path))) standing.push(one)
  }
  return standing
}

/**
 * Whether the agent's work was given up and nothing came to it since: each branch the log's line kept still ends there.
 * Such a branch stays for its days, and nobody has to hear of it again.
 */
async function wasGivenUp($: EngineInterface, call: Call, lines: readonly LogLine[], name: string): Promise<boolean> {
  const kept = lines
    .flatMap((line) => (isOfKind(line, 'discarded') && line.agent === name ? [line.branches] : []))
    .at(-1)
  if (kept === undefined || kept.length === 0) return false
  for (const { branch, tip } of kept) {
    const answer = await git($, call.place.workspace, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`])
    if (answer === 'missing' || answer.stdout.trim() !== tip) return false
  }
  return true
}

/** Whether the agent is a runner whose order names no path to change. One whose order cannot be read may have one. */
async function changesNothing($: EngineInterface, folder: string, name: string): Promise<boolean> {
  const order = await readText($, briefFile(folder, name))
  const facts = order.kind === 'found' ? readFacts(order.value, name) : null
  return facts !== null && typeOf(facts.job) === 'runner' && facts.paths.length === 0
}

async function giveUpFor($: EngineInterface, call: Call, open: Open, name: string): Promise<readonly string[]> {
  const outcome = await giveUp($, call, open, name, endReason(open.session))
  return [endTexts.changedNothing(name), outcome.kind === 'refused' ? outcome.refusal.reason : outcome.text]
}
