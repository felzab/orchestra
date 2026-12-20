// The messages between the coordinator and its agents: the file `messages/<NAME>.md` of each agent, and the question an
// agent's message opens in the ledger.
import type { EngineInterface } from 'claude-code'
import { jobs, typeOf } from '../core/jobs.ts'
import { agentsFolder, messagesFile, workFile, workFolder } from '../core/paths.ts'
import { asHelper, asWork, type Helper } from '../core/records.ts'
import type { Found, Gathered, Scope, Written } from '../core/types.ts'
import { messageTexts } from '../text/messages.ts'
import { runs } from './agents.ts'
import { look } from './holder.ts'
import { closeEntry, type Opened, openEntry, readOpen } from './ledger.ts'
import { changeText, readEntries, readJson } from './store.ts'

/** The agent types of orchestra's own, as `$.agent.list()` names them. */
const ownTypes = new Set(jobs.map((job) => `orchestra:${typeOf(job)}`))

/**
 * What `$.agent.list()` says of the agent of this id: one of orchestra's types, another type, or nothing, as after the
 * agent's task was dropped or in a new process. Only for `unlisted` does its record decide, as `runs` does.
 */
export async function listedAs($: EngineInterface, agentId: string): Promise<'own' | 'other' | 'unlisted'> {
  const listed = (await $.agent.list()).find(({ id }) => id === agentId)
  if (listed === undefined) return 'unlisted'
  return ownTypes.has(listed.type) ? 'own' : 'other'
}

/** An agent of the work this conversation holds. `name` is that of its record's file, so that it names no other folder. */
export interface Party {
  readonly work: string
  readonly folder: string
  readonly name: string
  readonly record: Helper
}

const missing = { kind: 'missing' } as const

/**
 * The agent of the work this conversation holds whose record `isIt` picks. As the ledger, it finds no work where the
 * folder's file names another conversation or none, or where the work's record names another folder. A file it needs that
 * cannot be read is `unreadable`: the folder's file, the work's record, or a record of an agent where none was picked.
 */
export async function findAgent(
  $: EngineInterface,
  scope: Scope,
  isIt: (record: Helper) => boolean,
): Promise<Found<Party>> {
  const standing = await look($, scope)
  if (standing.kind === 'unknown') return { kind: 'unreadable', file: standing.file }
  if (standing.kind !== 'holds') return missing
  const { work } = standing.held
  const folder = workFolder(scope.place.roots, work)
  const record = await readJson($, workFile(folder), asWork)
  if (record.kind === 'unreadable') return record
  if (record.kind === 'missing' || record.value.workspace !== scope.place.workspace) return missing
  const { items, unreadable } = await readEntries($, agentsFolder(folder), asHelper)
  const found = items.find(({ value }) => isIt(value))
  if (found !== undefined) return { kind: 'found', value: { work, folder, name: found.id, record: found.value } }
  const [shut] = unreadable
  return shut === undefined ? missing : { kind: 'unreadable', file: shut }
}

/**
 * The round a message belongs to: the agent's own message to the one it runs in, and the coordinator's to an agent that
 * has ended to the round the message starts.
 */
async function roundOf($: EngineInterface, { work, record }: Party, isFromAgent: boolean): Promise<number> {
  const rounds = record.rounds ?? 0
  const startsOne = !isFromAgent && !(await runs($, work, record))
  return startsOne ? rounds + 1 : Math.max(rounds, 1)
}

/** A text at the end of what a file holds, a blank line apart. What stood there, changed by hand too, stays as it is. */
function appended(old: string | null, text: string): string {
  if (old === null || old === '') return text
  return `${old}${old.endsWith('\n') ? '' : '\n'}\n${text}`
}

/**
 * The fence around a message: backticks, one more than the longest run of them in the text and at least three. Only a
 * line of as many backticks closes it, so no line of the text reads as a heading, and the text stands between the two
 * fences character for character (CommonMark 0.31.2, https://spec.commonmark.org/0.31.2/#fenced-code-blocks).
 */
function fenceOf(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length))
  return '`'.repeat(Math.max(3, longest + 1))
}

/** Adds a message to the agent's file below a heading with its time, its round and who sent it. */
export async function recordMessage(
  $: EngineInterface,
  scope: Scope,
  party: Party,
  message: { readonly at: string; readonly text: string; readonly isFromAgent: boolean },
): Promise<Written> {
  const { at, text, isFromAgent } = message
  const heading = messageTexts.heading(at, await roundOf($, party, isFromAgent), party.name, isFromAgent)
  const fence = fenceOf(text)
  const entry = [heading, '', fence, text, fence, ''].join('\n')
  return changeText($, scope, messagesFile(party.folder, party.name), (old) => appended(old, entry))
}

/**
 * The line that the message of `at` was not delivered, with the reason on one line, so that no line of it reads as a
 * heading or a fence.
 */
export function undeliveredLine(at: string, reason: string): string {
  return messageTexts.notDelivered(at, reason.replace(/\s+/g, ' ').trim())
}

/** Adds a line, as `undeliveredLine` words it, to the agent's file. */
export function recordUndelivered($: EngineInterface, scope: Scope, party: Party, line: string): Promise<Written> {
  return changeText($, scope, messagesFile(party.folder, party.name), (old) => appended(old, `${line}\n`))
}

/** Opens the question of an agent's message, which the coordinator holds. */
export function openQuestion($: EngineInterface, scope: Scope, agent: string, text: string): Promise<Opened | null> {
  return openEntry($, scope, { kind: 'question', text, holder: 'coordinator', agent })
}

/** The ids of the agent's open questions, and the lines of the ledger that could not be read, which may hold more. */
export async function findQuestions($: EngineInterface, scope: Scope, agent: string): Promise<Gathered<string>> {
  const { items, unreadable } = await readOpen($, scope)
  const ids = items.filter((entry) => entry.kind === 'question' && entry.agent === agent).map(({ id }) => id)
  return { items: ids, unreadable }
}

/** Closes each of these entries. It answers the first close that was not written, and `null` where each was. */
export async function closeQuestions(
  $: EngineInterface,
  scope: Scope,
  ids: readonly string[],
  how: string,
  evidence: string,
): Promise<Written | null> {
  for (const id of ids) {
    const closed = await closeEntry($, scope, id, how, evidence)
    if (closed !== null && closed.kind !== 'written') return closed
  }
  return null
}
