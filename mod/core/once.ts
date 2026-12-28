/** Asks at the first call alone and gives each later one the same answer, a failure too. */
export function once<T>(read: () => Promise<T>): () => Promise<T> {
  let answer: Promise<T> | null = null
  return () => (answer ??= read())
}
