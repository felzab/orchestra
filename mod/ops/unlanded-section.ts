// The section of `status` on what agents left in their copies of the project.
import type { EngineInterface } from 'claude-code'
import { findOpenSession, minutesBetween } from '../core/holder.ts'
import { isWriter } from '../core/jobs.ts'
import { agentsFolder, ledgerFolder, planFile, workFolder } from '../core/paths.ts'
import { isUnwanted } from '../core/ready.ts'
import { asHelper, asLedgerLine, asPlan, type Helper, openEntries, type Plan, type PlannedItem, type Work } from '../core/records.ts'
import { isChecker } from '../core/simple.ts'
import type { Gathered, Scope, Section } from '../core/types.ts'
import { readOrders } from '../io/agents.ts'
import { type Settings, settingsPath } from '../io/config.ts'
import { readEntries, readJson, readLines } from '../io/store.ts'
import { type Unlanded, unlandedWork } from '../io/unlanded.ts'
import { unlandedTexts } from '../text/unlanded-section.ts'
import { readNames } from './agents-section.ts'

/**
 * Each agent's tree or branch that holds something of its own, with its age, in every work of this folder, but for one
 * still at work, which the section on the agents names. While the person's settings keep the sweep from deleting anything, a
 * sentence says so.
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
        const found = await findLeft($, call, work)
        if (found === null) return []
        const { left, folder } = found
        const nameOf = call.caller === 'person' ? await readNames($, folder) : null
        const lines = left.map(({ at, ...one }) => {
          const age = at === null ? null : minutesBetween(Date.parse(at), now)
          return nameOf === null
            ? unlandedTexts.line({ ...one, age })
            : unlandedTexts.plainLine({ ...one, agent: nameOf(one.agent), age })
        })
        return lines.length === 0 ? [] : [unlandedTexts.heading(name), ...lines]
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

/** What the agents of a work left and nobody brought in or gave up, or `null` for nothing. */
async function findLeft($: EngineInterface, scope: Scope, work: Work) {
  const ended = (await unlandedWork($, scope, work.name)).filter(({ isRunning }) => !isRunning)
  if (ended.length === 0) return null
  const folder = workFolder(scope.place.roots, work.name)
  const { items: records } = await readEntries($, agentsFolder(folder), asHelper)
  // What whoever checks a work without a plan leaves in its copy are trials of its own, which `end` clears by itself.
  const checkers = findOpenSession(work) === null ? [] : records.filter(({ value }) => isChecker(value)).map(({ value }) => value.name)
  const recordOf = ({ agent }: Unlanded): Helper | undefined => records.find(({ value }) => value.name === agent)?.value
  return { left: ended.filter(({ agent }) => !checkers.includes(agent)), folder, recordOf }
}

/** An agent whose work was not brought to its end, with its part of the plan, or `null` where the plan names none. */
export interface Unfinished {
  readonly record: Helper
  readonly item: PlannedItem | null
  /** Whether it is the repair of something that a check found on this part and that is still open. */
  readonly isRepair: boolean
}

/**
 * Those of these agents of whose work the person can say what becomes of it. Whoever only reads leaves nothing to go on with
 * or to throw away, and of a part that is over nobody asks that, but for a repair that it still needs.
 */
export async function findToDecide($: EngineInterface, folder: string, plan: Plan | null, records: readonly Helper[]): Promise<readonly Unfinished[]> {
  const writers = records.filter((one) => isWriter(one.job ?? 'build') && one.keptAt === undefined)
  if (writers.length === 0) return []
  const { items: lines } = await readLines($, ledgerFolder(folder), asLedgerLine)
  const found = openEntries(lines).filter(({ kind }) => kind === 'finding')
  return writers
    .map((record) => ({
      record,
      item: plan?.items?.find(({ id }) => id === record.item) ?? null,
      isRepair: record.job === 'fix' && found.some(({ item }) => item === record.item),
    }))
    .filter(({ item, isRepair }) => item === null || plan === null || isRepair || (item.landed === undefined && item.dropped === undefined && !isUnwanted(item, plan)))
}

/** Each piece of it that waits for the person's word, but for what another agent takes up. */
export async function findUndecided($: EngineInterface, scope: Scope, work: Work): Promise<readonly Unfinished[]> {
  const found = await findLeft($, scope, work)
  if (found === null) return []
  const [plan, orders] = await Promise.all([readJson($, planFile(found.folder), asPlan), readOrders($, found.folder)])
  const records = found.left
    .filter((one) => !orders.items.some(({ succeeds }) => succeeds === one.agent))
    .flatMap((one) => found.recordOf(one) ?? [])
  return findToDecide($, found.folder, plan.kind === 'found' ? plan.value : null, records)
}
