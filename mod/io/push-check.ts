// Asks Git what a push would make public, and reads that and what `gh` would send for keys.
import type { EngineInterface } from 'claude-code'
import * as log from '../core/push-log.ts'
import { cleanPath, type Hit, hitsIn, hitsInLog, logBreak } from '../core/push-log.ts'
import { type Post, type Push, pushSettings, withSettings } from '../core/pushed.ts'
import { git } from './git.ts'
import { remoteName } from './remote.ts'

/** Git, or a file that a command names, did not give a text that has to be read. It is no fault of orchestra's. */
export class Unread extends Error {}

/** What a push would send, as Git knows it here. */
export interface Outgoing {
  readonly folder: string
  /** What names the commits to `log` and to `rev-list`. */
  readonly revisions: readonly string[]
  /** The commits and tags that the place it goes to has already, by their ids. */
  readonly known: readonly string[]
  /** The branches and tags that would stand there. */
  readonly names: readonly string[]
  /** Each branch, and each tag with its message, where Git was asked for them. */
  readonly listed: ReturnType<typeof log.refsIn>
  /** Each commit the command names by the branches it is pushed from and to, or `null` where every branch goes. */
  readonly tips: readonly { readonly names: readonly string[]; readonly commit: string }[] | null
}

type Ask = (...args: readonly string[]) => Promise<string | null>

/** What Git prints, or `null` where it ends with 1, by which it says "none" to these questions. */
async function say($: EngineInterface, folder: string, args: readonly string[], stdin?: string): Promise<string | null> {
  const answer = await git($, folder, args, stdin === undefined ? {} : { stdin })
  if (answer === 'missing' || answer.exitCode > 1 || answer.isCut) throw new Unread()
  return answer.exitCode === 0 ? answer.stdout.trim() : null
}

const shortOf = (name: string): string => name.replace(/^refs\/heads\//, '')
/** The whole name of a tag, which git takes with and without what stands in front. */
const tagOf = (name: string): string => `refs/tags/${name.replace(/^(?:refs\/)?tags\//, '')}`
const linesOf = (text: string | null): readonly string[] => (text ?? '').split('\n').filter((line) => line !== '')

/** What the push would send: `submodules` where theirs go along, and `null` where it only deletes. */
export async function outgoingOf($: EngineInterface, push: Push): Promise<Outgoing | 'submodules' | null> {
  if (push.refs.length === 0 && !push.hasTags) return null
  const folder = await wholePath($, push.folder)
  const own = push.settings.flatMap((setting) => ['-c', setting])
  const ask: Ask = (...args) => say($, folder, [...own, ...args])
  const branch = await ask('symbolic-ref', '--quiet', '--short', 'HEAD')
  const remote = push.remote === '' ? await usualRemote($, folder, ask, branch) : push.remote
  // Claude Code starts a mod's git with settings of its own, `submodule.recurse=false` among them, which would cover up the
  // person's. They have the scope `command`, as those have that the push itself gives, which `withSettings` adds.
  const settings = linesOf(await say($, folder, ['config', '--show-scope', '--get-regexp', pushSettings]))
    .filter((line) => !line.startsWith('command\t'))
    .map((line) => line.replace(/^\w+\t/, ''))
  const { refs, hasTags, hasSubmodules } = withSettings(push, remote, settings)
  if (hasSubmodules) return 'submodules'
  const commitOf = (name: string) => ask('rev-parse', '--verify', '--quiet', `${name}^{commit}`)
  const named = await Promise.all(
    (typeof refs === 'string' ? [] : refs).map(async ({ source, target }) => ({
      commit: await commitOf(source),
      source,
      names: [source, target].map((name) => (name === 'HEAD' || name === '@' ? (branch ?? name) : shortOf(name))),
    })),
  )
  const tips = named.flatMap(({ commit, names }) => (commit === null ? [] : [{ commit, names }]))
  // For a name Git does not know every branch is read, and Git says itself what is wrong with it.
  const isAll = typeof refs === 'string' || tips.length < named.length
  const places = isAll
    ? ['refs/heads', 'refs/tags']
    : hasTags
      ? ['refs/tags']
      : named.flatMap(({ source }) => (source === 'HEAD' ? [] : tagOf(source)))
  const listed = log.refsIn(places.length === 0 ? '' : ((await ask('for-each-ref', log.refForm, ...places)) ?? ''))
  // The commit checked out can stand on no branch.
  const head = isAll ? await commitOf('HEAD') : null
  return {
    folder,
    revisions: [
      ...(refs === 'every' ? ['--all'] : isAll ? ['--branches', '--tags'] : tips.map(({ commit }) => commit)),
      ...(!isAll && hasTags ? ['--tags'] : []),
      ...(head === null ? [] : [head]),
    ],
    known: remote === null ? [] : await knownThere($, folder, own, remote),
    names: [...new Set([...named.flatMap(({ names }) => names), ...listed.map(({ name }) => name)])],
    listed,
    tips: isAll ? null : tips,
  }
}

/** The remote a push goes to that names none. */
async function usualRemote(
  $: EngineInterface,
  folder: string,
  ask: Ask,
  branch: string | null,
): Promise<string | null> {
  const ofBranch =
    branch === null ? null : await ask('for-each-ref', '--format=%(push:remotename)', `refs/heads/${branch}`)
  return ofBranch === null || ofBranch === '' ? remoteName($, folder) : ofBranch
}

/** How long the place has to answer, in milliseconds. */
const longestAnswer = 10_000

/**
 * What the place a push goes to has, asked of the place itself: Git's own notes on a remote stay as they were where the
 * remote gets another address. Where it does not answer nothing is known, so that more is read and never less.
 */
async function knownThere(
  $: EngineInterface,
  folder: string,
  own: readonly string[],
  remote: string,
): Promise<readonly string[]> {
  const urls = await git($, folder, [...own, 'remote', 'get-url', '--push', '--all', remote])
  // Where no remote has that name it is the address itself.
  const [address, second] = urls === 'missing' || urls.exitCode !== 0 ? [remote] : linesOf(urls.stdout.trim())
  if (address === undefined || second !== undefined) return []
  // Nobody is asked for a password here.
  const init = { env: { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }, timeoutMs: longestAnswer }
  const there = await git($, folder, [...own, 'ls-remote', '--heads', '--tags', address], init).catch(() => 'missing')
  if (typeof there === 'string' || there.exitCode !== 0) return []
  return [...there.stdout.matchAll(/^(\w{40,})\t/gm)].map(([, id = '']) => id)
}

/** The commit at which the push would send this branch, or `null` where it does not send it. */
export async function tipOf($: EngineInterface, { folder, tips }: Outgoing, branch: string): Promise<string | null> {
  if (tips !== null) return tips.find(({ names }) => names.includes(branch))?.commit ?? null
  return branchTip($, folder, branch)
}

function branchTip($: EngineInterface, folder: string, branch: string): Promise<string | null> {
  return say($, folder, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}^{commit}`])
}

/** The one branch or tag that the push sends, or `null` where it sends several, or a commit by another name. */
export async function onlyRefOf(
  $: EngineInterface,
  { folder, tips, listed }: Outgoing,
): Promise<{ readonly kind: 'branch' | 'tag'; readonly name: string } | null> {
  const [first, second] = tips ?? []
  const name = first?.names[0]
  if (name === undefined || second !== undefined) return null
  const tag = tagOf(name)
  if (listed.some((one) => one.name === tag)) return { kind: 'tag', name: tag.replace('refs/tags/', '') }
  return (await branchTip($, folder, name)) === null ? null : { kind: 'branch', name }
}

/** Whether both send the same commits and tags. */
export const isSame = (one: Outgoing, other: Outgoing): boolean => {
  const [first, second] = [one, other].map(({ revisions, listed }) => JSON.stringify([revisions, listed]))
  return first === second
}

export async function countCommits($: EngineInterface, { folder, revisions, known }: Outgoing): Promise<number> {
  const input = log.knownInput(known)
  return linesOf(await say($, folder, ['rev-list', ...log.lessKnown, ...revisions], input)).length
}

/** The keys in what the push would send: in the names and the tags, then in the commits, the newest of them first. */
export async function hitsInPush($: EngineInterface, outgoing: Outgoing): Promise<readonly Hit[]> {
  const { folder, revisions, known, names, listed } = outgoing
  const hits = [
    ...names.flatMap((name) => hitsIn(name, () => ({ at: 'branch' }))),
    ...listed
      .filter(({ id }) => !known.includes(id))
      .flatMap(({ name, message }) => hitsIn(message, (line) => ({ at: 'tag', tag: name.replace('refs/tags/', ''), line }))),
  ]
  // A call of `$.process.run` gives back 4 MiB, and a first push can be longer.
  const child = $.process.spawn({
    argv: ['git', ...log.logArgs(revisions)],
    cwd: folder,
    env: { LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0', ...log.logEnv },
    input: log.knownInput(known),
  })
  // One commit can be as long as a file of the project, so its pieces are joined once and looked through once.
  let pieces: string[] = []
  for (;;) {
    const next = await child.next()
    if (next.done === true) {
      if (next.value.code !== 0) throw new Unread()
      return [...hits, ...hitsInLog(pieces.join(''))]
    }
    const { stream, text } = next.value
    if (stream !== 'stdout') continue
    pieces.push(text)
    // A commit whose beginning two pieces part is cut off with the next one.
    if (!text.includes(logBreak)) continue
    const all = pieces.join('')
    const at = all.lastIndexOf(logBreak)
    hits.push(...hitsInLog(all.slice(0, at)))
    pieces = [all.slice(at + 1)]
  }
}

/** Each text that `gh` would send, with the keys in it. */
export async function readPost(
  $: EngineInterface,
  { texts, files, isUnread }: Post,
): Promise<readonly { readonly text: string; readonly hits: readonly Hit[] }[]> {
  if (isUnread) throw new Unread()
  const typed = texts.map(({ what, text }) => ({ text, hits: hitsIn(text, (line) => ({ at: 'typed', what, line })) }))
  const read = files.map(async (file) => {
    const path = await wholePath($, file)
    const text = await $.fs.read(path).catch(() => Promise.reject(new Unread()))
    return { text, hits: hitsIn(text, (line) => ({ at: 'file', file: cleanPath(file), line })) }
  })
  return [...typed, ...(await Promise.all(read))]
}

/**
 * The path without a `~` in front, and on Windows without the `/tmp` by which Git Bash names the person's own temp folder.
 * Git Bash takes its home folder from `HOME`, and from the profile without one.
 */
async function wholePath($: EngineInterface, path: string | null): Promise<string> {
  if (path === null) throw new Unread()
  if (/^\/tmp(?:\/|$)/.test(path) && (await $.session.info()).platform === 'windows') {
    return `${(await $.env.get('TEMP')) ?? ''}${path.slice('/tmp'.length)}`
  }
  if (!path.startsWith('~')) return path
  return `${(await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')) ?? ''}${path.slice(1)}`
}
