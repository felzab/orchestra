// Which files an item of the plan is about.
import type { PlannedItem } from './records.ts'

/**
 * Whether what the item changes goes into Git. Drafts in the work's own `design/` and `specs/` do not, and their paths alone
 * are absolute: `plan` takes no other such path.
 */
export const goesIntoGit = ({ paths }: Pick<PlannedItem, 'paths'>): boolean => paths.some((path) => !/^(?:[A-Za-z]:)?[\\/]/.test(path))

/** Whether the item holds drafts, which go into no commit. What is about no file at all holds none. */
export const isDrafts = (item: Pick<PlannedItem, 'paths'>): boolean => item.paths.length > 0 && !goesIntoGit(item)

/** Whether the item names this path or a folder above it. */
export function isDeclared({ paths }: Pick<PlannedItem, 'paths'>, path: string): boolean {
  const plain = (one: string): string =>
    one
      .replaceAll('\\', '/')
      .split('/')
      .filter((part) => part !== '' && part !== '.')
      .join('/')
  return paths.map(plain).some((declared) => declared === '' || path === declared || path.startsWith(`${declared}/`))
}
