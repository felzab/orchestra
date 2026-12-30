// The record of a work that the tests of the mod and scripts/page-test.ts both begin from. It loads types alone, since Node knows
// no `claude-code/testing`.
import type { Work } from '../mod/core/work.ts'

export const me = 'this-conversation'
export const data = '/home/ada/.local/share/orchestra'
/** The shared `now`, as a record holds it. */
export const at = '2026-01-02T03:04:05.000Z'

/** The record of the work `shop` that this conversation builds in `/shop`, with `change` in it. */
export const workRecord = (change: Partial<Work> = {}): Work => ({
  format: 2,
  name: 'shop',
  folder: '/shop',
  kind: 'build',
  conversations: [me],
  title: null,
  level: 'simple',
  beganAt: at,
  wishAt: at,
  workedAt: at,
  from: null,
  stoodOn: null,
  checks: [],
  gateAt: null,
  gateSeconds: null,
  settings: {},
  mayUseCredits: null,
  awaySince: null,
  told: [],
  stoppedAt: null,
  weekAt: null,
  endedAt: null,
  isGivenUp: false,
  nextStage: null,
  leftToDo: null,
  ...change,
})
