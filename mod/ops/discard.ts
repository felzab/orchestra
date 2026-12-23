// Gives up an agent's work: what it left stays on its branch for a time, and its tree goes. Or notes that it is kept.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { logFolder, workFile, workFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asWork, type Helper } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { AgentTree, Call, Operation, Outcome, Phase, Scope } from '../core/types.ts'
import { findStarted, isName, recordFile, runs } from '../io/agents.ts'
import { endClaims } from '../io/claims.ts'
import { commitAt } from '../io/git.ts'
import { look } from '../io/holder.ts'
import { keepWork, type Kept } from '../io/keep-work.ts'
import { lineInto, logLine } from '../io/log.ts'
import { lockTree, removeTree, tipOf } from '../io/remove-tree.ts'
import { changeJson, readJson, readLines } from '../io/store.ts'
import { endUnwritten, nameFile, ran, step } from '../io/work.ts'
import { maskWords } from '../io/words.ts'
import { discardSteps, discardTexts } from '../text/discard.ts'
import { secretStrings } from '../text/secrets.ts'
import { noteByHand } from '../text/work.ts'
import { commitsBehind, reopenClosed } from './undo-findings.ts'
import { landingsIn } from './undo-parts.ts'

export function discard($: EngineInterface): Operation {
  return {
    name: 'discard',
    summary: "Gives up an agent's work and keeps it on its branch for a time, or notes that its tree stays",
    input: {
      type: 'object',
      properties: {
        agent: { type: 'string', minLength: 1, description: 'The agent whose work is given up, by its name.' },
        reason: { type: 'string', minLength: 1, description: 'Why it is given up, in one sentence.' },
        keep: { type: 'boolean', description: discardTexts.keep },
        work: { type: 'string', minLength: 1, description: discardTexts.work },
      },
      required: ['agent'],
      additionalProperties: false,
    },
    findMisfit: ({ reason, keep }) => ((reason === undefined) === (keep === true) ? null : discardTexts.reasonOrKeep),
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runDiscard($, call),
    byHand: [
      "Read the agent's tree and branch in its file in agents/, which lies in the folder of the agent's own work, also where that work has ended. Go on only where the agent does not run.",
      'Where the person said to keep its tree, add the field keptAt with the present time to that file, in the form 2026-01-02T03:04:05+01:00, and change nothing else there. Then run git worktree lock --reason "you told orchestra to keep it" <the tree> in the main folder, since Claude Code may else delete the tree after some weeks, and go on with the last step.',
      'Where git branch --show-current in the tree does not print that branch, run git switch -c <that branch>-detached there.',
      'On Windows delete with rm, and without a slash behind its name, each link that find "<the tree>" -type l prints and git ls-files in the tree does not, and stop where find ends with another exit code than 0. Git would commit what lies behind it, and empty that folder as it removes the tree.',
      "Commit in the tree what is not committed, by git add -A and git commit --no-verify, with the message Unfinished work of <the agent's name>.",
      'Remove the tree from the main folder with git worktree remove <the tree>, without --force, and leave the branch. Where Git calls it locked, run git worktree unlock <the tree> first.',
      "Open each finding again, with settle, that was closed as fixed with a commit of that branch that never landed.",
      'Name the branch, its last commit and the reason in the line below, which goes into the folder of the work that goes on.',
      noteByHand,
    ],
  }
}

const failed = (text: string): Outcome => ({ kind: 'failed', text })

async function runDiscard($: EngineInterface, call: Call): Promise<Outcome> {
  const { agent, reason, work: named } = call.input as {
    readonly agent: string
    /** Missing where `keep` stands. */
    readonly reason?: string
    readonly work?: string
  }
  const standing = await look($, call)
  if (standing.kind !== 'holds') return failed(discardTexts.noSession)
  const { work } = standing.held
  const { roots, workspace } = call.place
  const folder = workFolder(roots, work)
  const record = await readJson($, workFile(folder), asWork)
  if (record.kind === 'unreadable') return failed(nameFile(record.file))
  if (record.kind === 'missing') return failed(discardTexts.noSession)
  // The handback says that what is left can be removed, and by then the session has ended.
  const last = findOpenSession(record.value) === null ? record.value.sessions.at(-1)?.name : undefined
  let about: Owner = { work, folder, ...(last === undefined ? {} : { endedIn: last }) }
  if (named !== undefined && named !== work) {
    const other = workFolder(roots, named)
    const found = await readJson($, workFile(other), asWork)
    if (found.kind === 'unreadable') return failed(nameFile(found.file))
    // A copy of a work's folder, or a path in the name, leads to a record of another name.
    const ended = found.kind === 'found' && found.value.name === named && found.value.end !== null ? found.value : null
    const endedIn = ended?.sessions.at(-1)?.name
    if (ended?.workspace !== workspace || endedIn === undefined) return failed(discardTexts.notEnded(named))
    about = { work: named, folder: other, endedIn }
  }
  return reason === undefined ? keep($, call, about, agent) : giveUp($, call, about, agent, reason)
}

/** The work of an agent, with its folder. */
interface Owner {
  readonly work: string
  readonly folder: string
  /** The work's last session where none is open, whose log takes the line though this conversation may hold another work. */
  readonly endedIn?: string
}

/** The record of the agent of this name with its tree, where it has one and does not run. `folder` is the work's. */
async function findLeft(
  $: EngineInterface,
  folder: string,
  agent: string,
): Promise<Phase<{ readonly name: string; readonly tree: AgentTree }>> {
  const stops = (text: string) => ({ kind: 'stops', text }) as const
  if (!isName(agent)) return stops(discardTexts.noAgent)
  const read = await readJson($, recordFile(folder, agent), asHelper)
  if (read.kind === 'missing') return stops(discardTexts.noAgent)
  if (read.kind === 'unreadable') return stops(discardTexts.unread(nameFile(read.file)))
  // On Windows the file opens under the name in other letters too, so the record's own name counts from here on.
  const { name } = read.value
  const tree = treeIn(read.value)
  if (tree === null) return stops(discardTexts.nothing(name))
  // Without its entry nobody finds what the set-up left in the tree, and that would go into the commit.
  const started = await findStarted($, tree.agentId)
  if (started.kind === 'unreadable') return stops(discardTexts.unread(nameFile(started.file)))
  if (await runs($, read.value)) return stops(discardTexts.runs(name))
  return { kind: 'goes', said: [], name, tree }
}

/**
 * Notes in the agent's record that the person keeps its tree, so that no start asks about it again, ends its claims, since
 * such work waits for no landing, and locks the tree against Claude Code's own clean-up. A tree that could not be locked
 * counts as kept all the same. Where nothing is left, it says so.
 */
async function keep($: EngineInterface, call: Call, { work, folder }: Owner, agent: string): Promise<Outcome> {
  const left = await step(discardSteps.readAgent, () => findLeft($, folder, agent))
  if (left.kind === 'stops') return failed(left.text)
  const { name, tree } = left
  if (!(await step(discardSteps.readAgent, () => isLeft($, call, tree)))) return failed(discardTexts.nothingKept(name))
  const keptAt = timeAt(await $.clock.now())
  const written = await step(discardSteps.noteKept, () =>
    changeJson($, call, recordFile(folder, name), asHelper, (old) => (old === null ? null : { keptAt })),
  )
  const unwritten = endUnwritten(written)
  if (unwritten !== null) return unwritten
  await step(discardSteps.noteKept, () => endClaims($, call, { work, name, why: 'kept' }))
  const unlocked = await lockTree($, call.place.workspace, tree).then(
    () => null,
    (error: unknown) => discardTexts.notLocked(error instanceof Error ? error.message : String(error)),
  )
  return ran([discardTexts.stays(name), unlocked])
}

/** Whether the tree or a branch of it still stands, since the record names both for good. */
async function isLeft($: EngineInterface, { place }: Scope, { path, branch }: AgentTree): Promise<boolean> {
  if (await $.fs.exists(path)) return true
  for (const one of [branch, `${branch}-detached`]) if ((await tipOf($, place.workspace, one)) !== null) return true
  return false
}

/**
 * Gives up the work of the agent of this name: commits what it left uncommitted, notes each branch that stays, ends its
 * claims and removes its tree. Each write that does not go through ends it before the removal, and the same call then goes
 * on from there.
 */
export async function giveUp(
  $: EngineInterface,
  scope: Scope,
  owner: Owner,
  agent: string,
  reason: string,
): Promise<Outcome> {
  const { work, folder, endedIn } = owner
  const left = await step(discardSteps.readAgent, () => findLeft($, folder, agent))
  if (left.kind === 'stops') return failed(left.text)
  const { name, tree } = left

  const kept = await step(discardSteps.keep, () => keepWork($, scope, tree, { name, folder }))
  if (kept.kind === 'stops') return failed(kept.text)
  const { branches, stand } = kept

  const { text: why, isMasked, fault } = await maskWords($, scope, reason)
  // Before the line of the log, from which on the work counts as given up and nobody comes back to its findings.
  const shut = await step(discardSteps.record, () => reopenGivenUp($, scope, owner, branches))
  if (shut !== null) return failed(discardTexts.unlogged(name, shut))
  const unlogged = await step(discardSteps.record, () => note($, scope, owner, { agent: name, branches, reason: why }))
  if (unlogged !== null) return failed(discardTexts.unlogged(name, unlogged))
  await step(discardSteps.record, () => endClaims($, scope, { work, name, why: 'discarded' }))

  const isNothing = branches.length === 0
  const said = [
    isNothing ? null : discardTexts.kept(branches, endedIn !== undefined),
    isMasked ? secretStrings.notKept : null,
    fault,
  ]
  const removed = await step(discardSteps.remove, () => removeTree($, scope, tree, 'discarded', stand))
  if (removed.kind === 'kept') return failed(ran([discardTexts.treeStays(name, removed.why), ...said]).text)
  // In a folder that stays nobody may have looked, so only here it is known.
  return ran([isNothing ? discardTexts.noneKept(name) : discardTexts.givenUp(name), ...said])
}

/**
 * Opens again what a commit of these branches closed that has not landed, since a reading of a fix closes before that. A
 * session's branch that was squashed left none of its commits where the next one began, so each landing of the log is asked
 * too. It gives why that was not done, or `null`.
 */
async function reopenGivenUp(
  $: EngineInterface,
  scope: Scope,
  { work, folder }: Owner,
  branches: Kept['branches'],
): Promise<string | null> {
  if (branches.length === 0) return null
  const { workspace } = scope.place
  const [record, log] = await Promise.all([
    readJson($, workFile(folder), asWork),
    readLines($, logFolder(folder), asLogLine),
  ])
  if (record.kind === 'unreadable') return nameFile(record.file)
  const shut = log.unreadable.find(({ cause }) => cause !== 'broken')
  if (shut !== undefined) return nameFile(shut)
  const branch = record.kind === 'found' ? (record.value.sessions.at(-1)?.branch ?? null) : null
  // Once the session's branch is merged and gone, what is checked out holds what landed.
  const base = (branch === null ? null : await tipOf($, workspace, branch)) ?? 'HEAD'
  const lost = new Set<string>()
  for (const { tip } of branches) for (const one of await commitsBehind($, workspace, base, tip)) lost.add(one)
  const asked = new Set<string>()
  // The newest holds those before it, so mostly one is asked.
  for (const { commit } of landingsIn(log.items).toReversed()) {
    if (lost.size === 0) break
    if (asked.has(commit) || (await commitAt($, workspace, `${commit}^{commit}`)) === null) continue
    for (const one of [commit, ...(await commitsBehind($, workspace, base, commit))]) {
      asked.add(one)
      lost.delete(one)
    }
  }
  return reopenClosed($, scope, work, [...lost])
}

/** The tree the agent's record names, or `null` where it never had one. */
export function treeIn({ agentId = null, tree = null, branch = null }: Helper): AgentTree | null {
  return agentId === null || tree === null || branch === null ? null : { agentId, path: tree, branch, commit: null }
}

/** Writes the line of the log, by which the sweep finds the branches later, and gives why that was not done, or `null`. */
async function note(
  $: EngineInterface,
  scope: Scope,
  { work, folder, endedIn }: Owner,
  fields: { readonly agent: string; readonly branches: Kept['branches']; readonly reason: string },
): Promise<string | null> {
  if (endedIn !== undefined) {
    const about = { folder, session: endedIn, conversation: scope.place.conversation }
    return endUnwritten(await lineInto($, scope, about, 'discarded', fields))?.text ?? null
  }
  // It answers `null` where this conversation holds no work any more.
  const written = (await logLine($, scope, 'discarded', fields, work)) ?? { kind: 'stopped' as const }
  return endUnwritten(written)?.text ?? null
}
