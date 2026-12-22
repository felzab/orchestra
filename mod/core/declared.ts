// Which files an item of the plan is about.
import type { PlannedItem } from './records.ts'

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
