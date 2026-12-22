// Where what an ended work left open stands.
import type { EngineInterface } from 'claude-code'
import { keyOf, waitingFolder } from '../core/paths.ts'
import type { Place } from '../core/types.ts'
import { mainCheckoutOf } from './own-places.ts'

/**
 * The folder of the waiting list. A linked worktree and its main checkout have one list, so that what a work left in a
 * worktree is still found once that worktree is gone. Where git cannot say which the main checkout is, it throws: under
 * another key an entry would be lost.
 */
export async function waitingPlace($: EngineInterface, place: Place): Promise<string> {
  return waitingFolder(place.roots, await keyOf(await mainCheckoutOf($, place.workspace)))
}
