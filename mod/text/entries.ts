// How the person reads an entry of the ledger or of the project's list, and a page that waits for them.
import { asOneLine } from '../core/one-line.ts'
import { endWaitingTexts } from './end-waiting.ts'

/** A text of the ledger as one sentence of its own. */
export const sentence = (text: string): string => {
  const line = asOneLine(text.trim())
  return /[.!?"]$/.test(line) ? line : `${line}.`
}
export const withoutStop = (text: string): string => sentence(text).replace(/\.$/, '')

/** Who has an entry that no session and not Claude holds: somebody by name, or the address of a report. */
export const hasIt = (who: string): string =>
  who.startsWith('http') ? `It is reported at ${who}.` : `${who.slice(0, 1).toUpperCase()}${who.slice(1)} has this.`

export const entryTexts = {
  /** A page that waits for their answers. `waits` says so and where it is, on one line or several, and `isOver` is whether their work has ended. */
  page: (waits: string, questions: readonly string[], isOver: boolean): string =>
    [
      `- ${waits.replaceAll('\n', '\n  ')}`,
      ...(isOver ? [`  ${endWaitingTexts.answer}`] : []),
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
  /** What a work noted of orchestra itself, which is nothing to do in this project. */
  ownFaults: (count: number, lines: readonly string[]): string =>
    [
      `- ${count === 1 ? '1 note is' : `${String(count)} notes are`} about orchestra itself and not about your project. Nothing of ` +
        'that was sent: `/orchestra:issue` writes a report, and you send it.',
      ...lines.map((one) => `  ${one}`),
    ].join('\n'),
}
