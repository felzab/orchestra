// Where what an ended work left open stands.
import type { EngineInterface } from 'claude-code'
import { keyOf, waitingFolder } from '../core/paths.ts'
import type { Place } from '../core/types.ts'
import { mainCheckoutOf } from './own-places.ts'

/**
 * The folder of the waiting list. A linked worktree and its main checkout have one list, so that what a work left in a
 * worktree is still found once that worktree is gone. Where git refuses to read the folder, it throws, since
 * under another key an entry would be lost. On a computer without git nothing tells a linked worktree, which then has a
 * list of its own.
 */
export async function waitingPlace($: EngineInterface, place: Place): Promise<string> {
  return waitingFolder(place.roots, await keyOf(await mainCheckoutOf($, place.workspace)))
}
