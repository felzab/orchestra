// What is read where a landing changes a path the person keeps from Claude.

export const landingDeniedTexts = {
  denied: (paths: readonly string[]): string =>
    `The person's rules deny Edit on ${paths.map((path) => JSON.stringify(path)).join(', ')}, which this landing ` +
    "changes: it can go on once the agent's branch leaves each of these as the session's branch has it",
}
