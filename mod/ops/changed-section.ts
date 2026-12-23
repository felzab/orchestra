// The section of `status` on what changed outside the places of the agents.
import type { EngineInterface } from 'claude-code'
import { logFolder, workFolder } from '../core/paths.ts'
import { asLogLine, isOfKind, type Work } from '../core/records.ts'
import type { Gathered, Section } from '../core/types.ts'
import { readHeld } from '../io/holder.ts'
import { readLines } from '../io/store.ts'
import { outsideChangesTexts } from '../text/outside-changes.ts'
import { readNames } from './agents-section.ts'

/**
 * Each change that was named at the end of an agent, in the last session of the work this folder holds: what an earlier
 * session named was dealt with there. A line of the log that cannot be read is the health block's to name.
 */
export function changedSection($: EngineInterface, works: Promise<Gathered<Work>>): Section {
  return {
    name: 'changed',
    lines: async (call) => {
      const [held, { items: all }] = await Promise.all([readHeld($, call), works])
      const work = held.kind === 'found' ? all.find(({ name }) => name === held.value.work) : undefined
      const session = work?.sessions.at(-1)
      if (work === undefined || session === undefined) return []
      const folder = workFolder(call.place.roots, work.name)
      const { items } = await readLines($, logFolder(folder), asLogLine)
      const changes = items.flatMap((line) =>
        isOfKind(line, 'changedOutside') && line.session === session.name ? [line] : [],
      )
      if (changes.length === 0) return []
      const nameOf = call.caller === 'person' ? await readNames($, folder) : null
      const lines = changes.map(({ agents, paths }) =>
        nameOf === null
          ? outsideChangesTexts.line(agents, paths)
          : outsideChangesTexts.plainLine(agents.map(nameOf), paths),
      )
      return [outsideChangesTexts.heading, ...lines]
    },
  }
}
