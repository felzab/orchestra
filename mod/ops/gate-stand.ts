// Whether the project's own check has passed on a commit.
import type { EngineInterface } from 'claude-code'
import { isMatched } from '../core/globs.ts'
import { findOpenSession } from '../core/holder.ts'
import { logFolder, planFile, workFile } from '../core/paths.ts'
import { asLogLine, asPlan, asWork, isOfKind, type LogLine, type Session, type Work } from '../core/records.ts'
import { isSimple } from '../core/simple.ts'
import type { Scope } from '../core/types.ts'
import { changedPaths } from '../io/changed-count.ts'
import { mayRun } from '../io/command-approval.ts'
import { readSettings } from '../io/config.ts'
import { commitAt, isIn } from '../io/git.ts'
import { readJson, readLines } from '../io/store.ts'
import { nameFile } from '../io/work.ts'
import { landingsIn, leadOf, undosIn } from './undo-parts.ts'
import { gateTexts } from '../text/gate.ts'

export type GateStand =
  /** The work builds nothing, the project names no check, or the person said no to these, which are all that is due. */
  | { readonly kind: 'notAsked'; readonly refused?: readonly string[] }
  | { readonly kind: 'passed' }
  /** The newest run of this command did not end with 0. `null` where it was ended before it gave a code. */
  | { readonly kind: 'failed'; readonly command: string; readonly exitCode: number | null }
  /** No run says anything of the commit, or, of a list, these commands are due. */
  | { readonly kind: 'due'; readonly commands: readonly string[] }
  /** The setting or the log could not be read. */
  | { readonly kind: 'unsure'; readonly told: readonly string[] }

/** An entry of `gate` where it is a list, as its schema has it. */
export interface Check {
  readonly command: string
  readonly paths: readonly string[]
}

/**
 * How the project's check stands on a commit of the session's branch. One command has passed where its newest run on that
 * commit ended with 0. A list has passed where none of its commands is due and the newest run names none that failed, since
 * `gate` runs of a list only what is due.
 */
export async function gateStand(
  $: EngineInterface,
  scope: Scope,
  { folder, kind, commit }: { readonly folder: string; readonly kind: Work['kind']; readonly commit: string },
): Promise<GateStand> {
  if (kind !== 'build') return { kind: 'notAsked' }
  const settings = await readSettings($, scope)
  if (settings.unsure.includes('gate')) {
    return { kind: 'unsure', told: settings.refused.filter(({ key }) => key === 'gate' || key === null).map(({ text }) => text) }
  }
  const { value } = settings.inForce.gate
  if (value === null) return { kind: 'notAsked' }
  const { items, unreadable } = await readLines($, logFolder(folder), asLogLine)
  if (unreadable.length > 0) return { kind: 'unsure', told: unreadable.map(nameFile) }
  const runs = items.filter((line) => isOfKind(line, 'gateRan'))
  if (typeof value === 'string') {
    const ran = runs
      .filter((one) => one.commit === commit)
      .flatMap(({ commands }) => commands)
      .findLast(({ command }) => command === value)
    if (ran === undefined) return dueOf($, scope, [value])
    return ran.exitCode === 0 ? { kind: 'passed' } : { kind: 'failed', command: value, exitCode: ran.exitCode }
  }
  const checks = value as unknown as readonly Check[]
  const newest = runs.at(-1)
  // One the setting no longer names never runs again, so nothing could take its failure back.
  const red = newest?.commands.find((ran) => ran.exitCode !== 0 && checks.some(({ command }) => command === ran.command))
  if (red !== undefined && newest?.commit === commit) return { kind: 'failed', command: red.command, exitCode: red.exitCode }
  const commands = await findDue($, { folder, workspace: scope.place.workspace, commit }, checks)
  if (commands.length > 0) return dueOf($, scope, commands)
  return red === undefined ? { kind: 'passed' } : { kind: 'failed', command: red.command, exitCode: red.exitCode }
}

/** What is due of these commands. `gate` runs none the person said no to in this conversation, so nothing waits for one. */
async function dueOf($: EngineInterface, scope: Scope, commands: readonly string[]): Promise<GateStand> {
  const answers = await Promise.all(commands.map((command) => mayRun($, scope, command, false)))
  const left = commands.filter((_command, index) => answers[index] !== 'refused')
  return left.length === 0 ? { kind: 'notAsked', refused: commands } : { kind: 'due', commands: left }
}

/** The work's folder, the project's, and the commit of the session's branch that the check is asked about. */
interface At {
  readonly folder: string
  readonly workspace: string
  readonly commit: string
}

/**
 * Each command whose patterns match a path that landed or was taken back since the last gate in which that very command
 * passed, in whichever session of the work that was. In a work without a plan nothing lands, so what its session changed
 * since then counts there. Where a line cannot be read it may name any path, so every one runs.
 */
export async function findDue($: EngineInterface, at: At, checks: readonly Check[]): Promise<readonly string[]> {
  const { items, unreadable } = await readLines($, logFolder(at.folder), asLogLine)
  if (unreadable.length > 0) return checks.map(({ command }) => command)
  const changes = items.map((line, index) => pathsOf(line, items.slice(0, index)))
  const began = await beginningOf($, at)
  const due: string[] = []
  for (const { command, paths } of checks) {
    const passed = items.findLastIndex(
      (line) => isOfKind(line, 'gateRan') && line.commands.some((one) => one.command === command && one.exitCode === 0),
    )
    const line = items[passed]
    const last = line !== undefined && isOfKind(line, 'gateRan') ? line.commit : null
    const own = began === null ? [] : await changedSince($, at, began, last)
    if ([...changes.slice(passed + 1), own].some((changed) => changed === null || isMatched(paths, changed))) due.push(command)
  }
  return due
}

/** The commit the open or last session of a work without a plan began at, or `null` where the log holds each change by itself. */
async function beginningOf($: EngineInterface, { folder, workspace }: At): Promise<string | null> {
  const [work, plan] = await Promise.all([readJson($, workFile(folder), asWork), readJson($, planFile(folder), asPlan)])
  if (work.kind !== 'found' || plan.kind !== 'missing' || !isSimple(work.value, null)) return null
  // The closing message asks once the end of the session stands in the record.
  const began = (findOpenSession(work.value) ?? work.value.sessions.at(-1))?.beganAt ?? null
  return began === null ? null : commitAt($, workspace, began)
}

/** What the session changed since the command passed on the commit `last`, or since it began where that is none of its own. */
async function changedSince($: EngineInterface, { workspace, commit }: At, began: string, last: string | null): Promise<readonly string[]> {
  const isOwn = last !== null && (await isIn($, workspace, began, last, 'no')) && (await isIn($, workspace, last, commit, 'no'))
  return changedPaths($, workspace, isOwn ? last : began, commit)
}

/**
 * The paths that a landing or an undo changed, none for any other line, or `null` where no earlier line says what an undo
 * took back. One that took back another undo leads over that one to each landing it had taken back.
 */
function pathsOf(line: LogLine, earlier: readonly LogLine[]): readonly string[] | null {
  if (isOfKind(line, 'landed')) return line.paths
  if (!isOfKind(line, 'undone')) return []
  return leadOf(landingsIn(earlier), undosIn(earlier), line.landing)?.all.flatMap(({ paths }) => paths) ?? null
}

/** Why the project's own check keeps the session open, in a sentence each. */
export async function whysOfGate(
  $: EngineInterface,
  scope: Scope,
  { folder, work, session }: { readonly folder: string; readonly work: Work; readonly session: Session },
): Promise<readonly string[]> {
  if (work.kind !== 'build' || session.branch === null) return []
  const commit = await commitAt($, scope.place.workspace, `refs/heads/${session.branch}`)
  const stand = commit === null ? null : await gateStand($, scope, { folder, kind: work.kind, commit })
  switch (stand?.kind) {
    case 'failed':
      return [gateTexts.failed(stand.command, stand.exitCode)]
    case 'due':
      return [gateTexts.due(stand.commands)]
    case 'unsure':
      return [gateTexts.unknown(stand.told)]
    default:
      return []
  }
}
