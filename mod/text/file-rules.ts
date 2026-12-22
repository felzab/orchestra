// What is read where a rule of the person's on a file holds in an agent's copy of the project. `original` is that file in
// the folder the session works in.

export const fileRuleTexts = {
  /** For the agent. */
  denied: (path: string, original: string): string =>
    `The person's own permission rules forbid this for ${original}, and ${path} is a copy of it.`,
  /** For the person, in Claude Code's question. */
  asks: (path: string, original: string): string =>
    `One of your permission rules says to ask you first about ${original}. An agent wants to use its own copy of that file: ${path}.`,
}
