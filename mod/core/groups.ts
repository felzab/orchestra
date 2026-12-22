/** So many calls of Claude Code run side by side. More take memory for each, and the last outlasts its own time limit. */
const atOnce = 50

/** What `take` gives for each of them, in their order. A project can hold tens of thousands of files. */
export async function takeInGroups<T, R>(all: readonly T[], take: (one: T) => Promise<R>): Promise<readonly R[]> {
  const taken: R[] = []
  for (let at = 0; at < all.length; at += atOnce) {
    taken.push(...(await Promise.all(all.slice(at, at + atOnce).map(take))))
  }
  return taken
}
