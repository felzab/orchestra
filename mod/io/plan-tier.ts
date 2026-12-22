// Which plan the person's account has. Claude Code gives a mod no call for it, so its own command is asked:
// https://code.claude.com/docs/en/cli-reference, `claude auth status`
import type { EngineInterface } from 'claude-code'

/** In milliseconds, for the answer as a whole. It took 0.3 seconds on Windows and 0.6 in WSL. */
const limit = 5000

/** What was answered since the program was loaded, no answer among them. */
let answer: Promise<string | null> | null = null

/**
 * The plan as `planTier` names it, such as `max_20x` for Ultra, or `null` where none comes back: signed out, by an API
 * key, or no answer in time. Each of these is an ordinary state and no fault. Claude Code is asked once while the program
 * stays loaded, and again with `isAnew`.
 */
export function readTier($: EngineInterface, isAnew = false): Promise<string | null> {
  if (isAnew || answer === null) answer = inTime($, askTier($))
  return answer
}

async function askTier($: EngineInterface): Promise<string | null> {
  const { stdout } = await $.process.run([await findClaude($), 'auth', 'status'], { timeoutMs: limit })
  // The answer holds the account's address too, so nothing else of it is kept or named.
  const { planTier } = JSON.parse(stdout) as { readonly planTier?: unknown }
  return typeof planTier === 'string' ? planTier : null
}

/** The program of Claude Code: `claude` where it is on the path, which it is not with the desktop app alone. */
async function findClaude($: EngineInterface): Promise<string> {
  const onPath = 'claude'
  const isThere = await $.process.run([onPath, '--version'], { timeoutMs: limit }).then(
    () => true,
    () => false,
  )
  return isThere ? onPath : ((await $.env.get('CLAUDE_CODE_EXECPATH')) ?? onPath)
}

/** What came back before the limit, and `null` for a call that broke. */
function inTime($: EngineInterface, call: Promise<string | null>): Promise<string | null> {
  return new Promise((resolve) => {
    const timer = $.clock.after(limit, () => {
      resolve(null)
    })
    const end = (tier: string | null): void => {
      timer.cancel()
      resolve(tier)
    }
    call.then(end, () => {
      end(null)
    })
  })
}
