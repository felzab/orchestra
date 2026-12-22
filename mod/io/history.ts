// Whether a folder has git. Every part of orchestra that asks it asks here, so that the order, the dispatch and the look
// at the folder never answer it differently.
import type { EngineInterface } from 'claude-code'
import type { History } from '../core/folder.ts'

/**
 * As Claude Code's own look at the folder says, the one by which it makes an agent's tree. That is no promise that Claude
 * Code can make the tree: after git is set up within a session it still refuses, while `vcs.detect` answers git
 * (docs/platform.md, "What makes Claude Code see new git"). In a folder that a repository further up ignores it answers
 * that repository and says nothing of the ignoring, so such a folder counts as one with git here.
 */
export async function historyOf($: EngineInterface, folder: string): Promise<History> {
  const copy = await $.vcs.detect({ path: folder })
  if (copy?.vcs !== 'git') return { git: 'no', outer: null, hasRepository: false }
  const { root, mainRoot, branch, revision } = copy
  return { git: 'yes', mainCheckout: mainRoot === root ? null : mainRoot, branch, commit: revision }
}
