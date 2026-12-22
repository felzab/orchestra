// Which writer holds a path: the open entries of the kind `claim` in the ledger of the writer's own work.
import type { EngineInterface } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { workFolder } from '../core/paths.ts'
import { asHelper, type Helper, type LedgerEntry } from '../core/records.ts'
import type { FileCall } from '../core/tool-calls.ts'
import type { Refusal, Scope } from '../core/types.ts'
import { claimSteps, claimTexts } from '../text/claims.ts'
import { findStarted, isUnderWay, lookFor, ownTypeOf, recordFile, runs } from './agents.ts'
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
 * Claims the path a writer is about to change, or gives the refusal where another writer holds it. A path outside its
 * tree is nobody's, and an agent that is no writer, or that no order started, claims none and meets none. What keeps the
 * claim from being written is thrown, and the change then goes on.
 */
export async function claimPath($: EngineInterface, scope: Scope, call: FileCall): Promise<Refusal | null> {
  if (call.agentId === null) return null
  const started = await findStarted($, call.agentId)
  if (started.kind === 'unreadable') throw new StepFailed(claimSteps.findWriter, new Error(started.file.cause))
  if (started.kind === 'missing' || ownTypeOf(started.value.type) !== 'writer') return null
  const { work, name, conversation } = started.value
  // The work is then another conversation's, which nothing is written into.
  if ((await lookFor($, scope, conversation)).kind === 'replaced') return null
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

async function claim($: EngineInterface, scope: Scope, { work, writer, path }: Change): Promise<Refusal | null> {
  const { items } = await readOpen($, scope, work)
  const claims = items.filter(({ kind, text }) => kind === 'claim' && text === path)
  if (claims.some(({ holder }) => holder === writer.name)) return null
  for (const { id, holder } of claims) {
    // The taking over at its start was cut short.
    if (await succeeds($, scope, work, writer, holder)) {
      failOn(await changeEntry($, scope, id, { holder: writer.name }, work), claimSteps.takeClaims)
      return null
    }
    if (await isKept($, scope, work, holder)) {
      return { reason: claimTexts.held(path, holder), instead: null, isPassable: true }
    }
    failOn(await closeEntry($, scope, id, 'left', claimTexts.left(holder), work), claimSteps.endClaims)
  }
  failOn(await openEntry($, scope, { kind: 'claim', text: path, holder: writer.name }, work), claimSteps.claim)
  return null
}

/** Whether the agent `earlier` stands in the line of those whose work this one took up. */
async function succeeds(
  $: EngineInterface,
  scope: Scope,
  work: string,
  writer: Helper,
  earlier: string,
): Promise<boolean> {
  const met = new Set([writer.name])
  let before = writer.succeeds ?? null
  while (before !== null && !met.has(before)) {
    if (before === earlier) return true
    met.add(before)
    const record = await readJson($, recordFile(workFolder(scope.place.roots, work), before), asHelper)
    before = record.kind === 'found' ? (record.value.succeeds ?? null) : null
  }
  return false
}

/** Whether a claim of this agent still counts, as it does where that cannot be found out: a path freed too early gets two writers. */
async function isKept($: EngineInterface, scope: Scope, work: string, holder: string): Promise<boolean> {
  const record = await readJson($, recordFile(workFolder(scope.place.roots, work), holder), asHelper)
  if (record.kind !== 'found') return record.kind === 'unreadable'
  return isUnlanded($, scope, work, record.value).catch(() => true)
}

/** Whether an agent of the work is about to start, runs, or left work that is neither landed nor discarded. */
export async function isUnlanded($: EngineInterface, scope: Scope, work: string, agent: Helper): Promise<boolean> {
  // Its record stands before Claude Code gives it an id, and the set-up of its tree lies between.
  if ((agent.agentId ?? null) === null && isUnderWay(agent)) return true
  return (await runs($, agent)) || hasUnlanded($, scope, work, agent.name)
}

async function hasUnlanded($: EngineInterface, scope: Scope, work: string, name: string): Promise<boolean> {
  return (await unlandedWork($, scope, work)).some(({ agent }) => agent === name)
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
 * Ends the claims of an agent whose work has landed or was discarded, and at its own end those of one whose tree and
 * branch hold nothing. The work of any other agent keeps its paths.
 */
export async function endClaims(
  $: EngineInterface,
  scope: Scope,
  { work, name, why }: { readonly work: string; readonly name: string; readonly why: 'landed' | 'discarded' | 'ended' },
): Promise<void> {
  const claims = await claimsOf($, scope, work, name)
  if (claims.length > 0 && why === 'ended' && (await hasUnlanded($, scope, work, name))) return
  for (const { id } of claims) {
    failOn(await closeEntry($, scope, id, why, claimTexts[why](name), work), claimSteps.endClaims)
  }
}

/** Hands the claims of the agent `succeeds` names to the one that takes up its work. */
export async function takeClaims(
  $: EngineInterface,
  scope: Scope,
  agent: { readonly work: string; readonly name: string; readonly succeeds: string },
): Promise<void> {
  for (const { id } of await claimsOf($, scope, agent.work, agent.succeeds)) {
    failOn(await changeEntry($, scope, id, { holder: agent.name }, agent.work), claimSteps.takeClaims)
  }
}

/** Throws a write of the ledger that did not go through. Where another conversation took the folder, nothing was to be written. */
function failOn(written: { readonly kind: string } | null, step: string): void {
  if (written === null || ['written', 'opened', 'stopped'].includes(written.kind)) return
  throw new StepFailed(step, new Error(written.kind))
}
