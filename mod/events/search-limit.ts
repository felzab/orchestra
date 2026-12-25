// The time limit on a search. Claude Code moves a command that reaches its `timeout` to the background and lets it run on
// there (https://code.claude.com/docs/en/tools-reference, "Timeout and output limits"), so a search is then stopped by its
// `TaskStop`, which ends every process of the command. A command that does other work beside the search gets no limit,
// since it would be cut in the middle of that work.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { gitCallOf, programName } from '../core/shell-program.ts'
import { readShell, type ShellCommand } from '../core/shell.ts'
import { shellCallOf } from '../core/tool-calls.ts'
import type { Scope } from '../core/types.ts'
import { stopOne } from '../io/agents.ts'
import { readSettings } from '../io/config.ts'
import { searchTexts } from '../text/search-limit.ts'

type Part = ShellCommand['parts'][number]

/** What only reads, and behind a pipe may write what the search found into a file. */
const readers: readonly string[] = ['sort', 'uniq', 'head', 'tail', 'wc', 'grep', 'cut', 'tr', 'cat', 'sed']
/** What may stand beside a search, where it writes into no file. */
const harmless: readonly string[] = [
  ...readers,
  ...['cd', 'echo', 'printf', 'true', 'ls', 'date', 'pwd', 'test', '[', 'stat'],
]
/** Git's commands that only read, whatever stands behind them. */
const ofGit = /^(?:log|show|diff|status|grep|blame|rev-parse|rev-list|merge-base|ls-files|ls-tree|cat-file|describe)$/

/** The fields of a result that say a command runs on in the background, which Claude Code tells the model by them. */
const ofBackground: readonly string[] = [
  'timedOutAfterMs',
  'backgroundTaskId',
  'backgroundOutputPath',
  'backgroundEndsWithFinalResponse',
]

/** The call of a search with the limit as its own `timeout`, or `null` for a call that is left as it is. */
export async function limitSearch<E extends ToolCallInput>($: EngineInterface, scope: Scope, e: E): Promise<E | null> {
  const call = shellCallOf(e.tool, e)
  const { timeout, run_in_background: runsBehind } = e as Partial<Record<string, unknown>>
  if (call?.tool !== 'Bash' || timeout !== undefined || runsBehind === true) return null
  if (!onlySearches(call.command)) return null
  const { inForce } = await readSettings($, scope)
  return { ...e, timeout: Number(inForce.searchTimeLimitSeconds.value) * 1000 }
}

/** What a call that `limitSearch` changed came to, its search ended where the limit was reached. */
export async function endSearch($: EngineInterface, result: ToolCallResult): Promise<ToolCallResult> {
  if (result.deny !== undefined || result.isError === true) return result
  const fields = result.result as Partial<Record<string, unknown>>
  // Every result bears these names, and most without a value.
  const { timedOutAfterMs, backgroundTaskId, stderr = '' } = fields
  if (typeof timedOutAfterMs !== 'number' || typeof backgroundTaskId !== 'string') return result
  // Where it could not be stopped it may run on, as Claude Code's own words say.
  if ((await stopOne($, backgroundTaskId)) !== null) return result
  const kept = Object.entries(fields).filter(([name]) => !ofBackground.includes(name))
  const lines = [String(stderr).trimEnd(), searchTexts.stopped(timedOutAfterMs / 1000)].filter((line) => line !== '')
  const answer = { ...Object.fromEntries(kept), stderr: lines.join('\n') }
  // Without its `ref`, by which Claude Code would show the model its own words for the call: that the command runs on.
  return { result: answer, ...(result.context && { context: result.context }) }
}

/** Whether the command searches and nothing in it does other work. One that cannot be read to its end may do some. */
function onlySearches(command: string): boolean {
  // The folder it starts in changes nothing here.
  const { parts, isWhole } = readShell(command, 'Bash', '/')
  // A redirect of a loop or a group is a part without a program.
  const programs = parts.filter(({ words }) => words.length > 0)
  return isWhole && programs.some(isSearch) && programs.every((part) => isSearch(part) || onlyReads(part))
}

/** Whether it changes nothing, so that a limit cuts no work of its own. */
function onlyReads(part: Part): boolean {
  const [first = '', ...args] = part.words
  const program = programName(first)
  if (writesFile(part) && !(part.isAfterPipe && readers.includes(program))) return false
  switch (program) {
    case 'sed':
      return !args.some((arg) => /^-(?:[^-]*i|-in-place)/.test(arg))
    case 'sort':
      return part.isAfterPipe || !args.some((arg) => /^-(?:[^-]*o|-output)/.test(arg))
    case 'git': {
      const { command, args: own } = gitCallOf(args)
      // With a name behind it, or any other option, `branch` makes one, moves one or deletes one.
      if (command === 'branch') return own.every((arg) => /^(?:-[alrv]+|--(?:all|list|remotes|show-current))$/.test(arg))
      return ofGit.test(command)
    }
    default:
      return harmless.includes(program)
  }
}

/** Whether a redirect of its own changes a file. One as `2>&1` leads into another stream. */
const writesFile = ({ redirects }: Part): boolean =>
  redirects.some(({ operator, target }) => operator.includes('>') && !/^(?:\d*-?|\/dev\/null)$/.test(target))

/**
 * Whether it walks through folders and does nothing with what it finds but print it. What only reads, as an `rg` behind a
 * pipe, may count too, since a limit does a quick command no harm.
 */
function isSearch(part: Part): boolean {
  const [first = '', ...args] = part.words
  switch (programName(first)) {
    case 'grep':
      return args.some((arg) => /^-(?:[^-]*[rR]|-(?:dereference-)?recursive$)/.test(arg))
    case 'ls':
      return args.some((arg) => /^-(?:[^-]*R|-recursive$)/.test(arg))
    case 'find':
      return !args.some((arg) => /^-(?:exec|execdir|ok|okdir|delete)$/.test(arg))
    case 'rg':
    case 'du':
    case 'tree':
      return true
    default:
      return false
  }
}
