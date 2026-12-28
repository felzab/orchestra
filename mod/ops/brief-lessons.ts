// What went wrong in a job earlier in the session, as a part of each later order for that job.
import type { EngineInterface } from 'claude-code'
import { standingNotes } from '../core/noted.ts'
import { asOneLine } from '../core/one-line.ts'
import { logFolder } from '../core/paths.ts'
import { asLogLine, type LogLine } from '../core/records.ts'
import type { BriefPart } from '../core/types.ts'
import { readLines } from '../io/store.ts'
import { noteTexts } from '../text/note.ts'

/** The newest ones, so that no order grows with the session. */
const most = 5

/** The rules that stand in each order for this job, and the last one that newer ones pushed out, or `null`. */
export function lessonsOf(lines: readonly LogLine[], session: string, job: string) {
  const rules = standingNotes(lines, session)
    .filter((one) => one.note === 'mishap' && one.job === job)
    .flatMap(({ number, rule }) => (typeof rule === 'string' ? [{ number, rule: asOneLine(rule) }] : []))
  return { standing: rules.slice(-most), gone: rules.at(-most - 1) ?? null }
}

export function lessonsPart($: EngineInterface): BriefPart {
  return {
    name: 'lessons',
    applies: () => true,
    text: async ({ job, session, folder }) => {
      // The health block names a part of the log that cannot be read.
      const { items } = await readLines($, logFolder(folder), asLogLine)
      const { standing } = lessonsOf(items, session.name, job)
      return standing.length === 0 ? '' : noteTexts.lessons(standing.map(({ rule }) => rule))
    },
  }
}
