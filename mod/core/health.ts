// What the health block concludes from what it found.
import type { Issue } from './records.ts'

/** Whether a release of orchestra comes before another. Of a version that is not known nothing is said. */
export function isOlder(version: string, other: string): boolean {
  if (!/^\d+\.\d+\.\d+$/.test(version)) return false
  const [have, wanted] = [version, other].map((text) => text.split('.').map(Number))
  const differences = (have ?? []).map((number, at) => number - (wanted?.[at] ?? 0))
  return (differences.find((difference) => difference !== 0) ?? 0) < 0
}

/** The faults of orchestra's own together, or `null` where there was none. */
export interface FaultCount {
  readonly count: number
  /** The last one's, by which its report is asked for. */
  readonly signature: string
  /** When the last one came up. */
  readonly at: string
  readonly event: string
  /** The operation it came up in, where one was running. */
  readonly operation: string | null
}

export function countFaults(issues: readonly Issue[]): FaultCount | null {
  const last = [...issues].sort((a, b) => Date.parse(a.lastSeen) - Date.parse(b.lastSeen)).at(-1)
  if (last === undefined) return null
  const { event, operation } = last.report.where
  return {
    count: issues.reduce((sum, { count }) => sum + count, 0),
    signature: last.signature,
    at: last.lastSeen,
    event: typeof event === 'string' ? event : '',
    operation: typeof operation === 'string' ? operation : null,
  }
}
