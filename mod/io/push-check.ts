// Asks Git what a push would make public, and reads that and what `gh` would send for keys.
import type { EngineInterface } from 'claude-code'
import { cleanPath, type Hit, hitsIn, hitsInLog, logArgs, logBreak, type Post, type Push } from '../core/pushed.ts'
import { git } from './git.ts'
import { remoteName } from './remote.ts'

/** Git, or a file that a command names, did not give a text that has to be read. It is no fault of orchestra's. */
export class Unread extends Error {}

/** What a push would send, as Git knows it here. */
export interface Outgoing {
  readonly folder: string
  /** The branch checked out, or `null`. */
  readonly branch: string | null
  /** What names the commits to `log` and to `rev-list`. */
  readonly revisions: readonly string[]
  /** The branches and tags that would stand there. */
  readonly names: readonly string[]
  /** Each commit the command names by the branches it is pushed from and to, or `null` where every branch goes. */
  readonly tips: readonly { readonly names: readonly string[]; readonly commit: string }[] | null
}

/** What Git prints, or `null` where it ends with 1, by which it says "none" to these questions. */
async function say($: EngineInterface, folder: string, args: readonly string[]): Promise<string | null> {
  const answer = await git($, folder, args)
  if (answer === 'missing' || answer.exitCode > 1 || answer.isCut) throw new Unread()
  return answer.exitCode === 0 ? answer.stdout.trim() : null
}

const shortOf = (name: string): string => name.replace(/^refs\/heads\//, '')
const linesOf = (text: string | null): readonly string[] => (text ?? '').split('\n').filter((line) => line !== '')

/** What the push would send, or `null` where it only deletes. */
export async function outgoingOf($: EngineInterface, push: Push): Promise<Outgoing | null> {
  const { refs, hasTags } = push
  if (refs.length === 0 && !hasTags) return null
  const folder = await wholePath($, push.folder)
  const branch = await say($, folder, ['symbolic-ref', '--quiet', '--short', 'HEAD'])
  const named = await Promise.all(
    (typeof refs === 'string' ? [] : refs).map(async ({ source, target }) => ({
      commit: await say($, folder, ['rev-parse', '--verify', '--quiet', `${source}^{commit}`]),
      names: [source, target].map((name) => (name === 'HEAD' || name === '@' ? (branch ?? name) : shortOf(name))),
    })),
  )
  const tips = named.flatMap(({ commit, names }) => (commit === null ? [] : [{ commit, names }]))
  // For a name Git does not know every branch is read, and Git says itself what is wrong with it.
  const isAll = typeof refs === 'string' || tips.length < named.length
  const remote = push.remote === '' ? await usualRemote($, folder, branch) : push.remote
  const places = [...(isAll ? ['refs/heads'] : []), ...(isAll || hasTags ? ['refs/tags'] : [])]
  const listed = places.length === 0 ? null : await say($, folder, ['for-each-ref', '--format=%(refname)', ...places])
  return {
    folder,
    branch,
    revisions: [
      ...(refs === 'every' ? ['--all'] : isAll ? ['--branches', '--tags'] : tips.map(({ commit }) => commit)),
      ...(!isAll && hasTags ? ['--tags'] : []),
      ...(remote === null ? [] : ['--not', `--remotes=${remote}`]),
    ],
    names: [...new Set([...named.flatMap(({ names }) => names), ...linesOf(listed)])],
    tips: isAll ? null : tips,
  }
}

/** The remote a push goes to that names none. */
async function usualRemote($: EngineInterface, folder: string, branch: string | null): Promise<string | null> {
  const ofBranch =
    branch === null
      ? null
      : await say($, folder, ['for-each-ref', '--format=%(push:remotename)', `refs/heads/${branch}`])
  return ofBranch === null || ofBranch === '' ? remoteName($, folder) : ofBranch
}

/** The commit at which the push would send this branch, or `null` where it does not send it. */
export async function tipOf($: EngineInterface, { folder, tips }: Outgoing, branch: string): Promise<string | null> {
  if (tips !== null) return tips.find(({ names }) => names.includes(branch))?.commit ?? null
  return say($, folder, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}^{commit}`])
}

export async function countCommits($: EngineInterface, { folder, revisions }: Outgoing): Promise<number> {
  return linesOf(await say($, folder, ['rev-list', ...revisions])).length
}

/** The keys in what the push would send: in the names first, then in the commits, the newest of them first. */
export async function hitsInPush($: EngineInterface, { folder, revisions, names }: Outgoing): Promise<readonly Hit[]> {
  const hits = names.flatMap((name) => hitsIn(name, () => ({ at: 'branch' })))
  // A call of `$.process.run` gives back 4 MiB, and a first push can be longer.
  const child = $.process.spawn({
    argv: ['git', ...logArgs(revisions)],
    cwd: folder,
    env: { LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0' },
  })
  let rest = ''
  for (;;) {
    const next = await child.next()
    if (next.done === true) {
      if (next.value.code !== 0) throw new Unread()
      return [...hits, ...hitsInLog(rest)]
    }
    if (next.value.stream !== 'stdout') continue
    const from = Math.max(0, rest.length - logBreak.length)
    rest += next.value.text
    if (!rest.includes(logBreak, from)) continue
    const end = rest.lastIndexOf(logBreak)
    hits.push(...hitsInLog(rest.slice(0, end)))
    rest = rest.slice(end + 1)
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

/** The path without a `~` in front. Git Bash takes its home folder from `HOME`, and from the profile without one. */
async function wholePath($: EngineInterface, path: string | null): Promise<string> {
  if (path === null) throw new Unread()
  if (!path.startsWith('~')) return path
  return `${(await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')) ?? ''}${path.slice(1)}`
}
