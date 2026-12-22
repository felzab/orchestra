// What setting up git takes in a folder of this size.
import type { FolderNote } from '../core/folder.ts'

/** The size of a folder as the walk through it counted it. */
interface Size {
  readonly bytes: number
  /** Whether the walk stopped at its limit, so that the folder holds more. */
  readonly isCut: boolean
  /** The free bytes of its disk, `null` where nobody could tell. */
  readonly free: number | null
}

/** The note on a folder that takes long or does not fit, or `null`. */
export function sizeNote(size: Size): (FolderNote & { readonly kind: 'large' | 'tooLarge' }) | null
export function sizeNote(): null {
  return null
}
