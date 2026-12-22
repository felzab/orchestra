// What `begin` says of the project's folder.
import type { EngineInterface } from 'claude-code'
import { largeFrom, tooLargeFrom } from '../core/folder.ts'
import type { Section } from '../core/types.ts'
import { lookAtFolder } from '../io/folder-look.ts'
import { findGitAbove } from '../io/history.ts'
import { isHomeBranch } from '../io/home-branch.ts'
import { sayInstall } from '../io/own-changes.ts'
import { saysOutside } from '../io/workspace.ts'
import { folderTexts } from '../text/folder.ts'
import { workTexts } from '../text/work.ts'
import { tellFault } from './sections.ts'

export function folderSection($: EngineInterface): Section {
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

      const lines = [folderTexts.found, folderTexts.git(git)]
      if (isTooLarge) lines.push(folderTexts.tooLarge(folderTexts.size(size, isCut)))
      else if (git === 'no' && !isBarred) {
        lines.push(needsCommit ? folderTexts.firstCommit : hasRepository ? folderTexts.begun : folderTexts.setUp(figure))
        if (!needsCommit && size !== null && size >= largeFrom) lines.push(folderTexts.large(size, isCut))
      }
      // The copy of a synced folder takes the projects further down along, which the figure leaves out.
      const whole = notes.some(({ kind }) => kind === 'innerRepository') ? null : figure
      const said = isTooLarge ? notes.filter(({ kind }) => kind !== 'synced') : notes
      lines.push(...said.map((note) => folderTexts.note(note, whole, isRefused)))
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
      return [...lines, ...told]
    },
  }
}
