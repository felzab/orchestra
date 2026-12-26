// Orders a new agent for the reading of a fix in place of one whose conversation would cost more to wake than a fresh reading.
import type { EngineInterface } from 'claude-code'
import { getsTree, type Job, typeOf } from '../core/jobs.ts'
import { type Earlier, readFacts } from '../core/order.ts'
import { reportFile } from '../core/paths.ts'
import { asReport, type PlannedItem, type SessionStage } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Call, Outcome, ReadingFacts } from '../core/types.ts'
import type { Filed } from '../io/agents.ts'
import { readSettings } from '../io/config.ts'
import { historyOf } from '../io/history.ts'
import type { Live } from '../io/holder.ts'
import { recordFirst } from '../io/messages.ts'
import type { Stand } from '../io/readings.ts'
import { readJson } from '../io/store.ts'
import { endUnwritten, step } from '../io/work.ts'
import { frozenTexts as texts, stageSteps } from '../text/frozen-copy.ts'
import { readerTexts } from '../text/review-orders.ts'
import { giveCall, once, writeBrief } from './brief.ts'

/** What an agent wrote stays with Claude for five minutes. Behind that waking it pays for its whole conversation again. */
const staysFor = 5 * 60_000
/** The tokens of a conversation up to which waking it costs no more than what a new agent has to read. */
const mostToWake = 100_000

/** Whether waking this agent costs more than a new one in its place. Of one that Claude Code does not list nothing is known. */
export async function isDearToWake($: EngineInterface, { helpers }: Pick<Stand, 'helpers'>, name: string): Promise<boolean> {
  const id = helpers.find((one) => one.name === name)?.agentId
  const agent = id === undefined ? undefined : (await $.agent.list()).find((one) => one.id === id)
  if (agent?.lastRequest === undefined) return false
  return agent.tokenCount > mostToWake && (await $.clock.now()) - agent.lastRequest.at > staysFor
}

/** The order of an agent that nobody has gone out with, for this very commit, or `null`. */
export function unsentAt({ helpers, orders }: Pick<Stand, 'helpers' | 'orders'>, name: string, commit: string): Filed | null {
  const order = orders.find((one) => one.name === name)
  if (order === undefined || order.succeeds === null || helpers.some((one) => one.name === name)) return null
  return readFacts(order.text, name)?.commit === commit ? order : null
}

/** The call that starts whoever such an order is for, once more. */
export async function callAgain($: EngineInterface, call: Call, { name, path, text }: Filed): Promise<string> {
  const facts = readFacts(text, name)
  if (facts === null) throw new Error(`the order of ${name} names no job`)
  const { job, item } = facts
  const [{ git }, { layers }] = await Promise.all([historyOf($, call.place.workspace), readSettings($, call)])
  return giveCall({ name, job, item: item ?? '', path, hasTree: git === 'yes' && getsTree(job), layers })
}

/** What the new agent reads, and the message that the one before would have got. */
interface Asked {
  readonly stage: SessionStage
  readonly name: string
  /** Whom `review` ordered for the stage, whose work the one before may have taken up, with its job and whether it used the work. */
  readonly finder: string
  readonly job: Job
  readonly isUse: boolean
  readonly item: PlannedItem
  /** The ids of the requirements it holds the fix against, as text. */
  readonly holds: readonly string[]
  readonly commit: string
  readonly paths: readonly string[]
  readonly message: string
}

/** Writes its order, which holds the message and what the finder went out with, and gives the call that starts it. */
export async function orderFresh(
  $: EngineInterface,
  call: Call,
  { live, stand }: { readonly live: Live; readonly stand: Stand },
  { stage, name, finder, job, isUse, item, holds, commit, paths, message }: Asked,
): Promise<Outcome> {
  const { folder, session } = live
  const { helpers, orders, plan, work } = stand
  const reports: { round: number; path: string }[] = []
  for (let round = 1; round <= (helpers.find((one) => one.name === name)?.rounds ?? 1); round += 1) {
    const path = reportFile(folder, name, round)
    if ((await readJson($, path, asReport)).kind === 'found') reports.push({ round, path })
  }
  const earlier: Earlier = { name, reports, order: null, messages: null, reported: null, open: [], tree: null, forerunners: [], isOfFix: true }
  const order = orders.find((one) => one.name === finder)?.text ?? ''
  const checklists = readFacts(order, finder)?.checklists ?? []
  const flows = order.split('\n').find((line) => line.startsWith(`- ${readerTexts.flows([])}`))
  const before = [
    ...(typeOf(job) === 'runner' ? [`- ${readerTexts.ownTree} ${texts.tryThere}`] : []),
    ...(flows === undefined ? [] : [flows]),
    ...(isUse ? [`- ${texts.useFor(`${$.plugin.root}/jobs/exercise.md`)}`] : []),
  ]
  const reader: ReadingFacts['reader'] = {
    ...{ job, perspectives: [], checklists: [], items: [], flows: [], files: [], asks: [], holds, questions: [], carries: [] },
  }
  const reading: ReadingFacts = { stage: stage.stage, number: stage.number, commit, folder, tree: null, paths, reader }
  return writeBrief(
    $,
    call,
    {
      ...{ kind: 'read', told: [], held: live.work, job, work, requirements: plan.requirements ?? [], earlier, handedOn: [] },
      facts: {
        ...{ item, job, session, folder, scope: call, reading, isPlanSession: false, input: { notes: message } },
        history: once(() => historyOf($, call.place.workspace)),
        orders: () => Promise.resolve({ items: orders, unreadable: [] }),
      },
      // Its report answers by the message, so that one stands before anybody can go out.
      beforeCall: async (heir) => {
        const at = timeAt(await $.clock.now())
        return endUnwritten(await step(stageSteps.write, () => recordFirst($, call, { folder, name: heir }, { at, text: message })))
      },
    },
    {
      parts: [{ name: 'what its finder had', applies: () => before.length > 0, text: () => Promise.resolve(`## ${readerTexts.before}\n\n${before.join('\n')}`) }],
      refusals: [],
      rules: [{ name: 'those of its finder', files: () => Promise.resolve({ items: checklists, unreadable: [] }) }],
    },
  )
}
