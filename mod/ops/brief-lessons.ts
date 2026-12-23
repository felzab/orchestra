// What went wrong in a job earlier in the session, as a part of each later order for that job.
import type { EngineInterface } from 'claude-code'
import { standingNotes } from '../core/noted.ts'
import { asOneLine } from '../core/order.ts'
import { logFolder } from '../core/paths.ts'
import { asLogLine } from '../core/records.ts'
import type { BriefPart } from '../core/types.ts'
import { readLines } from '../io/store.ts'
import { noteTexts } from '../text/note.ts'

/** The newest ones, so that no order grows with the session. */
const most = 5

export function lessonsPart($: EngineInterface): BriefPart {
  return {
    name: 'lessons',
    applies: () => true,
    text: async ({ job, session, folder }) => {
      // The health block names a part of the log that cannot be read.
      const { items } = await readLines($, logFolder(folder), asLogLine)
      const rules = standingNotes(items, session.name)
        .filter((one) => one.note === 'mishap' && one.job === job)
        .flatMap(({ rule }) => (typeof rule === 'string' ? [asOneLine(rule)] : []))
      return rules.length === 0 ? '' : noteTexts.lessons(rules.slice(-most))
    },
  }
}
