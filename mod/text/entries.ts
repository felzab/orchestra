// How the person reads an entry of the ledger or of the project's list, and a page that waits for them.
import { asOneLine } from '../core/one-line.ts'
import type { LedgerEntry } from '../core/records.ts'
import { endWaitingTexts, namedAtMost } from './end-waiting.ts'

/** A text of the ledger as one sentence of its own. */
export const sentence = (text: string): string => {
  const line = asOneLine(text.trim())
  return /[.!?"]$/.test(line) ? line : `${line}.`
}
export const withoutStop = (text: string): string => sentence(text).replace(/\.$/, '')

/** Who has an entry that no session and not Claude holds: somebody by name, or the address of a report. */
const hasIt = (who: string): string =>
  who.startsWith('http') ? `It is reported at ${who}.` : `${who.slice(0, 1).toUpperCase()}${who.slice(1)} has this.`

/** The same of several things. */
const hasThem = (who: string): string => (who.startsWith('http') ? `They are reported at ${who}.` : `\`${who}\` has them.`)

/** As many characters stand of a finding in a list of which only the first few are named. */
const longest = 120

/** A finding on one line of such a list, without the place in a file that `judge` puts behind it. */
export const inBrief = (text: string): string => {
  const line = asOneLine(text.trim()).replace(/ \([^()]* :: .*\)$/, '')
  return line.length <= longest ? sentence(line) : `${line.slice(0, longest).replace(/\s+\S*$/, '')}...`
}

type Listed = Pick<LedgerEntry, 'kind' | 'holder' | 'text' | 'class'>

/**
 * The lines on what ended works left. Each entry stands by itself, but of one holder's findings, where they are many, only
 * the first few of those rated important do, behind the number of all. What is no finding, as a question or a step, is always
 * named, and so is a finding that nobody has weighed, which may matter.
 */
export function listLeftEntries<T extends Listed>(entries: readonly T[], name: (entry: T) => string): readonly string[] {
  const counts = new Map<string, number>()
  const isWeighed = ({ kind, class: weight }: Listed): boolean => kind === 'finding' && weight !== undefined
  for (const entry of entries) if (isWeighed(entry)) counts.set(entry.holder, (counts.get(entry.holder) ?? 0) + 1)
  const many = [...counts].filter(([, count]) => count > namedAtMost).map(([holder]) => holder)
  const isOfMany = (entry: Listed): boolean => isWeighed(entry) && many.includes(entry.holder)
  return [
    ...entries.filter((entry) => !isOfMany(entry)).map(name),
    ...many.map((holder) => sayMany(holder, entries.filter((entry) => isOfMany(entry) && entry.holder === holder))),
  ]
}

/** The many findings of one holder. Each agent files what it finds, so several of them can be one fault, and nothing says which. */
function sayMany(holder: string, findings: readonly Listed[]): string {
  const important = findings.filter((one) => one.class === 'important')
  const named = important.slice(0, namedAtMost).map(({ text }) => `  - ${inBrief(text)}`)
  const rest = findings.length - important.length
  const isOutside = holder !== 'person' && holder !== 'coordinator'
  const whose = isOutside ? hasThem(asOneLine(holder)) : 'Nobody works on them now: if you want some repaired, type `/orchestra:start` and say which.'
  const what = `${String(findings.length)} findings of agents are still open, and some may be about the same fault. ${whose}`
  if (important.length === 0) return `- ${what} None of them is rated important.`
  const rated = `${String(important.length)} of them ${important.length === 1 ? 'is' : 'are'} rated important`
  const isCut = important.length > named.length
  return [
    `- ${what} ${rated}${isCut ? `, and all of these matter equally. Here are the ${String(namedAtMost)} that were found first:` : ':'}`,
    ...named,
    ...(rest === 0 ? [] : [`  The remaining ${String(rest)} ${rest === 1 ? 'is' : 'are'} not rated important.`]),
  ].join('\n')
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
  /** What a work noted of orchestra itself, which is nothing to do in this project. */
  ownFaults: (count: number, lines: readonly string[]): string =>
    [
      `- ${count === 1 ? '1 note is' : `${String(count)} notes are`} about orchestra itself and not about your project. Nothing of ` +
        'that was sent: `/orchestra:issue` writes a report, and you send it.',
      ...lines.map((one) => `  ${one}`),
    ].join('\n'),
}
