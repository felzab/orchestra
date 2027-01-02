// The project's own check, run on what the work has made.
import type { EngineInterface } from 'claude-code'
import type { Answer, ToolForm } from '../core/types.ts'
import { gateFile, type Work } from '../core/work.ts'
import { answerTo, askFor } from '../io/approval.ts'
import { commitAt, looseFiles } from '../io/git.ts'
import { runProject } from '../io/project-command.ts'
import { readSettings } from '../io/settings.ts'
import { changeText, changeWork, findOwnWork, workFolder } from '../io/store.ts'
import { maskWords } from '../io/words.ts'
import { gateTexts } from '../text/gate.ts'

export const gateForm: ToolForm = {
  name: 'gate',
  summary: "Runs the project's own check on what the work has made",
  input: { type: 'object', properties: {}, additionalProperties: false },
}

/** In seconds. A command that takes less is not called slower: such a run differs from the last one by chance. */
const longRun = 60
/** How many lines of what the command printed stand in the answer. */
const tailLines = 40
/** In characters. One takes three bytes at most, and `$.fs.write` refuses more than 4 MiB. */
const mostKept = 1_000_000

/** The files in no commit that a call was refused for, under the work: the same call again says that they stay so. */
const named = new Map<string, string>()

const refuse = (text: string): Answer => ({ isDone: false, text })

/** Runs the command where the person allowed it, and writes the commit into `gateAt` where it passes. */
export async function gate($: EngineInterface): Promise<Answer> {
  const work = await findOwnWork($)
  if (work === null) return refuse(gateTexts.noWork)
  const command = await commandOf($, work)
  if (typeof command !== 'string') return command
  const { folder, name } = work
  const commit = await commitAt($, folder, 'HEAD')
  const loose = await looseFiles($, folder)
  if (loose.length > 0 && named.get(name) !== loose.join('\0')) {
    named.set(name, loose.join('\0'))
    return refuse(gateTexts.uncommitted(loose))
  }
  const approval = await askFor($, work, command)
  if (approval.kind === 'unasked') return refuse(gateTexts.unasked(command, approval.why))
  if (approval.kind !== 'allowed') return refuse(gateTexts[approval.kind](command))

  const { exitCode, seconds, printed: whole } = await runProject($, folder, command)
  // Before the cut, which can leave half of a key that no look knows any more.
  const { text: printed } = await maskWords($, whole)
  const path = gateFile(await workFolder($, name))
  const lost = printed.length - mostKept
  await changeText($, path, () => (lost > 0 ? `${gateTexts.cut(lost)}\n${printed.slice(lost)}` : printed))
  const hasPassed = exitCode === 0
  const before = work.gateSeconds
  const isSlower = hasPassed && before !== null && seconds >= longRun && seconds >= 2 * before
  const said = [
    gateTexts.ran(command, exitCode, seconds, isSlower ? before : null),
    commit === null ? null : gateTexts.at(commit, loose.length > 0),
    gateTexts.output(path),
    hasPassed ? null : gateTexts.lastLines(printed.trimEnd().split('\n').slice(-tailLines).join('\n')),
  ]
  if (hasPassed && (await changeWork($, name, () => ({ gateAt: commit, gateSeconds: seconds }))) === null)
    return refuse(gateTexts.takenOver)
  return { isDone: hasPassed, text: said.filter((one) => one !== null).join('\n') }
}

/** The command of the project's file, or what `gate` answers without one. */
async function commandOf($: EngineInterface, work: Work): Promise<string | Answer> {
  const { values, project } = await readSettings($, work.folder, work)
  if (values.gate !== null) return values.gate
  // A check that cannot be read never passes for none.
  return project.wrong.length > 0 ? refuse(project.wrong.join('\n')) : { isDone: true, text: gateTexts.notSet }
}

/** That the person has not said yes to the project's own check yet, or `null`. Once they are away nobody can ask them. */
export async function sayUnasked($: EngineInterface, work: Work): Promise<string | null> {
  const command = await commandOf($, work)
  if (typeof command !== 'string' || work.awaySince !== null) return null
  return (await answerTo($, work.folder, command)).kind === 'unasked' ? gateTexts.notAsked(command) : null
}

/**
 * Why the project's own check still has to run on this commit, in a sentence that says what to do, or `null` where it passed
 * there and where the project has none.
 */
export async function whyUngated($: EngineInterface, work: Work, commit: string | null): Promise<string | null> {
  if (work.kind !== 'build' || (work.gateAt !== null && work.gateAt === commit)) return null
  const command = await commandOf($, work)
  if (typeof command !== 'string') return command.isDone ? null : command.text
  // Nothing waits for one that does not run, by a no or a permission rule of the person's.
  const { kind } = await answerTo($, work.folder, command)
  return kind === 'refused' || kind === 'barred' ? null : gateTexts.due(command)
}
