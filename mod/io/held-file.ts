// The file that another program holds open, as git names it.

/** Its path from what git printed, or `null` where git failed for another reason. */
export function heldFileIn(stderr: string): string | null
export function heldFileIn(): string | null {
  return null
}
