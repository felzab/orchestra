// An agent's own commits, which draw no question.
import type { EngineInterface } from 'claude-code'
import { workFolder } from '../core/paths.ts'
import { liesIn } from '../core/places.ts'
import { asHelper, type Helper } from '../core/records.ts'
import { readShell } from '../core/shell.ts'
import type { ShellCall } from '../core/tool-calls.ts'
import type { Found, Scope } from '../core/types.ts'
import { findStarted, recordFile } from '../io/agents.ts'
import { placesOf } from '../io/own-places.ts'
import { readJson } from '../io/store.ts'
import { spellPath } from '../io/workspace.ts'

/**
 * The options that pass, each by itself. The list says what is allowed and not what is refused, since git takes
 * `--no-veri` and `-nm` for `--no-verify`, and a commit that skips the project's hooks has to ask.
 */
const options: ReadonlyMap<string, readonly string[]> = new Map([
  ['add', ['-A', '-u']],
  ['commit', ['-a', '-m', '-F']],
])

/** Whether the whole command is an `add`, a `commit` or the merge of its order, by an agent in its own tree. */
export async function mayCommit($: EngineInterface, scope: Scope, call: ShellCall): Promise<boolean> {
  const { tool, command, leavesSandbox, agentId } = call
  if (tool !== 'Bash' || leavesSandbox || agentId === null) return false
  const cwd = await $.session.cwd()
  const steps = gitStepsOf(command, cwd)
  if (steps === null) return false
  const [[kind, merged = '', ...more] = []] = steps
  const isMerge = steps.length === 1 && kind === 'merge' && more.length === 0
  const files = isMerge ? [] : messageFilesOf(steps)
  if (files === null) return false

  const places = await placesOf($, scope, agentId)
  const tree = (await places?.changes())?.find((place) => place.kind === 'tree')
  if (tree === undefined || !liesIn(await spellPath($, cwd), tree.path)) return false
  if (isMerge) {
    const branches = await branchesBefore($, scope, agentId)
    return merged === '--abort' ? branches.length > 0 : branches.includes(merged)
  }
  const scratch = places?.scratch ?? null
  const spelled = await Promise.all(files.map((file) => spellPath($, file).catch(() => null)))
  return spelled.every((file) => file !== null && scratch !== null && liesIn(file, scratch))
}

/** What the shell takes as text: a string in quotes, a character behind a backslash, or a comment, which opens a word. */
const quotedOrComment = /\$'(?:\\[^]|[^'\\])*'|'[^']*'|"(?:\\[^]|[^"\\])*"|\\[^]#?|(?<![^\s&])#[^\n]*/g

/**
 * The words behind `git` of each command, or `null` where the whole is more than calls of git joined by `&&`. A variable
 * set anywhere counts as more, since `GIT_DIR=/x git add .` works on another repository, and so does what the shell can
 * make an option of outside quotes: `-m x$IFS--no-verify` and `-m {x,--no-verify}` are both `-m x --no-verify`.
 */
function gitStepsOf(command: string, folder: string): readonly (readonly string[])[] | null {
  const { parts, joints, variables, faults } = readShell(command, 'Bash', folder)
  const isMore = joints.some((joint) => joint !== '&&') || Object.keys(variables).length > 0
  if (isMore || faults.length > 0 || parts.length === 0) return null
  // Braces matter only where they open a word or stand in an option: each word of `src/{a,b}.ts` opens with `src/`.
  if (/\$|(?<!\S)(?:-\S*)?\{/.test(command.replace(quotedOrComment, ''))) return null
  const isGit = parts.every(({ words, redirects }) => words[0] === 'git' && redirects.length === 0)
  return isGit ? parts.map(({ words }) => words.slice(1)) : null
}

/** The files `-F` names, where the steps are at most one `add` and one `commit` with the listed options alone, or `null`. */
function messageFilesOf(steps: readonly (readonly string[])[]): readonly string[] | null {
  if (new Set(steps.map(([kind]) => kind)).size < steps.length) return null
  const files: string[] = []
  for (const [kind = '', ...words] of steps) {
    const listed = options.get(kind)
    if (listed === undefined) return null
    for (let at = 0; at < words.length; at += 1) {
      const word = words[at] ?? ''
      if (!listed.includes(word)) {
        // A variable in quotes can hold an option, and an escape such as `$'\x2d'` stands as it is written.
        if (/^[-$\\]/.test(word)) return null
      } else if (word === '-m' || word === '-F') {
        at += 1
        const value = words[at]
        if (value === undefined) return null
        // A file is judged by its path alone, so that has to be written in full.
        if (word === '-F' && !/^(?:[A-Za-z]:)?[\\/][^$]*$/.test(value)) return null
        if (word === '-F') files.push(value)
      }
    }
  }
  return files
}

/**
 * The recorded branch of each agent whose work came to this one in turn, which its order has it merge. It ends at a record
 * that cannot be read, whose merge then asks.
 */
async function branchesBefore($: EngineInterface, scope: Scope, agentId: string): Promise<readonly string[]> {
  const started = await findStarted($, agentId)
  if (started.kind !== 'found') return []
  const folder = workFolder(scope.place.roots, started.value.work)
  const branches: string[] = []
  const met = new Set<string>()
  let name: string | null = started.value.name
  while (name !== null && !met.has(name)) {
    const record: Found<Helper> = await readJson($, recordFile(folder, name), asHelper)
    if (record.kind !== 'found') break
    const { branch = null, succeeds = null }: Helper = record.value
    // The first is the agent's own.
    if (met.size > 0 && branch !== null) branches.push(branch)
    met.add(name)
    name = succeeds
  }
  return branches
}
