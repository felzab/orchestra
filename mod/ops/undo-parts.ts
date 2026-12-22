// What an undo takes back beside the files.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { logFolder, planFile, workFile } from '../core/paths.ts'
import { asLogLine, asPlan, asWork, isOfKind, type LogFields, type LogLine, type PlannedItem } from '../core/records.ts'
import type { UndoPart } from '../core/types.ts'
import { lineInto } from '../io/log.ts'
import { changeJson, readJson, readLines } from '../io/store.ts'
import { endUnwritten, nameFile } from '../io/work.ts'
import { undoPartTexts } from '../text/undo-parts.ts'

type Undone = Parameters<UndoPart['run']>[0]
export type Landed = LogFields<'landed'>
export type TakenBack = LogFields<'undone'>

export const landingsIn = (lines: readonly LogLine[]): readonly Landed[] =>
  lines.filter((line) => isOfKind(line, 'landed'))
export const undosIn = (lines: readonly LogLine[]): readonly TakenBack[] =>
  lines.filter((line) => isOfKind(line, 'undone'))

/** The landing a commit is or leads to, through each undo between, and how many of them there are, or `null`. */
export function leadOf(
  landings: readonly Landed[],
  undos: readonly TakenBack[],
  commit: string,
): { readonly landed: Landed; readonly undos: number } | null {
  let at = commit
  // Two lines edited by hand may lead to one another.
  for (let count = 0; count <= undos.length; count += 1) {
    const landed = landings.find((one) => one.commit === at)
    if (landed !== undefined) return { landed, undos: count }
    const undone = undos.find(({ revert }) => revert === at)
    if (undone === undefined) return null
    at = undone.landing
  }
  return null
}

/** Opens the item of the landing again and writes the line of the log. */
export function itemPart($: EngineInterface): UndoPart {
  return { name: 'item', run: (undone) => settleItem($, undone) }
}

/** The line comes last, since the next `undo` makes both anew where it is missing. */
async function settleItem($: EngineInterface, undone: Undone): Promise<string | null> {
  const { scope, folder, landing, revert, item } = undone
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind === 'unreadable') return nameFile(work.file)
  const session = work.kind === 'found' ? (findOpenSession(work.value) ?? work.value.sessions.at(-1)) : undefined
  if (session === undefined) return undoPartTexts.noSession

  const told = item === null ? null : await changeItem($, undone, item)
  if (told !== null && !told.isWritten) return told.text
  const about = { folder, session: session.name, conversation: scope.place.conversation }
  const unlogged = endUnwritten(await lineInto($, scope, about, 'undone', { landing, revert }))
  return unlogged === null ? [told?.text, undoPartTexts.logged].filter(Boolean).join(' ') : unlogged.text
}

/**
 * Takes the landing's commit out of the item, or puts it back where an undo was undone. An item that another landing of
 * its own holds stays as it is.
 */
async function changeItem(
  $: EngineInterface,
  { scope, folder, landing, isUndoOfUndo }: Undone,
  { id }: PlannedItem,
): Promise<{ readonly isWritten: boolean; readonly text: string }> {
  const { items: lines } = await readLines($, logFolder(folder), asLogLine)
  const commit = leadOf(landingsIn(lines), undosIn(lines), landing)?.landed.commit
  let landed: string | undefined
  const written = await changeJson($, scope, planFile(folder), asPlan, (old) => {
    const items = old?.items ?? []
    const { landed: was } = items.find((one) => one.id === id) ?? {}
    landed = isUndoOfUndo ? (was ?? commit) : was === commit ? undefined : was
    if (landed === was) return null
    return { items: items.map((one) => (one.id === id ? { ...one, landed } : one)) }
  })
  const unwritten = endUnwritten(written)
  if (unwritten !== null) return { isWritten: false, text: unwritten.text }
  return { isWritten: true, text: landed === undefined ? undoPartTexts.open(id) : undoPartTexts.landed(id, landed) }
}
