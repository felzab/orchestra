/** What `status` says of files that changed while agents worked. */
import { outsideChangesTexts } from './outside-changes.ts'

export const changedSectionTexts = {
  heading: 'Files that orchestra did not change itself, and it cannot tell who did:',
  line: (agents: readonly string[], paths: readonly string[]): string =>
    `- ${outsideChangesTexts.changed(agents, paths)}`,
}
