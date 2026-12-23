// What the coordinator reads where `note` is called.

const quoted = (names: readonly string[]): string => names.map((name) => `"${name}"`).join(', ')

export const noteTexts = {
  // The fields
  kind:
    'most-important: the one thing the next session must know. mishap: something went wrong or could have gone better. ' +
    'rejected: a way that was looked at and not taken. by-hand: work done by hand while an operation was broken. ' +
    'unasked: something done that nobody ordered. savings: a change that a reading of the plan for savings proposed.',
  text: 'What happened, on one line, and only what no file says. For by-hand: the operation, what was done and the evidence.',
  details: {
    mechanism: 'For a mishap: how it came about, on one line.',
    cost: 'For a mishap: what it cost, on one line.',
    rule: 'For a mishap: the rule it leaves, on one line.',
    reason: 'For rejected: why the way was not taken, on one line.',
    reopenedBy: 'For rejected: what would make it worth another look, on one line.',
    fate: 'For savings: applied, asked, or "refused: " with the reason, on one line.',
  },
  job:
    'For a mishap that a later agent could repeat, as where the same fault came in a second part: the job of that agent. ' +
    'Each later order for this job in this session then holds the rule, so it has to hold for every part.',
  replaces: 'The number of an earlier entry of this session whose place this one takes.',

  // A call that is refused, each a clause in lower case without a full stop
  missing: (kind: string, field: string): string => `"${field}" is missing, which the kind "${kind}" needs`,
  foreign: (kind: string, field: string): string => `"${field}" is no field of the kind "${kind}"`,

  // What it answers
  noted: (number: number, replaces: number | undefined): string =>
    `Entry ${String(number)} is noted${replaces === undefined ? '' : ` in the place of entry ${String(replaces)}`}.`,
  noSession: 'No session of a work is open in this conversation, so nothing was noted.',
  /** `standing` holds the numbers that may be named. */
  notStanding: (replaces: number, standing: readonly number[]): string =>
    `Nothing was noted: ${String(replaces)} is no entry of this session that still stands. ` +
    (standing.length === 0 ? 'None stands.' : `These stand: ${standing.join(', ')}.`),
  maskedIn: (fields: readonly string[]): string => `It was taken out of ${quoted(fields)}.`,

  /** `gone` is the number of the entry whose rule newer ones pushed out. */
  rulesFor: (job: string, rules: readonly { readonly number: number; readonly rule: string }[], gone: number | null): string =>
    `Each later order for ${job} holds the rule of ${rules.map(({ number, rule }) => `entry ${String(number)} ("${rule}")`).join(', ')}` +
    `${gone === null ? '' : `, and that of entry ${String(gone)} no more`}. A new entry with "replaces" takes one out.`,

  /** What a later order for the job of these mishaps holds. Each rule stands on one line. */
  lessons: (rules: readonly string[]): string =>
    ['## What went wrong before in this job', '', 'Keep to each of these:', '', ...rules.map((rule) => `- ${rule}`)].join('\n'),
}

/** What an entry can hold beside its text, by the kind. */
export type DetailField = keyof typeof noteTexts.details

/** The names of the steps, as the answer gives them where one breaks. */
export const noteSteps = {
  maskTexts: 'take secrets out of the entry',
  readEntries: 'read what was noted before',
  writeEntry: 'write the entry into the log',
}
