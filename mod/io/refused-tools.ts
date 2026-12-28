// The tools of orchestra's that Claude Code refused as this session started.

/** A tool that Claude Code did not take, above all where a company allows none. */
export interface RefusedTool {
  readonly operation: string
  /** What Claude Code said, which is shown as a quotation. */
  readonly reason: string
}

let refused: readonly RefusedTool[] = []

export const refusedTools = (): readonly RefusedTool[] => refused

export function noteRefusedTools(found: readonly RefusedTool[]): void {
  refused = found
}
