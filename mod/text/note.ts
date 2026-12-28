// What the coordinator reads where `note` is called.

export const noteTexts = {
  /** What a later order for the job of these mishaps holds. Each rule stands on one line. */
  lessons: (rules: readonly string[]): string =>
    ['## What went wrong before in this job', '', 'Keep to each of these:', '', ...rules.map((rule) => `- ${rule}`)].join('\n'),
}
