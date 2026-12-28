// Gives up what an agent left: it stays on its branch for a time, and the agent's copy of the project goes.
import type { EngineInterface } from 'claude-code'
import type { AgentTree, Outcome, Scope } from '../core/types.ts'
import { findStarted, runs } from '../io/agents.ts'
import { keepWork } from '../io/keep-work.ts'
import { logLine } from '../io/log.ts'
import { removeTree } from '../io/remove-tree.ts'
import { endUnwritten, nameFile, ran, step } from '../io/work.ts'
import { giveUpSteps, giveUpTexts } from '../text/give-up.ts'
import type { Helper } from '../core/records.ts'

const failed = (text: string): Outcome => ({ kind: 'failed', text })

/** The work of an agent, with its folder. */
interface Owner {
  readonly work: string
  readonly folder: string
}

/**
 * Commits what the agent left uncommitted, notes each branch that stays and removes its tree. Each write that does not go
 * through ends it before the removal, and the next call of `end` then goes on from there.
 */
export async function giveUp(
  $: EngineInterface,
  scope: Scope,
  { work, folder }: Owner,
  { agent, tree }: { readonly agent: Helper; readonly tree: AgentTree },
  reason: string,
): Promise<Outcome> {
  const { name } = agent
  // Without its entry nobody finds what the set-up left in the tree, and that would go into the commit.
  const started = await step(giveUpSteps.readAgent, () => findStarted($, tree.agentId))
  if (started.kind === 'unreadable') return failed(giveUpTexts.unread(nameFile(started.file)))
  if (await step(giveUpSteps.readAgent, () => runs($, agent))) return failed(giveUpTexts.runs(name))

  const kept = await step(giveUpSteps.keep, () => keepWork($, scope, tree, { name, folder }))
  if (kept.kind === 'stops') return failed(kept.text)
  const { branches, stand } = kept
  // By this line the sweep finds the branches later. It answers `null` where this conversation holds no work any more.
  const written = await step(giveUpSteps.record, () => logLine($, scope, 'discarded', { agent: name, branches, reason }, work))
  const unlogged = endUnwritten(written ?? { kind: 'stopped' })
  if (unlogged !== null) return failed(giveUpTexts.unlogged(name, unlogged.text))

  const isNothing = branches.length === 0
  const said = isNothing ? null : giveUpTexts.kept(branches)
  const removed = await step(giveUpSteps.remove, () => removeTree($, scope, tree, 'discarded', stand))
  if (removed.kind === 'kept') return failed(ran([giveUpTexts.treeStays(name, removed.why), said]).text)
  // In a folder that stays nobody may have looked, so only here it is known.
  return ran([isNothing ? giveUpTexts.noneKept(name) : giveUpTexts.givenUp(name), said])
}
