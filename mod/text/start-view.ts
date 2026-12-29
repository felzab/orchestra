// What `begin` says of the work it goes on with, and of how it was started. The coordinator reads it.
import { onOneLine } from '../core/one-line.ts'
import type { LedgerEntry } from '../core/records.ts'
import { moment } from './holder.ts'

const counted = (count: number, path: string): string => `${String(count)}, named in ${path}`

export const startViewTexts = {
  // How it was started
  nobodyThere:
    'Nobody typed /orchestra:start here: a script did, so nobody can answer. Open no dialog, whatever else stands below ' +
    "or on the start's page, and name in the reply what you would have asked. Go on only where the words of the request themselves say yes beforehand, " +
    'and then as `open` says. Otherwise open no session and send out no agent: say in the reply what "Shall I ' +
    'build this?" would say, and, in that case alone, as its last line /orchestra:start and nothing else.',
  levelSet: (level: string): string => `The person set the level "${level}" for their works.`,

  // A work that waits and is not gone on with
  /** Without it Claude searches the whole data root for them. */
  filesOf: (work: string, folder: string): string =>
    `  The files of "${work}" stand in ${folder}, and reading them does not take the work over.`,

  // The session
  stopStands:
    'Nothing new starts until the person goes on, since their stop stands. They go on by typing /orchestra:start, or by ' +
    'telling you so: then call `stop` with `goOn`.',
  began: (start: string): string => `The session began ${moment(start)}.`,
  /** Those whose start waits for the week or for a free place, or since the person's stop, which may be lifted by now. */
  held: (agents: readonly string[]): string =>
    `These agents wait to go out: ${agents.join(', ')}. Where this answer says to make one of these calls again, make it now. ` +
    'Otherwise orchestra names each once it may go out.',

  /** What ended works left for the project. */
  leftWaits:
    'Still open in this project, left by works that have ended. Once one is done or answered, close it with `settle` by ' +
    'its name:',

  // The open entries
  persons: 'The person has these to do or to answer:',
  undecided: 'Other open questions:',
  /** The person's stand under a heading that says so. */
  entry: ({ id, kind, text, holder }: LedgerEntry): string => {
    const has = holder === 'person' ? '' : holder === 'coordinator' ? ', Claude has it' : `, with: ${holder}`
    return `- ${id} (${kind}${has}): ${onOneLine(text)}`
  },
  entryCount: (heading: string, count: number, folder: string): string => `${heading} ${counted(count, folder)}.`,
}
