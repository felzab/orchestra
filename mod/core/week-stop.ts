// How the week stands to the person's stop where it holds new agents back.

export interface WeekHold {
  /** The share of the week that is used, in percent. */
  readonly share: number
  /** The person's stop that is in force. */
  readonly stop: number
  /** `null` where Claude Code gives none. */
  readonly resetsAt: string | null
}

/**
 * Whether the check of a work that is built to its end still goes out: up to two points above the stop, since the work would
 * else wait for that alone until the week begins anew.
 */
export const hasRoomForCheck = ({ share, stop }: WeekHold): boolean => share <= stop + 2 && share < 100
