// The fence over the shell commands of orchestra's agents, and the one that keeps programs off the graphics card, which
// holds for the coordinator and for a written script too. Each is a reminder at the moment of a common mistake and no
// security boundary: the first knows five forms that change a file, and a path or a folder only where the command writes it
// out, and the second knows the flags of a browser, and not a script that had them before.
import type { EngineInterface, ToolCallInput } from 'claude-code'
import { cardFlagsIn } from '../core/browser.ts'
import { rulingsFile, workFolder } from '../core/paths.ts'
import { liesIn } from '../core/places.ts'
import { isSameQuestion } from '../core/questions.ts'
import { asRuling } from '../core/records.ts'
import { ghForm, type OptionForm, readOptions, type ReadOptions } from '../core/pushed.ts'
import { gitCallOf, startedBy } from '../core/shell-program.ts'
import { readShell, type ShellCommand } from '../core/shell.ts'
import { standingRulings } from '../core/sources.ts'
import type { FileCall, ShellCall } from '../core/tool-calls.ts'
import type { Refusal, Scope } from '../core/types.ts'
import { look } from '../io/holder.ts'
import { placesOf } from '../io/own-places.ts'
import { readLines, readText } from '../io/store.ts'
import { below, spellPath } from '../io/workspace.ts'
import { commandStrings } from '../text/commands.ts'
import { editFenceTexts } from '../text/edit-fence.ts'
import { cardTexts, shellFenceTexts } from '../text/shell-fence.ts'
import { copyFor, wholePath } from './edit-fence.ts'

type Part = ShellCommand['parts'][number]

/** A path that a command would change. */
interface Changed {
  readonly path: string
  /** Whether the name itself is taken away, as by `rm`, so that a link there is not followed. */
  readonly isEntry: boolean
  /** Whether `rm` deletes it and it is written in full, so that nothing but its own path says what goes. */
  readonly isDeleted?: boolean
}

/** The sentence with which an agent's command is refused before it runs, or `null`. Nothing passes it. */
export async function fenceShell($: EngineInterface, scope: Scope, call: ShellCall): Promise<string | null> {
  const { tool, command, isReadOnly, agentId } = call
  if (agentId === null || isReadOnly) return null
  const refuse = (reason: string): string =>
    commandStrings.refused(tool, { reason, instead: null, isPassable: false }, 'agent')

  const isWindows = (await $.session.info()).platform === 'windows'
  // Each command of an agent's starts in this folder, whatever `cd` stood in the one before it.
  const read = readShell(command, tool, await $.session.cwd())
  // Of a command that cannot be read to its end the rest is judged by what it names.
  const parts = [...read.parts, ...read.unread]
  const published = parts.map(publishedBy).find((found) => found !== null)
  if (published !== undefined) return refuse(shellFenceTexts.publishes(published))
  if (tool === 'PowerShell') return null

  const changed = changedPaths({ parts, variables: read.variables }, isWindows)
  if (changed.length === 0) return null
  const places = await placesOf($, scope, agentId)
  if (places === null) return null
  const changes = await places.changes()
  let made: readonly string[] | null = null
  for (const each of changed) {
    const path = await landingOf($, each)
    if (changes.some((place) => liesIn(path, place.path))) continue
    if (each.isDeleted === true) {
      made ??= await madeBy($, agentId)
      if (made.some((own) => liesIn(path, own))) continue
    }
    const copy = await copyFor($, scope, path, changes)
    if (copy !== null) return refuse(editFenceTexts.original(path, copy))
    const reason = editFenceTexts.outside(path, changes)
    return refuse(changes.some(({ kind }) => kind === 'scratch') ? `${reason}. ${shellFenceTexts.inScratch}` : reason)
  }
  return null
}

/** Where the change takes place, spelled as the agent's places are. */
async function landingOf($: EngineInterface, { path, isEntry }: Pick<Changed, 'path' | 'isEntry'>): Promise<string> {
  // Git Bash takes its home folder from `HOME`, and from the profile where that is not set.
  const home = async () => (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')) ?? ''
  const whole = path.startsWith('~') ? `${await home()}${path.slice(1)}` : path
  const [, folder, name] = (isEntry ? /^(.*[\\/])(?!\.\.?$)([^\\/]+)$/.exec(whole) : null) ?? []
  return folder === undefined || name === undefined ? spellPath($, whole) : below(await spellPath($, folder), name)
}

// What the parts of a command do

/** The options of each program the fence knows, by its own manual. */
const forms = {
  rm: { valued: '', attached: '', long: [] },
  mv: { valued: 'tS', attached: '', long: ['--target-directory', '--suffix'] },
  cp: { valued: 'tS', attached: '', long: ['--target-directory', '--suffix'] },
  sed: { valued: 'efl', attached: 'i', long: ['--expression', '--file', '--line-length'] },
  perl: { valued: 'eEI', attached: 'iCDFMVdmx', long: [] },
  gh: ghForm,
} as const satisfies Readonly<Record<string, OptionForm>>

interface ProgramCall extends ReadOptions {
  readonly program: keyof typeof forms
}

/** The options that name a script, without which the first operand is one. */
const scripts = { sed: ['-e', '-f', '--expression', '--file'], perl: ['-e', '-E'] } as const

/** The program of a part with its options and its operands, or `null` for one the fence does not know. */
function programOf({ words }: Part): ProgramCall | null {
  const { program: name, args } = startedBy(words)
  const program = (Object.keys(forms) as (keyof typeof forms)[]).find((one) => one === name)
  return program === undefined ? null : { program, ...readOptions(args, forms[program]) }
}

/** What the part publishes, as the command that does it, or `null`. `gh` knows `new` as another name for `create`. */
function publishedBy(part: Part): string | null {
  const { program, args } = startedBy(part.words)
  if (program === 'git') return gitCallOf(args).command === 'push' ? 'git push' : null
  const read = programOf(part)
  const [first = '', second = ''] = read?.operands ?? []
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
      return removed(operands).map((each) => ({ ...each, isDeleted: true }))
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
 * Each path the command would change, in full. One that is not written so lies in the folder its part runs in, and is
 * passed over where the command does not tell that folder.
 */
function changedPaths({ parts, variables }: Pick<ShellCommand, 'parts' | 'variables'>, isWindows: boolean): readonly Changed[] {
  const full = isWindows ? /^(?:[\\/]|(?:~|[A-Za-z]:)(?:[\\/]|$))/ : /^(?:\/|~(?:\/|$))/
  return parts.flatMap((part) =>
    writtenBy(part).flatMap(({ path: written, isEntry, isDeleted = false }) =>
      valuesOf(written, variables).flatMap((value) => {
        const pattern = value.search(/[*?[{]/)
        // A pattern is judged by the folder in front of it.
        const path = pattern < 0 ? value : value.slice(0, pattern).replace(/[^\\/]*$/, '')
        const whole = full.test(path) ? path : part.folder === null ? null : below(part.folder, path)
        // A `..` and a pattern in the middle can both lead through a link to somewhere else.
        const isPlain = full.test(path) && !/\.\.|[*?[{].*[\\/]/.test(value)
        return whole === null || device.test(whole) ? [] : [{ path: whole, isEntry, isDeleted: isDeleted && isPlain }]
      }),
    ),
  )
}

/** The most steps in which the values of a word are worked out, so that `a=$b; b=$a` ends. */
const mostSteps = 1000

/**
 * The word with each value its variables are set to in the command. One set elsewhere, or worked out, gives none. A value
 * that holds a blank gives each piece beside the whole, since without quotes, which nobody knows here, Bash splits it.
 */
function valuesOf(word: string, variables: ShellCommand['variables']): readonly string[] {
  const values: string[] = []
  const open = [{ text: word, isSplit: false }]
  for (let step = 0; step < mostSteps; step += 1) {
    const next = open.pop()
    if (next === undefined) break
    const { text, isSplit } = next
    const [written, plain, braced] = /\$(?:(\w+)|\{(\w+)\})/.exec(text) ?? []
    if (written === undefined) {
      if (/\$[^\w\s/.]|`|[<>]\(/.test(text)) continue
      // A name that holds a line break is nobody's, and Claude Code finds no file by one.
      if (!isSplit || !text.includes('\n')) values.push(text)
      if (isSplit) values.push(...text.split(/\s+/).filter((piece) => piece !== ''))
      continue
    }
    const name = plain ?? braced ?? ''
    // One made from the variable itself, as by `F="$F.bak"`, never ends, and lies in the same folder as the others.
    const isOwn = new RegExp(`\\$\\{?${name}\\b`)
    const known = (variables[name] ?? []).filter((value) => !isOwn.test(value))
    open.push(...known.map((value) => ({ text: text.replace(written, () => value), isSplit: isSplit || /\s/.test(value) })))
  }
  return values
}

// What the agent made itself

/**
 * The folders and files that `mktemp` made for this agent in its earlier commands, spelled as `landingOf` does. Claude Code
 * keeps each call of the agent's with what it printed, so nothing is noted here. What it cannot give back was made by nobody.
 */
async function madeBy($: EngineInterface, agentId: string): Promise<readonly string[]> {
  const rows = await $.session.messages({ agentId }).catch(() => [])
  const calls = Array.isArray(rows) ? rows.flatMap(({ toolUses }) => toolUses) : []
  const printed = calls.flatMap(({ tool, input: { command }, text }) =>
    tool === 'Bash' && typeof command === 'string' && command.includes('mktemp') && text !== undefined ? madeIn(command, text) : [],
  )
  const spelled = await Promise.all(printed.map((path) => landingOf($, { path, isEntry: true }).catch(() => null)))
  return spelled.filter((path) => path !== null)
}

/** What prints nothing but why it failed. */
const silent = /^(?:cd|cp|mkdir|export|exit|true)$/
/** A line in which one of them, or `mktemp`, says that it failed, so that what stands behind it may not have run. */
const failure = /(?:^|[\s/])(?:mktemp|cd|cp|mkdir): /m
/** Only the call itself, whose output is then the path of what it made, as a variable is set to it. */
const maker = /^(?:\$\(\s*mktemp(?:[ \t][^()`|;&<>\n]*)?\)|`mktemp(?:[ \t][^`|;&<>\n]*)?`)$/
/** With `-u` it only thinks of a name and makes nothing. */
const isDry = (words: string): boolean => /\s-(?:[A-Za-z]*u|-dry-run)/.test(words)

/**
 * The paths that `mktemp` made in a command, which printed this. Only the first lines tell: those of a `mktemp` that stands
 * alone, and those of an `echo` of a variable set to one. Behind the first program that prints anything else no line is
 * known to be theirs, since a path there can be another agent's.
 */
function madeIn(command: string, printed: string): readonly string[] {
  const { parts, joints, variables, computed, isWhole } = readShell(command, 'Bash', '/')
  // Behind a condition an `echo` may have been passed over in silence.
  if (!isWhole || failure.test(printed) || joints.some((joint) => joint === '[[' || joint === '((')) return []
  const isMade = (name: string): boolean => {
    const [value = '', ...more] = computed[name] ?? []
    return variables[name]?.length === 0 && more.length === 0 && maker.test(value) && !isDry(value)
  }
  let lines = ''
  for (const { words, filled, redirects, stands } of parts) {
    if (stands === 'captured') continue
    const { program } = startedBy(words)
    if (silent.test(program) && redirects.length === 0) continue
    const isKnown = stands === 'alone' && redirects.length === 0
    const line = !isKnown ? null : words[0] === 'echo' ? echoed(filled.slice(1), isMade) : words[0] === 'mktemp' && !isDry(words.join(' ')) ? aPath : null
    if (line === null) break
    lines += `${line}\n`
  }
  const text = `${printed.replaceAll('\r\n', '\n').replace(/^Exit code \d+\n/, '')}\n`
  return lines === '' ? [] : (new RegExp(`^${lines}`).exec(text)?.slice(1) ?? [])
}

const aPath = String.raw`((?:[A-Za-z]:)?/[^\n]+?)`

/** The line an `echo` prints, as a pattern with a group for each path, or `null` where more stands in it than the paths and plain text. */
function echoed(words: readonly string[], isMade: (name: string) => boolean): string | null {
  const plain = words.join(' ').replace(/\0\$(?:\{(\w+)\}|(\w+))/g, (written, braced?: string, bare?: string) => (isMade(braced ?? bare ?? '') ? '\0' : written))
  if (/^-|[$`*?[{\\]/.test(plain)) return null
  return plain.replace(/[.+^}()|\]]/g, String.raw`\$&`).replaceAll('\0', () => aPath)
}

// What would compute on the graphics card

/** What only looks for the words behind it, or keeps them, and what prints them, into a file where one is named. */
const keepers = /^(?:[ef]?grep|rg|findstr|select-string|sls|git|gh)$/
const printers = /^(?:echo|printf|cat|write-output|write-host)$/

/** Whether a file of this name holds a text for a person, which nothing runs. */
const isDocument = (path: string): boolean => /\.(?:md|mdx|markdown|txt|rst|adoc|html?|log)$/i.test(path)

/** Why a command that has a browser compute on the card is refused, or `null`. The person's ruling alone passes it. */
export async function fenceCard($: EngineInterface, scope: Scope, call: ShellCall): Promise<Refusal | null> {
  const { parts, unread, variables } = readShell(call.command, call.tool, await $.session.cwd())
  const texts = [...parts, ...unread].filter((part) => mayStart(part)).map(({ words, redirects }) => {
    return [...words, ...redirects.filter(({ operator }) => operator.startsWith('<<')).map(({ target }) => target)]
  })
  // A script may take its flags from a variable in front of the command.
  if (texts.length > 0) texts.push(Object.values(variables).flat())
  return texts.some((words) => cardFlagsIn(words.join('\n')).length > 0) ? refuseCard($, scope) : null
}

/** Whether the words of a part may reach a program, or a file that one runs. */
function mayStart(part: Part): boolean {
  const { program } = startedBy(part.words)
  if (keepers.test(program)) return false
  if (!printers.test(program)) return true
  // PowerShell's redirect stands among the words.
  const inWords = part.words.filter((_word, at) => /^>>?$/.test(part.words[at - 1] ?? ''))
  return [...writtenBy(part).map(({ path }) => path), ...inWords].some((path) => !isDocument(path))
}

/** The same for a change of a file, where it brings in a flag that the file did not have. A document may speak of any. */
export async function fenceScript(
  $: EngineInterface,
  scope: Scope,
  { path }: FileCall,
  e: ToolCallInput,
): Promise<Refusal | null> {
  if (isDocument(path)) return null
  const read = await readText($, await spellPath($, await wholePath($, path)))
  const before = read.kind === 'found' ? read.value.replaceAll('\r\n', '\n') : ''
  const had = cardFlagsIn(before)
  return cardFlagsIn(textAfter(e, before)).every((flag) => had.includes(flag)) ? null : refuseCard($, scope)
}

/** What the file holds after the change. An `Edit` can make a flag of a single word, so its own words do not tell. */
function textAfter(e: ToolCallInput, before: string): string {
  const { content, new_source: cell, old_string: from, new_string: to } = e as Partial<Record<string, unknown>>
  if (typeof content === 'string') return content
  if (typeof cell === 'string') return cell
  if (typeof to !== 'string') return ''
  // Where the words are not found as they stand, Claude Code may still find them, so the new ones are read alone.
  if (typeof from !== 'string' || from === '' || !before.includes(from)) return to
  return before.split(from).join(to)
}

/**
 * The refusal, or `null` where the person allowed it in this work: they chose the yes themselves in the dialog that puts
 * this question. A ruling that Claude wrote down for them does not count, nor does `override`, which it can call unasked.
 */
async function refuseCard($: EngineInterface, scope: Scope): Promise<Refusal | null> {
  const standing = await look($, scope)
  if (standing.kind === 'holds') {
    const path = rulingsFile(workFolder(scope.place.roots, standing.held.work))
    const rulings = standingRulings((await readLines($, path, asRuling)).items).map(({ ruling }) => ruling)
    const newest = rulings.findLast(({ question }) => question !== null && isSameQuestion(question, cardTexts.question))
    // An option may be marked as recommended.
    if (newest?.source === 'dialog' && newest.answer.replace(/ \([^)]*\)$/, '') === cardTexts.yes) return null
  }
  return { reason: cardTexts.refused, instead: null, isPassable: false }
}
