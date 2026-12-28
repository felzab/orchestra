// What `begin` says of the project's folder.
import type { EngineInterface } from 'claude-code'
import { largeFrom, tooLargeFrom } from '../core/folder.ts'
import { findOpenSession } from '../core/holder.ts'
import { logFolder, workFolder } from '../core/paths.ts'
import { asLogLine, isOfKind, type Work } from '../core/records.ts'
import type { Scope, Section } from '../core/types.ts'
import { lookAtFolder } from '../io/folder-look.ts'
import { findGitAbove } from '../io/history.ts'
import { isHomeBranch } from '../io/home-branch.ts'
import { sayInstall } from '../io/own-changes.ts'
import { readLines } from '../io/store.ts'
import { saysOutside } from '../io/workspace.ts'
import { folderTexts } from '../text/folder.ts'
import { workTexts } from '../text/work.ts'
import { tellFault } from './sections.ts'

/** `works` are those that wait here, or the one that is gone on with where `goesOn` says so. */
export function folderSection($: EngineInterface, works: readonly Work[] = [], goesOn = false): Section {
  return {
    name: 'folder',
    lines: async (call) => {
      const faults: unknown[] = []
      const { git, hasRepository, notes, size, cutAt, refusal } = await lookAtFolder($, call, (error) =>
        faults.push(error),
      )
      const isRefused = notes.some(({ kind }) => kind === 'refusedPlace')
      const isBarred = isRefused || notes.some((note) => note.kind === 'synced' && note.isCertain)
      // As `open` decides it too.
      const needsCommit = hasRepository && !(await isHomeBranch($, call))
      // A copy would be as large, so the question on a synced folder is left out beside it.
      const isTooLarge = !needsCommit && size !== null && size >= tooLargeFrom
      const isCut = cutAt !== null
      const figure = size === null ? null : folderTexts.size(size, isCut)

      const lines = [folderTexts.git(git)]
      if (isTooLarge) lines.push(folderTexts.tooLarge(folderTexts.size(size, isCut)))
      else if (git === 'no' && !isBarred) {
        lines.push(needsCommit ? folderTexts.firstCommit : hasRepository ? folderTexts.begun : folderTexts.setUp)
        if (!needsCommit && size !== null && size >= largeFrom) lines.push(folderTexts.large(size, isCut))
      }
      // The copy of a synced folder takes the projects further down along, which the figure leaves out.
      const whole = notes.some(({ kind }) => kind === 'innerRepository') ? null : figure
      for (const note of isTooLarge ? notes.filter(({ kind }) => kind !== 'synced') : notes) {
        if (note.kind !== 'uncommitted') {
          lines.push(folderTexts.note(note, whole, isRefused))
          continue
        }
        const found = await Promise.all(works.map((work) => findHalfMade($, call, work, note.paths)))
        const paths = note.paths.filter((path) => !found.some(({ half }) => half.includes(path)))
        if (paths.length > 0) lines.push(folderTexts.note({ ...note, paths }, whole, isRefused))
        for (const { work, branch, half, mixed } of found) {
          if (half.length === 0) continue
          lines.push(goesOn ? folderTexts.halfMade(half, mixed) : folderTexts.halfMadeOf(work, branch, half, mixed))
        }
      }
      if (cutAt !== null) lines.push(folderTexts.cut(cutAt))
      // Where nothing is built the next `begin`, in the folder that is meant, offers it.
      if (git === 'missing' && !isBarred) lines.push(await sayInstall($))
      if (refusal !== null) lines.push(workTexts.gitRefusal(refusal))
      const damaged = refusal !== null && saysOutside(refusal) ? await findGitAbove($, call.place.workspace) : null
      if (damaged !== null) lines.push(folderTexts.damaged(damaged))
      // Two looks that break alike, as where Windows cannot start `reg.exe`, are one fault and one sentence.
      const told = new Set<string>()
      for (const error of faults) {
        if (call.signal.aborted) throw error
        told.add(await tellFault($, call, error, call, 'begin'))
      }
      // With Git and nothing beside it there is nothing to say or to do.
      const isPlain = git === 'yes' && lines.length + told.size === 1
      return [...(isPlain ? [] : [folderTexts.found]), ...lines, ...told]
    },
  }
}

/**
 * Which of these uncommitted files the coordinator was changing itself as the open session of this work stopped: each it
 * edited after the last landing that held the file. `mixed` are those the person had changed before the session began,
 * `work` is the work's name, and `branch` the session's.
 */
async function findHalfMade(
  $: EngineInterface,
  { place }: Scope,
  work: Work,
  paths: readonly string[],
): Promise<{
  readonly work: string
  readonly branch: string | null
  readonly half: readonly string[]
  readonly mixed: readonly string[]
}> {
  const session = findOpenSession(work)
  if (session === null) return { work: work.name, branch: null, half: [], mixed: [] }
  const { items } = await readLines($, logFolder(workFolder(place.roots, work.name)), asLogLine)
  const top = `${place.workspace}/`
  const edited = new Set<string>()
  for (const line of items.filter((one) => one.session === session.name)) {
    if (isOfKind(line, 'ownEdit') && line.path.startsWith(top)) edited.add(line.path.slice(top.length))
    if (isOfKind(line, 'landed')) for (const path of line.paths) edited.delete(path)
  }
  // Git names a new folder in place of the files in it.
  const holds = (path: string, files: Iterable<string>): boolean =>
    [...files].some((file) => file === path || (path.endsWith('/') && file.startsWith(path)))
  const half = paths.filter((path) => holds(path, edited))
  return { work: work.name, branch: session.branch, half, mixed: half.filter((path) => holds(path, session.carried ?? [])) }
}
