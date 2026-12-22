// What `begin` says of the project's folder.
import type { EngineInterface } from 'claude-code'
import { largeFrom, tooLargeFrom } from '../core/folder.ts'
import type { Scope, Section } from '../core/types.ts'
import { lookAtFolder } from '../io/folder-look.ts'
import { findGitAbove } from '../io/history.ts'
import { isHomeBranch } from '../io/home-branch.ts'
import { sayInstall } from '../io/own-changes.ts'
import { saysOutside } from '../io/workspace.ts'
import { folderTexts } from '../text/folder.ts'
import { workTexts } from '../text/work.ts'
import { tellFault } from './sections.ts'

type Look = Awaited<ReturnType<typeof lookAtFolder>>

export function folderSection($: EngineInterface): Section {
  return {
    name: 'folder',
    lines: async (call) => {
      const faults: unknown[] = []
      const look = await lookAtFolder($, call, (error) => faults.push(error))
      const { git, notes, size, cutAt, refusal } = look
      const figure = size === null ? null : folderTexts.size(size, cutAt !== null)
      const lines = [folderTexts.found, folderTexts.git(git), ...(await saySetUp($, call, look, figure))]
      // The copy of a synced folder takes the projects further down along, which the figure leaves out.
      const whole = notes.some(({ kind }) => kind === 'innerRepository') ? null : figure
      lines.push(...notes.map((note) => folderTexts.note(note, whole)))
      if (cutAt !== null) lines.push(folderTexts.cut(cutAt))
      if (git === 'missing') lines.push(await sayInstall($))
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

/** How a folder without git gets it, as `open` decides it too. Nothing where nothing is built in this folder anyway. */
async function saySetUp(
  $: EngineInterface,
  scope: Scope,
  { git, hasRepository, notes, size, cutAt }: Look,
  figure: string | null,
): Promise<readonly string[]> {
  const isBarred = notes.some((note) => note.kind === 'refusedPlace' || (note.kind === 'synced' && note.isCertain))
  if (git !== 'no' || isBarred) return []
  if (hasRepository && !(await isHomeBranch($, scope))) return [folderTexts.firstCommit]
  const setUp = hasRepository ? folderTexts.begun : folderTexts.setUp(figure)
  if (size === null || figure === null || size < largeFrom) return [setUp]
  return size < tooLargeFrom ? [setUp, folderTexts.large(size, cutAt !== null)] : [folderTexts.tooLarge(figure)]
}
