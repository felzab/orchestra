// The yes to the work is also the yes to the project's own commands: it is kept, and they are saved and committed.
import type { EngineInterface } from 'claude-code'
import { isEntry } from '../core/config.ts'
import type { Call, JsonObject, JsonValue, Outcome, Phase } from '../core/types.ts'
import { readAway } from '../io/away.ts'
import { commandsIn, keepYes, mayRun, withoutYes } from '../io/command-approval.ts'
import { askGit, listStatus } from '../io/commit-own.ts'
import { changeSettings, isSame, readSettings } from '../io/config.ts'
import { git } from '../io/git.ts'
import { findLiveSession, type Live } from '../io/holder.ts'
import { gitWithHooks, isLate } from '../io/hooks.ts'
import { barOf } from '../io/branch-bars.ts'
import { logLine } from '../io/log.ts'
import { maskWords } from '../io/words.ts'
import { endUnwritten, step } from '../io/work.ts'
import { approvalTexts } from '../text/command-approval.ts'
import { configFileTexts } from '../text/config-file.ts'
import { configProjectSteps as steps, configProjectTexts as texts } from '../text/config-project.ts'
import { branchBarTexts } from '../text/branch-bars.ts'
import { mergeTexts } from '../text/merge.ts'
import { secretStrings } from '../text/secrets.ts'

const file = '.claude/orchestra/config.json'

/** An entry of a list of commands, as its schema has it. */
interface Listed {
  readonly command: string
  readonly paths: JsonValue
}

/**
 * A variable the command names, which stands by itself: behind any other sign it may be a part of a password. Claude Code
 * takes `TOKEN=$TOKEN` for a key, though it holds none.
 */
const variable = /(?<![^\s"'=:/@])\$(?:[A-Z_][A-Z0-9_]*(?!\w)|\{[A-Z_][A-Z0-9_]*\})/g

/** Whether one of these commands holds what looks like a key. Their file goes into a commit, and with the branch to the remote. */
export async function holdKey($: EngineInterface, call: Call, commands: readonly string[]): Promise<boolean> {
  const masked = await Promise.all(commands.map((one) => maskWords($, call, one.replaceAll(variable, 'x'))))
  return masked.some(({ isMasked }) => isMasked)
}

/**
 * Keeps the person's yes to the commands in `project`, and saves and commits them in the project's file. The yes comes
 * first, so that after a kill the first command runs without a dialog, and the same call made again does what is missing. A
 * session without a branch, as one that only reads, keeps the yes alone. A command without a stored yes needs the person's
 * `words`, so that none passes that is another one by now than they agreed to.
 */
export async function saveProject($: EngineInterface, call: Call): Promise<Outcome> {
  const project = call.input.project as JsonObject
  const { words } = call.input
  const live = await step(steps.askBars, () => findLiveSession($, call))
  if (live === null) return { kind: 'failed', text: branchBarTexts.noSession }

  const said: string[] = []
  const end = (kind: 'ran' | 'failed', text: string): Outcome => ({ kind, text: [...said, text].join('\n') })
  const commands = [...new Set(Object.values(project).flatMap(commandsIn))]
  if (await step(steps.keepYes, () => holdKey($, call, commands))) return end('failed', texts.holdsKey)
  const isNew = await step(steps.keepYes, () => withoutYes($, call, commands))
  if (isNew.length > 0) {
    if (typeof words !== 'string') return end('failed', texts.noWords(isNew))
    // A model can start a script, so this one gives no yes in the person's name.
    if (call.caller === 'person' && !call.isTyped) return end('failed', texts.notByScript)
    const { unstored, isMasked } = await step(steps.keepYes, () => keepYes($, call, isNew, words))
    // Nobody can tell here whether each was named to the person, so they see it before anything else can break. Each stands
    // by itself, since a terminal draws the first 2000 characters of a line.
    if (call.caller === 'coordinator') for (const one of isNew) $.ui.log(texts.noted(one))
    const stored = isNew.filter((one) => !unstored.includes(one))
    if (stored.length > 0) said.push(texts.kept(stored))
    if (unstored.length > 0) said.push(texts.keptHere(unstored))
    if (isMasked) said.push(secretStrings.notKept)
  }
  if (live.session.branch === null) return end('ran', texts.noBranch)

  const bar = await step(steps.askBars, () => barOf($, call))
  if (bar.kind === 'stops') return end('failed', bar.text)
  const before = await step(steps.commit, () => stateOf($, call.place.workspace))
  if (before.kind === 'stops') return end('failed', before.text)
  const written = await step(steps.write, () => write($, call, project))
  said.push(...written.said)
  if (written.fault !== null) return end('failed', written.fault)
  const { kind, text } = await step(steps.commit, () => commit($, call, bar.branch, before.code !== ''))
  return end(kind, text)
}

/** Whether the project's file held a change that is in no Git commit, for `askAtOnce`, before `config` writes it. */
export async function isFileChanged($: EngineInterface, { place }: Call): Promise<boolean> {
  const state = await step(steps.commit, () => stateOf($, place.workspace))
  return state.kind === 'goes' && state.code !== ''
}

/**
 * Puts the question on commands without a yes that the coordinator has just written into the project's file, which would else
 * come before the first of them runs, and commits the file after a yes. Nobody is asked while they are away, nor without a
 * session, where no yes could be stored. Without such a command only a change that is in no commit yet is committed, as one
 * whose commit failed behind the yes. `fault` is why the file was not committed.
 */
export async function askAtOnce(
  $: EngineInterface,
  call: Call,
  commands: readonly string[],
  wasChanged: boolean,
): Promise<{ readonly said: readonly string[]; readonly fault: string | null }> {
  const live = await step(steps.askBars, () => findLiveSession($, call))
  if (commands.length === 0) {
    const isLeft = live !== null && (await isFileChanged($, call))
    return isLeft ? commitWritten($, call, live, [], wasChanged) : { said: [], fault: null }
  }
  if (live === null || (await readAway($, call)) !== null) return { said: [texts.withoutYes(commands)], fault: null }
  const by = { allowed: [] as string[], refused: [] as string[], unasked: [] as string[] }
  // One dialog shows all of them, and a person who closed it does not get it again at once.
  for (const one of commands) by[await step(steps.keepYes, () => mayRun($, call, one, by.unasked.length === 0))].push(one)
  const unstored = await step(steps.keepYes, () => withoutYes($, call, by.allowed))
  const stored = by.allowed.filter((one) => !unstored.includes(one))
  const said = [
    ...(stored.length === 0 ? [] : [texts.kept(stored)]),
    ...(unstored.length === 0 ? [] : [texts.keptHere(unstored)]),
    ...(by.refused.length === 0 ? [] : [approvalTexts.refused(by.refused)]),
    ...(by.unasked.length === 0 ? [] : [texts.withoutYes(by.unasked)]),
  ]
  return by.allowed.length === 0 ? { said, fault: null } : commitWritten($, call, live, said, wasChanged)
}

/** Commits the file for `askAtOnce`, with `said` in front of what it answers. A session without a branch commits nothing. */
async function commitWritten(
  $: EngineInterface,
  call: Call,
  { session }: Live,
  said: readonly string[],
  wasChanged: boolean,
): ReturnType<typeof askAtOnce> {
  if (session.branch === null) return { said, fault: null }
  const bar = await step(steps.askBars, () => barOf($, call))
  if (bar.kind === 'stops') return { said, fault: bar.text }
  const { kind, text } = await step(steps.commit, () => commit($, call, bar.branch, wasChanged))
  return kind === 'ran' ? { said: [...said, text], fault: null } : { said, fault: text }
}

/** Writes what the file lacks, with a line for each change, which the person sees as for every other setting. */
async function write(
  $: EngineInterface,
  call: Call,
  project: JsonObject,
): Promise<{ readonly said: readonly string[]; readonly fault: string | null }> {
  const { byFile, refused } = await readSettings($, call)
  const values: Record<string, JsonValue> = {}
  const said = Object.entries(project).flatMap(([name, given]) => {
    if (!isEntry(name)) return []
    const old = byFile.project[name]
    const value = (values[name] = withOthers(old.value, given))
    const now = { value, source: 'project' } as const
    if (refused.some(({ key }) => key === name)) return [configFileTexts.mended(name, now)]
    return old.source === 'project' && isSame(old.value, value) ? [] : [configFileTexts.changed(name, old, now)]
  })
  if (said.length === 0) return { said, fault: null }
  const unwritten = endUnwritten(await changeSettings($, call, 'project', values, { isAnswered: false }))
  if (unwritten !== null) return { said: [], fault: unwritten.text }
  if (call.caller === 'coordinator') for (const line of said) $.ui.log(configFileTexts.byClaude(line))
  const unlogged = endUnwritten(await logLine($, call, 'configured', { set: values }))
  return { said: unlogged === null ? said : [...said, unlogged.text], fault: null }
}

/**
 * The given list in its order, since steps run in it, with the entries of the old one whose command it does not name, so that
 * one the person struck out neither gets their yes nor leaves the file. Each stays behind the entry it stood behind.
 */
function withOthers(old: JsonValue, given: JsonValue): JsonValue {
  if (!Array.isArray(old) || !Array.isArray(given)) return given
  const [before, agreed] = [old, given] as unknown as readonly [readonly Listed[], readonly Listed[]]
  // One that is given as it stands is taken from the file, whose fields may stand in another order.
  const named = agreed.map(
    (one) => before.find(({ command, paths }) => command === one.command && isSame(paths, one.paths)) ?? one,
  )
  return before.reduce<readonly Listed[]>((list, one, index) => {
    if (agreed.some(({ command }) => command === one.command)) return list
    const behind = list.findLastIndex(({ command }) => command === before[index - 1]?.command)
    return list.toSpliced(behind + 1, 0, one)
  }, named) as unknown as JsonValue
}

/** The two letters of Git's status for the file, or an empty text where it lists none. */
async function stateOf($: EngineInterface, folder: string): Promise<Phase<{ readonly code: string }>> {
  const listed = await listStatus($, folder, '--', file)
  if (listed.kind === 'failed') return { kind: 'stops', text: listed.text }
  return { kind: 'goes', said: [], code: listed.changes[0]?.code ?? '' }
}

/** Commits the file alone, with the project's hooks. What the person has staged stays staged. */
async function commit(
  $: EngineInterface,
  { place }: Call,
  branch: string,
  wasChanged: boolean,
): Promise<Outcome & { kind: 'ran' | 'failed' }> {
  const folder = place.workspace
  const failed = (text: string) => ({ kind: 'failed', text: texts.notCommitted(text) }) as const
  const now = await stateOf($, folder)
  if (now.kind === 'stops') return failed(now.text)
  if (now.code === '') {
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
  if (made === 'late') return failed(mergeTexts.late)
  if (made.exitCode !== 0) return failed(`${made.stdout}\n${made.stderr}`.trim())
  return { kind: 'ran', text: texts.committed(branch) + (wasChanged ? ` ${texts.alsoHeld}` : '') }
}
