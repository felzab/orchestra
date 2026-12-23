/** What opens the statement of a line in a specification whose requirement is built no more. */
export const lineTexts = {
  notBuilt: (amendment: string): string => `Not built, by ${amendment}: `,
  dropped: (ruling: number): string => `Given up, by ruling ${String(ruling)}: `,
}
