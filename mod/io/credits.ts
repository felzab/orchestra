// Paid use above the weekly limit, which only the person's yes allows. Nothing within a session says whether it is switched
// on, so Claude Code's own report on the usage is asked, which calls no model:
// https://code.claude.com/docs/en/costs, "Check your usage-credits spend"; its form is `SDKUsageReport` of the Agent SDK.
import type { EngineInterface } from 'claude-code'
import { asOneLine } from '../core/one-line.ts'
import type { Work } from '../core/work.ts'
import { creditTexts, onToLimit } from '../text/week.ts'
import { findClaude } from './plan-tier.ts'
import { readSettings } from './settings.ts'
import { changeWork } from './store.ts'
import { readWeek } from './usage.ts'

/** In milliseconds. The report took 5 to 17 seconds on Windows, the longest on a computer with much else to do. */
const limit = 30_000

/**
 * Asks them, where the account has it switched on and the work is to run to the limit, keeps the answer in the record, and gives
 * the sentence for the reply, or `null` where there is nothing to say. A work whose record holds an answer is asked no more.
 */
export async function askCredits($: EngineInterface, work: Work): Promise<string | null> {
  if (work.mayUseCredits !== null) return null
  const { values } = await readSettings($, work.folder, work)
  if (values.usageStopPercent < 100) return null
  const isOn = await areCreditsOn($)
  if (isOn === null) return creditTexts.unread
  if (isOn && work.awaySince !== null) return `${creditTexts.away} ${onToLimit}`

  const words = isOn ? await ask($) : null
  await changeWork($, work.name, () => ({ mayUseCredits: words === creditTexts.goOn }))
  if (!isOn) return null
  if (words === creditTexts.goOn) return creditTexts.goesOn
  return words === null || words === creditTexts.stop ? creditTexts.stops : `${creditTexts.ownWords(asOneLine(words))} ${onToLimit}`
}

/** The option they picked or their own words, or `null`. No words but the option's are a yes. */
async function ask($: EngineInterface): Promise<string | null> {
  const week = await readWeek($)
  const question = creditTexts.question(week.kind === 'read' ? week.resetsAt : null)
  // A closed dialog and a run in which nobody can answer arrive as a rejection.
  const words = await $.ui.ask(question, [creditTexts.stop, creditTexts.goOn]).catch(() => '')
  return words.trim() === '' ? null : words.trim()
}

/** `null` where Claude Code gave no limits in time. The rest of what it prints describes the account and is kept nowhere. */
async function areCreditsOn($: EngineInterface): Promise<boolean | null> {
  const options = ['--safe-mode', '--no-session-persistence', '--output-format', 'stream-json', '--verbose']
  try {
    const argv = [await findClaude($), '-p', '/usage', ...options]
    const { exitCode, stdout } = await $.process.run(argv, { timeoutMs: limit })
    if (exitCode !== 0) return null
    const limits = stdout.split('\n').flatMap(limitsIn).at(-1)
    return limits === undefined ? null : limits.extra_usage?.is_enabled === true
  } catch {
    return null
  }
}

interface Limits {
  readonly extra_usage?: { readonly is_enabled?: unknown } | null
}

/** The limits of the account in a line of the output, or none. */
function limitsIn(line: string): readonly Limits[] {
  try {
    const { usage_report: report } = JSON.parse(line) as { readonly usage_report?: { readonly rate_limits?: Limits | null } }
    return report?.rate_limits ? [report.rate_limits] : []
  } catch {
    return []
  }
}
