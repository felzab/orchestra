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
    `I stopped looking before the end of this folder, which holds at least ${sizeOf(bytes)}. There may be another Git project inside it that I did not find.`,
  /** Behind git's words, which over a `.git` that is half made are those of a folder without one. */
  damaged: (path: string): string => `A damaged Git folder stands at ${path}, and Git cannot use it.`,
  install: {
    windows: install('winget install --id Git.Git -e --source winget'),
    macos: install('xcode-select --install'),
    linux: `${isMissing} The person installs it with the package program of their own system.`,
  },
}
