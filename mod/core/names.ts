// Which names a work and its sessions may have.
import { nameTexts } from '../text/names.ts'
import { ownFolders } from './files.ts'

/** Why no work can have this name, whatever there is already, or `null`. Asked before the name becomes a path. */
export function refuseName(name: string): string | null {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+){0,2}$/.test(name)) return nameTexts.form
  return ownFolders.includes(name) ? nameTexts.own(name) : null
}

/**
 * The name for a work whose own one is taken: the second of `shop` is `shop2`, without a hyphen, since `shop-2` is the second
 * session of `shop`. Behind a digit a letter keeps the two numbers apart, as in `taxes-2026v2`.
 */
export const numberedName = (name: string, number: number): string =>
  number === 1 ? name : `${name}${/\d$/.test(name) ? 'v' : ''}${String(number)}`

/** Orchestra's own plugin as Claude Code names it, with where it came from, as `orchestra@inline`. */
export const ownPlugin = /^orchestra(@|$)/
