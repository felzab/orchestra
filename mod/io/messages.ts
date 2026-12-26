// The messages between the coordinator and its agents: the file `messages/<NAME>.md` of each agent, and the question an
// agent's message opens in the ledger.
import type { EngineInterface } from 'claude-code'
import { messagesFile, workFile, workFolder } from '../core/paths.ts'
import { isForPerson } from '../core/questions.ts'
import { fenceOf } from '../core/report.ts'
import { asHelper, asWork, type Helper } from '../core/records.ts'
import { type FixReading, fixReadingOf } from '../core/review-message.ts'
import type { Found, Gathered, Scope, Written } from '../core/types.ts'
import { messageTexts } from '../text/messages.ts'
import { findStarted, isName, recordFile, runs } from './agents.ts'
import { look } from './holder.ts'
import { closeEntry, type Opened, openEntry, readOpen } from './ledger.ts'
import { changeText, readJson } from './store.ts'

/** An agent of orchestra's, in its own work. `name` is that of its record's file, so that it names no other folder. */
export interface Party {
  readonly work: string
  readonly folder: string
  readonly name: string
  readonly record: Helper
}

const missing = { kind: 'missing' } as const

/**
 * The agent of orchestra's of this id, in its own work, whichever work this conversation holds now: `missing` for any
 * other agent, and where this conversation does not hold the folder, since nothing is written there then.
 */
export async function findSender($: EngineInterface, scope: Scope, agentId: string): Promise<Found<Party>> {
  const started = await findStarted($, agentId)
  return started.kind === 'found' ? partyOf($, scope, started.value) : started
}

/**
 * The agent of orchestra's a message of the coordinator's goes to, in its own work: the one Claude Code lists by the
 * address, an id or a name. In a new process Claude Code lists no agent of an earlier one until a message has started
 * it, so where the list names nobody, what the agent's spawn noted tells an id, and the records of the work this
 * conversation holds tell a name. A message by any other address, as one with a ref behind the name, is nobody's.
 */
export async function findReceiver($: EngineInterface, scope: Scope, to: string): Promise<Found<Party>> {
  const listed = (await $.agent.list()).find(({ id, name }) => id === to || name === to)
  const found = await findSender($, scope, listed?.id ?? to)
  return listed === undefined && found.kind === 'missing' && isName(to) ? partyOf($, scope, { name: to }) : found
}

/**
 * The agent of this name with its record, in the work given or else in the one this conversation holds, where this
 * conversation holds the folder, and not where the work's record names another folder.
 */
async function partyOf(
  $: EngineInterface,
  scope: Scope,
  { work: own, name }: { readonly work?: string; readonly name: string },
): Promise<Found<Party>> {
  const standing = await look($, scope)
  if (standing.kind === 'unknown') return { kind: 'unreadable', file: standing.file }
  if (standing.kind !== 'holds') return missing
  const work = own ?? standing.held.work
  const found = await folderOf($, scope, work)
  if (found.kind !== 'found') return found
  const folder = found.value
  const record = await readJson($, recordFile(folder, name), asHelper)
  return record.kind === 'found' ? { kind: 'found', value: { work, folder, name, record: record.value } } : record
}

/** The folder of a work whose record names this folder, as the ledger finds it. */
async function folderOf($: EngineInterface, scope: Scope, work: string): Promise<Found<string>> {
  const folder = workFolder(scope.place.roots, work)
  const record = await readJson($, workFile(folder), asWork)
  if (record.kind !== 'found') return record
  return record.value.workspace === scope.place.workspace ? { kind: 'found', value: folder } : missing
}

/**
 * The round a message belongs to: the agent's own message to the one it runs in, and the coordinator's to an agent that
 * has ended to the round the message starts, which its start then counts (`noteResume` in mod/events/dispatch.ts). A
 * record that counts none is in its first round, as a report reads it.
 */
async function roundOf($: EngineInterface, { record }: Party, isFromAgent: boolean): Promise<number> {
  const rounds = record.rounds ?? 1
  const startsOne = !isFromAgent && !(await runs($, record))
  return startsOne ? rounds + 1 : Math.max(rounds, 1)
}

/** A text at the end of what a file holds, a blank line apart. What stood there, changed by hand too, stays as it is. */
function appended(old: string | null, text: string): string {
  if (old === null || old === '') return text
  return `${old}${old.endsWith('\n') ? '' : '\n'}\n${text}`
}

/** What `recordMessage` wrote: whether it went through, and the entry, by which a later line finds its message. */
export interface Recorded {
  readonly written: Written
  readonly entry: string
}

/**
 * Adds a message to the agent's file below a heading with its time, its round and who sent it, the text in a fence, so
 * that no line of it reads as a heading.
 */
export async function recordMessage(
  $: EngineInterface,
  scope: Scope,
  party: Party,
  message: { readonly at: string; readonly text: string; readonly isFromAgent: boolean },
): Promise<Recorded> {
  const entry = entryOf(message, party.name, await roundOf($, party, message.isFromAgent))
  const written = await changeText($, scope, messagesFile(party.folder, party.name), (old) => appended(old, entry))
  return { written, entry }
}

function entryOf({ at, text, isFromAgent }: { readonly at: string; readonly text: string; readonly isFromAgent: boolean }, name: string, round: number): string {
  const fence = fenceOf(text)
  return [messageTexts.heading(at, round, name, isFromAgent), '', fence, text, fence, ''].join('\n')
}

/**
 * Writes the message that the order of an agent holds, before it has gone out, so that its first report is read by it like
 * that of an agent the message was sent to. What was left there under its name goes.
 */
export function recordFirst(
  $: EngineInterface,
  scope: Scope,
  { folder, name }: Pick<Party, 'folder' | 'name'>,
  message: { readonly at: string; readonly text: string },
): Promise<Written> {
  return changeText($, scope, messagesFile(folder, name), () => entryOf({ ...message, isFromAgent: false }, name, 1))
}

/**
 * Each message a messages file holds, in its order, with the time its heading opens with, as `recordMessage` writes it:
 * below its heading, between two fences of the same run of backticks, longer than any run in the text.
 */
export function messagesOf(file: string): readonly { readonly at: string; readonly text: string }[] {
  return [...file.matchAll(/^## (\S+) · [^\n]*\n\n(`{3,})\n([\s\S]*?)\n\2$/gm)].map(([, at = '', , text = '']) => ({
    at,
    text,
  }))
}

/**
 * The fix a reader was last asked to read, by a message that reached it. A later message that asks for something else,
 * such as to go on, changes nothing. `since` is the time of its
 * newest report of an earlier round, up to which none counts: within one round it may file its report again.
 */
export function newestFixReading(file: string, since: string | null): FixReading | null {
  return messagesOf(file)
    .filter(({ at }) => (since === null || Date.parse(at) > Date.parse(since)) && !isUndelivered(file, at))
    .map(({ text }) => fixReadingOf(text))
    .reduce<FixReading | null>((last, one) => one ?? last, null)
}

/** Whether the file marks the message of `at` as not delivered, by the line `undeliveredLine` words, whatever its reason. */
export const isUndelivered = (file: string, at: string): boolean =>
  file.includes(messageTexts.notDelivered(at, '').slice(0, -1))

/**
 * The line that the message of `at` was not delivered, with the reason on one line, so that no line of it reads as a
 * heading or a fence.
 */
export function undeliveredLine(at: string, reason: string): string {
  return messageTexts.notDelivered(at, reason.replace(/\s+/g, ' ').trim())
}

/**
 * Adds a line, as `undeliveredLine` words it, right below the message's own entry, since another message may have been
 * written after it meanwhile. Where the entry no longer stands, as where it was not written or was changed by hand, the
 * line goes at the end. It is the first that stands so, since a later message may quote it whole, and of two entries
 * alike which of them failed does not matter.
 */
export function recordUndelivered(
  $: EngineInterface,
  scope: Scope,
  party: Party,
  { entry }: Recorded,
  line: string,
): Promise<Written> {
  return changeText($, scope, messagesFile(party.folder, party.name), (old) => {
    const end = old === null ? -1 : old.indexOf(entry)
    if (old === null || end < 0) return appended(old, `${line}\n`)
    const after = end + entry.length
    return `${old.slice(0, after)}\n${line}\n${old.slice(after)}`
  })
}

/** Opens the question of an agent's message, which the coordinator holds, in the ledger of the agent's own work. */
export function openQuestion($: EngineInterface, scope: Scope, party: Party, text: string): Promise<Opened | null> {
  return openEntry($, scope, { kind: 'question', text, holder: 'coordinator', agent: party.name }, party.work)
}

/**
 * The ids of the agent's open questions but those that went to the person, who alone answers them, and the lines of the
 * ledger that could not be read, which may hold more.
 */
export async function findQuestions($: EngineInterface, scope: Scope, party: Party): Promise<Gathered<string>> {
  const { items, unreadable } = await readOpen($, scope, party.work)
  const ids = items.filter((entry) => entry.kind === 'question' && !isForPerson(entry) && entry.agent === party.name).map(({ id }) => id)
  return { items: ids, unreadable }
}

/**
 * Closes each of these entries of the agent's work. It answers the first close that was not written, and `null` where
 * each was.
 */
export async function closeQuestions(
  $: EngineInterface,
  scope: Scope,
  party: Party,
  ids: readonly string[],
  { how, evidence }: { readonly how: string; readonly evidence: string },
): Promise<Written | null> {
  for (const id of ids) {
    const closed = await closeEntry($, scope, id, how, evidence, party.work)
    if (closed !== null && closed.kind !== 'written') return closed
  }
  return null
}
