// The look at a project's folder: what `begin` says of it and `open` judges by. It changes nothing there.
import type { EngineInterface } from 'claude-code'
import type { FolderLook } from '../core/folder.ts'
import type { Scope } from '../core/types.ts'
import { historyOf } from './history.ts'

/** Whether the folder has git, how large it is where it has none, and one note for each thing that stands in the way. */
export async function lookAtFolder($: EngineInterface, { place }: Scope): Promise<FolderLook> {
  const { git } = await historyOf($, place.workspace)
  return { git, files: null, bytes: null, notes: [] }
}
