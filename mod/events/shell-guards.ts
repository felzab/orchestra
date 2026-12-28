// The four guards against a shell command that does harm. Of one that cannot be read to its end the parts before the fault
// are judged, since the shell runs those, and the rest by what it names.
import type { EngineInterface } from 'claude-code'
import { treeFolder } from '../core/agent-tree.ts'
import { liesIn } from '../core/places.ts'
import { type GitCall, gitCallOf, startedBy } from '../core/shell-program.ts'
import { readShell, type ShellCommand } from '../core/shell.ts'
import type { ShellCall } from '../core/tool-calls.ts'
import type { Refusal, Scope } from '../core/types.ts'
import { placesOf } from '../io/own-places.ts'
import { spellPath } from '../io/workspace.ts'
import { guardTexts } from '../text/shell-guards.ts'

type Part = ShellCommand['parts'][number]

/** Why the command is refused before it runs, or `null`. Where several guards refuse it, the reason names each. */
export async function guardShell($: EngineInterface, scope: Scope, call: ShellCall): Promise<Refusal | null> {
  const isBash = call.tool === 'Bash'
  const cwd = await $.session.cwd()
  const command = readShell(call.command, call.tool, cwd)
  const isWindows = (await $.session.info()).platform === 'windows'
  const reasons = new Set<string>()
  if (command.hasQuotedBacktick) reasons.add(guardTexts.backtick)
  for (const part of [...command.parts, ...command.unread]) {
    const isUnread = command.unread.includes(part)
    const { program: name, args } = startedBy(part.words)
    const program = name.toLowerCase()
    if (isBash && isWindows && !isUnread && waitsForKeyboard(program, args, part, command)) {
      reasons.add(program === 'cat' ? guardTexts.cat : guardTexts.python)
    }
    const refuse = (reason: string): void => void reasons.add(isUnread ? `${guardTexts.unread}: ${reason}` : reason)
    if (isBash ? printsAll(program, args) : listsAll(program, args)) refuse(guardTexts.environment)
    const loss = program === 'git' ? lossOf(args) : null
    if (loss === null) continue
    // A push loses what others have too, every worktree shares one stash, and the coordinator has no place of its own.
    const agentId = loss.kind === 'push' || loss.kind === 'stash' ? null : call.agentId
    if (agentId !== null && (await isInOwnPlace($, scope, { agentId, cwd, call, command, part, loss }))) continue
    refuse(guardTexts[loss.kind])
  }
  return reasons.size === 0 ? null : { reason: [...reasons].join('. '), instead: null, isPassable: true }
}

/**
 * Python without a program and `cat` without a file, each with no input, which on Windows can wait for ever. The last
 * redirect of the input counts, as in the shell. An empty heredoc ends `cat` and not Python.
 */
function waitsForKeyboard(program: string, args: readonly string[], part: Part, { joints }: ShellCommand): boolean {
  const isPython = /^(?:python3?|py)$/.test(program)
  if (!(isPython ? readsProgram(args) : program === 'cat' && args.every((arg) => /^-(?!-.)/.test(arg)))) return false
  const input = part.redirects.filter(({ operator }) => /^0?</.test(operator)).at(-1)
  if (input !== undefined) return isPython && input.operator === '<<' && input.target === ''
  // What a function reads is handed to it where it is called. The reader gives its body no folder.
  const isInFunction = part.folder === null && joints.includes('{')
  return !part.isAfterPipe && !isInFunction
}

/**
 * Whether Python with these arguments reads its program from its input: no script, code or module is named, nor an option
 * that prints and ends (https://docs.python.org/3/using/cmdline.html).
 */
function readsProgram(args: readonly string[]): boolean {
  // The word behind `-X` and `-W` is the option's own.
  const at = args.findIndex((arg, index) => !/^-./.test(arg) && !/^-[A-Za-z]*[XW]$/.test(args[index - 1] ?? ''))
  const options = at < 0 ? args : args.slice(0, at)
  return (at < 0 || args[at] === '-') && !options.some((option) => /^-(?:-|0|[^-XW\d]*[cmhV?])/.test(option))
}

/** Whether a program of Bash prints the whole environment. */
function printsAll(program: string, args: readonly string[]): boolean {
  switch (program) {
    case 'printenv':
      return args.every((arg) => arg.startsWith('-'))
    case 'set':
      return args.length === 0
    case 'export':
    case 'declare':
    case 'typeset':
      return args.every((arg) => /^-[px]+$/.test(arg))
    case 'env':
      return isBareEnv(args)
    default:
      return false
  }
}

/** Whether `env` has nothing but options and assignments. With `-i` it prints none but those. */
function isBareEnv(args: readonly string[]): boolean {
  // The word behind `-u` and `-C` is the option's own.
  const own = args.filter((_arg, at) => !/^(?:-[0v]*[uC]|--unset|--chdir)$/.test(args[at - 1] ?? ''))
  return own.every((arg) => (arg.startsWith('-') ? !/^-$|^-[0v]*i|^--ignore-e/.test(arg) : arg.includes('=')))
}

/** Whether a program of PowerShell lists the drive `env:` whole. */
const listsAll = (program: string, args: readonly string[]): boolean =>
  /^(?:get-childitem|gci|ls|dir)$/.test(program) && args.some((arg) => /^env:[\\/]?\*?$/i.test(arg))

interface Loss extends Pick<GitCall, 'folders' | 'namesCheckout'> {
  readonly kind: 'reset' | 'restore' | 'clean' | 'push' | 'stash'
}

/** What a call of git throws away, by its arguments, or `null`. */
function lossOf(words: readonly string[]): Loss | null {
  const { command, args, folders, namesCheckout } = gitCallOf(words)
  const kind = lossBy(command, args)
  return kind === null ? null : { kind, folders, namesCheckout }
}

/** By git's manual. Behind an `s`, a `b`, a `c` or an `o` in a word of letters stands that option's own value. */
function lossBy(command: string, args: readonly string[]): Loss['kind'] | null {
  const has = (option: RegExp): boolean => args.some((arg) => option.test(arg))
  // One file by its name is daily work.
  const namesAll = has(/^(?:\.\/?|:\/|\*)$/)
  switch (command) {
    case 'reset':
      return args.includes('--hard') ? 'reset' : null
    case 'checkout':
      return namesAll || has(/^(?:-[^-bB]*f|--force$)/) ? 'restore' : null
    case 'switch':
      return has(/^(?:-[^-cC]*f|--force$|--discard-changes$)/) ? 'restore' : null
    case 'restore': {
      const isIndexAlone = has(/^(?:-[^-s]*S|--staged$)/) && !has(/^(?:-[^-s]*W|--worktree$)/)
      return namesAll && !isIndexAlone ? 'restore' : null
    }
    case 'clean':
      return isDryRun(args) ? null : 'clean'
    case 'push':
      return has(/^(?:\+|-[^-o]*f|--mirror$|--force(?:-with-lease(?:=.*)?)?$)/) ? 'push' : null
    case 'stash':
      // With no word, and with an option as its first, it is `push`.
      return /^(?:$|-|(?:push|save|pop|apply|branch|drop|clear)$)/.test(args[0] ?? '') ? 'stash' : null
    default:
      return null
  }
}

/** Whether `git clean` only lists. What stands behind an `e` is the pattern of `-e`, in the same word or in the next. */
const isDryRun = (args: readonly string[]): boolean =>
  args.some((arg, at) => /^(?:-[^-e]*n|--dry-run$)/.test(arg) && !/^(?:-[^-e]*e|--exclude)$/.test(args[at - 1] ?? ''))

interface Asked {
  readonly agentId: string
  readonly cwd: string
  readonly call: ShellCall
  readonly command: ShellCommand
  readonly part: Part
  readonly loss: Loss
}

/**
 * Whether the checkout an agent's git acts on lies in one of the agent's places, or in a folder the command works out,
 * which nobody can tell. The checkout is asked for and not the folder: a tree that lost its `.git` is a folder of the
 * main checkout. The look by the shell's folder is for the agent of another plugin with a worktree of its own, of which
 * `placesOf` knows nothing.
 */
async function isInOwnPlace($: EngineInterface, scope: Scope, asked: Asked): Promise<boolean> {
  const { agentId, cwd, call, command, part, loss } = asked
  if (loss.namesCheckout) return false
  if (['GIT_DIR', 'GIT_WORK_TREE'].some((name) => Object.hasOwn(command.variables, name))) return false
  // The reader gives PowerShell's plain variables alone, so one of the environment is looked for in the text.
  const isPowerShell = call.tool === 'PowerShell'
  if (isPowerShell && /\$\{?env:GIT_(?:DIR|WORK_TREE)\}?\s*=/i.test(call.command)) return false
  const variable = /\$(?:\w+|\{\w+\})/g
  const valuesOf = (name: string): readonly string[] => {
    const plain = name.replace(/\W/g, '')
    return command.variables[isPowerShell ? plain.toLowerCase() : plain] ?? []
  }
  // One with several values, as a loop's, may name another checkout in any round.
  const names = loss.folders.flatMap((folder) => folder.match(variable) ?? [])
  if (names.some((name) => valuesOf(name).length > 1)) return false
  const written = loss.folders.reduce((from, given) => {
    const to = given.replace(variable, (name) => valuesOf(name)[0] ?? name)
    if (/[$`]/.test(to)) return null
    if (/^(?:[\\/~]|[A-Za-z]:)/.test(to)) return to
    return from === null ? null : `${from}/${to}`
  }, part.folder)
  if (written === null) return true
  // Every place is given to the agent in full, and `~` is no folder to Claude Code's own look.
  if (written.startsWith('~')) return false
  const folder = await spellPath($, written)
  const checkout = await $.vcs.detect({ path: folder })
  const acted = checkout === null ? folder : await spellPath($, checkout.root)

  const name = treeFolder('', agentId)
  const here = await spellPath($, cwd)
  const end = `${here}/`.indexOf(`${name}/`)
  if (end >= 0 && liesIn(acted, here.slice(0, end + name.length))) return true
  const places = (await (await placesOf($, scope, agentId))?.changes()) ?? []
  return places.some(({ path }) => liesIn(acted, path))
}
