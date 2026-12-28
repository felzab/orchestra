// Which writer holds a path: the open entries of the kind `claim` in the ledger of the writer's own work.
import type { EngineInterface } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { isUnderWay } from '../core/forecast.ts'
import { workFolder } from '../core/paths.ts'
import { asHelper, type Helper, type LedgerEntry } from '../core/records.ts'
import type { FileCall } from '../core/tool-calls.ts'
import type { Refusal, Scope } from '../core/types.ts'
import { stepBack } from '../events/holder.ts'
import { claimSteps, claimTexts } from '../text/claims.ts'
import { takeoverStrings } from '../text/takeover.ts'
import { findStarted, lookFor, ownTypeOf, recordFile, runs } from './agents.ts'
import { changeEntry, closeEntry, openEntry, readOpen } from './ledger.ts'
import { readJson } from './store.ts'
import { unlandedWork } from './unlanded.ts'
import { spellPath } from './workspace.ts'

/** A writer's change of a file in its tree. */
interface Change {
  readonly work: string
  readonly writer: Helper
  /** Relative to the tree, whose top is the repository's root. */
  readonly path: string
}

/** The claim under way. Of two first writes to one path at once each would find it free, so each waits for the one before. */
let claiming: Promise<unknown> = Promise.resolve()

/**
 * Claims the path a writer is about to change, or gives the refusal where another writer holds it, and where another
 * conversation has taken the folder, since that one may land or remove the tree at any time. A path outside its tree is
 * nobody's, and an agent that is no writer, or that no order started, claims none and meets none. So does a writer whose
 * record holds no tree: the folder has no git, or the tree could not be found out at the start, which was a fault then. Any
 * other thing that keeps the claim from being written is thrown, and the change then goes on.
 */
export async function claimPath($: EngineInterface, scope: Scope, call: FileCall): Promise<Refusal | null> {
  if (call.agentId === null) return null
  const started = await findStarted($, call.agentId)
  if (started.kind === 'unreadable') throw new StepFailed(claimSteps.findWriter, new Error(started.file.cause))
  if (started.kind === 'missing' || ownTypeOf(started.value.type) !== 'writer') return null
  const { work, name, conversation } = started.value
  const standing = await lookFor($, scope, conversation)
  if (standing.kind === 'replaced') {
    // The file went with its work, and nobody has gone on.
    if (standing.by === null) return null
    // The main conversation has no turn while it waits for its agents, so the agents look for it.
    await stepBack($, scope)
    return { reason: takeoverStrings.noEdit, instead: null, isPassable: false }
  }
  const record = await readJson($, recordFile(workFolder(scope.place.roots, work), name), asHelper)
  if (record.kind === 'unreadable') throw new StepFailed(claimSteps.findWriter, new Error(record.file.cause))
  const tree = record.kind === 'found' ? (record.value.tree ?? null) : null
  if (record.kind === 'missing' || tree === null) return null
  const path = await placeIn($, tree, call.path)
  if (path === null) return null
  const mine = claiming.then(() => claim($, scope, { work, writer: record.value, path }))
  claiming = mine.catch(() => undefined)
  return mine
}

/** The path from the top of the tree, or `null` for one outside it. A relative one is read from the top. */
async function placeIn($: EngineInterface, tree: string, path: string): Promise<string | null> {
  const isAbsolute = /^(?:[A-Za-z]:)?[\\/]/.test(path)
  const [top, spelled] = await Promise.all([spellPath($, tree), spellPath($, isAbsolute ? path : `${tree}/${path}`)])
  return spelled.startsWith(`${top}/`) ? spelled.slice(top.length + 1) : null
}

async function claim($: EngineInterface, scope: Scope, change: Change): Promise<Refusal | null> {
  const { work, writer, path } = change
  const { items } = await readOpen($, scope, work)
  const claims = items.filter(({ kind, text }) => kind === 'claim' && text === path)
  if (claims.some(({ holder }) => holder === writer.name)) return null
  const [held] = claims
  if (held === undefined) {
    failOn(await openEntry($, scope, { kind: 'claim', text: path, holder: writer.name }, work), claimSteps.claim)
    return null
  }
  const { holder } = held
  const record = await readJson($, recordFile(workFolder(scope.place.roots, work), holder), asHelper)
  const isRunning = record.kind === 'unreadable' || (record.kind === 'found' && (await runs($, record.value)))
  // The taking over at its start was cut short.
  if (!isRunning && (await forerunnersOf($, scope, work, writer.name)).includes(holder)) {
    failOn(await changeEntry($, scope, held.id, { holder: writer.name }, work), claimSteps.takeClaims)
    return null
  }
  // Where git cannot say what the holder left, the path stays held: one freed too early gets two writers.
  if (isRunning || (await hasUnlanded($, scope, work, holder).catch(() => true))) {
    return { reason: claimTexts.held(path, holder), instead: null, isPassable: false }
  }
  await release($, scope, work, [held], 'left')
  return claim($, scope, change)
}

/** The agents whose work this one took up in turn, by the `succeeds` of each record, the nearest first. */
export async function forerunnersOf(
  $: EngineInterface,
  scope: Scope,
  work: string,
  name: string,
): Promise<readonly string[]> {
  const line = [name]
  for (const one of line) {
    const record = await readJson($, recordFile(workFolder(scope.place.roots, work), one), asHelper)
    const before = record.kind === 'found' ? (record.value.succeeds ?? null) : null
    if (before !== null && !line.includes(before)) line.push(before)
  }
  return line.slice(1)
}

/** Why the claims of an agent end. */
type Reason = 'landed' | 'discarded' | 'kept' | 'ended'

/**
 * Closes claims of a holder that is done with them. Where the work of an agent it followed still waits to land, they go
 * back to the nearest such agent instead, since that one's changes would otherwise lose their paths.
 */
async function release(
  $: EngineInterface,
  scope: Scope,
  work: string,
  claims: readonly LedgerEntry[],
  how: Reason | 'left',
): Promise<void> {
  const [first] = claims
  if (first === undefined) return
  const { holder } = first
  const line = await forerunnersOf($, scope, work, holder)
  const waiting = line.length === 0 ? [] : await findWaiting($, scope, work)
  const owner = line.find((one) => waiting.includes(one))
  for (const { id } of claims) {
    const written =
      owner === undefined
        ? await closeEntry($, scope, id, how, claimTexts[how](holder), work)
        : await changeEntry($, scope, id, { holder: owner }, work)
    failOn(written, claimSteps.endClaims)
  }
}

/**
 * Whether an agent of the work is about to start, runs, or left work that is neither landed nor discarded, and that the
 * person did not say to keep as it is. `left` gives what `unlandedWork` finds, and is asked only where nothing before it
 * settles it.
 */
export async function isUnlanded(
  $: EngineInterface,
  agent: Helper,
  left: () => ReturnType<typeof unlandedWork>,
): Promise<boolean> {
  // Its record stands before Claude Code gives it an id, and the set-up of its tree lies between.
  if ((agent.agentId ?? null) === null && isUnderWay(agent)) return true
  if (await runs($, agent)) return true
  return !isKept(agent) && (await left()).some((one) => one.agent === agent.name)
}

const isKept = ({ keptAt }: Helper): boolean => (keptAt ?? null) !== null

/** The agents whose work waits to be landed or given up. What the person keeps waits for neither. */
async function findWaiting($: EngineInterface, scope: Scope, work: string): Promise<readonly string[]> {
  const names: string[] = []
  for (const { agent } of await unlandedWork($, scope, work)) {
    const record = await readJson($, recordFile(workFolder(scope.place.roots, work), agent), asHelper)
    if (record.kind !== 'found' || !isKept(record.value)) names.push(agent)
  }
  return names
}

async function hasUnlanded($: EngineInterface, scope: Scope, work: string, name: string): Promise<boolean> {
  return (await findWaiting($, scope, work)).includes(name)
}

/**
 * The open claims of one agent. One on a line that cannot be read is left out without a word: `claimPath` closes or hands
 * over what stayed open once another writer comes to the path.
 */
async function claimsOf($: EngineInterface, scope: Scope, work: string, name: string): Promise<readonly LedgerEntry[]> {
  const { items } = await readOpen($, scope, work)
  return items.filter(({ kind, holder }) => kind === 'claim' && holder === name)
}

/**
 * Ends the claims of an agent whose work has landed, was discarded or is kept as it is, and at its own end those of one
 * whose tree and branch hold nothing. The work of any other agent keeps its paths, that of one it followed among them.
 */
export async function endClaims(
  $: EngineInterface,
  scope: Scope,
  { work, name, why }: { readonly work: string; readonly name: string; readonly why: Reason },
): Promise<void> {
  const claims = await claimsOf($, scope, work, name)
  if (claims.length > 0 && why === 'ended' && (await hasUnlanded($, scope, work, name))) return
  await release($, scope, work, claims, why)
}

/** Hands the claims of the agent `succeeds` names to the writer that takes up its work. No other agent holds a path. */
export async function takeClaims(
  $: EngineInterface,
  scope: Scope,
  agent: { readonly work: string; readonly name: string; readonly succeeds: string },
): Promise<void> {
  const record = await readJson($, recordFile(workFolder(scope.place.roots, agent.work), agent.name), asHelper)
  if (record.kind !== 'found' || ownTypeOf(record.value.type) !== 'writer') return
  for (const { id } of await claimsOf($, scope, agent.work, agent.succeeds)) {
    failOn(await changeEntry($, scope, id, { holder: agent.name }, agent.work), claimSteps.takeClaims)
  }
}

/** Throws a write of the ledger that did not go through. Where another conversation took the folder, nothing was to be written. */
function failOn(written: { readonly kind: string } | null, step: string): void {
  if (written === null || ['written', 'opened', 'stopped'].includes(written.kind)) return
  throw new StepFailed(step, new Error(written.kind))
}
