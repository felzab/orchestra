// The headings of the settings, in the list of the set-up and in docs/configuration.md. checks/schema.check.ts compares the
// two. They stand apart from the other texts of the set-up, which need Claude Code's declarations, and a check has none.
import type { configSchema, EntryName } from '../core/config.ts'

export type Group = (typeof configSchema)['properties'][EntryName]['x-group']

export const groupHeadings: Readonly<Record<Group, string>> = {
  week: 'The week',
  sharing: 'What leaves this computer',
  work: 'How the work is done',
  kept: 'What is kept',
  project: 'This project',
}
