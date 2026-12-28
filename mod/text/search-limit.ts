// What the model reads of a search that reached its limit.

export const searchTexts = {
  stopped: (seconds: number): string =>
    `The search was stopped after ${String(seconds)} seconds, so what it found is not complete. Search fewer folders, or give this one search more time with \`timeout\`. The setting \`searchTimeLimitSeconds\` changes the limit for every search, but not in auto or plan mode.`,
}
