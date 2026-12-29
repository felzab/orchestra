// The set-up of git in a folder that has none.
import type { EngineInterface } from 'claude-code'
import { treesLine } from '../core/agent-tree.ts'
import type { Phase, Scope } from '../core/types.ts'
import { gitSetUpTexts } from '../text/git-setup.ts'
import { openWorkspaceTexts } from '../text/open-workspace.ts'
import { askGit, commitOwn, eachFile, isPrivateName, listStatus, privateNames } from './commit-own.ts'
import { excludeLines, noteWritten } from './exclude-line.ts'
import { endUnwritten } from './work.ts'
import { spellPath } from './workspace.ts'

/** Without the first a switch or a merge rewrites the line ends of text files where the person's git converts them. */
const settings = { 'core.autocrlf': 'false', 'core.longpaths': 'true' }
/** What every commit bears where git knows no name or no address, without which it makes none. */
const placeholders = { 'user.name': 'Orchestra', 'user.email': 'orchestra@localhost' }
/** Office lays the last beside each open document, and Git cannot read it. */
const excluded = [treesLine, ...privateNames, '~$*']

/**
 * Sets git up with one first commit of the folder as it is, or goes on where an earlier set-up was cut short before that
 * commit: a folder that has one is not given here. Once it stands it sets `gitSetUp` in `$.state`, by which the orders and
 * the trees of this conversation know of it.
 *
 * Each step is made whatever `written/` says: an entry there is made before its step, so a kill between the two leaves an
 * entry of nothing.
 */
export async function setUpGit($: EngineInterface, scope: Scope): Promise<Phase> {
  const { workspace } = scope.place
  // The settings stand before the first commit, so that it takes each file as it is.
  let fault = await makeRepository($, scope)
  for (const [key, value] of Object.entries(settings)) {
    fault ??= await setValue($, scope, key, value)
  }
  for (const [key, value] of Object.entries(placeholders)) {
    fault ??= (await isKnown($, workspace, key)) ? null : await setValue($, scope, key, value)
  }
  fault ??= endUnwritten(await excludeLines($, scope, excluded))?.text ?? null
  if (fault !== null) return { kind: 'stops', text: fault }
  const made = await commitOwn($, scope, gitSetUpTexts.firstCommit)
  if (made.kind !== 'committed') {
    return { kind: 'stops', text: made.kind === 'held' ? gitSetUpTexts.held(made.path) : made.text }
  }
  await $.state.set({ plugin: 'orchestra', key: 'gitSetUp' }, true)

  // What git still reports was left out by its path, and what it ignores by a line.
  const left = await listStatus($, workspace, [...eachFile, '--ignored=matching'])
  if (left.kind === 'failed') return { kind: 'stops', text: left.text }
  const paths = left.changes
    .filter(({ code, path }) => code === '??' || (code === '!!' && isPrivateName(path)))
    .map(({ path }) => path)
  return {
    kind: 'goes',
    said: [
      gitSetUpTexts.done,
      ...(made.inner.length === 0 ? [] : [openWorkspaceTexts.innerProjects(made.inner)]),
      ...(paths.length === 0 ? [] : [gitSetUpTexts.leftOut(paths.sort())]),
    ],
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

/** Whether git knows a value for the key, set for this repository or for all of the person's. */
async function isKnown($: EngineInterface, folder: string, key: string): Promise<boolean> {
  const asked = await askGit($, folder, ['config', '--get', key])
  return asked.kind === 'done' && asked.printed.trim() !== ''
}

/** Sets the key for this repository alone. Gives why it stopped, or `null`. */
async function setValue($: EngineInterface, scope: Scope, key: string, value: string): Promise<string | null> {
  const { workspace } = scope.place
  const unnoted = await note($, scope, 'gitConfig', `${workspace}/.git/config`, `${key}=${value}`)
  if (unnoted !== null) return unnoted
  const made = await askGit($, workspace, ['config', key, value])
  return made.kind === 'failed' ? made.text : null
}

/** Writes down what is about to be made. Gives why it stopped, or `null`. */
async function note(
  $: EngineInterface,
  scope: Scope,
  kind: 'git' | 'gitConfig',
  target: string,
  value: string | null,
): Promise<string | null> {
  return endUnwritten(await noteWritten($, scope, kind, target, value))?.text ?? null
}
