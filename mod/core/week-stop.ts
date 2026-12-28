// Whether the week holds new agents back.

export interface WeekFacts {
  /** The share of the week that is used, in percent. */
  readonly share: number
  /** The person's stop that is in force. */
  readonly stop: number
  /** Whether the person said yes to usage credits for this session. */
  readonly mayUseCredits: boolean
  readonly continueAfterReset: boolean
  /** The share at which the week last held new agents, or `null` once the person has written since. */
  readonly waitsForPerson: number | null
}

/**
 * Below the stop the week holds only where it has begun anew since it last held, and waits for the person's word. Beyond the
 * limit itself nothing goes on but by their yes to usage credits.
 */
export const isHeld = ({ share, stop, mayUseCredits, continueAfterReset, waitsForPerson }: WeekFacts): boolean =>
  share < stop ? !continueAfterReset && waitsForPerson !== null && waitsForPerson >= stop : stop < 100 || !mayUseCredits
