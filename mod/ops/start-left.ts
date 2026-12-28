// What a start finds left behind: the project's waiting list, and the copies of agents that hold something.
import type { EngineInterface } from 'claude-code'
import { agentsFolder, workFolder } from '../core/paths.ts'
import { asHelper } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Scope, Section } from '../core/types.ts'
import { recordFile } from '../io/agents.ts'
import { changeJson, readEntries } from '../io/store.ts'
import { findStanding, treeIn } from '../io/tree-record.ts'
import { namedAtMost } from '../text/end-waiting.ts'
import { startLeftTexts } from '../text/start-left.ts'
import type { View } from './start-parts.ts'
import { listLeft } from './status.ts'

export function leftParts($: EngineInterface, view: View): readonly Section[] {
  return [
    {
      name: 'waiting list',
      lines: async (scope) => {
        const { waits, letStand } = await listLeft($, scope)
        const named = letStand.length > namedAtMost ? [startLeftTexts.manyLetStand(letStand.length)] : [startLeftTexts.letStand, ...letStand]
        const parts = [waits.length === 0 ? [] : [startLeftTexts.waits, ...waits], letStand.length === 0 ? [] : named]
        return parts.filter((part) => part.length > 0).flatMap((part, index) => (index === 0 ? part : ['', ...part]))
      },
    },
    { name: 'copies', lines: (scope) => listCopies($, scope, view) },
  ]
}

/**
 * Each agent's copy or branch that still stands of a work that has ended, once: the agent's record notes it as told. Such
 * are those of the agents that built, whom an earlier version sent out and whose work orchestra never deletes, and a copy
 * whose removal broke off. Beside a work that is gone on with none is named.
 */
async function listCopies($: EngineInterface, scope: Scope, view: View): Promise<readonly string[]> {
  if (view.goesOn) return []
  const { workspace, roots } = scope.place
  const works = await Promise.all(
    view.ended.map(async ({ name }) => {
      const folder = workFolder(roots, name)
      const agents = (await readEntries($, agentsFolder(folder), asHelper)).items.filter(({ value }) => value.keptAt === undefined)
      return agents.flatMap(({ value }) => {
        const tree = treeIn(value)
        return tree === null ? [] : [{ work: name, agent: value.name, record: recordFile(folder, value.name), tree }]
      })
    }),
  )
  const standing = await findStanding($, workspace, works.flat())
  const keptAt = timeAt(await $.clock.now())
  // One that cannot be noted is named once more at the next start.
  for (const { record } of standing) await changeJson($, scope, record, asHelper, (old) => (old === null ? null : { keptAt }))
  if (standing.length === 0) return []
  return [
    startLeftTexts.copies,
    ...standing.map(({ work, agent, tree, hasFolder, branches }) => startLeftTexts.copy(work, agent, hasFolder ? tree.path : null, branches)),
  ]
}
