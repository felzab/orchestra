// What the dispatch writes into an agent's prompt. Each part stands in a document of its own, in the form of Anthropic's
// "Prompting best practices", section "Long context prompting":
// https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices
export const dispatchTexts = {
  documentsHead: '<documents>\n',
  documentsFoot: '</documents>\n',
  documentHead: (index: number, source: string): string =>
    `<document index="${String(index)}">\n<source>${source}</source>\n<document_content>\n`,
  documentFoot: '</document_content>\n</document>\n',
  /** The source of the goal additions, which names them as the project's own and not orchestra's. */
  goalAdditionsSource: (path: string): string => `${path}, this project's own goals`,
  /**
   * The prompt's last line. It names the order as the definitions' own body does, "your order", so that the summary of a
   * compaction keeps the path by which the agent reads its order again.
   */
  orderLine: (path: string): string => `Your order is the file \`${path}\`.`,
}
