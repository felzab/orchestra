// Questions to the person about a list that may be longer than Claude Code's dialog takes.
import type { EngineInterface } from 'claude-code'
import { partTexts } from '../text/long-question.ts'

/** The longest question Claude Code takes, in characters: it refuses one of 2,001 before the dialog opens (2.1.354). */
const longest = 2000

type Asked =
  | { readonly kind: 'answered'; readonly words: string }
  | { readonly kind: 'closed' }
  /** `reason` is Claude Code's own words. */
  | { readonly kind: 'notOpened'; readonly reason: string }

interface ShortQuestion {
  /** The question with the whole list in it. */
  readonly whole: string
  /** How many entries the list has. */
  readonly count: number
  /** The question with so many of the entries in it, which says how the person gets to the others. */
  readonly short: (shown: number) => string
}

/** Asks about a list that the person can have as an answer: the question names as many of the entries as fit. */
export function askShort($: EngineInterface, { whole, count, short }: ShortQuestion, options: string[]): Promise<Asked> {
  let shown = count
  let question = whole
  while (question.length > longest && shown >= 0) question = short(shown--)
  return ask($, question, options)
}

interface Listed {
  /** What stands above the list, and below it: each with the line breaks that part it from the list. */
  readonly above: string
  readonly below: string
  readonly entries: readonly string[]
  /** The answers, of which one part of several offers none but `no`, since they rest on the whole list. */
  readonly options: readonly string[]
  /** The answer by which nothing happens, for a question that has one among `options` or gets one in its earlier parts. */
  readonly no: string
  readonly header?: string
}

/**
 * Asks about a list that the person has to see whole before they answer. One that is too long for a dialog comes in several,
 * one behind the other, and the last alone offers the answers. The program shows each part itself: what a call of Claude's
 * answers reaches the person only as far as Claude repeats it, and what `$.ui.log` shows stands in the desktop app as loose
 * lines.
 */
export async function askInParts($: EngineInterface, { above, below, entries, options, no, header }: Listed): Promise<Asked> {
  const put = (question: string, offered: readonly string[]): Promise<Asked> =>
    ask($, question, header === undefined ? [...offered] : { options: offered, header })
  const whole = `${above}${entries.join('\n')}${below}`
  if (whole.length <= longest) return put(whole, options)

  const room = longest - above.length - below.length - partTexts.last(99).length - partTexts.more(98, 99).length
  // Where the rest alone fills a dialog, Claude Code refuses the question, which is no answer.
  const parts = partsOf(entries, Math.max(room, 200))
  for (const [index, part] of parts.slice(0, -1).entries()) {
    const asked = await put(`${above}${part}${partTexts.more(index + 1, parts.length)}`, [partTexts.next, no])
    const isYes = asked.kind === 'answered' && options.some((one) => one !== no && one === asked.words.trim())
    // Who types an answer of the last part has not seen that part yet.
    if (!isYes && !(asked.kind === 'answered' && asked.words === partTexts.next)) return asked
  }
  return put(`${above}${parts.at(-1) ?? ''}${partTexts.last(parts.length)}${below}`, options)
}

/** The entries as texts of at most so many characters each. One that is longer by itself is cut, with a sign on both sides. */
function partsOf(entries: readonly string[], room: number): readonly string[] {
  const parts: string[] = []
  for (const entry of entries) {
    const last = parts.at(-1)
    if (last !== undefined && last.length + 1 + entry.length <= room) {
      parts[parts.length - 1] = `${last}\n${entry}`
      continue
    }
    let rest = entry
    while (rest.length > room) {
      const cut = rest.slice(0, room - 2 * partTexts.cut.length - 2).replace(/[\uD800-\uDBFF]$/, '')
      parts.push(`${cut} ${partTexts.cut}`)
      rest = `${partTexts.cut} ${rest.slice(cut.length)}`
    }
    parts.push(rest)
  }
  return parts
}

async function ask($: EngineInterface, question: string, options: Parameters<EngineInterface['ui']['ask']>[1]): Promise<Asked> {
  try {
    return { kind: 'answered', words: await $.ui.ask(question, options) }
  } catch (error) {
    // A dialog that the person closes arrives as a rejection, as one that Claude Code did not open: in don't-ask mode, or
    // where nobody can answer.
    const reason = String(error).replace(/^.*?\$\.[\w.]+: /s, '')
    return reason.includes("The user doesn't want") ? { kind: 'closed' } : { kind: 'notOpened', reason }
  }
}
