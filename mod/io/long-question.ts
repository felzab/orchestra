// A question to the person about a list that may be longer than Claude Code's dialog takes.
import type { EngineInterface } from 'claude-code'

/** The longest question Claude Code takes, in characters: it refuses one of 2,001 before the dialog opens (2.1.354). */
const longest = 2000

interface LongQuestion {
  /** The question with the whole list in it. */
  readonly whole: string
  /** The list alone, as it stands in the conversation where `whole` is too long. */
  readonly list: string
  /** How many entries the list has. */
  readonly count: number
  /** The question with so many of the entries in it, which says that the whole list stands above. */
  readonly short: (shown: number) => string
}

type Asked =
  | { readonly kind: 'answered'; readonly words: string }
  | { readonly kind: 'closed' }
  /** `reason` is Claude Code's own words. */
  | { readonly kind: 'notOpened'; readonly reason: string }

/** Asks the person, who has the whole list before them: in the question, or in the conversation just above it. */
export async function askWhole(
  $: EngineInterface,
  { whole, list, count, short }: LongQuestion,
  options: string[] | { readonly options: readonly string[]; readonly header: string },
): Promise<Asked> {
  let question = whole
  if (whole.length > longest) {
    showLines($, list)
    let shown = count
    while (shown > 0 && short(shown).length > longest) shown -= 1
    question = short(shown)
  }
  try {
    return { kind: 'answered', words: await $.ui.ask(question, options) }
  } catch (error) {
    // A dialog that the person closes arrives as a rejection, as one that Claude Code did not open: in don't-ask mode, or
    // where nobody can answer.
    const reason = String(error).replace(/^.*?\$\.[\w.]+: /s, '')
    return reason.includes("The user doesn't want") ? { kind: 'closed' } : { kind: 'notOpened', reason }
  }
}

/**
 * Puts a text into the conversation, which the model is never sent. A terminal draws a line break within one call as an
 * unknown sign, and of a line the first 2,000 characters. A sign outside the basic plane counts as two.
 */
export function showLines($: EngineInterface, text: string): void {
  for (const line of text.match(/.{1,1000}/gu) ?? []) $.ui.log(line)
}
