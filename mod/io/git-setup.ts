// The set-up of git in a folder that has none.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { workFile, workFolder, writtenFolder } from '../core/paths.ts'
import { asWork, asWrittenThing, type WrittenThing } from '../core/records.ts'
import { entryId, timeAt } from '../core/time.ts'
import type { Phase, Scope } from '../core/types.ts'
import { gitSetUpTexts } from '../text/git-setup.ts'
import { askGit, commitOwn } from './commit-own.ts'
import { excludeLines } from './exclude-line.ts'
import { readHeld } from './holder.ts'
import { readEntries, readJson, writeJson } from './store.ts'
import { endUnwritten } from './work.ts'
import { spellPath } from './workspace.ts'

/** Without the first a landing and its undo rewrite the line ends of text files where the person's git converts them. */
const settings = { 'core.autocrlf': 'false', 'core.longpaths': 'true' }
/** What every commit bears where git knows no name or no address, without which it makes none. */
const placeholders = { 'user.name': 'Orchestra', 'user.email': 'orchestra@localhost' }
const excluded = ['.claude/worktrees/', '.env*', '*.pem']
/** A file that the last two of these lines keep out. On Windows and macOS git takes them in any case. */
const isExcluded = (path: string): boolean => /(?:^|\/)(?:\.env[^/]*|[^/]*\.pem)\/?$/i.test(path)

/** What the set-up leaves to say later. */
interface SetUpGit {
  /** Whether it filled in the name or the address that every commit bears. */
  readonly hasFilledName: boolean
}

/**
 * Sets git up with one first commit of the folder as it is, or goes on where an earlier set-up was cut short. Once that
 * commit stands it sets `gitSetUp` in `$.state`, by which the orders and the trees of this conversation know of it.
 *
 * Each step is made where the folder does not show its result, whatever `written/` says: an entry there is made before its
 * step, so a kill between the two leaves an entry of nothing.
 */
export async function setUpGit($: EngineInterface, scope: Scope): Promise<Phase<SetUpGit>> {
  const { workspace } = scope.place
  // The settings stand before the first commit, so that it takes each file as it is.
  let fault = await makeRepository($, scope)
  for (const [key, value] of Object.entries(settings)) {
    fault ??= (await localValue($, workspace, key)) === value ? null : await setValue($, scope, key, value)
  }
  for (const [key, value] of Object.entries(placeholders)) {
    fault ??= (await valuesOf($, workspace, key)).at(-1)?.value ? null : await setValue($, scope, key, value)
  }
  fault ??= endUnwritten(await excludeLines($, scope, excluded))?.text ?? null
  fault ??= await commitOnce($, scope)
  if (fault !== null) return { kind: 'stops', text: fault }
  await $.state.set({ plugin: 'orchestra', key: 'gitSetUp' }, true)

  // What git still reports was left out by its path, and what it ignores by a line.
  const left = await askGit($, workspace, ['status', '--porcelain', '-z', '-uall', '--ignored=matching'])
  if (left.kind === 'failed') return { kind: 'stops', text: left.text }
  const paths = left.printed.split('\0').flatMap((entry) => {
    const path = entry.slice(3)
    return entry.startsWith('??') || (entry.startsWith('!!') && isExcluded(path)) ? [path] : []
  })
  const filled = await Promise.all(
    Object.entries(placeholders).map(async ([key, value]) => (await localValue($, workspace, key)) === value),
  )
  return {
    kind: 'goes',
    said: [gitSetUpTexts.done, ...(paths.length === 0 ? [] : [gitSetUpTexts.leftOut(paths.sort())])],
    hasFilledName: filled.includes(true),
  }
}

/** `git init` in the folder itself, also where a repository further up holds it. Gives why it stopped, or `null`. */
async function makeRepository($: EngineInterface, scope: Scope): Promise<string | null> {
  const { workspace } = scope.place
  const top = await askGit($, workspace, ['rev-parse', '--show-toplevel'])
  if (top.kind === 'done' && (await spellPath($, top.printed.trim())) === workspace) return null
  const unnoted = await note($, scope, 'git', `${workspace}/.git`, null)
  if (unnoted !== null) return unnoted
  const made = await askGit($, workspace, ['init', '-b', 'main'])
  return made.kind === 'failed' ? made.text : null
}

/** The first commit, or nothing where one stands. Gives why there is none, or `null`. */
async function commitOnce($: EngineInterface, scope: Scope): Promise<string | null> {
  const head = await askGit($, scope.place.workspace, ['rev-parse', '--verify', '--quiet', 'HEAD'])
  if (head.kind === 'done') return null
  const made = await commitOwn($, scope, gitSetUpTexts.firstCommit)
  if (made.kind === 'committed') return null
  return made.kind === 'held' ? gitSetUpTexts.held(made.path) : made.text
}

/** Every value git knows for the key, the one in force last, each with where it was set. */
async function valuesOf($: EngineInterface, folder: string, key: string) {
  const asked = await askGit($, folder, ['config', '--show-scope', '--get-all', key])
  const lines = asked.kind === 'done' ? asked.printed.split('\n').filter((line) => line !== '') : []
  return lines.map((line) => {
    const [scope = '', ...value] = line.split('\t')
    return { scope, value: value.join('\t').trim() }
  })
}

/** The value set for this repository alone, or `undefined`. */
async function localValue($: EngineInterface, folder: string, key: string): Promise<string | undefined> {
  return (await valuesOf($, folder, key)).findLast(({ scope }) => scope === 'local')?.value
}

/** Sets the key for this repository alone. Gives why it stopped, or `null`. */
async function setValue($: EngineInterface, scope: Scope, key: string, value: string): Promise<string | null> {
  const { workspace } = scope.place
  const unnoted = await note($, scope, 'gitConfig', `${workspace}/.git/config`, `${key}=${value}`)
  if (unnoted !== null) return unnoted
  const made = await askGit($, workspace, ['config', key, value])
  return made.kind === 'failed' ? made.text : null
}

/** Writes down what is about to be made, once, with the work it is made for. Gives why it stopped, or `null`. */
async function note(
  $: EngineInterface,
  scope: Scope,
  kind: WrittenThing['kind'],
  target: string,
  value: string | null,
): Promise<string | null> {
  const { roots } = scope.place
  const { items } = await readEntries($, writtenFolder(roots), asWrittenThing)
  const isNoted = items.some(
    ({ value: one }) => one.kind === kind && one.target === target && one.value === value && one.takenBack === null,
  )
  if (isNoted) return null
  const held = await readHeld($, scope)
  const work = held.kind === 'found' ? await readJson($, workFile(workFolder(roots, held.value.work)), asWork) : held
  const now = await $.clock.now()
  const thing: WrittenThing = {
    kind,
    target,
    value,
    work: held.kind === 'found' ? held.value.work : null,
    session: work.kind === 'found' ? (findOpenSession(work.value)?.name ?? null) : null,
    at: timeAt(now),
    takenBack: null,
  }
  return endUnwritten(await writeJson($, scope, `${writtenFolder(roots)}/${entryId(now)}.json`, thing))?.text ?? null
}
