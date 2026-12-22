// Gives up an agent's work: what it left stays on its branch for a time, and its tree goes.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { workFile, workFolder } from '../core/paths.ts'
import { asHelper, asWork, type Helper } from '../core/records.ts'
import type { AgentTree, Call, Operation, Outcome, Scope } from '../core/types.ts'
import { findStarted, isName, recordFile, runs } from '../io/agents.ts'
import { endClaims } from '../io/claims.ts'
import { look } from '../io/holder.ts'
import { keepWork, type Kept } from '../io/keep-work.ts'
import { logLine } from '../io/log.ts'
import { removeTree } from '../io/remove-tree.ts'
import { readJson } from '../io/store.ts'
import { endUnwritten, nameFile, ran, step } from '../io/work.ts'
import { maskWords } from '../io/words.ts'
import { discardSteps, discardTexts } from '../text/discard.ts'
import { secretStrings } from '../text/secrets.ts'
import { noteByHand } from '../text/work.ts'

export function discard($: EngineInterface): Operation {
  return {
    name: 'discard',
    summary: "Gives up an agent's work and keeps it on its branch for a time",
    input: {
      type: 'object',
      properties: {
        agent: { type: 'string', minLength: 1, description: 'The agent whose work is given up, by its name.' },
        reason: { type: 'string', minLength: 1, description: 'Why it is given up, in one sentence.' },
      },
      required: ['agent', 'reason'],
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runDiscard($, call),
    byHand: [
      "Read the agent's tree and branch in its file in agents/. Go on only where the agent does not run.",
      'Where git branch --show-current in the tree does not print that branch, run git switch -c <that branch>-detached there.',
      'On Windows delete with rm, and without a slash behind its name, each link that find "<the tree>" -type l prints and git ls-files in the tree does not, and stop where find ends with another exit code than 0. Git would commit what lies behind it, and empty that folder as it removes the tree.',
      "Commit in the tree what is not committed, by git add -A and git commit --no-verify, with the message Unfinished work of <the agent's name>.",
      'Remove the tree from the main folder with git worktree remove <the tree>, without --force, and leave the branch. Where Git calls it locked, run git worktree unlock <the tree> first.',
      'Name the branch, its last commit and the reason in the line below.',
      noteByHand,
    ],
  }
}

const failed = (text: string): Outcome => ({ kind: 'failed', text })

async function runDiscard($: EngineInterface, call: Call): Promise<Outcome> {
  const { agent, reason } = call.input as { readonly agent: string; readonly reason: string }
  const standing = await look($, call)
  if (standing.kind !== 'holds') return failed(discardTexts.noSession)
  const { work } = standing.held
  const folder = workFolder(call.place.roots, work)
  const record = await readJson($, workFile(folder), asWork)
  if (record.kind === 'unreadable') return failed(nameFile(record.file))
  if (record.kind === 'missing' || findOpenSession(record.value) === null) return failed(discardTexts.noSession)
  return giveUp($, call, { work, folder }, agent, reason)
}

/**
 * Gives up the work of the agent of this name: commits what it left uncommitted, notes each branch that stays, ends its
 * claims and removes its tree. Each write that does not go through ends it before the removal, and the same call then goes
 * on from there. `folder` is the work's.
 */
export async function giveUp(
  $: EngineInterface,
  scope: Scope,
  { work, folder }: { readonly work: string; readonly folder: string },
  agent: string,
  reason: string,
): Promise<Outcome> {
  if (!isName(agent)) return failed(discardTexts.noAgent)
  const read = await step(discardSteps.readAgent, () => readJson($, recordFile(folder, agent), asHelper))
  if (read.kind === 'missing') return failed(discardTexts.noAgent)
  if (read.kind === 'unreadable') return failed(discardTexts.unread(nameFile(read.file)))
  // On Windows the file opens under the name in other letters too, so the record's own name counts from here on.
  const { name } = read.value
  const tree = treeIn(read.value)
  if (tree === null) return failed(discardTexts.nothing(name))
  // Without its entry nobody finds what the set-up left in the tree, and that would go into the commit.
  const started = await step(discardSteps.readAgent, () => findStarted($, tree.agentId))
  if (started.kind === 'unreadable') return failed(discardTexts.unread(nameFile(started.file)))
  if (await step(discardSteps.readAgent, () => runs($, read.value))) return failed(discardTexts.runs(name))

  const kept = await step(discardSteps.keep, () => keepWork($, scope, tree, { name, folder }))
  if (kept.kind === 'stops') return failed(kept.text)
  const { branches, stand } = kept

  const { text: why, isMasked, fault } = await maskWords($, scope, reason)
  const unlogged = await step(discardSteps.record, () => note($, scope, work, { agent: name, branches, reason: why }))
  if (unlogged !== null) return failed(discardTexts.unlogged(name, unlogged))
  await step(discardSteps.record, () => endClaims($, scope, { work, name, why: 'discarded' }))

  const isNothing = branches.length === 0
  const said = [isNothing ? null : discardTexts.kept(branches), isMasked ? secretStrings.notKept : null, fault]
  const removed = await step(discardSteps.remove, () => removeTree($, scope, tree, 'discarded', stand))
  if (removed.kind === 'kept') return failed(ran([discardTexts.treeStays(name, removed.why), ...said]).text)
  // In a folder that stays nobody may have looked, so only here it is known.
  return ran([isNothing ? discardTexts.noneKept(name) : discardTexts.givenUp(name), ...said])
}

/** The tree the agent's record names, or `null` where it never had one. */
export function treeIn({ agentId = null, tree = null, branch = null }: Helper): AgentTree | null {
  return agentId === null || tree === null || branch === null ? null : { agentId, path: tree, branch, commit: null }
}

/** Writes the line of the log, by which the sweep finds the branches later, and gives why that was not done, or `null`. */
async function note(
  $: EngineInterface,
  scope: Scope,
  work: string,
  fields: { readonly agent: string; readonly branches: Kept['branches']; readonly reason: string },
): Promise<string | null> {
  // It answers `null` where this conversation holds no work any more.
  const written = (await logLine($, scope, 'discarded', fields, work)) ?? { kind: 'stopped' as const }
  return endUnwritten(written)?.text ?? null
}
