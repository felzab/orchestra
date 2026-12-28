// The section of `status` on the branches of ended sessions.
import type { EngineInterface } from 'claude-code'
import type { Work } from '../core/records.ts'
import type { Gathered, Section } from '../core/types.ts'
import { git } from '../io/git.ts'
import { checkedOut, hasChanges } from '../io/merged-branch.ts'
import { branchSectionTexts } from '../text/branch-section.ts'

/**
 * Each branch of an ended session that stays. It asks git on this computer alone, since a question to the host would make
 * each `status` wait.
 */
export function branchSection($: EngineInterface, works: Promise<Gathered<Work>>): Section {
  return {
    name: 'branch',
    lines: async ({ place: { workspace } }) => {
      const ended = (await works).items
        .filter((work) => work.workspace === workspace)
        .flatMap(({ sessions }) => sessions)
        .flatMap(({ name, branch, end, isBranchOurs }) =>
          end !== null && isBranchOurs === true && branch !== null ? [{ name, branch }] : [],
        )
      if (ended.length === 0) return []
      const places = ended.map(({ branch }) => `refs/heads/${branch}`)
      const listed = await git($, workspace, ['for-each-ref', '--format=%(refname)', ...places])
      const standing = listed.kind === 'done' ? listed.printed.split('\n') : []
      const left = ended.filter(({ branch }) => standing.includes(`refs/heads/${branch}`))
      if (left.length === 0) return []
      const here = await checkedOut($, workspace)
      const isChanged = left.some(({ branch }) => branch === here) && (await hasChanges($, workspace))
      return [
        branchSectionTexts.heading,
        ...left.map(({ name, branch }) => branchSectionTexts.branch(branch, name, isChanged && branch === here)),
      ]
    },
  }
}
