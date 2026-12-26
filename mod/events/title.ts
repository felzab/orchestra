// The title of the conversation.
//
// Claude Code protects no title, so a name the person gave stays by the comparison made here alone: a title is replaced
// only where it is the one orchestra last set in this conversation, or before the clear this one began with, or the one
// the desktop app made by itself.
import type { EngineInterface, SessionEndReason } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { heldFile, workFile, workFolder } from '../core/paths.ts'
import { asHeld, asWork } from '../core/records.ts'
import { titleFor, titleIn, withTitle } from '../core/title.ts'
import type { Scope, Written } from '../core/types.ts'
import { changeJson, reach, readJson } from '../io/store.ts'
import { maskWords } from '../io/words.ts'
import { findAllWorks } from '../io/works.ts'
import type { Run } from '../ops/do.ts'
import { workToLose } from './holder.ts'
import { makeScope } from './session.ts'
import { askPart } from './turn.ts'

interface LastSet {
  /** `null` where orchestra set none, or where a prompt has shown another since. */
  readonly title: string | null
  /** The work that records it for this conversation, or `null` for none, as after a clear. */
  readonly work: string | null
}

/**
 * The title orchestra last set, or `null` where the works have to be asked. It stands here since `$.state` is empty after
 * a clear.
 */
let lastSet: LastSet | null = null

/**
 * The conversation whose title stands since a clear that came before the works were asked for it, as right after a
 * `--resume`. Of several clears it is the first, since the later conversations took its title over.
 */
let clearedUnread: string | null = null

/** The title that was last found to be the person's, so that no later prompt looks for it again. */
let foundTyped: string | null = null

/** Run at `session.end`. A clear alone keeps the title for the conversation that follows. It calls nothing. */
export function noteTitleEnd(conversation: string, reason: SessionEndReason): void {
  const isClear = reason === 'clear'
  foundTyped = null
  clearedUnread = isClear && lastSet === null ? (clearedUnread ?? conversation) : null
  lastSet = isClear && lastSet !== null ? { title: lastSet.title, work: null } : null
}

/**
 * The title this prompt sets, or `null` where the one that stands stays. The title then in force is written into the
 * folder's file, the person's own included. A plain chat asks the state alone. That this event came at all is noted, since
 * `away` promises more where it does.
 */
export async function titleOf(
  $: EngineInterface,
  e: { readonly session_title?: string; readonly agent_id?: string; readonly transcript_path?: string },
  run: Run,
): Promise<string | null> {
  if (e.agent_id !== undefined) return null
  await $.state.set({ plugin: 'orchestra', key: 'hearsClassic' }, true)
  const shown = e.session_title === undefined || e.session_title === '' ? null : e.session_title
  if (lastSet !== null && shown !== null && shown !== lastSet.title) lastSet = { ...lastSet, title: null }
  const work = await workToLose($)
  if (work === null) return null
  const scope = await makeScope($, run)
  run.know(scope)
  // Each part is asked by itself: a title that is recorded has to be set, also where the folder's file cannot be written.
  const ask = { event: 'classic.UserPromptSubmit', signal: run.signal }
  const title = await askPart($, ask, 'choose the title', () => chooseTitle($, scope, work, shown, e.transcript_path ?? ''))
  const inForce = title ?? shown
  if (inForce !== null) await askPart($, ask, 'note the title', () => noteInForce($, scope, inForce))
  return title
}

/** The title to set, which the work's record holds by then, or `null` where the one that stands stays. */
async function chooseTitle(
  $: EngineInterface,
  scope: Scope,
  name: string,
  shown: string | null,
  transcript: string,
): Promise<string | null> {
  const { conversation, roots } = scope.place
  const read = await readJson($, workFile(workFolder(roots, name)), asWork)
  // What is wrong with the record, `status` says.
  if (read.kind !== 'found') return null
  const own = titleIn(read.value, conversation)
  const last = lastSet ?? (own === null ? await findLastSet($, scope) : { title: own, work: name })
  lastSet = last
  if (shown !== null && shown !== last.title && (shown === foundTyped || !(await isMadeByApp($, transcript, shown)))) {
    foundTyped = shown
    // The old title no longer counts as orchestra's, also where the person types it back after a restart.
    const isForgotten = last.work === null || (await record($, scope, last.work, null))
    lastSet = { title: null, work: isForgotten ? null : last.work }
    return null
  }
  const open = findOpenSession(read.value)
  const title = open === null ? null : titleFor(open, conversation)
  if (title === null) return null
  if (own !== title) {
    // One work alone claims the title last set here, so that after a restart no older one counts as that.
    if (last.work !== null && last.work !== name) await record($, scope, last.work, null)
    if (!(await record($, scope, name, title))) return null
  }
  lastSet = { title, work: name }
  return title === shown ? null : title
}

/** How long after the first prompt the desktop app may set its own title, in milliseconds. It took at most 0.7 seconds. */
const appSetsWithin = 2000
/** The most Claude Code reads of a file in one call. */
const longestRead = 4 * 1024 * 1024

/**
 * Whether the desktop app made this title by itself, from the first prompt. Claude Code keeps who set a title and when in a
 * file beside the conversation, and names the app there for one the person typed in it as well. But the app's own comes
 * first, right behind the first prompt, so it alone is the first title of the transcript, also where the person typed theirs
 * a second later (docs/platform.md, D75). After a clear the transcript begins with the title it took over, ahead of any
 * prompt. No page describes either file, so whatever cannot be read as this counts as the person's.
 */
async function isMadeByApp($: EngineInterface, transcript: string, shown: string): Promise<boolean> {
  if (!transcript.endsWith('.jsonl')) return false
  const path = transcript.replace(/\.jsonl$/, '/custom-title.json')
  const set = await reach($, path, $.fs.read(path))
  const { customTitle, by, at } = (set.kind === 'found' ? parse(set.value) : null) ?? {}
  if (customTitle !== shown || by !== 'host') return false
  const head = await reach($, transcript, $.fs.read(transcript, { length: longestRead }))
  if (head.kind !== 'found') return false
  let prompted: number | null = null
  for (const line of head.value.split('\n')) {
    const row = parse(line)
    if (row?.['type'] === 'custom-title') {
      const since = prompted === null ? NaN : Date.parse(String(at)) - prompted
      return row['customTitle'] === shown && since >= 0 && since <= appSetsWithin
    }
    if (row?.['type'] === 'user') prompted ??= Date.parse(String(row['timestamp']))
  }
  return false
}

/** The object this text holds, or `null`, as for the last line of what was read, which may be cut. */
function parse(text: string): Readonly<Record<string, unknown>> | null {
  try {
    return JSON.parse(text) as Readonly<Record<string, unknown>> | null
  } catch {
    return null
  }
}

/**
 * What the works record as last set in this conversation, or before the clear it began with. Those that have ended and
 * those of other folders are asked too.
 */
async function findLastSet($: EngineInterface, { place }: Scope): Promise<LastSet> {
  const { items } = await findAllWorks($, place.roots)
  const work = items.find((one) => titleIn(one, place.conversation) !== null)
  if (work !== undefined) return { title: titleIn(work, place.conversation), work: work.name }
  const before = clearedUnread
  const titles = before === null ? [] : items.map((one) => titleIn(one, before))
  return { title: titles.find((title) => title !== null) ?? null, work: null }
}

/** Whether the work's record holds this title now as the one last set in this conversation. */
async function record($: EngineInterface, scope: Scope, work: string, title: string | null): Promise<boolean> {
  const { conversation, roots } = scope.place
  return isWritten(
    await changeJson($, scope, workFile(workFolder(roots, work)), asWork, (old) =>
      old === null ? null : withTitle(old, conversation, title),
    ),
  )
}

/** The person may have typed a secret as the title, and the folder's file is the first that keeps it. */
async function noteInForce($: EngineInterface, scope: Scope, inForce: string): Promise<void> {
  const { text: title } = await maskWords($, scope, inForce)
  isWritten(
    await changeJson($, scope, heldFile(scope.place), asHeld, (old) =>
      old?.conversation === scope.place.conversation && old.title !== title ? { title } : null,
    ),
  )
}

/**
 * A file another program holds is a fault. One that is damaged is named by `status`, and where another conversation took
 * the folder meanwhile nothing is to be said.
 */
function isWritten(written: Written): boolean {
  if (written.kind === 'held') throw new Error(written.kind)
  return written.kind === 'written'
}
