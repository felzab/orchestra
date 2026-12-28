// Runs the project's own check on what the session's branch holds.
import type { EngineInterface } from 'claude-code'
import { gateFolder, logFolder, sessionCacheFolder, workFile } from '../core/paths.ts'
import { asLogLine, asWork } from '../core/records.ts'
import { entryId } from '../core/time.ts'
import type { Call, Operation, Outcome, Passable } from '../core/types.ts'
import { listStatus } from '../io/commit-own.ts'
import { readSettings } from '../io/config.ts'
import { ask } from '../io/git.ts'
import { barOf, type Unbarred } from '../io/branch-bars.ts'
import { logLine } from '../io/log.ts'
import { runProject } from '../io/project-command.ts'
import { readJson, readLines } from '../io/store.ts'
import { endUnwritten, ran, step } from '../io/work.ts'
import { gateSteps, gateTexts } from '../text/gate.ts'
import { noteByHand } from '../text/work.ts'
import { type Check, findDue, lastPassOf } from './gate-stand.ts'

export function gate($: EngineInterface): Operation {
  return {
    name: 'gate',
    summary: "Runs the project's own check on what the work has made",
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runGate($, call),
    byHand: [
      "Read the entry gate in .claude/orchestra/config.json. Without one there is nothing to run. Run its command in the session's checkout, with the person's yes, which policies/ holds where they gave it for this folder, and read its exit code. Of a list, run each command one of whose patterns matches a file that changed in this session since that command last ended with 0; in doubt run them all.",
      'Name each command, its exit code and the commit that git rev-parse HEAD prints in the line below. Run them only where git status lists no file of this work, or none but a change that the person wants left as it is.',
      noteByHand,
    ],
  }
}

/** A command that takes less than so many seconds is not called slower: such a run differs from the last one by chance. */
const longRun = 60

const failed = (text: string): Outcome => ({ kind: 'failed', text })

async function runGate($: EngineInterface, call: Call): Promise<Outcome | Passable> {
  const bar = await step(gateSteps.askBars, () => barOf($, call))
  if (bar.kind === 'stops') return failed(bar.text)
  const settings = await step(gateSteps.readSettings, () => readSettings($, call))
  if (settings.unsure.includes('gate')) {
    const told = settings.refused.filter(({ key }) => key === 'gate' || key === null).map(({ text }) => text)
    return failed(gateTexts.unsure(told))
  }
  const { value } = settings.inForce.gate
  if (value === null) return ran([gateTexts.notSet])
  const { workspace } = call.place
  const commit = (await step(gateSteps.run, () => ask($, workspace, ['rev-parse', 'HEAD']))).trim()
  const loose = await step(gateSteps.run, () => findLoose($, workspace, bar))
  if (typeof loose === 'string') return failed(loose)
  const at = { folder: bar.folder, workspace, commit }
  const commands =
    typeof value === 'string'
      ? [value]
      : await step(gateSteps.findDue, () => findDue($, at, value as unknown as readonly Check[]))
  if (commands.length === 0) return ran([gateTexts.nothingDue, loose.length === 0 ? null : gateTexts.notCounted(loose)])
  const goOn = (): Promise<Outcome> => runAll($, call, bar, { commit, commands })
  if (loose.length === 0) return goOn()
  // The commit lacks what the folder holds besides, so a pass would say nothing of it.
  const refusal = { reason: gateTexts.uncommitted(loose), instead: null, isPassable: true } as const
  return { kind: 'refused', refusal, work: bar.work, goOn }
}

/** Runs these commands on what stands in the folder, and records what each ended with for this commit. */
async function runAll(
  $: EngineInterface,
  call: Call,
  bar: Unbarred,
  { commit, commands }: { readonly commit: string; readonly commands: readonly string[] },
): Promise<Outcome> {
  const { roots, workspace } = call.place
  const folder = gateFolder(sessionCacheFolder(roots, bar.work, bar.session))
  const results: { command: string; exitCode: number | null; seconds: number; output: string }[] = []
  const notRun: string[] = []
  const lines: string[] = []
  const { items: logged } = await step(gateSteps.run, () => readLines($, logFolder(bar.folder), asLogLine))
  // A person who closed the dialog does not get it again at once.
  let mayAsk = true
  for (const command of commands) {
    const output = `${folder}/${entryId(await $.clock.now())}.txt`
    const init = { folder: workspace, output, timeoutMs: null, mayAsk }
    const run = await step(gateSteps.run, () => runProject($, call, command, init))
    if (run.kind === 'notRun') {
      // A no is noted for each command the dialog showed, so only an open question could come again.
      if (run.why === 'unasked') mayAsk = false
      notRun.push(command)
      lines.push(gateTexts.notRun(command, run.why))
      continue
    }
    const { exitCode, seconds, tail } = run
    results.push({ command, exitCode, seconds, output })
    const before = exitCode === 0 && seconds >= longRun ? lastPassOf(logged, command)?.seconds : undefined
    const isSlower = before !== undefined && seconds >= 2 * before
    lines.push(gateTexts.result(command, exitCode, seconds, output, isSlower ? before : null))
    if (exitCode !== 0 && tail !== '') lines.push(gateTexts.lastLines(tail))
  }

  // It answers `null` where this conversation holds no work any more.
  const fields = { commit, commands: results, ...(notRun.length === 0 ? {} : { notRun }) }
  const note = async () =>
    (await logLine($, call, 'gateRan', fields, bar.work)) ?? { kind: 'stopped' as const }
  const unlogged = results.length === 0 ? null : endUnwritten(await step(gateSteps.record, note))
  const told = ran([
    results.length === 0 ? null : gateTexts.ranOn(commit),
    lines.join('\n'),
    unlogged === null ? null : gateTexts.unlogged(unlogged.text),
  ])
  const hasPassed = results.length === commands.length && results.every(({ exitCode }) => exitCode === 0)
  return hasPassed && unlogged === null ? told : failed(told.text)
}

/**
 * The files that are changed or new in the folder and in no commit, or why git does not list them. What the person had left
 * so before the session is not the work's to commit, and what Git ignores is not listed.
 */
async function findLoose($: EngineInterface, workspace: string, bar: Unbarred): Promise<readonly string[] | string> {
  const [listed, work] = await Promise.all([listStatus($, workspace), readJson($, workFile(bar.folder), asWork)])
  if (listed.kind === 'failed') return listed.text
  const session = work.kind === 'found' ? work.value.sessions.find(({ name }) => name === bar.session) : undefined
  return listed.changes.map(({ path }) => path).filter((path) => session?.carried?.includes(path) !== true)
}
