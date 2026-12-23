// Makes the page a session leaves for the next from what was noted in it.
import type { EngineInterface } from 'claude-code'
import { standingNotes } from '../core/noted.ts'
import { noteFile } from '../core/paths.ts'
import type { LogFields } from '../core/records.ts'
import type { EndFacts, EndPart } from '../core/types.ts'
import { writeText } from '../io/store.ts'
import { endUnwritten } from '../io/work.ts'
import { endNoteTexts, writePage } from '../text/end-note.ts'
import { detailFields } from './note.ts'

/** The most the page may take, in bytes. */
const most = 6000

export function noteParts($: EngineInterface): readonly EndPart[] {
  return [{ kind: 'bar', name: writePage, ask: (facts) => writeNote($, facts) }]
}

/** Writes the page anew at each call, so that an entry noted or replaced since stands in it. */
async function writeNote(
  $: EngineInterface,
  { call, folder, session, next, lines }: EndFacts,
): Promise<string | null> {
  if (next === null) return null
  const entries = standingNotes(lines, session.name)
  const parts = endNoteTexts.headings.flatMap(([kind, heading]) => {
    const its = entries.filter(({ note }) => note === kind)
    return its.length === 0 ? [] : [[heading, '', ...its.map(asText)].join('\n')]
  })
  const page = `${[endNoteTexts.title(session.name), ...(parts.length === 0 ? [endNoteTexts.nothing] : parts)].join('\n\n')}\n`
  const size = sizeOf(page)
  if (size > most) {
    const longest = entries
      .filter(({ note }) => note !== 'unasked')
      .map((entry) => ({ number: entry.number, size: sizeOf(asText(entry)) }))
      .sort((one, other) => other.size - one.size)
      .slice(0, 2)
    return endNoteTexts.tooLong(session.name, size, most, longest)
  }
  return endUnwritten(await writeText($, call, noteFile(folder, session.name), page))?.text ?? null
}

const sizeOf = (text: string): number => new TextEncoder().encode(text).length

function asText(entry: LogFields<'noted'>): string {
  const details = detailFields.flatMap((field) => {
    const text = entry[field]
    return typeof text === 'string' ? [endNoteTexts.detail(endNoteTexts.details[field], text)] : []
  })
  return [endNoteTexts.entry(entry.number, entry.text), ...details].join('\n')
}
