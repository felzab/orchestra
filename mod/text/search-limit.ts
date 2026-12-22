// What the model reads of a search that reached its limit.

export const searchTexts = {
  stopped: (seconds: number): string =>
    `The search was stopped after ${String(seconds)} seconds. The setting \`searchTimeLimitSeconds\` sets this limit; a narrower search, or a \`timeout\` of the call's own, also helps.`,
}
