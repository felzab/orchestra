// What a start finds left behind: the project's waiting list, and the copies of agents that hold something.
import type { EngineInterface } from 'claude-code'
import { findOpenSession, minutesBetween } from '../core/holder.ts'
import { workFolder } from '../core/paths.ts'
import { asHelper } from '../core/records.ts'
import type { Scope, Section } from '../core/types.ts'
import { recordFile } from '../io/agents.ts'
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
    { name: 'copies', lines: (scope) => listCopies($, scope, view) },
  ]
}

/**
 * Each agent's copy or branch of an ended work that nobody brought in, gave up or said to keep, the oldest first. Beside an
 * open session none is named.
 */
async function listCopies($: EngineInterface, scope: Scope, view: View): Promise<readonly string[]> {
  if (view.goesOn && view.states.some(({ work }) => findOpenSession(work) !== null)) return []
  const works = [...(view.goesOn ? view.states.map(({ work }) => work) : []), ...view.ended]
  const found = await Promise.all(works.map(({ name }) => findCopies($, scope, name)))
  const timeOf = ({ at }: Unlanded): number => (at === null ? Number.MAX_SAFE_INTEGER : Date.parse(at))
  const copies = found.flat().sort((one, other) => timeOf(one.left) - timeOf(other.left))
  if (copies.length === 0) return []
  const now = await $.clock.now()
  const ageOf = (left: Unlanded): number | null => (left.at === null ? null : minutesBetween(timeOf(left), now))
  return [startLeftTexts.copies, ...copies.map(({ work, left }) => startLeftTexts.copy(work, { ...left, age: ageOf(left) }))]
}

async function findCopies($: EngineInterface, scope: Scope, work: string) {
  const folder = workFolder(scope.place.roots, work)
  const ended = (await unlandedWork($, scope, work)).filter(({ isRunning }) => !isRunning)
  const copies = await Promise.all(
    ended.map(async (left) => {
      const record = await readJson($, recordFile(folder, left.agent), asHelper)
      return record.kind === 'found' && record.value.keptAt !== undefined ? [] : [{ work, left }]
    }),
  )
  return copies.flat()
}
