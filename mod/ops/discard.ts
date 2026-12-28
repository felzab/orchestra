// Gives up an agent's work: what it left stays on its branch for a time, and its tree goes. Or notes that it is kept. Or
// takes back an order that no agent has started on.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { asOneLine } from '../core/one-line.ts'
import { readFacts } from '../core/order.ts'
import { briefFile, ledgerFolder, logFolder, workFile, workFolder } from '../core/paths.ts'
import { isForPerson } from '../core/questions.ts'
import { asHelper, asLedgerLine, asLogLine, asWork, type Helper, type LedgerLine, openEntries } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { AgentTree, Call, Operation, Outcome, Phase, Scope } from '../core/types.ts'
import { findStarted, isName, recordFile, runs } from '../io/agents.ts'
import { endClaims } from '../io/claims.ts'
import { ask } from '../io/git.ts'
import { look } from '../io/holder.ts'
import { keepWork, type Kept } from '../io/keep-work.ts'
import { asWritten, enter } from '../io/ledger.ts'
import { lineInto, logLine } from '../io/log.ts'
import { lockTree, removeTree, tipOf } from '../io/remove-tree.ts'
import { changeJson, changeText, readJson, readLines, readText } from '../io/store.ts'
import { endUnwritten, nameFile, ran, step } from '../io/work.ts'
import { maskWords } from '../io/words.ts'
import { briefCallTexts } from '../text/brief.ts'
import { coveredTexts } from '../text/covered.ts'
import { discardSteps, discardTexts } from '../text/discard.ts'
import { secretStrings } from '../text/secrets.ts'
import { noteByHand } from '../text/work.ts'
import { reopenClosed } from './undo-findings.ts'
import { landingsIn } from './undo-parts.ts'

export function discard($: EngineInterface): Operation {
  return {
    name: 'discard',
    summary:
      "Gives up an agent's work and keeps it on its branch for a time, or notes that its tree stays, or takes back an order nobody started on",
    input: {
      type: 'object',
      properties: {
        agent: { type: 'string', minLength: 1, description: discardTexts.agent },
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
      'Where no file of that name stands in agents/, nobody started on its order. Change nothing where the order in briefs/ has a line that opens with Stage: and none that opens with Succeeds:, since a stage of the review waits for that reader, or where the ledger holds an open question to the person on another round of fixes of its item. Otherwise leave the file, since its name stays taken, and put one line and an empty one above its first line: Taken back, and why. Close the start of that name that waits in the ledger, enter each question anew that was closed there with this order as its evidence, and go on with the last step.',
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
  if (reason === undefined) return keep($, call, about, agent)
  // Nobody sends an order of an ended work out any more, and none of another conversation is this one's to take back.
  const isOver = about.work !== work || record.value.end !== null
  const taken = isOver ? null : await step(discardSteps.takeBack, () => takeBack($, call, folder, agent, reason))
  return taken ?? giveUp($, call, about, agent, reason)
}

/**
 * Takes back the order of this name that no agent has started on, so that its paths are free, or gives `null` where there
 * is none. Its file stays with a line above it that says so, which no reader of an order passes: a name is given once in a
 * work, and the files are what it is counted by. A start of it that waits is closed, and the questions of the agent whose
 * work it was to take up are open again, since writing the order had closed them. Both stand in the ledger before the file
 * is changed, and a call made again after a cut enters none twice. `folder` is the work's.
 */
async function takeBack(
  $: EngineInterface,
  call: Call,
  folder: string,
  agent: string,
  reason: string,
): Promise<Outcome | null> {
  // A start writes the agent's record first, and what has one is given up and not taken back.
  if (!isName(agent) || (await readJson($, recordFile(folder, agent), asHelper)).kind !== 'missing') return null
  const path = briefFile(folder, agent)
  const order = await readText($, path)
  if (order.kind === 'unreadable') return failed(nameFile(order.file))
  const facts = order.kind === 'found' ? readFacts(order.value, agent) : null
  if (facts === null) return null
  const ledger = await readLines($, ledgerFolder(folder), asLedgerLine)
  // A line that cannot be read may hold a question of the order's.
  const [shut] = ledger.unreadable
  if (shut !== undefined) return failed(nameFile(shut))
  const entries = openEntries(ledger.items)
  const { text: why, isMasked, fault } = await maskWords($, call, reason)
  const { item, stage, succeeds } = facts
  // The stage names each reader `review` wrote an order for, and finds who takes one's work up by that order alone.
  if (stage !== null && succeeds === null) return failed(discardTexts.reads(agent, stage.stage))
  if (item !== null && entries.some((one) => isForPerson(one) && one.text.includes(coveredTexts.mended(item)))) {
    return failed(discardTexts.asksPerson(agent, item))
  }

  const close = entries
    .filter((one) => one.kind === 'dispatch' && one.agent === agent)
    .map(({ id }) => ({ id, how: 'withdrawn', evidence: discardTexts.withdrawn }))
  const waiting = entries.filter(({ trigger }) => trigger === `reported:${agent}`).map(({ id }) => id)
  const isCarried = (line: LedgerLine): boolean =>
    line.event === 'close' && line.how === briefCallTexts.handedOn && line.evidence === path
  const carried = ledger.items.filter(isCarried).map(({ id }) => id)
  const questions = openEntries(ledger.items.filter((line) => !isCarried(line))).filter(({ id }) => carried.includes(id))
  const open = questions.filter((one) => !entries.some(({ kind, agent: of, text }) => kind === one.kind && of === one.agent && text === one.text))
  if (open.length + close.length > 0) {
    const unentered = endUnwritten(asWritten(await enter($, call, { open, close })) ?? { kind: 'stopped' })
    if (unentered !== null) return unentered
  }
  const line = discardTexts.takenBackAt(timeAt(await $.clock.now()), asOneLine(why))
  const unwritten = endUnwritten(
    await changeText($, call, path, (old) => (old === null ? null : `${line}\n\n${old}`)),
  )
  if (unwritten !== null) return unwritten
  return ran([
    discardTexts.takenBack(agent),
    succeeds === null || questions.length === 0 ? null : discardTexts.askedAgain(succeeds, questions.length),
    waiting.length === 0 ? null : discardTexts.waitsForIt(waiting, agent),
    isMasked ? secretStrings.notKept : null,
    fault,
  ])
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
  const tips = branches.map(({ tip }) => tip)
  const landed = new Set(landingsIn(log.items).map(({ commit }) => `^${commit}`))
  // A landing that Git does not know any more is passed over: git-rev-list, "--ignore-missing".
  const lost = await ask($, workspace, ['rev-list', '--ignore-missing', ...tips, `^${base}`, ...landed])
  return reopenClosed($, scope, work, lost.split('\n').filter((one) => one !== ''))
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
