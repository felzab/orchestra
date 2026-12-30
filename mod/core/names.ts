// Which names a work may have, and how a text becomes a name.
import { nameTexts } from '../text/store.ts'

/** Why no work can have this name, or `null`. Asked before the name becomes a path. */
export const refuseName = (name: string): string | null => (/^[a-z0-9]+(?:-[a-z0-9]+){0,2}$/.test(name) ? null : nameTexts.form)

/**
 * The name for a work whose own one is taken: the second of `shop` is `shop2`. Behind a digit a letter keeps the two
 * numbers apart, as in `taxes-2026v2`.
 */
export const numberedName = (name: string, number: number): string =>
  number === 1 ? name : `${name}${/\d$/.test(name) ? 'v' : ''}${String(number)}`

/** The SHA-256 of a text as hex digits. */
export async function digestOf(text: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Orchestra's own plugin as Claude Code names it, with where it came from, as `orchestra@inline`. */
export const ownPlugin = /^orchestra(@|$)/

/** The type of the agent that checks a work, by `agents/check.md`. */
export const checkType = 'orchestra:check'

/** The server of Claude Code's page tools, and the name of one of them in a conversation that has them. */
export const pageServer = 'claude-artifacts'
export const pageTool = (name: string): string => `mcp__${pageServer}__${name}`
/** The one that publishes a page. A conversation without it has no page of questions but one on the computer. */
export const publishTool = pageTool('publish_files')
