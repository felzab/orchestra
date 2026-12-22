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
import type { AgentTree, Call, EndFacts, EndPart, EndStep, Gathered, Operation, Outcome } from '../core/types.ts'
import { setOffered } from '../events/offer.ts'
import { findRunning, hasEnded, runs } from '../io/agents.ts'
import { look } from '../io/holder.ts'
import { findGivenUp } from '../io/keep-work.ts'
import { removeTree } from '../io/remove-tree.ts'
import { changeJson, readEntries, readJson, readLines, readText } from '../io/store.ts'
import { sweep } from '../io/sweep.ts'
import { endUnwritten, nameFile, ran, readState, step } from '../io/work.ts'
import { listBranches } from '../io/workspace.ts'
import { endReason, endSteps, endTexts } from '../text/end.ts'
import { noteByHand } from '../text/work.ts'
import { giveUp, treeIn } from './discard.ts'
import { tellFault } from './sections.ts'

/** `parts` are asked and printed, and `steps` run, in their order. */
export function end($: EngineInterface, parts: readonly EndPart[], steps: readonly EndStep[]): Operation {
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
    handler: (call) => runEnd($, call, parts, steps),
    byHand: [
      "Go on only where no agent runs. Name each agent's tree that git worktree list prints, and leave it.",
      "In work.json write the time into the session's end, in the form 2026-01-02T03:04:05+01:00.",
      'Where plan.json names the session, set its state there to "ended". The end of the work itself stays null.',
      "Leave the working files in place, and name their folder for the person: the session's, below the work's in the cache root.",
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

async function runEnd(
  $: EngineInterface,
  call: Call,
  parts: readonly EndPart[],
  steps: readonly EndStep[],
): Promise<Outcome> {
  const standing = await look($, call)
  if (standing.kind !== 'holds') return failed(endTexts.noSession)
  const { work } = standing.held
  const folder = workFolder(call.place.roots, work)
  const record = await readJson($, workFile(folder), asWork)
  if (record.kind === 'unreadable') return failed(nameFile(record.file))
  const last = record.kind === 'found' ? record.value.sessions.at(-1) : undefined
  if (record.kind === 'missing' || last === undefined) return failed(endTexts.noSession)
  const current = findOpenSession(record.value)
  if (current === null) {
    // The call before it may have been cut short, or could not write the plan.
    const { isChanged, why } = await endInPlan($, call, folder, last.name)
    const plan = why === null ? endTexts.plan(isChanged) : endTexts.notInPlan(why)
    return failed(`${endTexts.endedAlready(last.name)} ${plan}`)
  }
  const session = current.name
  const open: Open = { work, session, folder }

  const agents = await readEntries($, agentsFolder(folder), asHelper)
  const records = agents.items.map(({ value }) => value)
  const running = await findRunning($, work, folder)
  const names = new Set(running.agents.map(({ name }) => name))
  for (const one of records) if (await runs($, one)) names.add(one.name)
  const files = new Set([...agents.unreadable, ...running.unreadable].map(nameFile))
  const bars = [...files].map((told) => endTexts.notKnown(session, told))
  if (names.size > 0) bars.unshift(endTexts.running(session, [...names]))

  const [state, plan, lines] = await Promise.all([
    readState($, call, record.value),
    readJson($, planFile(folder), asPlan),
    readLines($, logFolder(folder), asLogLine),
  ])
  if (plan.kind === 'unreadable') bars.push(nameFile(plan.file))
  const facts: EndFacts = {
    call,
    folder,
    work: record.value,
    session: current,
    plan: plan.kind === 'found' ? plan.value : null,
    next: state.next,
    lines: lines.items,
    endsWork: null,
    isAgain: false,
  }
  // None is asked once anything keeps the session open, since a later one may write, as the note is written for a reader
  // who goes out once. One that breaks ends the call and so keeps the session open too, on purpose.
  for (const part of parts) {
    if (bars.length > 0) break
    const why = part.kind === 'bar' ? await step(part.name, () => part.ask(facts)) : null
    if (why !== null) bars.push(why)
  }
  if (bars.length > 0) return failed(ran(bars).text)

  const said = await clearTrees($, call, open, records, lines)
  const at = timeAt(await $.clock.now())
  const unended = endUnwritten(
    await changeJson($, call, workFile(folder), asWork, (old) =>
      old === null ? null : { sessions: old.sessions.map((one) => (one.name === session ? { ...one, end: at } : one)) },
    ),
  )
  if (unended !== null) return failed(ran([endTexts.notEnded(session, unended.text), ...said]).text)
  await setOffered($, false)

  const { why } = await endInPlan($, call, folder, session)
  const told = [
    endTexts.ended(session),
    ...said,
    why === null ? null : endTexts.notInPlan(why),
    // It deletes the session's own branch too, where that is merged.
    ...(await tried($, call, endSteps.sweep, () => sweep($, call))),
  ]
  // One after another, since a step may rest on what the one before it wrote.
  for (const part of parts) {
    if (part.kind === 'section') told.push(...(await tried($, call, part.name, async () => [await part.text(facts)])))
  }
  for (const { name, run } of steps) told.push(...(await tried($, call, name, async () => [await run(facts)])))
  const { text } = ran(told)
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
  run: () => Promise<readonly (string | null)[]>,
  ahead: readonly string[] = [],
): Promise<readonly (string | null)[]> {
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
  { items: lines, unreadable }: Gathered<LogLine>,
): Promise<readonly (string | null)[]> {
  const recorded = records.flatMap((agent): Left[] => {
    const tree = treeIn(agent)
    return tree === null ? [] : [{ agent, tree }]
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
  const said: (string | null)[] = unreadable.map(nameFile)
  for (const { tree, agent } of await findStanding($, call.place.workspace, [...recorded, ...logged])) {
    // A branch that was kept then stays for its days, and nobody has to hear of it again.
    const givenUp = agent === null ? null : await findGivenUp($, call, tree, { name: agent.name, lines })
    const reason = givenUp === null ? 'unused' : 'discarded'
    const removed = await removeTree($, call, tree, reason, givenUp?.stand)
    // It throws nothing itself, also where Claude Code has given up on the call.
    call.signal.throwIfAborted()
    if (removed.kind === 'removed') continue
    const stays = agent === null ? removed.why : endTexts.stays(agent.name, removed.why)
    // A removal that had begun, now or in an earlier call, found nothing in the tree, so there is nothing to give up.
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
