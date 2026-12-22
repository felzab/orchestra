// A landing that changes a path the person keeps from Claude.
import type { EngineInterface } from 'claude-code'
import { takeInGroups } from '../core/groups.ts'
import type { LandingCheck } from '../core/types.ts'
import { ruleFor } from '../io/deny-rules.ts'
import { landingDeniedTexts } from '../text/landing-denied.ts'

/**
 * Names each path of the landing that the person's rules deny to `Edit`. What the project's steps alone changed is not
 * asked about, since the person allowed their commands.
 */
export function deniedCheck($: EngineInterface): LandingCheck {
  return {
    name: 'denied paths',
    isPassable: false,
    ask: async ({ scope, paths }) => {
      const faults: unknown[] = []
      const rules = await takeInGroups(paths, (path) =>
        ruleFor($, 'change', `${scope.place.workspace}/${path}`).catch((error: unknown) => void faults.push(error)),
      )
      const denied = paths.filter((_path, index) => rules[index] === 'deny')
      if (denied.length > 0) return landingDeniedTexts.denied(denied)
      // A question that failed hides no path that is denied, and counts only where none is.
      if (faults.length > 0) throw faults[0]
      return null
    },
  }
}
