// Whether a session may go on with usage credits once the week's allowance is used up. Nothing within a session says
// whether they are switched on, so Claude Code's own report on the usage is asked, which calls no model:
// https://code.claude.com/docs/en/costs, "Check your usage-credits spend"; its form is `SDKUsageReport` of the Agent SDK.
import type { EngineInterface } from 'claude-code'
import { asOneLine } from '../core/order.ts'
import { workFile } from '../core/paths.ts'
import { asWork } from '../core/records.ts'
import type { Call, JsonObject, Scope } from '../core/types.ts'
import { extraUsageTexts } from '../text/extra-usage.ts'
import { readAway } from './away.ts'
import { findLiveSession, type Live } from './holder.ts'
import { findClaude } from './plan-tier.ts'
import { changeJson } from './store.ts'
import { readUsage } from './usage.ts'
import { endUnwritten } from './work.ts'

/** In milliseconds. The report took 5 to 17 seconds on Windows, the longest on a computer with much else to do. */
const limit = 30_000

/**
 * Looks whether usage credits are on, asks the person where they are, keeps the answer in the session's record, and gives
 * the sentence for the reply, or `null` where there is nothing to say. An earlier yes ends first, so that each word of the
 * person's that sets the stop to 100 is asked about anew.
 */
export async function askCredits($: EngineInterface, call: Call): Promise<string | null> {
  const live = await findLiveSession($, call)
  if (live === null) return null
  const unwritten = live.session.mayUseCredits === true ? await keep($, call, live, false) : null
  if (unwritten !== null) return unwritten
  const isOn = await areCreditsOn($)
  if (isOn === null) return extraUsageTexts.unread
  if (!isOn) return null
  if ((await readAway($, call)) !== null) return extraUsageTexts.away
  const week = await readUsage($)
  const question = extraUsageTexts.question(week.kind === 'read' ? week.resetsAt : null)
  // A closed dialog and a run in which nobody can answer arrive as a rejection. No words but the option's are a yes.
  const words = await $.ui.ask(question, [extraUsageTexts.stop, extraUsageTexts.goOn]).catch(() => null)
  if (words !== extraUsageTexts.goOn) {
    const own = words?.trim() ?? ''
    return own === '' || own === extraUsageTexts.stop ? extraUsageTexts.stops : extraUsageTexts.ownWords(asOneLine(own))
  }
  return (await keep($, call, live, true)) ?? extraUsageTexts.goesOn
}

/** Writes the answer into the session's record. It gives why it could not, or `null`. */
async function keep(
  $: EngineInterface,
  scope: Scope,
  { folder, session }: Live,
  mayUseCredits: boolean,
): Promise<string | null> {
  const written = await changeJson($, scope, workFile(folder), asWork, (old) =>
    old === null
      ? null
      : { sessions: old.sessions.map((one) => (one.name === session.name ? { ...one, mayUseCredits } : one)) },
  )
  return endUnwritten(written)?.text ?? null
}

/** `null` where Claude Code gave no limits in time. The rest of what it prints describes the account and is kept nowhere. */
async function areCreditsOn($: EngineInterface): Promise<boolean | null> {
  const options = ['--safe-mode', '--no-session-persistence', '--output-format', 'stream-json', '--verbose']
  try {
    const argv = [await findClaude($), '-p', '/usage', ...options]
    const { exitCode, stdout } = await $.process.run(argv, { timeoutMs: limit })
    if (exitCode !== 0) return null
    const limits = stdout.split('\n').flatMap(limitsIn).at(-1)
    return limits === undefined ? null : (limits.extra_usage as JsonObject | null | undefined)?.is_enabled === true
  } catch {
    return null
  }
}

/** The limits of the account in a line of the output, or none. */
function limitsIn(line: string): readonly JsonObject[] {
  try {
    const { usage_report: report } = JSON.parse(line) as { readonly usage_report?: { readonly rate_limits?: unknown } }
    const limits = report?.rate_limits
    return typeof limits === 'object' && limits !== null ? [limits as JsonObject] : []
  } catch {
    return []
  }
}
