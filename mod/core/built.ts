/** The body of a function whose slice has not built it yet. No release holds a call of it. */
export function notBuilt(...given: readonly unknown[]): never
export function notBuilt(): never {
  throw new Error('not built yet')
}
