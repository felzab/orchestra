// How long an agent may give no sign before somebody looks.

const minute = 60_000

/**
 * Of 9,843 agents no sound one was silent for longer than 16 minutes at work, and none for longer than 81 while it waited
 * for a command of its own.
 */
const longest = { atWork: 20 * minute, waiting: 90 * minute }

/** What an agent waits for once its turn is over, or `null` for one at work. */
export type WaitsFor = 'command' | 'agent' | null

/** Whether an agent gave no sign for too long, by the milliseconds since the last. The agent it waits for is looked at itself. */
export const isTooSilent = (silence: number, waitsFor: WaitsFor): boolean =>
  waitsFor !== 'agent' && silence >= (waitsFor === null ? longest.atWork : longest.waiting)
