// Whether the week holds new agents back.

/** How many points above the stop what is left of a session may end. */
const above = 2

export interface WeekFacts {
  /** The share of the week that is used, in percent. */
  readonly share: number
  /** The person's stop that is in force. */
  readonly stop: number
  /** How many agents run. Each counts whole, whatever it has used already. */
  readonly running: number
  /** How many are still to come, or `null` where that is not known. */
  readonly toCome: number | null
  /** The most points any session of the work took for each agent, or `null` where none was measured. */
  readonly rate: number | null
  /** Whether the person said yes to usage credits for this session. */
  readonly mayUseCredits: boolean
  readonly continueAfterReset: boolean
  /** The share at which the week last held new agents, or `null` once the person has written since. */
  readonly waitsForPerson: number | null
}

/**
 * The share at which the session ends at most, or `null` where that lies too far above the stop or cannot be told. Each
 * agent still to come counts twice, for the repairs and second readings that usually follow, and one is always to come,
 * since this is asked where somebody wants to send one out.
 */
export function endAbove({ share, stop, running, toCome, rate }: WeekFacts): number | null {
  if (toCome === null || rate === null) return null
  const end = share + (running + 2 * Math.max(toCome, 1)) * rate
  return end <= Math.min(stop + above, 100) ? end : null
}

/** Below the stop the week holds only where it has begun anew since it last held, and waits for the person's word. */
export function isHeld(facts: WeekFacts): boolean {
  const { share, stop, mayUseCredits, continueAfterReset, waitsForPerson } = facts
  if (share < stop) return !continueAfterReset && waitsForPerson !== null && waitsForPerson >= stop
  return stop === 100 ? !mayUseCredits : endAbove(facts) === null
}
