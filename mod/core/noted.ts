// What was noted for the note a session leaves.
import { isOfKind, type LogFields, type LogLine } from './records.ts'

/** The entries of this session that no later one replaces, in their order. `lines` are those of the work's whole log. */
export function standingNotes(lines: readonly LogLine[], session: string): readonly LogFields<'noted'>[] {
  const noted = lines.filter((line) => isOfKind(line, 'noted'))
  const replaced = new Set(noted.map(({ replaces }) => replaces))
  return noted.filter((line) => line.session === session && !replaced.has(line.number))
}
