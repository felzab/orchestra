// Which plan the person's account has. Claude Code gives a mod no call for it, so its own command is asked:
// https://code.claude.com/docs/en/cli-reference, `claude auth status`
import type { EngineInterface } from 'claude-code'

/** In milliseconds. The answer took 0.3 seconds on Windows and 0.6 in WSL. */
const limit = 5000

/** What Claude Code said of the plan. `nothing` is no answer in time, or none that can be read. */
type Said = { readonly tier: string | null } | 'nothing' | 'broken off'

/** What was answered since the program was loaded, no plan among it. */
let answer: Promise<string | null> | null = null

/**
 * The plan as `planTier` names it, such as `max_20x` for Ultra, or `null` where none is known: signed out, by an API key,
 * or no answer in time. Each of these is an ordinary state and no fault. Claude Code is asked once while the program stays
 * loaded, and again with `isAnew`, where the plan known before stands if nothing comes back.
 */
export function readTier($: EngineInterface, isAnew = false): Promise<string | null> {
  if (isAnew || answer === null) answer = ask($, answer)
  return answer
}

async function ask($: EngineInterface, earlier: Promise<string | null> | null): Promise<string | null> {
  const said = await inTime($, askClaude($))
  if (typeof said === 'object') return said.tier
  const known = earlier === null ? null : await earlier
  // A call that ended with the handler it was made in says nothing of the plan, so the next reader asks again.
  if (said === 'broken off' && known === null) answer = null
  return known
}

async function askClaude($: EngineInterface): Promise<Said> {
  let printed: string
  try {
    // Longer than `limit`, so that running out of time is never taken for a call that was broken off.
    const init = { timeoutMs: 2 * limit }
    printed = (await $.process.run([await findClaude($), 'auth', 'status'], init)).stdout
  } catch (error) {
    return String(error).includes('failed to start') ? 'nothing' : 'broken off'
  }
  try {
    // It holds the account's address too, so nothing else of it is kept or named.
    const { planTier } = JSON.parse(printed) as { readonly planTier?: unknown }
    return { tier: typeof planTier === 'string' ? planTier : null }
  } catch {
    return 'nothing'
  }
}

/** The Claude Code that runs, whose account counts, and where it does not name itself the one on the path. */
export async function findClaude($: EngineInterface): Promise<string> {
  return (await $.env.get('CLAUDE_CODE_EXECPATH')) ?? 'claude'
}

/** What comes before the limit. `call` never rejects. */
function inTime($: EngineInterface, call: Promise<Said>): Promise<Said> {
  return new Promise((resolve) => {
    const timer = $.clock.after(limit, () => {
      resolve('nothing')
    })
    void call.then((said) => {
      timer.cancel()
      resolve(said)
    })
  })
}
