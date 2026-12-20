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

/**
 * Why the dispatch of an agent of orchestra's is refused, each one sentence for the coordinator, behind "Orchestra refused
 * "Agent"." The first three may be passed; the last two name no way past them.
 */
export const dispatchRefusals = {
  /** For a call with no name, or one that could be no order's, such as one holding a `/`. */
  noName:
    "The call gives no name that an order of orchestra's can bear, and each agent starts by the name of its order: call brief, and make the Agent call it gives as it stands.",
  noOrder: (name: string, path: string): string =>
    `No order for the agent "${name}" can be read at ${path}: call brief, and make the Agent call it gives as it stands.`,
  otherType: (name: string, ordered: string, given: string): string =>
    `The order of "${name}" is for the type ${ordered}, and the call names ${given}: make the Agent call that brief gave, as it stands.`,
  started: (name: string): string =>
    `The agent "${name}" has started already: send it more work with SendMessage, or call brief with after="${name}" for a successor that takes its work up.`,
  /** `value` as JSON, in quotes where it is a text. */
  strongest: (value: string, job: string): string =>
    `The person's entry strongestModelFor stands at ${value}, which does not let an agent on the job "${job}" run on the strongest model: make the call without "model".`,
}
