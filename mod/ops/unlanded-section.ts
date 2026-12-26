// The section of `status` on work that is neither landed nor discarded.
import type { EngineInterface } from 'claude-code'
import { findOpenSession, minutesBetween } from '../core/holder.ts'
import { agentsFolder, workFolder } from '../core/paths.ts'
import { asHelper, type Helper, type Work } from '../core/records.ts'
import { isChecker } from '../core/simple.ts'
import type { Gathered, Section } from '../core/types.ts'
import { ownTypeOf } from '../io/agents.ts'
import { type Settings, settingsPath } from '../io/config.ts'
import { readEntries } from '../io/store.ts'
import { type Unlanded, unlandedWork } from '../io/unlanded.ts'
import { unlandedTexts } from '../text/unlanded-section.ts'
import { hasReportOfRound, readNames } from './agents-section.ts'

/**
 * Each agent's tree or branch that holds something of its own, with its age, in every work of this folder, but for one
 * still at work, which the section on the agents names. What Claude merges by itself stands apart from what waits for the
 * person's word. While the person's settings keep the sweep from deleting anything, a sentence says so.
 */
export function unlandedSection(
  $: EngineInterface,
  works: Promise<Gathered<Work>>,
  settings: Promise<Settings>,
): Section {
  return {
    name: 'unlanded',
    lines: async (call) => {
      const [{ items }, now, inForce] = await Promise.all([works, $.clock.now(), settings])
      const describe = async (work: Work): Promise<readonly string[]> => {
        const { name } = work
        const ended = (await unlandedWork($, call, name)).filter(({ isRunning }) => !isRunning)
        if (ended.length === 0) return []
        const folder = workFolder(call.place.roots, name)
        const { items: records } = await readEntries($, agentsFolder(folder), asHelper)
        // What whoever checks a work without a plan leaves in its copy are trials of its own, which `end` clears by itself.
        const checkers = findOpenSession(work) === null ? [] : records.filter(({ value }) => isChecker(value)).map(({ value }) => value.name)
        const left = ended.filter(({ agent }) => !checkers.includes(agent))
        const nameOf = call.caller === 'person' ? await readNames($, folder) : null
        const list = (heading: string, wanted: readonly Unlanded[]): readonly string[] => {
          const lines = wanted.map(({ at, ...one }) => {
            const age = at === null ? null : minutesBetween(Date.parse(at), now)
            return nameOf === null
              ? unlandedTexts.line({ ...one, age })
              : unlandedTexts.plainLine({ ...one, agent: nameOf(one.agent), age })
          })
          return lines.length === 0 ? [] : [heading, ...lines]
        }
        const isTaken = ({ agent }: Unlanded): boolean => records.some(({ value }) => value.name === agent && isGoneOnWith(folder, work, value))
        return [
          ...list(unlandedTexts.heading(name), left.filter((one) => !isTaken(one))),
          ...list(unlandedTexts.goneOnWith(name), left.filter(isTaken)),
        ]
      }
      const { workspace } = call.place
      const lines = (await Promise.all(items.filter((work) => work.workspace === workspace).map(describe))).flat()
      // A ruling that cannot be read keeps back the files of its own work alone.
      const isHeld = inForce.refused.some(
        ({ path, key }) => path === settingsPath(call, 'person') && (key === null || key === 'keepWorkingFilesDays'),
      )
      return isHeld ? [...lines, unlandedTexts.held] : lines
    },
  }
}

/**
 * Whether Claude has this work read and merges it, so that nobody has to decide on it: that of a writer of the open
 * session who has reported and whose tree the person did not say to keep.
 */
const isGoneOnWith = (folder: string, work: Work, agent: Helper): boolean =>
  agent.session === findOpenSession(work)?.name &&
  (agent.type === undefined || ownTypeOf(agent.type) === 'writer') &&
  agent.keptAt === undefined &&
  hasReportOfRound(folder, agent)
