// The fence over the shell commands of orchestra's agents. It is a reminder at the moment of a common mistake and no
// security boundary: it knows five forms that change a file, and a path only where the command writes it out.
import type { EngineInterface } from 'claude-code'
import { liesIn } from '../core/places.ts'
import { readShell, type ShellCommand } from '../core/shell.ts'
import type { ShellCall } from '../core/tool-calls.ts'
import type { Scope } from '../core/types.ts'
import { placesOf } from '../io/own-places.ts'
import { spellPath } from '../io/workspace.ts'
import { commandStrings } from '../text/commands.ts'
import { editFenceTexts } from '../text/edit-fence.ts'
import { shellFenceTexts } from '../text/shell-fence.ts'

type Part = ShellCommand['parts'][number]

/** A path that a command would change. */
interface Changed {
  readonly path: string
  /** Whether the name itself is taken away, as by `rm`, so that a link there is not followed. */
  readonly isEntry: boolean
}

/** The sentence with which an agent's command is refused before it runs, or `null`. Nothing passes it. */
export async function fenceShell($: EngineInterface, scope: Scope, call: ShellCall): Promise<string | null> {
  const { tool, command, isReadOnly, agentId } = call
  if (agentId === null || isReadOnly) return null
  const refuse = (reason: string): string =>
    commandStrings.refused(tool, { reason, instead: null, isPassable: false }, 'agent')

  const isWindows = (await $.session.info()).platform === 'windows'
  // Which folder the agent's shell stands in is not known here. No path holds a NUL, so no `cd` leads to this one.
  const start = isWindows ? 'C:/\0' : '/\0'
  const read = readShell(command, tool, start)
  const published = read.parts.map(publishedBy).find((found) => found !== null)
  if (published !== undefined) return refuse(shellFenceTexts.publishes(published))
  if (tool === 'PowerShell') return null

  const changed = changedPaths(read, start, isWindows)
  if (changed.length === 0) return null
  const places = await placesOf($, scope, agentId)
  if (places === null) return null
  const changes = await places.changes()
  for (const each of changed) {
    const path = await landingOf($, each)
    if (!changes.some((place) => liesIn(path, place.path))) return refuse(editFenceTexts.outside(path, changes))
  }
  return null
}

/** Where the change takes place, spelled as the agent's places are. */
async function landingOf($: EngineInterface, { path, isEntry }: Changed): Promise<string> {
  // Git Bash takes its home folder from `HOME`, and from the profile where that is not set.
  const home = async () => (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')) ?? ''
  const whole = path.startsWith('~') ? `${await home()}${path.slice(1)}` : path
  const [, folder, name] = (isEntry ? /^(.*[\\/])(?!\.\.?$)([^\\/]+)$/.exec(whole) : null) ?? []
  const spell = (one: string): Promise<string> => spellPath($, one.replace(/(?<=[^\\/:])[\\/]+$/, ''))
  return folder === undefined || name === undefined ? spell(whole) : below(await spell(folder), name)
}

const below = (folder: string, name: string): string => `${folder.replace(/\/$/, '')}/${name}`

// What the parts of a command do

interface Form {
  /** The letters behind which a value stands, in the same word or in the next. */
  readonly valued: string
  /** The letters whose value stands in the same word alone, where they have one. */
  readonly attached: string
  /** The long options whose value may stand in the next word. */
  readonly long: readonly string[]
}

/** The options of each program the fence knows, by its own manual. */
const forms = {
  rm: { valued: '', attached: '', long: [] },
  mv: { valued: 'tS', attached: '', long: ['--target-directory', '--suffix'] },
  cp: { valued: 'tS', attached: '', long: ['--target-directory', '--suffix'] },
  sed: { valued: 'efl', attached: 'i', long: ['--expression', '--file', '--line-length'] },
  perl: { valued: 'eEI', attached: 'iCDFMVdmx', long: [] },
  git: { valued: 'Cc', attached: '', long: ['--git-dir', '--work-tree'] },
  gh: { valued: 'R', attached: '', long: ['--repo'] },
} as const satisfies Readonly<Record<string, Form>>

interface ProgramCall {
  readonly program: keyof typeof forms
  readonly options: readonly { readonly name: string; readonly value: string }[]
  readonly operands: readonly string[]
}

/** The options that name a script, without which the first operand is one. */
const scripts = { sed: ['-e', '-f', '--expression', '--file'], perl: ['-e', '-E'] } as const

/** What starts the program named behind it: those Claude Code looks through too (permissions, "Wrappers"). */
const wrappers = ['timeout', 'nice', 'nohup', 'stdbuf', 'command', 'builtin']
/** Each of their options whose value is the next word. No two of them share one. */
const wrapperValue = /^-(?:[ksnioe]|-(?:kill-after|signal|adjustment|input|output|error))$/

/** The program of a part as the last part of its path, with its options and its operands, or `null` for any other. */
function programOf({ words: [name = '', ...args] }: Pick<Part, 'words'>): ProgramCall | null {
  const last = name.replace(/^.*[\\/]/, '').replace(/\.exe$/i, '')
  if (wrappers.includes(last)) {
    let at = 0
    while (args[at]?.startsWith('-') === true) at += wrapperValue.test(args[at] ?? '') ? 2 : 1
    // `timeout` names its duration before the program.
    return programOf({ words: args.slice(last === 'timeout' ? at + 1 : at) })
  }
  const program = (Object.keys(forms) as (keyof typeof forms)[]).find((one) => one === last)
  return program === undefined ? null : { program, ...readOptions(args, forms[program]) }
}

function readOptions(args: readonly string[], { valued, attached, long }: Form): Omit<ProgramCall, 'program'> {
  const options: { readonly name: string; readonly value: string }[] = []
  const operands: string[] = []
  const rest = [...args]
  for (let word = rest.shift(); word !== undefined; word = rest.shift()) {
    if (word === '--') return { options, operands: [...operands, ...rest] }
    if (word.startsWith('--')) {
      const [, name = '', value] = /^([^=]*)(?:=([\s\S]*))?$/.exec(word) ?? []
      options.push({ name, value: value ?? (long.includes(name) ? (rest.shift() ?? '') : '') })
    } else if (word.startsWith('-') && word !== '-') {
      let at = 1
      for (; at < word.length && !`${valued}${attached}`.includes(word.charAt(at)); at += 1)
        options.push({ name: `-${word.charAt(at)}`, value: '' })
      if (at === word.length) continue
      const value = word.slice(at + 1)
      const isNext = value === '' && valued.includes(word.charAt(at))
      options.push({ name: `-${word.charAt(at)}`, value: isNext ? (rest.shift() ?? '') : value })
    } else operands.push(word)
  }
  return { options, operands }
}

/** What the part publishes, as the command that does it, or `null`. `gh` knows `new` as another name for `create`. */
function publishedBy(part: Part): string | null {
  const read = programOf(part)
  const [first = '', second = ''] = read?.operands ?? []
  if (read?.program === 'git' && first === 'push') return 'git push'
  const isMade = read?.program === 'gh' && ['pr', 'issue'].includes(first) && ['create', 'new'].includes(second)
  return isMade ? `gh ${first} create` : null
}

/** The paths the part would change, as they are written. */
function writtenBy(part: Part): readonly Changed[] {
  const targets = part.redirects
    .filter(({ operator, target }) => {
      // `>&` sends a stream into another where a number or `-` follows, and into a file otherwise.
      return /^(?:\d*>[>|]?|&>>?)$/.test(operator) || (/^\d*>&$/.test(operator) && !/^\d*-?$/.test(target))
    })
    .map(({ target }) => ({ path: target, isEntry: false }))
  const read = programOf(part)
  return read === null ? targets : [...targets, ...changedBy(read)]
}

function changedBy({ program, options, operands }: ProgramCall): readonly Changed[] {
  const removed = (paths: readonly string[]): Changed[] => paths.map((path) => ({ path, isEntry: true }))
  const filled = (paths: readonly string[]): Changed[] => paths.map((path) => ({ path, isEntry: false }))
  const has = (names: readonly string[]): boolean => options.some(({ name }) => names.includes(name))
  switch (program) {
    case 'rm':
      return removed(operands)
    case 'mv':
    case 'cp': {
      const into = options.filter(({ name }) => ['-t', '--target-directory'].includes(name)).map(({ value }) => value)
      const [sources, target] = into.length > 0 ? [operands, into] : [operands.slice(0, -1), operands.slice(-1)]
      return [...(program === 'mv' ? removed(sources) : []), ...filled(target)]
    }
    case 'sed':
    case 'perl': {
      if (!has(['-i', '--in-place'])) return []
      // The `sed` of macOS takes the ending of its copy as a word of its own, which for no copy is empty.
      const words = operands.filter((word) => word !== '')
      return filled(has(scripts[program]) ? words : words.slice(1))
    }
    default:
      return []
  }
}

// Which of the paths are written out

/**
 * What stands for nothing at all, for the terminal, for a stream that is open already, or for a connection, which Bash
 * opens where a redirect names it so.
 */
const device = /^\/dev\/(?:null|stdout|stderr|tty|fd\/\d+|(?:tcp|udp)\/.+)$/

/**
 * Each path the command would change that is written in full. Where one `cd` or `pushd` to a folder written in full stands
 * before it, every other path is one in that folder. `start` is the folder the command was read from.
 */
function changedPaths({ parts, variables }: ShellCommand, start: string, isWindows: boolean): readonly Changed[] {
  const full = isWindows ? /^(?:[\\/]|(?:~|[A-Za-z]:)(?:[\\/]|$))/ : /^(?:\/|~(?:\/|$))/
  /** What each change of folder so far names. */
  const moves: string[] = []
  return parts.flatMap((part) => {
    const isMoved = moves.length === 1 && full.test(moves[0] ?? '')
    const folder = isMoved && part.folder !== start ? part.folder : null
    const [name = '', target = ''] = part.words
    if (['cd', 'pushd'].includes(name)) moves.push(target)
    return writtenBy(part).flatMap(({ path: written, isEntry }) => {
      if (folder === null && !full.test(written)) return []
      return valuesOf(written, variables).flatMap((value) => {
        const pattern = value.search(/[*?[{]/)
        // A pattern is judged by the folder in front of it.
        const path = pattern < 0 ? value : value.slice(0, pattern).replace(/[^\\/]*$/, '')
        const whole = full.test(path) ? path : below(folder ?? '', path)
        return device.test(whole) ? [] : [{ path: whole, isEntry }]
      })
    })
  })
}

/** The most steps in which the values of a word are worked out, so that `a=$b; b=$a` ends. */
const mostSteps = 1000

/** The word with each value its variables are set to in the command. One set elsewhere, or worked out, gives none. */
function valuesOf(word: string, variables: ShellCommand['variables']): readonly string[] {
  const values: string[] = []
  const open = [word]
  for (let step = 0; step < mostSteps; step += 1) {
    const text = open.pop()
    if (text === undefined) break
    const [written, plain, braced] = /\$(?:(\w+)|\{(\w+)\})/.exec(text) ?? []
    if (written === undefined) {
      if (!/\$[^\w\s/.]|`|[<>]\(/.test(text)) values.push(text)
      continue
    }
    const name = plain ?? braced ?? ''
    // One made from the variable itself, as by `F="$F.bak"`, never ends, and lies in the same folder as the others.
    const isOwn = new RegExp(`\\$\\{?${name}\\b`)
    const known = (variables[name] ?? []).filter((value) => !isOwn.test(value))
    open.push(...known.map((value) => text.replace(written, () => value)))
  }
  return values
}
