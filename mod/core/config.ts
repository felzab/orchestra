// What can be configured, whose each value is, and which one is in force.
import { notBuilt } from './built.ts'
import type { Touch } from './types.ts'

/** What a change of these values touches: the work as soon as one of them is the project's. */
export function touchOf(names: readonly string[]): Touch {
  return notBuilt(names)
}
