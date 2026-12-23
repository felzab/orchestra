// What an undo takes back beside the files.
import type { EngineInterface } from 'claude-code'
import { logFolder, planFile } from '../core/paths.ts'
import { asLogLine, asPlan, isOfKind, type LogFields, type LogLine } from '../core/records.ts'
import type { Scope, UndoPart, Written } from '../core/types.ts'
import { isIn } from '../io/git.ts'
import { lineInto } from '../io/log.ts'
import { changeJson, readLines } from '../io/store.ts'
import { endUnwritten } from '../io/work.ts'
import { undoPartTexts } from '../text/undo-parts.ts'

type Undone = Parameters<UndoPart['run']>[0]
export type Landed = LogFields<'landed'>
export type TakenBack = LogFields<'undone'>

export const landingsIn = (lines: readonly LogLine[]): readonly Landed[] =>
  lines.filter((line) => isOfKind(line, 'landed'))
export const undosIn = (lines: readonly LogLine[]): readonly TakenBack[] =>
  lines.filter((line) => isOfKind(line, 'undone'))

/**
 * The landing a commit is or leads to, through each undo between, and how many of them there are, or `null`. An undo leads
 * to several where it took back a change of several commits, which the coordinator made itself.
 */
export function leadOf(
  landings: readonly Landed[],
  undos: readonly TakenBack[],
  commit: string,
): { readonly landed: readonly [Landed, ...Landed[]]; readonly undos: number } | null {
  let at: readonly string[] = [commit]
  // Two lines edited by hand may lead to one another.
  for (let count = 0; count <= undos.length; count += 1) {
    const [first, ...others] = landings.filter((one) => at.includes(one.commit))
    if (first !== undefined) return { landed: [first, ...others], undos: count }
    at = undos.filter(({ revert }) => at.includes(revert)).map(({ landing }) => landing)
  }
  return null
}

/** Whether a commit is not taken back, by the log's undos: one that was taken back in its turn counts no more. */
export const isStanding = (undos: readonly TakenBack[], commit: string): boolean =>
  // The undo of an undo comes behind it, so the walk ends whatever a hand wrote there.
  !undos.some(({ landing, revert }, at) => landing === commit && isStanding(undos.slice(at + 1), revert))

/**
 * These commits, the newest first. They are given as the log has them, where two of one change can stand the other way
 * round, since the coordinator may record the older one later.
 */
export async function newestFirst(
  $: EngineInterface,
  folder: string,
  commits: readonly string[],
): Promise<readonly string[]> {
  const sorted: string[] = []
  for (const commit of commits) {
    let at = 0
    for (const other of sorted) {
      // Of a commit git does not know any more the log's order counts.
      if (!(await isIn($, folder, commit, other, 'no'))) break
      at += 1
    }
    sorted.splice(at, 0, commit)
  }
  return sorted
}

/** Gives the plan's item its newest landing that stands, or none, and says which. */
export async function settleLanded(
  $: EngineInterface,
  scope: Scope,
  folder: string,
  item: string,
  landings: readonly Landed[],
  undos: readonly TakenBack[],
): Promise<{ readonly written: Written; readonly landed: string | undefined }> {
  const own = landings.filter((one) => one.item === item && isStanding(undos, one.commit))
  const [landed] = await newestFirst(
    $,
    scope.place.workspace,
    own.map(({ commit }) => commit),
  )
  return { written: await noteLanded($, scope, planFile(folder), item, landed), landed }
}

/** Gives the plan's item the commit, or takes the one it has, in the plan as it stands at each try. */
export function noteLanded(
  $: EngineInterface,
  scope: Scope,
  path: string,
  id: string,
  landed: string | undefined,
): Promise<Written> {
  return changeJson($, scope, path, asPlan, (old) => {
    const items = old?.items ?? []
    if (!items.some((item) => item.id === id && item.landed !== landed)) return null
    return { items: items.map((item) => (item.id === id ? { ...item, landed } : item)) }
  })
}

/** Opens the item of the landing again and writes the line of the log. */
export function itemPart($: EngineInterface): UndoPart {
  return { name: 'item', run: (undone) => settleItem($, undone) }
}

/**
 * The item gets the newest landing of its own that still stands once this undo counts, or none. The line comes last, since
 * the next `undo` makes both anew where it is missing.
 */
async function settleItem($: EngineInterface, undone: Undone): Promise<string | null> {
  const { scope, folder, session, landing, revert, item } = undone
  let told: string | null = null
  if (item !== null) {
    const { items: lines } = await readLines($, logFolder(folder), asLogLine)
    const undos = [...undosIn(lines), { landing, revert }]
    const { written, landed } = await settleLanded($, scope, folder, item.id, landingsIn(lines), undos)
    const unwritten = endUnwritten(written)
    if (unwritten !== null) return unwritten.text
    told = landed === undefined ? undoPartTexts.open(item.id, item.title) : undoPartTexts.landed(item.id, landed)
  }
  const about = { folder, session, conversation: scope.place.conversation }
  const unlogged = endUnwritten(await lineInto($, scope, about, 'undone', { landing, revert }))
  return unlogged === null ? [told, undoPartTexts.logged].filter(Boolean).join(' ') : unlogged.text
}
