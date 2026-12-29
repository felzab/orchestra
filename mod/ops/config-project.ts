// The project's commands that Claude sets: they are committed with the project, and the person is asked about them at once.
import type { EngineInterface } from 'claude-code'
import type { Approval, Call, Phase } from '../core/types.ts'
import { barOf } from '../io/branch-bars.ts'
import { findLiveSession } from '../io/at-hand.ts'
import { readAway } from '../io/away.ts'
import { mayRun, withoutYes } from '../io/command-approval.ts'
import { askGit, eachFile, listStatus } from '../io/commit-own.ts'
import { isLate, refusalIn, tell } from '../io/git.ts'
import { gitWithHooks } from '../io/hooks.ts'
import { maskWords } from '../io/words.ts'
import { step } from '../io/work.ts'
import { approvalTexts } from '../text/command-approval.ts'
import { configProjectSteps as steps, configProjectTexts as texts } from '../text/config-project.ts'
import { mergeTexts } from '../text/merge.ts'

const file = '.claude/orchestra/config.json'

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

/** Whether the project's file held a change that is in no Git commit, for `commitAndAsk`, before `config` writes it. */
export async function isFileChanged($: EngineInterface, { place }: Call): Promise<boolean> {
  const state = await step(steps.commit, () => stateOf($, place.workspace))
  return state.kind === 'goes' && state.code !== ''
}

/** What stands in the answer of `config`, and in `fault` why the file was not committed. */
interface Settled {
  readonly said: readonly string[]
  readonly fault: string | null
}

/**
 * Commits the project's file once Claude has written these commands into it, and puts the question on those without a yes,
 * which would else come before the first of them runs. The commit rests on no yes, since a command without one stands in the
 * file and does not run. A session without a branch, as one that only reads, commits nothing.
 */
export async function commitAndAsk($: EngineInterface, call: Call, commands: readonly string[], wasChanged: boolean): Promise<Settled> {
  const live = await step(steps.askBars, () => findLiveSession($, call))
  const hasBranch = live !== null && live.session.branch !== null
  const { said, fault }: Settled = hasBranch ? await commit($, call, wasChanged) : { said: [], fault: null }
  const isNew = await step(steps.ask, () => withoutYes($, call, commands))
  if (isNew.length === 0) return { said, fault }
  // Without a session no yes could be stored.
  const mayAsk = live !== null && (await readAway($, call)) === null
  return { said: [...said, ...(mayAsk ? await step(steps.ask, () => askAbout($, call, isNew)) : [texts.withoutYes(isNew)])], fault }
}

/** Asks about these commands in one dialog, and gives what is to be said of the answers. */
async function askAbout($: EngineInterface, call: Call, commands: readonly string[]): Promise<readonly string[]> {
  const by: Readonly<Record<Approval, string[]>> = { allowed: [], refused: [], barred: [], unasked: [] }
  // The first call shows all of them, and a person who closed that dialog does not get it again at once.
  for (const one of commands) by[await mayRun($, call, one, by.unasked.length === 0)].push(one)
  const unstored = await withoutYes($, call, by.allowed)
  return (
    [
      [by.allowed.filter((one) => !unstored.includes(one)), texts.kept],
      [unstored, texts.keptHere],
      [by.refused, approvalTexts.refused],
      [by.barred, approvalTexts.barred],
      [by.unasked, texts.withoutYes],
    ] as const
  ).flatMap(([some, tell]) => (some.length === 0 ? [] : [tell(some)]))
}

/** The two letters of Git's status for the file, or an empty text where it lists none. */
async function stateOf($: EngineInterface, folder: string): Promise<Phase<{ readonly code: string }>> {
  const listed = await listStatus($, folder, [...eachFile, '--', file])
  if (listed.kind === 'failed') return { kind: 'stops', text: listed.text }
  return { kind: 'goes', said: [], code: listed.changes[0]?.code ?? '' }
}

/** Commits the file alone, with the project's hooks. What the person has staged stays staged. */
async function commit($: EngineInterface, call: Call, wasChanged: boolean): Promise<Settled> {
  const bar = await step(steps.askBars, () => barOf($, call))
  if (bar.kind === 'stops') return { said: [], fault: bar.text }
  return step(steps.commit, () => commitOn($, call.place.workspace, bar.branch, wasChanged))
}

async function commitOn($: EngineInterface, folder: string, branch: string, wasChanged: boolean): Promise<Settled> {
  const failed = (words: string): Settled => ({ said: [], fault: texts.notCommitted(words) })
  const now = await stateOf($, folder)
  if (now.kind === 'stops') return failed(now.text)
  if (now.code === '') {
    // Git lists neither a file it ignores nor one without a change.
    const isIgnored = (await tell($, folder, ['check-ignore', '-q', file])) === null
    return { said: isIgnored ? [texts.ignored] : [], fault: null }
  }
  // Git commits no path it does not know yet, and by "--" with a path that path alone (git-commit, "--only").
  const added = await askGit($, folder, ['add', '--', file])
  if (added.kind === 'failed') return failed(added.words || added.text)
  const made = gitWithHooks($, folder, ['commit', '-m', texts.message, '--', file])
  const refusal = await made.then(refusalIn, (error: unknown) => {
    if (isLate(error)) return mergeTexts.late
    throw error
  })
  if (refusal !== null) return failed(refusal)
  return { said: [texts.committed(branch) + (wasChanged ? ` ${texts.alsoHeld}` : '')], fault: null }
}
