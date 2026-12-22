// What `begin` says of the project's folder.
import type { EngineInterface } from 'claude-code'
import type { Section } from '../core/types.ts'

export function folderSection($: EngineInterface): Section
export function folderSection(): Section {
  return { name: 'folder', lines: () => Promise.resolve([]) }
}
