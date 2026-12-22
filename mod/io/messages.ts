// The messages between the coordinator and its agents: the file `messages/<NAME>.md` of each agent, and the question an
// agent's message opens in the ledger.
import type { EngineInterface } from 'claude-code'
import { agentsFolder, messagesFile, workFile, workFolder } from '../core/paths.ts'
import { fenceOf } from '../core/report.ts'
import { asHelper, asWork, type Helper, type Started } from '../core/records.ts'
import type { Found, Gathered, Scope, Written } from '../core/types.ts'
import { messageTexts } from '../text/messages.ts'
import { findStarted, isOwnType, lookFor, recordFile, runs } from './agents.ts'
import { look } from './holder.ts'
import { closeEntry, type Opened, openEntry, readOpen } from './ledger.ts'
import { changeText, readEntries, readJson } from './store.ts'

/**
 * What `$.agent.list()` says of the agent of this id: one of orchestra's types, another type, or nothing, as after the
 * agent's task was dropped or in a new process. Only for `unlisted` does its record decide, as `runs` does.
 */
export async function listedAs($: EngineInterface, agentId: string): Promise<'own' | 'other' | 'unlisted'> {
  const listed = (await $.agent.list()).find(({ id }) => id === agentId)
  if (listed === undefined) return 'unlisted'
  return isOwnType(listed.type) ? 'own' : 'other'
}

/** An agent of orchestra's, in its own work. `name` is that of its record's file, so that it names no other folder. */
export interface Party {
  readonly work: string
  readonly folder: string
  readonly name: string
  readonly record: Helper
  /** The conversation that sent it out, for whom what is written of it is written. */
  readonly conversation: string
}

const missing = { kind: 'missing' } as const

/**
 * The agent of the work this conversation holds whose record `isIt` picks. As the ledger, it finds no work where the
 * folder's file names another conversation or none, or where the work's record names another folder. A file it needs that
 * cannot be read is `unreadable`: the folder's file, the work's record, or a record of an agent where none was picked.
 */
async function findAgent($: EngineInterface, scope: Scope, isIt: (record: Helper) => boolean): Promise<Found<Party>> {
  const standing = await look($, scope)
  if (standing.kind === 'unknown') return { kind: 'unreadable', file: standing.file }
  if (standing.kind !== 'holds') return missing
  const { work } = standing.held
  const own = await folderOf($, scope, work)
  if (own.kind !== 'found') return own
  const folder = own.value
  const { items, unreadable } = await readEntries($, agentsFolder(folder), asHelper)
  const found = items.find(({ value }) => isIt(value))
  // No entry of `started/` names it, and this conversation holds its work, so it writes for itself.
  const { conversation } = scope.place
  if (found !== undefined) {
    return { kind: 'found', value: { work, folder, name: found.id, record: found.value, conversation } }
  }
  const [shut] = unreadable
  return shut === undefined ? missing : { kind: 'unreadable', file: shut }
}

/**
 * The agent of orchestra's of this id, in its own work, whichever work this conversation holds now: `missing` for any
 * other agent, and where another conversation has taken the folder, since such an agent keeps no records there.
 */
export async function findSender($: EngineInterface, scope: Scope, agentId: string): Promise<Found<Party>> {
  const started = await findStarted($, agentId)
  return started.kind === 'found' ? partyOf($, scope, started.value) : started
}

/** Whether an address carries a ref of ListAgents behind the name, as `CART [3fa9c1]`. */
export const hasRef = (to: string): boolean => / \[[^\]]*\]$/.test(to)

/**
 * The agent of orchestra's a message of the coordinator's goes to: the one Claude Code lists by the address, the latest of
 * that name where two hold it, as `SendMessage` sends it, and then in its own work. An address with a ref behind the
 * name, as `CART [3fa9c1]`, picks one row of ListAgents, which may be another session's agent of that name, and the list
 * this reads shows no ref: such a message is nobody's, rather than a guess's.
 */
export async function findReceiver($: EngineInterface, scope: Scope, to: string): Promise<Found<Party>> {
  if (hasRef(to)) return missing
  const named = (await $.agent.list()).filter(({ id, name }) => id === to || name === to)
  const [latest] = named.sort((one, other) => other.startTime - one.startTime)
  if (latest !== undefined) {
    const started = await findStarted($, latest.id)
    return started.kind === 'found' ? partyOf($, scope, started.value) : started
  }
  // A name whose task Claude Code has dropped is listed no more, and the held work's records decide it, by its name.
  return findAgent($, scope, (record) => [record.name, record.agentId].includes(to))
}

/**
 * The agent of an entry of `started/` with its record, where this conversation may still write into its work: not where
 * another conversation has taken the folder, after a clear too, and not where the work's record names another folder.
 */
async function partyOf($: EngineInterface, scope: Scope, { work, name, conversation }: Started): Promise<Found<Party>> {
  const standing = await lookFor($, scope, conversation)
  if (standing.kind === 'unknown') return { kind: 'unreadable', file: standing.file }
  if (standing.kind === 'replaced') return missing
  const own = await folderOf($, scope, work)
  if (own.kind !== 'found') return own
  const folder = own.value
  const record = await readJson($, recordFile(folder, name), asHelper)
  return record.kind === 'found'
    ? { kind: 'found', value: { work, folder, name, record: record.value, conversation } }
    : record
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
  const { at, text, isFromAgent } = message
  const heading = messageTexts.heading(at, await roundOf($, party, isFromAgent), party.name, isFromAgent)
  const fence = fenceOf(text)
  const entry = [heading, '', fence, text, fence, ''].join('\n')
  const written = await changeText($, scope, messagesFile(party.folder, party.name), (old) => appended(old, entry))
  return { written, entry }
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

/** The ids of the agent's open questions, and the lines of the ledger that could not be read, which may hold more. */
export async function findQuestions($: EngineInterface, scope: Scope, party: Party): Promise<Gathered<string>> {
  const { items, unreadable } = await readOpen($, scope, party.work)
  const ids = items.filter((entry) => entry.kind === 'question' && entry.agent === party.name).map(({ id }) => id)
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
