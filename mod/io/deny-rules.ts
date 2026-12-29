// The person's rules on their files, as Claude Code itself answers them.
import type { EngineInterface, ToolCheckResult } from 'claude-code'
import { realPath } from './scope.ts'
import { readHome } from './store.ts'

/**
 * A rule whose tool is one for files, or whose tool's name holds a wildcard that may cover one, as `*` does and `mcp__*`
 * does not (https://code.claude.com/docs/en/permissions, "Tool name wildcards"). One question too many costs little.
 */
const isForFiles = /^(?:(?:Read|Edit|Write|NotebookEdit|Grep|Glob)(?:\(|$)|(?!mcp__)[^(]*\*)/

/**
 * The person's deny and ask rules that can say something of a file, or `null` where Claude Code gives none, since they are
 * kept on another machine or are too many. Then one may.
 */
async function fileRules($: EngineInterface): Promise<readonly string[] | null> {
  const { value: known } = await $.state.get({ plugin: 'engine', key: 'rules' })
  if (known === undefined) return null
  return known.rules.flatMap(({ behavior, rule }) => (behavior !== 'allow' && isForFiles.test(rule) ? [rule] : []))
}

/** Whether any rule can say something of a file, which most people have none of. */
export async function mayHoldRules($: EngineInterface): Promise<boolean> {
  return (await fileRules($))?.length !== 0
}

/**
 * For a look over all files of a folder: whether a rule can mean the file at a path, so that Claude Code has to be asked. A
 * question takes it some 20 milliseconds, which for the files of a large folder is a quarter of an hour. The last name of a
 * rule's pattern that is none of `*`, `.` and `~` has to stand in the path, however the case is. Claude Code follows links on
 * both sides (https://code.claude.com/docs/en/permissions, "How rules match a symlinked path"), so where the pattern's own
 * path and the file's folder really lie counts too. Whatever cannot be told counts as a yes. A file that is itself a link is
 * passed over, since git commits no more of it than where it leads.
 */
export async function makeRuleSieve($: EngineInterface, workspace: string): Promise<(path: string) => Promise<boolean>> {
  const rules = await fileRules($)
  const names = await Promise.all((rules ?? ['*']).map((rule) => namesOf($, workspace, rule)))
  if (names.length === 0) return () => Promise.resolve(false)
  if (names.includes(null)) return () => Promise.resolve(true)
  const isNamed = new RegExp(
    `/(?:${names
      .flatMap((some) => some ?? [])
      .map(asPattern)
      .join('|')})(?:/|$)`,
    'i',
  )
  const folders = new Map<string, Promise<string | null>>()
  return async (path) => {
    const at = path.lastIndexOf('/')
    const folder = path.slice(0, at)
    const real = folders.get(folder) ?? realPath($, folder)
    folders.set(folder, real)
    const landed = await real
    return landed === null || isNamed.test(path) || isNamed.test(`${landed}${path.slice(at)}`)
  }
}

/** A name in which `*` stands for any run of characters and `?` for one, as a pattern. */
const asPattern = (name: string): string =>
  name
    .replace(/[.+^$()|]/g, '\\$&')
    .replace(/\*+/g, '[^/]*')
    .replaceAll('?', '[^/]')

/** A name that Claude Code can read in another way than it stands, or that the match of names here cannot. */
const isOdd = /[^\x20-\x7E]|[[\]{}\\!:]|\s$/

/** The names of which one stands in each path the rule can mean, or `null` where the rule may mean any path. */
async function namesOf($: EngineInterface, workspace: string, rule: string): Promise<readonly string[] | null> {
  const pattern = /^[^(]+\((.*)\)$/.exec(rule)?.[1] ?? ''
  const parts = pattern.split('/')
  const at = parts.findLastIndex((one) => !/^(?:\*+|\.{0,2}|~)$/.test(one))
  const name = parts[at]
  if (name === undefined || isOdd.test(name)) return null
  const plain = parts.slice(0, at + 1).join('/')
  if (/[*?]/.test(plain)) return [name]
  // Two slashes open a path from the root, and `~` one from the person's own folder. Any other is from the project.
  const whole = plain.startsWith('//')
    ? plain.slice(1)
    : plain.startsWith('~/')
      ? `${await readHome($)}${plain.slice(1)}`
      : `${workspace}/${plain.replace(/^\.?\//, '')}`
  try {
    const { realPath: real } = await $.fs.stat(whole, { resolve: true })
    const last = real?.replaceAll('\\', '/').replace(/^.*\//, '')
    return last === undefined || isOdd.test(last) ? null : [name, last]
  } catch (error) {
    // Of what is not there yet the name alone is known.
    return /\b(?:ENOENT|ENOTDIR)\b/.test(String(error)) ? [name] : null
  }
}

/**
 * What Claude Code would say to this call of Claude's own, by the person's rules, the mode and its own checks. A session
 * that lacks the tool may not do by orchestra what the tool does, so there it is `deny` (docs/platform.md, D9).
 */
export function verdictOn(
  $: EngineInterface,
  call: Parameters<EngineInterface['tool']['check']>[0],
): Promise<ToolCheckResult['decision']> {
  return $.tool.check(call).then(
    ({ decision }) => decision,
    () => 'deny',
  )
}
