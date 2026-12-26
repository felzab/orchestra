// Whether a newer release of orchestra is out, which a person who is about to report a fault should try first.
import type { EngineInterface } from 'claude-code'
import type { FaultReport } from '../core/fault.ts'
import { isOlder } from '../core/health.ts'
import { issueFile, issuesFolder } from '../core/paths.ts'
import { asIssue } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { issueTexts, repository } from '../text/issue.ts'
import { changeJson, readEntries } from './store.ts'

/** The sentence on looking for an update, by what the conversation is drawn on: the desktop app runs no `/plugin`. */
export async function describeLook($: EngineInterface, kind?: 'report' | 'question' | 'wish'): Promise<string> {
  return issueTexts.look(await isInApp($), kind)
}

/**
 * The same under the report of a fault, where a release newer than the installed one is named once on this computer. The
 * record of the fault keeps which one was named.
 */
export async function describeUpdate($: EngineInterface, scope: Scope, report: FaultReport): Promise<string> {
  const { roots } = scope.place
  const newest = await findNewest($)
  if (newest === null || !isOlder(report.versions.plugin, newest)) return describeLook($)
  const { items } = await readEntries($, issuesFolder(roots), asIssue)
  if (items.some(({ value }) => value.newer === newest)) return describeLook($)
  await changeJson($, scope, issueFile(roots, report.signature), asIssue, () => ({ newer: newest }))
  return issueTexts.newer(await isInApp($), newest, report.versions.plugin)
}

/** Where Claude Code cannot say it, the way for a terminal is given: no report is lost for its last line. */
async function isInApp($: EngineInterface): Promise<boolean> {
  try {
    return (await $.session.surfaces()).includes('desktop')
  } catch {
    return false
  }
}

/**
 * The newest release by its tag, `orchestra--v<version>`, which `claude plugin tag` writes, or `null` where `gh` is not
 * there or gives none. It is read only: https://docs.github.com/en/rest/git/refs, "List matching references".
 */
async function findNewest($: EngineInterface): Promise<string | null> {
  const path = `repos/${repository}/git/matching-refs/tags/orchestra--v`
  try {
    const call = ['gh', 'api', '--hostname', 'github.com', path, '--jq', '.[].ref']
    // What it prints where it fails is no list of tags. The one who broke has 15 seconds in all.
    const { exitCode, stdout } = await $.process.run(call, { timeoutMs: 3000 })
    if (exitCode !== 0) return null
    const releases = [...stdout.matchAll(/--v(\d+\.\d+\.\d+)$/gm)].map(([, version = '']) => version)
    return releases.reduce<string | null>((best, one) => (best === null || isOlder(best, one) ? one : best), null)
  } catch {
    return null
  }
}
