// What `begin` says of the project's folder.
import type { EngineInterface } from 'claude-code'
import { largeFrom, tooLargeFrom } from '../core/folder.ts'
import { findOpenSession } from '../core/holder.ts'
import type { Work } from '../core/records.ts'
import type { Section } from '../core/types.ts'
import { lookAtFolder } from '../io/folder-look.ts'
import { findGitAbove } from '../io/history.ts'
import { isHomeBranch } from '../io/home-branch.ts'
import { sayInstall } from '../io/own-changes.ts'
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
      // Where nothing can be built here anyway, nobody is asked about a copy.
      for (const note of isTooLarge || isRefused ? notes.filter(({ kind }) => kind !== 'synced') : notes) {
        if (note.kind !== 'uncommitted') {
          lines.push(folderTexts.note(note, whole))
          continue
        }
        const found = works.map((work) => findHalfMade(work, note.paths))
        const paths = note.paths.filter((path) => !found.some(({ half }) => half.includes(path)))
        if (paths.length > 0) lines.push(folderTexts.note({ ...note, paths }, whole))
        const mixed = paths.filter((path) => found.some(({ before }) => before.includes(path)))
        if (mixed.length > 0) lines.push(folderTexts.mixed(mixed))
        for (const { work, branch, half } of found) {
          if (half.length === 0) continue
          lines.push(goesOn ? folderTexts.halfMade(half, `${$.plugin.root}/guide/own-change.md`) : folderTexts.halfMadeOf(work, branch, half))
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
 * Which of these uncommitted files changed after the open session of this work began, in `half`. Those in `before` the person
 * had changed by then, and Claude can have changed them since. `work` is the work's name, and `branch` the session's.
 */
function findHalfMade(
  work: Work,
  paths: readonly string[],
): { readonly work: string; readonly branch: string | null; readonly half: readonly string[]; readonly before: readonly string[] } {
  const session = findOpenSession(work)
  const carried = session?.carried
  if (carried === undefined) return { work: work.name, branch: null, half: [], before: [] }
  // Git names a new folder in place of the files in it.
  const isBefore = (path: string): boolean => carried.some((file) => file === path || (path.endsWith('/') && file.startsWith(path)))
  return { work: work.name, branch: session?.branch ?? null, half: paths.filter((path) => !isBefore(path)), before: paths.filter(isBefore) }
}
