// The section of `status` on what agents left in their copies of the project.
import type { EngineInterface } from 'claude-code'
import { findOpenSession, minutesBetween } from '../core/holder.ts'
import { type Work } from '../core/records.ts'
import type { Gathered, Scope, Section } from '../core/types.ts'
import { type Settings, settingsPath } from '../io/config.ts'
import { type LeftWork, leftWork } from '../io/left-work.ts'
import { leftTexts } from '../text/left-section.ts'

/**
 * Each agent's tree or branch that holds something of its own, with its age, in every work of this folder, but for one
 * still at work, which the section on the agents names. While the person's settings keep the sweep from deleting anything, a
 * sentence says so.
 */
export function leftSection(
  $: EngineInterface,
  works: Promise<Gathered<Work>>,
  settings: Promise<Settings>,
): Section {
  return {
    name: 'left by agents',
    lines: async (call) => {
      const [{ items }, now, inForce] = await Promise.all([works, $.clock.now(), settings])
      const describe = async (work: Work): Promise<readonly string[]> => {
        const { name } = work
        const lines = (await findLeft($, call, work)).map(({ at, ...one }) => {
          const left = { ...one, age: at === null ? null : minutesBetween(Date.parse(at), now) }
          return call.caller === 'person' ? leftTexts.plainLine(left) : leftTexts.line(left)
        })
        return lines.length === 0 ? [] : [leftTexts.heading(name), ...lines]
      }
      const { workspace } = call.place
      const lines = (await Promise.all(items.filter((work) => work.workspace === workspace).map(describe))).flat()
      // A ruling that cannot be read keeps back the files of its own work alone.
      const isHeld = inForce.refused.some(
        ({ path, key }) => path === settingsPath(call, 'person') && (key === null || key === 'keepWorkingFilesDays'),
      )
      return isHeld ? [...lines, leftTexts.held] : lines
    },
  }
}

/**
 * What the agents of a work left and nobody brought in or gave up. Beside an open session that is what whoever checks tried
 * in its copy, which `end` clears by itself.
 */
async function findLeft($: EngineInterface, scope: Scope, work: Work): Promise<readonly LeftWork[]> {
  return findOpenSession(work) === null ? (await leftWork($, scope, work.name)).filter(({ isRunning }) => !isRunning) : []
}
