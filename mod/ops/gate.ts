// Runs the project's own check on what has landed.
import type { EngineInterface } from 'claude-code'
import { isMatched } from '../core/globs.ts'
import { gateFolder, logFolder, sessionCacheFolder } from '../core/paths.ts'
import { asLogLine, isOfKind, type LogLine } from '../core/records.ts'
import { entryId } from '../core/time.ts'
import type { Call, Operation, Outcome } from '../core/types.ts'
import { readSettings } from '../io/config.ts'
import { ask } from '../io/git.ts'
import { barOf } from '../io/landing-bars.ts'
import { logLine } from '../io/log.ts'
import { runProject } from '../io/project-command.ts'
import { readLines } from '../io/store.ts'
import { endUnwritten, ran, step } from '../io/work.ts'
import { gateSteps, gateTexts } from '../text/gate.ts'
import { noteByHand } from '../text/work.ts'
import { landingsIn, leadOf, undosIn } from './undo-parts.ts'

export function gate($: EngineInterface): Operation {
  return {
    name: 'gate',
    summary: "Runs the project's own check on the merged result",
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runGate($, call),
    byHand: [
      "Read the entry gate in .claude/orchestra/config.json. Without one there is nothing to run. Run its command in the session's checkout, with the person's yes, which policies/ holds where they gave it for this folder, and read its exit code. Of a list, run each command one of whose patterns matches a file that landed since that command last ended with 0; in doubt run them all.",
      'Name each command, its exit code and the commit that git rev-parse HEAD prints in the line below.',
      noteByHand,
    ],
  }
}

/** An entry of `gate` where it is a list, as its schema has it. */
interface Check {
  readonly command: string
  readonly paths: readonly string[]
}

const failed = (text: string): Outcome => ({ kind: 'failed', text })

async function runGate($: EngineInterface, call: Call): Promise<Outcome> {
  const bar = await step(gateSteps.askBars, () => barOf($, call))
  if (bar.kind === 'stops') return failed(bar.text)
  const settings = await step(gateSteps.readSettings, () => readSettings($, call))
  if (settings.unsure.includes('gate')) {
    const told = settings.refused.filter(({ key }) => key === 'gate' || key === null).map(({ text }) => text)
    return failed(gateTexts.unsure(told))
  }
  const { value } = settings.inForce.gate
  if (value === null) return ran([gateTexts.notSet])
  const commands =
    typeof value === 'string'
      ? [value]
      : await step(gateSteps.findDue, () => findDue($, bar.folder, value as unknown as readonly Check[]))
  if (commands.length === 0) return ran([gateTexts.nothingDue])

  const { roots, workspace } = call.place
  const commit = (await step(gateSteps.run, () => ask($, workspace, ['rev-parse', 'HEAD']))).trim()
  const folder = gateFolder(sessionCacheFolder(roots, bar.work, bar.session))
  const results: { command: string; exitCode: number | null; seconds: number; output: string }[] = []
  const lines: string[] = []
  // A person who closed the dialog does not get it again at once.
  let mayAsk = true
  for (const command of commands) {
    const output = `${folder}/${entryId(await $.clock.now())}.txt`
    const init = { folder: workspace, output, timeoutMs: null, mayAsk }
    const run = await step(gateSteps.run, () => runProject($, call, command, init))
    if (run.kind === 'notRun') {
      // A no is noted for each command the dialog showed, so only an open question could come again.
      if (run.why === 'unasked') mayAsk = false
      lines.push(gateTexts.notRun(command, run.why))
      continue
    }
    const { exitCode, seconds, tail } = run
    results.push({ command, exitCode, seconds, output })
    lines.push(gateTexts.result(command, exitCode, seconds, output))
    if (exitCode !== 0 && tail !== '') lines.push(gateTexts.lastLines(tail))
  }

  // It answers `null` where this conversation holds no work any more.
  const note = async () =>
    (await logLine($, call, 'gateRan', { commit, commands: results }, bar.work)) ?? { kind: 'stopped' as const }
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
 * Each command whose patterns match a path that landed or was taken back since the last gate in which that very command
 * passed, in whichever session of the work that was. Where a line cannot be read it may name any path, so every one runs.
 * It counts from the landing or the undo whose commit that gate ran on, since another may have come while it ran.
 */
async function findDue($: EngineInterface, folder: string, checks: readonly Check[]): Promise<readonly string[]> {
  const { items, unreadable } = await readLines($, logFolder(folder), asLogLine)
  const changes = items.map((line, at) => pathsOf(line, items.slice(0, at)))
  const isDue = ({ command, paths }: Check): boolean => {
    const passed = items.findLastIndex(
      (line) => isOfKind(line, 'gateRan') && line.commands.some((one) => one.command === command && one.exitCode === 0),
    )
    const gate = items[passed]
    const ranOn = gate !== undefined && isOfKind(gate, 'gateRan') ? gate.commit : null
    const from = items.findLastIndex(
      (line) =>
        (isOfKind(line, 'landed') && line.commit === ranOn) || (isOfKind(line, 'undone') && line.revert === ranOn),
    )
    // A gate can run on a commit that is neither, as on one of the person's.
    return changes.slice((from === -1 ? passed : from) + 1).some((changed) => changed === null || isMatched(paths, changed))
  }
  return checks.filter((check) => unreadable.length > 0 || isDue(check)).map(({ command }) => command)
}

/**
 * The paths that a landing or an undo changed, none for any other line, or `null` where no earlier line says what an undo
 * took back. One that took back another undo leads over that one to each landing it had taken back.
 */
function pathsOf(line: LogLine, earlier: readonly LogLine[]): readonly string[] | null {
  if (isOfKind(line, 'landed')) return line.paths
  if (!isOfKind(line, 'undone')) return []
  return leadOf(landingsIn(earlier), undosIn(earlier), line.landing)?.landed.flatMap(({ paths }) => paths) ?? null
}
