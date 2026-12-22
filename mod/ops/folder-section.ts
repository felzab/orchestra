// What `begin` says of the project's folder.
import type { EngineInterface } from 'claude-code'
import type { Section } from '../core/types.ts'
import { lookAtFolder } from '../io/folder-look.ts'
import { findGitAbove } from '../io/history.ts'
import { saysOutside } from '../io/workspace.ts'
import { folderTexts } from '../text/folder.ts'
import { workTexts } from '../text/work.ts'
import { tellFault } from './sections.ts'

export function folderSection($: EngineInterface): Section {
  return {
    name: 'folder',
    lines: async (call) => {
      const faults: unknown[] = []
      const { git, notes, cutAt, refusal } = await lookAtFolder($, call, (error) => faults.push(error))
      const lines = [folderTexts.found, folderTexts.git(git), ...notes.map(folderTexts.note)]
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

async function sayInstall($: EngineInterface): Promise<string> {
  const { platform } = await $.session.info()
  return folderTexts.install[platform === 'windows' || platform === 'macos' ? platform : 'linux']
}
