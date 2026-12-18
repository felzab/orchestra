// Which parts of a text have the shape of a secret.
import { notBuilt } from './built.ts'

export interface Span {
  readonly start: number
  readonly end: number
}

export function findSecrets(text: string): readonly Span[] {
  return notBuilt(text)
}
