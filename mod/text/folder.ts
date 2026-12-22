// What `begin` says of the project's folder. The coordinator reads it and asks the person by it.
import type { FolderLook } from '../core/folder.ts'

const isMissing = 'Git is missing on this computer.'
const install = (command: string): string =>
  `${isMissing} This command installs it. Run it once the person has said yes: ${command}`

/** Rounded down, since it follows "at least". */
const sizeOf = (bytes: number): string =>
  bytes < 1_000_000_000
    ? `${String(Math.floor(bytes / 1_000_000))} MB`
    : `${String(Math.floor(bytes / 100_000_000) / 10)} GB`

export const folderTexts = {
  found: 'The look at this folder found:',
  git: (git: FolderLook['git']): string => `- git: ${git}`,
  /** The values as JSON, since a path may hold any sign. */
  note: ({ kind, ...values }: FolderLook['notes'][number]): string => `- ${kind}: ${JSON.stringify(values)}`,
  /** Whether the limit by size or the one by time ended the walk. */
  cut: (bytes: number): string =>
    `Not all of this folder was looked at. It holds at least ${sizeOf(bytes)}, and a repository further down may be missing here.`,
  install: {
    windows: install('winget install --id Git.Git -e --source winget'),
    macos: install('xcode-select --install'),
    linux: `${isMissing} The person installs it with the package program of their own system.`,
  },
}
