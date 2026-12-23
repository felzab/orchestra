// The yes to the work is also the yes to the project's own commands: it is kept, and they are saved and committed.
import type { EngineInterface } from 'claude-code'
import { isEntry } from '../core/config.ts'
import type { Call, JsonObject, Outcome } from '../core/types.ts'
import { commandsIn, keepYes, withoutYes } from '../io/command-approval.ts'
import { askGit, listStatus } from '../io/commit-own.ts'
import { changeSettings, isSame, readSettings } from '../io/config.ts'
import { git } from '../io/git.ts'
import { findLiveSession } from '../io/holder.ts'
import { gitWithHooks, isLate } from '../io/hooks.ts'
import { barOf } from '../io/landing-bars.ts'
import { logLine } from '../io/log.ts'
import { endUnwritten, step } from '../io/work.ts'
import { configFileTexts } from '../text/config-file.ts'
import { configProjectSteps as steps, configProjectTexts as texts } from '../text/config-project.ts'
import { landingBarTexts } from '../text/landing-bars.ts'
import { mergeTexts } from '../text/merge.ts'

const file = '.claude/orchestra/config.json'

/**
 * Keeps the person's yes to the commands in `project`, and saves and commits them in the project's file. The yes comes
 * first, so that after a kill the first command runs without a dialog, and the same call made again does what is missing. A
 * session without a branch, as one that plans, keeps the yes alone. A command without a stored yes needs the person's
 * `words`, so that none passes that is another one by now than they agreed to.
 */
export async function saveProject($: EngineInterface, call: Call): Promise<Outcome> {
  const project = call.input.project as JsonObject
  const { words } = call.input
  const live = await step(steps.askBars, () => findLiveSession($, call))
  if (live === null) return { kind: 'failed', text: landingBarTexts.noSession }

  const said: string[] = []
  const end = (kind: 'ran' | 'failed', text: string): Outcome => ({ kind, text: [...said, text].join('\n') })
  const commands = [...new Set(Object.values(project).flatMap(commandsIn))]
  const isNew = await step(steps.keepYes, () => withoutYes($, call, commands))
  if (isNew.length > 0) {
    if (typeof words !== 'string') return end('failed', texts.noWords(isNew))
    // A model can start a script, so this one gives no yes in the person's name.
    if (call.caller === 'person' && !call.isTyped) return end('failed', texts.notByScript)
    const areStored = await step(steps.keepYes, () => keepYes($, call, isNew, words))
    said.push((areStored ? texts.kept : texts.keptHere)(isNew))
  }
  if (live.session.branch === null) return end('ran', texts.noBranch)

  const bar = await step(steps.askBars, () => barOf($, call))
  if (bar.kind === 'stops') return end('failed', bar.text)
  const written = await step(steps.write, () => write($, call, project))
  said.push(...written.said)
  if (written.fault !== null) return end('failed', written.fault)
  const { kind, text } = await step(steps.commit, () => commit($, call, bar.branch))
  return end(kind, text)
}

/** Writes what the file lacks, with a line for each change, which the person sees as for every other setting. */
async function write(
  $: EngineInterface,
  call: Call,
  project: JsonObject,
): Promise<{ readonly said: readonly string[]; readonly fault: string | null }> {
  const { byFile, refused } = await readSettings($, call)
  const said = Object.entries(project).flatMap(([name, value]) => {
    if (!isEntry(name)) return []
    const [old, now] = [byFile.project[name], { value, source: 'project' } as const]
    if (refused.some(({ key }) => key === name)) return [configFileTexts.mended(name, now)]
    return old.source === 'project' && isSame(old.value, value) ? [] : [configFileTexts.changed(name, old, now)]
  })
  if (said.length === 0) return { said, fault: null }
  const unwritten = endUnwritten(await changeSettings($, call, 'project', project, { isAnswered: false }))
  if (unwritten !== null) return { said: [], fault: unwritten.text }
  if (call.caller === 'coordinator') for (const line of said) $.ui.log(configFileTexts.byClaude(line))
  const unlogged = endUnwritten(await logLine($, call, 'configured', { set: project }))
  return { said: unlogged === null ? said : [...said, unlogged.text], fault: null }
}

/** Commits the file alone, with the project's hooks. What the person has staged stays staged. */
async function commit($: EngineInterface, { place }: Call, branch: string): Promise<Outcome & { kind: 'ran' | 'failed' }> {
  const folder = place.workspace
  const failed = (text: string) => ({ kind: 'failed', text: texts.notCommitted(text) }) as const
  const isOpen = async (): Promise<boolean | string> => {
    const listed = await listStatus($, folder)
    return listed.kind === 'failed' ? listed.text : listed.changes.some(({ path }) => path === file)
  }
  const open = await isOpen()
  if (typeof open === 'string') return failed(open)
  if (!open) {
    // Git lists neither a file it ignores nor one without a change.
    const ignored = await git($, folder, ['check-ignore', '-q', file])
    return { kind: 'ran', text: ignored !== 'missing' && ignored.exitCode === 0 ? texts.ignored : texts.already }
  }
  // Git commits no path it does not know yet, and by "--" with a path that path alone (git-commit, "--only").
  const added = await askGit($, folder, ['add', '--', file])
  if (added.kind === 'failed') return failed(added.words || added.text)
  const made = await gitWithHooks($, folder, ['commit', '-m', texts.message, '--', file]).catch((error: unknown) => {
    if (isLate(error)) return 'late' as const
    throw error
  })
  if (made === 'missing') return failed(mergeTexts.noGit)
  // One that was cut off behind its commit, as in the hook `post-commit`, is made.
  const isMade = made === 'late' ? (await isOpen()) === false : made.exitCode === 0
  if (isMade) return { kind: 'ran', text: texts.committed(branch) }
  return failed(made === 'late' ? mergeTexts.late : `${made.stdout}\n${made.stderr}`.trim())
}
