// The head of the order of an agent that checks: what the program reads of it later, apart from the text that the agent gets.
import { headTexts } from '../text/check.ts'

/**
 * The lines of an order's first block, up to the first empty line. Nothing typed can reach it: what the person or Claude
 * wrote stands in a later block.
 */
const headerOf = (order: string): readonly string[] => (order.split(/\r?\n\r?\n/u)[0] ?? '').split(/\r?\n/u)

/** What stands behind these words in the head of an order, or `null` where no line opens with them. */
const behind = (order: string, opening: string): string | null =>
  headerOf(order).find((line) => line.startsWith(opening))?.slice(opening.length).trim() || null

/** The agent in whose place the one of this order goes out, or `null`. */
export const succeedsIn = (order: string): string | null => behind(order, headTexts.succeeds(''))

/**
 * The commit that the order has the agent `name` look at, or `null` where it names none or is another agent's: a file system
 * that ignores case opens the order of `CHECK` for `check`, a name whose record stands nowhere.
 */
export const commitIn = (order: string, name: string): string | null =>
  headerOf(order)[0] === headTexts.agent(name) ? behind(order, headTexts.reads('')) : null

/**
 * The agents whose work came to `name` in turn, itself first, followed back by the line `Succeeds:` of each order. It
 * stops at a name met before and at an order that does not stand.
 */
export function lineOf(
  orders: readonly { readonly name: string; readonly succeeds: string | null }[],
  name: string,
): readonly string[] {
  const line = new Set<string>()
  for (let next: string | null = name; next !== null && !line.has(next);) {
    const current: string = next
    line.add(current)
    next = orders.find((one) => one.name === current)?.succeeds ?? null
  }
  return [...line]
}
