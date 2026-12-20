/** What the dispatch writes into an agent's prompt. */
export const dispatchTexts = {
  /**
   * The prompt's last line. It names the order as the definitions' own body does, "your order", so that the summary of a
   * compaction keeps the path by which the agent reads its order again.
   */
  orderLine: (path: string): string => `Your order is the file \`${path}\`.`,
}
