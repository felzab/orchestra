// What is read where a rule of the person's on a file holds in an agent's copy of the project. `original` is that file in
// the folder the session works in.

export const fileRuleTexts = {
  /** For the agent. */
  denied: (path: string, original: string): string =>
    `${path} is a copy of ${original}, which the person's own permission rules keep from Claude.`,
  /** For the person, in Claude Code's question. */
  asks: (path: string, original: string): string =>
    `Your permission rules ask about ${original}, and ${path} is an agent's copy of it.`,
}
