// How the person reads an entry of the ledger or of the project's list, and a page that waits for them.
import { asOneLine } from '../core/one-line.ts'
import { endWaitingTexts } from './end-waiting.ts'

/** A text of the ledger as one sentence of its own. */
export const sentence = (text: string): string => {
  const line = asOneLine(text.trim())
  return /[.!?"]$/.test(line) ? line : `${line}.`
}

/** Who has an entry that no session and not Claude holds: somebody by name, or the address of a report. */
const hasIt = (who: string): string =>
  who.startsWith('http') ? `It is reported at ${who}.` : `${who.slice(0, 1).toUpperCase()}${who.slice(1)} has this.`

/** As many characters stand of what a work left with Claude, where the person reads of it in one line. */
const longest = 120

/** Such a thing on one line. */
export const inBrief = (text: string): string => {
  const line = sentence(text)
  return line.length <= longest ? line : `${line.slice(0, longest).replace(/\s+\S*$/, '')}...`
}

export const entryTexts = {
  /** A page that waits for their answers. `waits` says so and where it is, on one line or several. */
  page: (waits: string, questions: readonly string[]): string =>
    [
      `- ${waits.replaceAll('\n', '\n  ')}`,
      `  ${endWaitingTexts.answer}`,
      ...questions.map((one) => `  - ${sentence(one)}`),
    ].join('\n'),
  /**
   * What the ended work left in the project's list under this name. `holder` is somebody outside, or `null`: no session
   * comes any more, and Claude works on nothing.
   */
  listed: (text: string, holder: string | null, name: string): string =>
    [`- ${sentence(text)}`, ...(holder === null ? [] : [hasIt(asOneLine(holder))]), endWaitingTexts.named(name)].join(' '),
  /** The same of what the person holds. */
  listedYours: (text: string, isQuestion: boolean, name: string): string =>
    [`- ${sentence(text)}`, ...(isQuestion ? [endWaitingTexts.answer] : []), endWaitingTexts.named(name)].join(' '),
}
