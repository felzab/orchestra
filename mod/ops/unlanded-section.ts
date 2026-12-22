// The section of `status` on work that is neither landed nor discarded.
import type { EngineInterface } from 'claude-code'
import { minutesBetween } from '../core/holder.ts'
import type { Work } from '../core/records.ts'
import type { Gathered, Section } from '../core/types.ts'
import { type Settings, settingsPath } from '../io/config.ts'
import { unlandedWork } from '../io/unlanded.ts'
import { unlandedTexts } from '../text/unlanded-section.ts'

/**
 * Each agent's tree or branch that holds something of its own, with its age, in every work of this folder, but for one
 * still at work, which the section on the agents names. While the person's settings keep the sweep from deleting anything,
 * a sentence says so.
 */
export function unlandedSection(
  $: EngineInterface,
  works: Promise<Gathered<Work>>,
  settings: Promise<Settings>,
): Section {
  return {
    name: 'unlanded',
    lines: async (scope) => {
      const [{ items }, now, inForce] = await Promise.all([works, $.clock.now(), settings])
      const describe = async ({ name }: Work): Promise<readonly string[]> => {
        const left = (await unlandedWork($, scope, name)).filter(({ isRunning }) => !isRunning)
        if (left.length === 0) return []
        const lines = left.map(({ at, ...one }) =>
          unlandedTexts.line({ ...one, age: at === null ? null : minutesBetween(Date.parse(at), now) }),
        )
        return [unlandedTexts.heading(name), ...lines]
      }
      const { workspace } = scope.place
      const lines = (await Promise.all(items.filter((work) => work.workspace === workspace).map(describe))).flat()
      // A ruling that cannot be read keeps back the files of its own work alone.
      const isHeld = inForce.refused.some(
        ({ path, key }) => path === settingsPath(scope, 'person') && (key === null || key === 'keepWorkingFilesDays'),
      )
      return isHeld ? [...lines, unlandedTexts.held] : lines
    },
  }
}
