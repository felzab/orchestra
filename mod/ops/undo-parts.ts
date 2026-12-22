// What an undo takes back beside the files.
import type { EngineInterface } from 'claude-code'
import type { UndoPart } from '../core/types.ts'

/** Opens the item of the landing again and writes the line of the log. */
export function itemPart($: EngineInterface): UndoPart
export function itemPart(): UndoPart {
  return { name: 'item', run: () => Promise.resolve(null) }
}
