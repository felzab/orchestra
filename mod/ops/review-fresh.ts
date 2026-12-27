// Orders a new agent for a fix, for its reading or for a further look at a work without a plan, in place of one whose
// conversation would cost more to wake than a new one.
import type { EngineInterface } from 'claude-code'
import { isNamedIn } from '../core/covered.ts'
import { getsTree, isWriter, type Job, typeOf } from '../core/jobs.ts'
import { type Earlier, readFacts } from '../core/order.ts'
import { agentsFolder, messagesFile, reportFile } from '../core/paths.ts'
import { asHelper, asReport, type Helper, type LedgerEntry, type PlannedItem, type SessionStage } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Call, JsonObject, Outcome, Passable, ReadingFacts, Scope } from '../core/types.ts'
import { type Filed, nextCheckName, runs } from '../io/agents.ts'
import { readSettings } from '../io/config.ts'
import { historyOf } from '../io/history.ts'
import { findLiveSession, type Live } from '../io/holder.ts'
import { enter, readOpen } from '../io/ledger.ts'
import { isUndelivered, messagesOf, type Party, recordFirst } from '../io/messages.ts'
import { FileShut, readStand, type Stand } from '../io/readings.ts'
import { readEntries, readJson, readText } from '../io/store.ts'
import { endUnwritten, step } from '../io/work.ts'
import { holdTexts } from '../text/dispatch.ts'
import { frozenTexts as texts, stageSteps } from '../text/frozen-copy.ts'
import { restedCheckTexts, restedWriterTexts } from '../text/rested-writer.ts'
import { readerTexts } from '../text/review-orders.ts'
import { checkOrderTexts } from '../text/simple.ts'
import { giveCall, once, writeBrief } from './brief.ts'
import { callOfCheck, isCheckOf, reportedBy, tipOfSession } from './check-order.ts'
import { passes, refuse, settleRefusal, withUnsaved } from './do.ts'
import { findOperation, makeRegistry } from './registry.ts'

/** What an agent wrote stays with Claude for five minutes. Behind that waking it pays for its whole conversation again. */
const staysFor = 5 * 60_000
/** The tokens of a conversation up to which waking it costs no more than what a new agent has to read. */
const mostToWake = 100_000
/**
 * The same for a writer with a repair before it. By the two repairs of a large work that were made both ways, a new writer costs
 * as much as the woken one at about 70,000 tokens for a small repair and at about 280,000 for a large one.
 */
const mostToWakeWriter = 250_000

/**
 * Whether waking this agent costs more than a new one in its place. Claude Code drops an agent from its list soon after its
 * end, and one that starts again stands there without a request at first, so then its record tells. Without a figure in either
 * nothing is known.
 */
export async function isDearToWake($: EngineInterface, { helpers }: Pick<Stand, 'helpers'>, name: string, most = mostToWake): Promise<boolean> {
  const record = helpers.find((one) => one.name === name)
  const agent = (await $.agent.list()).find(({ id }) => id === record?.agentId)
  const [tokens = 0, at] = agent?.lastRequest === undefined ? [record?.tokens, Date.parse(record?.lastEventAt ?? '')] : [agent.tokenCount, agent.lastRequest.at]
  return tokens > most && (await $.clock.now()) - at > staysFor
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

/** The message that is about to start this agent, or `null` where its file does not hold it, as of one that another agent sent. */
async function messageTo($: EngineInterface, { folder, log }: Stand, name: string): Promise<string | null> {
  const file = await readText($, messagesFile(folder, name))
  const last = file.kind === 'found' ? messagesOf(file.value).at(-1) : undefined
  if (file.kind !== 'found' || last === undefined || isUndelivered(file.value, last.at)) return null
  // Its file keeps those of earlier rounds too, each of which came before it reported last.
  const reported = log.findLast((line) => line.agent === name && (line.kind === 'reported' || line.kind === 'judged'))
  return Date.parse(last.at) <= Date.parse(reported?.at ?? '') ? null : last.text
}

/** Whether a message names this finding, by its id or by its report's path and its number there. */
function isNamedBy(message: string, { id, from = '' }: LedgerEntry): boolean {
  const [name = '', round = '', number = ''] = from.split(' ')
  return isNamedIn(message, id) || (number !== '' && message.includes(`${name}.${round}.`) && isNamedIn(message, number))
}

/** Whether an agent had a copy of the project that is gone, as after its landing or once its work was given up. */
async function isGone($: EngineInterface, { tree = null }: Helper): Promise<boolean> {
  return tree !== null && !(await $.fs.exists(`${tree}/.git`))
}

/** The last writer in turn that has gone out with what this one built of the item, or `null` where none has or nothing of its work stands. */
async function findHeir($: EngineInterface, { helpers }: Stand, { name, item }: Helper): Promise<Helper | null> {
  const line: Helper[] = []
  for (let last = name; ;) {
    const next = helpers.find((one) => one.succeeds === last && one.item === item && isWriter(one.job ?? '') && (one.agentId ?? null) !== null)
    // Two records name each other only where one was edited by hand.
    if (next === undefined || line.includes(next)) break
    line.push(next)
    last = next.name
  }
  const heir = line.at(-1)
  return heir === undefined || (await isGone($, heir)) ? null : heir
}

/** Closes the entry of the ledger that held this very message back, which nobody is to send again. */
async function closeHeld($: EngineInterface, scope: Scope, { folder, entries, work }: Pick<Stand, 'folder' | 'entries'> & { readonly work: { readonly name: string } }, name: string, message: string, evidence: string): Promise<void> {
  const path = messagesFile(folder, name)
  const file = await readText($, path)
  const held = (file.kind === 'found' ? messagesOf(file.value) : []).filter(({ text }) => text === message).map(({ at }) => holdTexts.message(name, path, at))
  const close = entries.filter(({ kind, text }) => kind === 'message' && held.includes(text)).map(({ id }) => ({ id, how: 'moot', evidence }))
  if (close.length > 0) await enter($, scope, { close }, work.name)
}

/**
 * Orders a new writer in place of this one, where a message asks it to mend what is open on its item before that lands and
 * waking it costs more. It gives what the coordinator reads in place of the delivery, or `null` where the message goes out: also
 * where `brief` gives no order, since the writer that rests can mend it all the same. Where another has the work by now, or
 * nothing of it is left to mend, it gives that in place of an order.
 */
export async function orderFreshWriter($: EngineInterface, scope: Scope, folder: string, name: string): Promise<string | null> {
  const stand = await readStand($, folder).catch((error: unknown) => {
    if (error instanceof FileShut) return null
    throw error
  })
  const record = stand?.helpers.find((one) => one.name === name)
  const item = stand?.plan.items?.find(({ id }) => id === record?.item)
  if (stand === null || record?.state !== 'reported' || item === undefined || item.landed !== undefined) return null
  const message = await messageTo($, stand, name)
  if (message === null) return null
  const findings = stand.entries.filter((one) => one.kind === 'finding' && one.item === item.id && isNamedBy(message, one)).map(({ id }) => id)
  if (findings.length === 0) return null
  const heir = await findHeir($, stand, record)
  if (heir === null && !(await isDearToWake($, stand, name, mostToWakeWriter))) return null
  if (heir !== null || (await isGone($, record))) {
    const reason = heir === null ? restedWriterTexts.nothingLeft(name, item.id) : restedWriterTexts.takenUp(name, heir.name)
    const { deny } = await settleRefusal($, scope, 'SendMessage', null, { reason, instead: null, isPassable: true })
    if (deny !== null) await closeHeld($, scope, stand, name, message, reason)
    return deny
  }

  const call: Call = { ...scope, input: {}, caller: 'coordinator', agentId: null, origin: null, isTyped: false, notes: [] }
  const run = async (operation: string, input: JsonObject): Promise<Outcome | Passable | undefined> =>
    findOperation(makeRegistry($), operation)?.handler({ ...call, input })
  const waiting = stand.orders.find((one) => one.succeeds === name && !stand.helpers.some((other) => other.name === one.name))
  const refusal = { reason: restedWriterTexts.rests(name), instead: null, isPassable: true }
  const unsaved: string[] = []
  if (await passes($, 'SendMessage', call, [refusal], unsaved)) {
    // Its order would keep anybody else from taking the work up later.
    if (waiting !== undefined) await run('discard', { agent: waiting.name, reason: restedWriterTexts.passed(name) })
    return null
  }
  const own = stand.orders.find((one) => one.name === name)?.text ?? ''
  const notes = `${restedWriterTexts.writtenTo(name)}\n\n${message}`
  // It may change what the one before might, which can be more than the item names.
  const paths = readFacts(own, name)?.paths ?? []
  const ordered = waiting === undefined ? await run('brief', { item: item.id, job: 'fix', after: name, findings, paths, notes }) : { kind: 'ran' as const, text: await callAgain($, call, waiting) }
  if (ordered?.kind !== 'ran') return null
  const { text } = withUnsaved(unsaved, await refuse($, 'SendMessage', call, refusal, unsaved))
  const start = waiting === undefined ? restedWriterTexts.startNew(name) : restedWriterTexts.startWaiting(name)
  return [text, start, ordered.text].join('\n\n')
}

/**
 * The call of a fresh agent in place of whoever checked a work without a plan, where a message would wake that one and waking
 * it costs more, with the reason the message is held for. `null` where the message goes out: also where no commit tells the
 * new one what changed since. The message stands in the older one's file by now, from which the order takes it.
 */
export async function orderFreshCheck($: EngineInterface, scope: Scope, { folder, name, record }: Party, message: string): Promise<{ readonly reason: string; readonly text: string } | null> {
  if (record.state !== 'reported' || !(await isDearToWake($, { helpers: [record] }, name)) || (await runs($, record))) return null
  const live = await findLiveSession($, scope)
  if (live === null || live.folder !== folder || !(await isCheckOf($, live, name))) return null
  const [{ seen }, tip] = await Promise.all([reportedBy($, folder, name), tipOfSession($, scope.place.workspace, live.session)])
  if (seen === null || tip === null || seen === tip) return null
  const reason = restedCheckTexts.rests(name)
  const { deny } = await settleRefusal($, scope, 'SendMessage', null, { reason, instead: null, isPassable: true })
  if (deny === null) return null
  const [{ items: helpers }, { items: entries }] = await Promise.all([readEntries($, agentsFolder(folder), asHelper), readOpen($, scope, live.work)])
  await closeHeld($, scope, { folder, entries, work: { name: live.work } }, name, message, reason)
  const next = await nextCheckName($, folder, helpers.map(({ value }) => value.name))
  const given = await callOfCheck($, scope, live, next, checkOrderTexts.inPlace(name))
  return { reason, text: [deny, restedCheckTexts.start(name, next, given)].join('\n\n') }
}
