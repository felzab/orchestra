// What `begin` says of the project's folder.
import type { EngineInterface } from 'claude-code'
import type { Section } from '../core/types.ts'
import { lookAtFolder } from '../io/folder-look.ts'
import { historyOf } from '../io/history.ts'
import { findWorkspace } from '../io/workspace.ts'
import { folderTexts } from '../text/folder.ts'
import { workTexts } from '../text/work.ts'
import { tellFault } from './sections.ts'

export function folderSection($: EngineInterface): Section {
  return {
    name: 'folder',
    lines: async (scope) => {
      const faults: unknown[] = []
      const { git, notes, cutAt } = await lookAtFolder($, scope, (error) => faults.push(error))
      const lines = [folderTexts.found, folderTexts.git(git), ...notes.map(folderTexts.note)]
      if (cutAt !== null) lines.push(folderTexts.cut(cutAt))
      if (git === 'missing') lines.push(await sayInstall($))
      if (git === 'unreadable') lines.push(...(await sayRefusal($, scope.place.workspace)))
      for (const error of faults) {
        if (scope.signal.aborted) throw error
        lines.push(await tellFault($, scope, error, { caller: 'coordinator', agentId: null, input: {} }, 'begin'))
      }
      return lines
    },
  }
}

async function sayInstall($: EngineInterface): Promise<string> {
  const { platform } = await $.session.info()
  return folderTexts.install[platform === 'windows' || platform === 'macos' ? platform : 'linux']
}

/** Git's words, but where the part `git` of `begin` has them already. */
async function sayRefusal($: EngineInterface, folder: string): Promise<readonly string[]> {
  const [history, { gitRefusal }] = await Promise.all([historyOf($, folder), findWorkspace($, folder)])
  return history.git === 'unreadable' && gitRefusal === null ? [workTexts.gitRefusal(history.refusal)] : []
}
