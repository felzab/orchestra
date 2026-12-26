// What a start finds left behind: the project's waiting list, and the work of agents that nobody landed or gave up.
import type { EngineInterface } from 'claude-code'
import { findOpenSession, minutesBetween } from '../core/holder.ts'
import { workFolder } from '../core/paths.ts'
import { asHelper } from '../core/records.ts'
import type { Scope, Section } from '../core/types.ts'
import { ownTypeOf, recordFile } from '../io/agents.ts'
import { readJson } from '../io/store.ts'
import { type Unlanded, unlandedWork } from '../io/unlanded.ts'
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
    { name: 'unlanded', lines: (scope) => askAboutTrees($, scope, view) },
  ]
}

/**
 * Each agent's tree or branch that nobody landed, gave up or said to keep, with the answers there are, the oldest first:
 * those of the work that is gone on with between two sessions, and those of each work of this folder that has ended.
 * Beside an open session none is named, since each agent of that one gets a successor, and nothing is asked there.
 */
async function askAboutTrees($: EngineInterface, scope: Scope, view: View): Promise<readonly string[]> {
  if (view.goesOn && view.states.some(({ work }) => findOpenSession(work) !== null)) return []
  const goneOnWith = view.goesOn ? view.states.map(({ work }) => work.name) : []
  const found = await Promise.all([
    ...goneOnWith.map((work) => findAsked($, scope, work, false)),
    ...view.ended.map(({ name }) => findAsked($, scope, name, true)),
  ])
  const timeOf = ({ at }: Unlanded): number => (at === null ? Number.MAX_SAFE_INTEGER : Date.parse(at))
  const asked = found.flat().sort((one, other) => timeOf(one) - timeOf(other))
  if (asked.length === 0) return []
  const now = await $.clock.now()
  return [
    startLeftTexts.ask,
    ...asked.map((one) =>
      startLeftTexts.asked({ ...one, age: one.at === null ? null : minutesBetween(timeOf(one), now) }),
    ),
    ...(view.goesOn || view.states.length === 0 ? [] : [startLeftTexts.onceTaken]),
  ]
}

async function findAsked($: EngineInterface, scope: Scope, work: string, hasEnded: boolean) {
  const folder = workFolder(scope.place.roots, work)
  const left = (await unlandedWork($, scope, work)).filter(({ isRunning }) => !isRunning)
  const asked = await Promise.all(
    left.map(async (one) => {
      const record = await readJson($, recordFile(folder, one.agent), asHelper)
      const { keptAt = null, type } = record.kind === 'found' ? record.value : {}
      // As `land` tells a writer.
      const isWriter = type === undefined || ownTypeOf(type) === 'writer'
      return { ...one, endedWork: hasEnded ? work : null, mayLand: isWriter && !hasEnded, isKept: keptAt !== null }
    }),
  )
  return asked.filter(({ isKept }) => !isKept)
}
