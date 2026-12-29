// How the week stands to the person's stop, and whether it holds new agents back.

export interface WeekFacts {
  /** The share of the week that is used, in percent. */
  readonly share: number
  /** The person's stop that is in force. */
  readonly stop: number
  /** Whether they said yes to paid use above the limit for this work. */
  readonly mayUseCredits: boolean
  readonly continueAfterReset: boolean
  /** The share at which the week last held new agents, or `null` once the person has written since. */
  readonly waitsForPerson: number | null
}

/** How the week stands to the stop of a work. */
export interface WeekStand extends Pick<WeekFacts, 'share' | 'stop' | 'continueAfterReset'> {
  /** `null` where Claude Code gives none. */
  readonly resetsAt: string | null
  readonly isHeld: boolean
  /** Milliseconds to the reset, or `null` where it lies further ahead than the program waits for it. */
  readonly untilReset: number | null
}

/**
 * Below the stop the week holds only where it has begun anew since it last held, and waits for the person's word. Beyond the
 * limit itself nothing goes on but by their yes to paid use.
 */
export const isHeld = ({ share, stop, mayUseCredits, continueAfterReset, waitsForPerson }: WeekFacts): boolean =>
  share < stop ? !continueAfterReset && waitsForPerson !== null && waitsForPerson >= stop : stop < 100 || !mayUseCredits

/**
 * Whether the check of a work that is built to its end still goes out: up to two points above the stop, since the work would
 * else wait for that alone until the week begins anew. It is asked only where the stop is reached.
 */
export const hasRoomForCheck = ({ share, stop }: Pick<WeekFacts, 'share' | 'stop'>): boolean => share <= stop + 2 && share < 100
