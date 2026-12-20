// The messages between the coordinator and its agents: the file `messages/<NAME>.md` of each agent, and the question an
// agent's message opens in the ledger.
import type { EngineInterface } from 'claude-code'
import { agentsFolder, messagesFile, workFile, workFolder } from '../core/paths.ts'
import { asHelper, asWork, type Helper } from '../core/records.ts'
import type { Scope, Written } from '../core/types.ts'
import { messageTexts } from '../text/messages.ts'
import { runs } from './agents.ts'
import { look } from './holder.ts'
import { closeEntry, type Opened, openEntry, readOpen } from './ledger.ts'
import { changeText, readEntries, readJson } from './store.ts'

/** An agent of the work this conversation holds. `name` is that of its record's file, so that it names no other folder. */
export interface Party {
  readonly work: string
  readonly folder: string
  readonly name: string
  readonly record: Helper
}

/**
 * The agent of the work this conversation holds whose record `isIt` picks, or `null`. As the ledger, it finds no work
 * where the folder's file names another conversation or none, or where the work's record names another folder.
 */
export async function findAgent(
  $: EngineInterface,
  scope: Scope,
  isIt: (record: Helper) => boolean,
): Promise<Party | null> {
  const standing = await look($, scope)
  if (standing.kind !== 'holds') return null
  const { work } = standing.held
  const folder = workFolder(scope.place.roots, work)
  const record = await readJson($, workFile(folder), asWork)
  if (record.kind !== 'found' || record.value.workspace !== scope.place.workspace) return null
  const { items } = await readEntries($, agentsFolder(folder), asHelper)
  const found = items.find(({ value }) => isIt(value))
  return found === undefined ? null : { work, folder, name: found.id, record: found.value }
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

/**
 * Adds a message to the agent's file below a heading with its time, its round and who sent it. The text stands as it was
 * sent, and what stood in the file before, changed by hand too, stays as it is.
 */
export async function recordMessage(
  $: EngineInterface,
  scope: Scope,
  party: Party,
  message: { readonly at: string; readonly text: string; readonly isFromAgent: boolean },
): Promise<Written> {
  const { at, text, isFromAgent } = message
  const heading = messageTexts.heading(at, await roundOf($, party, isFromAgent), party.name, isFromAgent)
  const entry = `${heading}\n\n${text}\n`
  return changeText($, scope, messagesFile(party.folder, party.name), (old) => {
    if (old === null || old === '') return entry
    return `${old}${old.endsWith('\n') ? '' : '\n'}\n${entry}`
  })
}

/** Opens the question of an agent's message, which the coordinator holds. */
export function openQuestion($: EngineInterface, scope: Scope, agent: string, text: string): Promise<Opened | null> {
  return openEntry($, scope, { kind: 'question', text, holder: 'coordinator', agent })
}

/**
 * Closes each open question of the agent's. It answers the first close that was not written, `written` where each was,
 * and `null` where none was open.
 */
export async function closeQuestions(
  $: EngineInterface,
  scope: Scope,
  agent: string,
  how: string,
  evidence: string,
): Promise<Written | null> {
  const { items } = await readOpen($, scope)
  const open = items.filter((entry) => entry.kind === 'question' && entry.agent === agent)
  for (const { id } of open) {
    const closed = await closeEntry($, scope, id, how, evidence)
    if (closed !== null && closed.kind !== 'written') return closed
  }
  return open.length === 0 ? null : { kind: 'written' }
}
