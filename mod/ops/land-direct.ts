// Records a change that the coordinator made and committed itself, and runs the project's steps on it. It makes no commit.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { logFolder, planFile, workFile } from '../core/paths.ts'
import { asLogLine, asPlan, asWork } from '../core/records.ts'
import { toProveAgain } from '../core/requirement-table.ts'
import type { Call, Outcome, Phase, Scope } from '../core/types.ts'
import { changedPaths, countCommit } from '../io/changed-count.ts'
import { settingsPath } from '../io/config.ts'
import { ask, commitAt, isIn } from '../io/git.ts'
import { runStepsHere } from '../io/land-steps.ts'
import { barOf, type Unbarred } from '../io/landing-bars.ts'
import { closeFixed } from '../io/ledger.ts'
import { logLine } from '../io/log.ts'
import { undosBehind, undosOf } from '../io/revert.ts'
import { readJson, readLines } from '../io/store.ts'
import { endUnwritten, nameFile, ran, step } from '../io/work.ts'
import { landDirectSteps, landDirectTexts } from '../text/land-direct.ts'
import { landSteps, landTexts } from '../text/land.ts'
import { askToTryAgain } from './landing-reading.ts'
import { readTable } from './plan-show.ts'
import { isStanding, type Landed, landingsIn, ownOf, settleLanded, type TakenBack, undosIn } from './undo-parts.ts'
import { mostLines } from '../text/simple.ts'

const failed = (texts: readonly string[]): Outcome => ({ kind: 'failed', text: texts.join('\n\n') })
const stops = (text: string): Phase<never> => ({ kind: 'stops', text })

/** A commit made on the session's branch itself since the session began. */
export interface Made {
  readonly id: string
  readonly at: string
  readonly subject: string
}

interface Found {
  readonly own: Made
  /** Whether the log holds the commit already, as after an earlier call. */
  readonly isKnown: boolean
  /** What the log holds, the oldest first. */
  readonly landings: readonly Landed[]
  readonly undos: readonly TakenBack[]
  readonly unrecorded: readonly Made[]
}

export async function landDirect($: EngineInterface, call: Call): Promise<Outcome> {
  const bar = await step(landSteps.askBars, () => barOf($, call))
  if (bar.kind === 'stops') return failed([bar.text])
  const { work, folder, session, branch } = bar
  const item = call.input.item as string
  const found = await step(landDirectSteps.look, () => findOwn($, call, bar, item))
  if (found.kind === 'stops') return failed([found.text])
  const { own, isKnown, undos, unrecorded } = found
  const { workspace } = call.place

  const paths = await step(landSteps.record, () => changedPaths($, workspace, `${own.id}^`, own.id))
  const fields = { agent: null, commit: own.id, item, paths, steps: [] }
  const line: Landed = { ...fields, session }
  const landings = isKnown ? found.landings : [...found.landings, line]
  const change = ownOf(landings, item, session).filter(({ commit }) => isStanding(undos, commit))
  const said = [landDirectTexts.recorded(own.id, item, branch)]
  // Before anything is written, since a call that could not write all of it is made again and then finds the commit known.
  if (!isKnown) {
    const counts = await step(landDirectSteps.count, () =>
      Promise.all(change.map(({ commit }) => countCommit($, workspace, commit))),
    )
    const sum = counts.reduce((lines, count) => lines + count, 0)
    const before = sum - (counts[change.indexOf(line)] ?? 0)
    if (sum > mostLines && before <= mostLines) said.push(landDirectTexts.hasGrown(sum))
  }
  const unwritten = await step(landSteps.record, async () => [
    // It answers `null` where this conversation holds no work any more.
    isKnown ? null : ((await logLine($, call, 'landed', fields, work)) ?? { kind: 'stopped' as const }),
    (await settleLanded($, call, folder, item, landings, undos)).written,
    await closeFixed($, call, item, own.id, own.at),
  ])
  const why = new Set(unwritten.flatMap((written) => endUnwritten(written)?.text ?? []))
  if (why.size > 0) return failed([...said, ...why, landDirectTexts.callAgain])

  if (unrecorded.length > 0) said.push(landDirectTexts.unrecorded(unrecorded, item))
  const again = await step(landSteps.record, () => askToTryAgain($, call, folder, item, own.id))
  if (again !== null) said.push(again)
  const unproven = await step(landSteps.record, () => askToProveAgain($, folder, item))
  if (unproven !== null) said.push(unproven)

  const touched = change.flatMap((one) => one.paths)
  const stepped = await step(landDirectSteps.runSteps, () => runStepsHere($, call, { work, session, paths: touched }))
  if (stepped.kind === 'stops') return failed([...said, stepped.text])
  return ran([...said, stepped.steps.length === 0 ? null : landTexts.steps(stepped.steps), ...stepped.said])
}

/** Which requirements of an item lost their proof with the landing that stands in the plan by now, or `null` where none did. */
export async function askToProveAgain($: EngineInterface, folder: string, item: string): Promise<string | null> {
  const [work, plan] = await Promise.all([readJson($, workFile(folder), asWork), readJson($, planFile(folder), asPlan)])
  if (work.kind !== 'found' || plan.kind !== 'found') return null
  const ids = toProveAgain(await readTable($, folder, work.value, plan.value), item)
  return ids.length === 0 ? null : landDirectTexts.proveAgain(ids, item)
}

/** Finds the commit among those that may be recorded, or says what it is instead. Nothing is changed. */
async function findOwn($: EngineInterface, call: Call, bar: Unbarred, item: string): Promise<Phase<Found>> {
  const { folder, branch } = bar
  const { workspace } = call.place
  const [record, plan, log] = await Promise.all([
    readJson($, workFile(folder), asWork),
    readJson($, planFile(folder), asPlan),
    readLines($, logFolder(folder), asLogLine),
  ])
  // A damaged line passes, as for `undo`.
  const shut = [record, plan].find((one) => one.kind === 'unreadable')?.file
  const lost = shut ?? log.unreadable.find(({ cause }) => cause !== 'broken')
  if (lost !== undefined) return stops(landTexts.unread(nameFile(lost)))
  const beganAt = record.kind === 'found' ? findOpenSession(record.value)?.beganAt : undefined
  // The bars found the session with its branch, and `open` writes this first.
  if (beganAt === undefined) throw new Error('the session holds no commit it began at')
  if (plan.kind !== 'found' || plan.value.items?.some(({ id }) => id === item) !== true) {
    return stops(landDirectTexts.noItem(item))
  }

  const word = call.input.commit as string
  const commit = await commitAt($, workspace, `${word}^{commit}`)
  if (commit === null) return stops(landDirectTexts.noCommit(word))
  const [landings, undos] = [landingsIn(log.items), undosIn(log.items)]
  const known = landings.find((one) => one.commit === commit)
  if (known !== undefined) {
    if (known.agent !== null) return stops(landDirectTexts.isLanding(commit, known.agent))
    if (known.item !== item) return stops(landDirectTexts.ofItem(commit, known.item))
    if (!isStanding(undos, commit)) return stops(landDirectTexts.isUndone(commit))
  }

  const { made, undoing, unrecorded } = await readMade($, call, { beganAt, branch, landings, undos })
  if (known === undefined && undoing.has(commit)) return stops(landDirectTexts.isUndo(commit))
  const own = made.find(({ id }) => id === commit)
  if (own === undefined) return stops(await sayWhat($, workspace, { commit, branch, beganAt }))
  return { kind: 'goes', said: [], own, isKnown: known !== undefined, landings, undos, unrecorded: unrecorded.filter(({ id }) => id !== commit) }
}

/**
 * The commits made on the session's branch itself since the session began, the newest first. `undoing` holds each commit
 * there that takes back one of the log's, also one made without `undo`, and `unrecorded` each that no line of the log
 * holds, but those and one that saved the project's settings alone.
 */
export async function readMade(
  $: EngineInterface,
  scope: Scope,
  {
    beganAt,
    branch,
    landings,
    undos,
  }: {
    readonly beganAt: string
    readonly branch: string
    readonly landings: readonly Landed[]
    readonly undos: readonly TakenBack[]
  },
): Promise<{
  readonly made: readonly Made[]
  readonly undoing: ReadonlySet<string>
  readonly unrecorded: readonly Made[]
}> {
  const { workspace } = scope.place
  const tip = `refs/heads/${branch}`
  const made = await listMade($, workspace, `${beganAt}..${tip}`)
  const held = [...landings.map(({ commit }) => commit), ...undos.map(({ revert }) => revert)]
  const undoing = undosOf(await undosBehind($, workspace, beganAt, tip), held)
  const settings = settingsPath(scope, 'project').slice(workspace.length + 1)
  const unrecorded: Made[] = []
  for (const one of made.filter(({ id }) => !held.includes(id) && !undoing.has(id))) {
    const paths = await changedPaths($, workspace, `${one.id}^`, one.id)
    if (paths.some((path) => path !== settings)) unrecorded.push(one)
  }
  return { made, undoing, unrecorded }
}

/** The commits of this range that were made on the branch itself, the newest first: no merge, and none a merge brought. */
async function listMade($: EngineInterface, folder: string, range: string): Promise<readonly Made[]> {
  const form = '--format=%H %cI %s'
  const listed = await ask($, folder, ['log', '-z', '--first-parent', '--no-merges', form, range], 'throws')
  return listed
    .split('\0')
    .filter((entry) => entry !== '')
    .map((entry) => {
      const [id = '', at = '', ...subject] = entry.split(' ')
      return { id, at, subject: subject.join(' ') }
    })
}

/** Why a commit is none that may be recorded. */
async function sayWhat(
  $: EngineInterface,
  folder: string,
  { commit, branch, beganAt }: Readonly<Record<'commit' | 'branch' | 'beganAt', string>>,
): Promise<string> {
  if (!(await isIn($, folder, commit, `refs/heads/${branch}`))) return landDirectTexts.notOnBranch(commit, branch)
  if (await isIn($, folder, commit, beganAt)) return landDirectTexts.isBefore(commit)
  const parents = (await ask($, folder, ['log', '-1', '--format=%P', commit])).trim()
  return parents.includes(' ') ? landDirectTexts.isMerge(commit) : landDirectTexts.cameByMerge(commit)
}
