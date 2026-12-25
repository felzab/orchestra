// A made-up git for the tests of what works with branches, trees and merges. It holds one repository in the files of the
// made-up disk, so that a test writes a file and git sees it. A command, an option or a word it does not know throws, and so
// does a call whose answer it would have to guess, so that no test stands on a guess. checks/git.check.ts compares it with
// the real one.
//
// It is simpler than git in three ways. A file's change on one side of a merge is one stretch of lines, from the first that
// differs to the last. The lines that `info/exclude` and `.gitignore` hold are a name, a path from the top or a folder, with
// `*` alone as a sign. And a remote is no repository of its own: it holds what was pushed to it from here.
import { refForm } from '../mod/core/push-log.ts'

interface GitAnswer {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

/** The files of one commit, or of an index, by their paths from the top. */
type Tree = ReadonlyMap<string, string>

interface Commit {
  readonly id: string
  readonly parents: readonly string[]
  readonly tree: Tree
  readonly message: string
  /** When it was made, in milliseconds. */
  readonly at: number
  /** When its author wrote it first, which an amended commit and a picked one keep. */
  readonly writtenAt: number
}

/** The branches of one place by their names, each with the commits it stood at, the newest first, as its reflog has them. */
class Refs extends Map<string, string> {
  readonly logs = new Map<string, { readonly commit: string; readonly at: number }[]>()
  readonly #clock: { readonly now: number }
  constructor(clock: { readonly now: number }) {
    super()
    this.#clock = clock
  }
  override set(name: string, commit: string): this {
    if (this.get(name) !== commit) this.logs.set(name, [{ commit, at: this.#clock.now }, ...(this.logs.get(name) ?? [])])
    return super.set(name, commit)
  }
  override delete(name: string): boolean {
    this.logs.delete(name)
    return super.delete(name)
  }
}

type Kind = 'merge' | 'revert' | 'cherry-pick'

/** One folder with a checkout: the main one, or a worktree. */
interface Checkout {
  readonly path: string
  /** What git calls it in its own folder: the last name of its path, with a number where that is taken. */
  readonly name: string
  /** `null` where it stands on a commit alone. */
  branch: string | null
  /** The commit where there is no branch. */
  detached: string | null
  index: Map<string, string>
  /** What a merge, a revert or a cherry-pick left open: what its commit says, and each path in conflict with its two letters. */
  open: {
    readonly kind: Kind
    /** The commit that is merged, taken back or picked, which `MERGE_HEAD`, `REVERT_HEAD` or `CHERRY_PICK_HEAD` names. */
    readonly commit: string
    readonly message: string
    readonly unmerged: Map<string, string>
  } | null
  /** Why `worktree lock` locked it, an empty text where no reason was given, or `null` where it is not locked. */
  lock: string | null
}

interface Remote {
  readonly url: string
  /** Its own branches, and what is known of them here, as `refs/remotes/<name>/` holds it. */
  readonly branches: Map<string, string>
  readonly tracked: Refs
  /** The branch `refs/remotes/<name>/HEAD` points to, or `null` where that was never set. */
  head: string | null
}

export interface MadeUpGit {
  /**
   * What git prints and ends with for these arguments, run in this folder with this text on its standard input. A name that
   * holds a sign of a pattern, as `app/[id].tsx` does, throws unless `--literal-pathspecs` stands before the command. A
   * `-c <key>=<value>` there counts for `config --get-regexp` alone.
   */
  readonly run: (folder: string, args: readonly string[], stdin?: string) => GitAnswer
  /** The files, by their whole paths, that git may not read, as where another program holds them: a test adds one. */
  readonly unreadable: Set<string>
  /**
   * The files, by their whole paths, that another program holds open, so that git reads them and can neither replace nor
   * delete them, as Windows has it: a test adds one. What is `unreadable` counts as held too. A merge then ends with 2 and
   * leaves its new files lying, a revert ends with 128 half way and with no `REVERT_HEAD`, a fast-forward ends with 1 half
   * way, and a switch goes through with 0 and leaves the old file.
   */
  readonly held: Set<string>
  /**
   * The submodules that are checked out in a worktree, each by its folder's whole path: a test sets `clean`, `changed`,
   * where a file in it was changed, or `moved`, where it stands on another commit than the worktree records. Then
   * `submodule status --recursive` lists them, the status shows one that is not clean, also for one further down, a
   * status in the submodule's own folder answers, and the worktree goes by `--force` alone. No list of files names them.
   */
  readonly submodules: Map<string, 'clean' | 'changed' | 'moved'>
  /**
   * The project's commit hooks that refuse, each by its name with what it prints: a test sets `pre-commit`,
   * `pre-merge-commit`, `prepare-commit-msg` or `commit-msg`, and deletes it again. Git asks each at the calls it belongs to,
   * whether or not the call switched the hooks on. For a commit that fails with 128, as where a key does not sign, a test
   * runs `git config commit.gpgsign true`.
   */
  readonly hooks: Map<string, string>
  /** Takes a branch from the remote alone, as its host does after a merge: `refs/remotes/<remote>/<branch>` stands here still. */
  readonly dropOnRemote: (remote: string, branch: string) => void
  /** Moves a branch of the remote alone, as somebody else does by a push, a forced one too: it is known here once it is fetched. */
  readonly moveOnRemote: (remote: string, branch: string, commit: string) => void
  /** The time the next commit is made at, in milliseconds: it stands still until a test sets it. */
  readonly clock: { now: number }
  /** The commit a name stands for, or `null`. */
  readonly commitOf: (name: string) => string | null
  /** Each checkout, the main one first, with the branch it stands on. */
  readonly checkouts: () => readonly { readonly path: string; readonly branch: string | null }[]
}

const ended = (exitCode: number, stdout = '', stderr = ''): GitAnswer => ({ exitCode, stdout, stderr })
const ok = (stdout = ''): GitAnswer => ended(0, stdout)
const fatal = (text: string, exitCode = 128): GitAnswer => ended(exitCode, '', `fatal: ${text}\n`)
const printed = (lines: readonly string[]): string => lines.map((line) => `${line}\n`).join('')

const linesOf = (text: string): readonly string[] => (text === '' ? [] : text.split(/(?<=\n)/))

/** The one stretch in which `side` differs from `base`: its first line there, the line behind it, and what stands instead. */
function stretchOf(base: readonly string[], side: readonly string[]) {
  let start = 0
  while (start < base.length && start < side.length && base[start] === side[start]) start += 1
  let end = 0
  const most = Math.min(base.length, side.length) - start
  while (end < most && base[base.length - 1 - end] === side[side.length - 1 - end]) end += 1
  return { start, end: base.length - end, lines: side.slice(start, side.length - end) }
}

/** The text with both changes, or `null` where they meet: neighbouring lines meet too. */
function mergeText(base: string, ours: string, theirs: string): string | null {
  const lines = linesOf(base)
  const [first, second] = [stretchOf(lines, linesOf(ours)), stretchOf(lines, linesOf(theirs))].sort(
    (one, other) => one.start - other.start,
  )
  if (first === undefined || second === undefined || first.end >= second.start) return null
  return [
    ...lines.slice(0, first.start),
    ...first.lines,
    ...lines.slice(first.end, second.start),
    ...second.lines,
    ...lines.slice(second.end),
  ].join('')
}

/** What a three-way merge gives: the files, and each path in conflict with the two letters of its status. */
function mergeTrees(base: Tree, ours: Tree, theirs: Tree) {
  const files = new Map(ours)
  const unmerged = new Map<string, string>()
  for (const path of new Set([...base.keys(), ...ours.keys(), ...theirs.keys()])) {
    const [was, own, other] = [base.get(path), ours.get(path), theirs.get(path)]
    if (own === other || was === other) continue
    if (was === own) {
      if (other === undefined) files.delete(path)
      else files.set(path, other)
      continue
    }
    const both = was === undefined || own === undefined || other === undefined ? null : mergeText(was, own, other)
    if (both !== null) {
      files.set(path, both)
      continue
    }
    unmerged.set(path, own === undefined ? 'DU' : other === undefined ? 'UD' : was === undefined ? 'AA' : 'UU')
    files.set(
      path,
      own === undefined || other === undefined
        ? (own ?? other ?? '')
        : `<<<<<<< HEAD\n${own}=======\n${other}>>>>>>> theirs\n`,
    )
  }
  return { files, unmerged }
}

const isBinary = (...texts: readonly string[]): boolean => texts.some((text) => text.includes('\0'))

/** The lines the change from one text to the other deletes and adds, each behind its sign, the deleted ones first. */
function changedLines(was: string, now: string): readonly string[] {
  const [old, young] = [linesOf(was), linesOf(now)]
  // How many lines both hold in one order from the two places on.
  const rows: number[][] = Array.from({ length: old.length + 1 }, () => new Array<number>(young.length + 1).fill(0))
  const at = (one: number, other: number): number => rows[one]?.[other] ?? 0
  for (let one = old.length - 1; one >= 0; one -= 1) {
    for (let other = young.length - 1; other >= 0; other -= 1) {
      const isSame = old[one] === young[other]
      rows[one]?.splice(other, 1, isSame ? at(one + 1, other + 1) + 1 : Math.max(at(one + 1, other), at(one, other + 1)))
    }
  }
  const changed: string[] = []
  for (let one = 0, other = 0; one < old.length || other < young.length; ) {
    if (one < old.length && old[one] === young[other]) {
      one += 1
      other += 1
    } else if (one < old.length && at(one + 1, other) >= at(one, other + 1)) {
      changed.push(`-${old[one] ?? ''}`)
      one += 1
    } else {
      changed.push(`+${young[other] ?? ''}`)
      other += 1
    }
  }
  return changed
}

/** How many lines the change adds and deletes, as `--numstat` counts them. */
function countLines(was: string, now: string): readonly [string, string] {
  if (isBinary(was, now)) return ['-', '-']
  const deleted = changedLines(was, now).filter((line) => line.startsWith('-')).length
  return [String(changedLines(was, now).length - deleted), String(deleted)]
}

const same = (one: Tree, other: Tree): boolean =>
  one.size === other.size && [...one].every(([path, text]) => other.get(path) === text)

/** Whether a line of `info/exclude` takes in the path, which ends with `/` where it is a folder. */
function takesIn(line: string, path: string): boolean {
  const isFolder = line.endsWith('/')
  const body = line.replace(/\/$/, '')
  const isPlaced = body.includes('/')
  const sign = new RegExp(
    `^${body
      .replace(/^\//, '')
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replaceAll('*', '[^/]*')}$`,
  )
  const names = path.split('/')
  return names.some((name, index) => {
    if (name === '' || (isFolder && index === names.length - 1)) return false
    return sign.test(isPlaced ? names.slice(0, index + 1).join('/') : name)
  })
}

/** The options of `log` and `rev-list` that leave commits out. */
const choosing = ['--first-parent', '--merges', '--no-merges']

/** Git's name for a tree that holds nothing, which stands for what was before the first commit. */
const emptyTree = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'

/** The commands that git ends with 128 at once where `index.lock` stands. The others that write look for it themselves. */
const takesLock = ['add', 'read-tree', 'commit', 'reset', 'checkout', 'restore']

/** How the text of a link begins, by which a commit holds it: where it leads follows. */
const linkSign = '\u0001link to '

/**
 * `files` is the made-up disk, each file by its path with forward slashes, and `links` its symbolic links, as `Engine.links`
 * holds them: a test that has some gives both. Git takes a link as macOS and Linux have it, as one entry and no folder.
 */
export function makeGit(files: Map<string, string>, links = new Map<string, string | null>()): MadeUpGit {
  const commits = new Map<string, Commit>()
  const clock = { now: Date.UTC(2026, 0, 2, 3, 4, 5) }
  const branches = new Refs(clock)
  const config = { global: new Map<string, string>(), local: new Map<string, string>() }
  /** The settings that the call at hand gives by `-c`. */
  let typed: (readonly [key: string, value: string])[] = []
  const remotes = new Map<string, Remote>()
  const unreadable = new Set<string>()
  const held = new Set<string>()
  const submodules: MadeUpGit['submodules'] = new Map()
  const hooks = new Map<string, string>()
  const checkouts: Checkout[] = []

  const treeOf = (commit: string | null): Tree => commits.get(commit ?? '')?.tree ?? new Map<string, string>()
  const headOf = ({ branch, detached }: Checkout): string | null =>
    branch === null ? detached : (branches.get(branch) ?? null)
  const setHead = (at: Checkout, commit: string): void => {
    if (at.branch === null) at.detached = commit
    else branches.set(at.branch, commit)
  }

  /** The remote and the branch that `<remote>/<branch>` names, `<remote>/HEAD` being the branch it points to. */
  const trackedAt = (name: string): readonly [Remote, string] | null => {
    const [, first = '', branch = ''] = /^(?:refs\/remotes\/)?([^/]+)\/(.+)$/.exec(name) ?? []
    const remote = remotes.get(first)
    const named = branch === 'HEAD' ? remote?.head : branch
    return remote === undefined || named === null || named === undefined ? null : [remote, named]
  }

  /** The commit a name, an id, `HEAD` or one of them with `^`, `^2`, `~2` or `^{commit}` behind it stands for. */
  const resolve = (name: string, at: Checkout | null): string | null => {
    const [, start = '', way = ''] = /^(.*?)((?:[~^]\d*)*)$/.exec(name.replace(/\^\{commit\}$/, '')) ?? []
    if (/[:{]|\.\.|^\./.test(start)) throw new Error(`The made-up git reads no commit from "${name}".`)
    const [remote, there = ''] = trackedAt(start) ?? []
    const open = /^(MERGE|REVERT|CHERRY_PICK)_HEAD$/.exec(start)?.[1]?.toLowerCase().replace('_', '-')
    let commit =
      start === 'HEAD'
        ? at === null
          ? null
          : headOf(at)
        : open !== undefined
          ? at?.open?.kind === open
            ? at.open.commit
            : null
          : (branches.get(start.replace(/^refs\/heads\//, '')) ?? remote?.tracked.get(there) ?? null)
    if (commit === null && start.length >= 7) commit = [...commits.keys()].find((id) => id.startsWith(start)) ?? null
    for (const [, sign, count = ''] of way.matchAll(/([~^])(\d*)/g)) {
      const number = count === '' ? 1 : Number(count)
      if (sign === '^') commit = commits.get(commit ?? '')?.parents[number - 1] ?? null
      else for (let step = 0; step < number; step += 1) commit = commits.get(commit ?? '')?.parents[0] ?? null
    }
    return commit
  }

  /** The commit two tips were parted at, or `null`. With more than one git makes up a base of its own, so it throws. */
  const baseOf = (one: string, other: string): string | null => {
    const past = pastOf(one)
    const shared = pastOf(other).filter((commit) => past.includes(commit))
    const [best = null, second] = shared.filter(
      (commit) => !shared.some((later) => later !== commit && pastOf(later).includes(commit)),
    )
    if (second !== undefined) throw new Error('The made-up git merges no two branches that were merged crosswise.')
    return best
  }

  /** The commit and all before it, the newest first as `log` has them; with `isFirst` along the first parents alone. */
  const pastOf = (commit: string | null, isFirst = false): readonly string[] => {
    const past = new Set<string>()
    const waiting = commit === null ? [] : [commit]
    const timeOf = (one: string): number => commits.get(one)?.at ?? 0
    for (let next = waiting.shift(); next !== undefined; next = waiting.shift()) {
      if (past.has(next)) continue
      past.add(next)
      for (const parent of commits.get(next)?.parents.slice(0, isFirst ? 1 : undefined) ?? []) {
        const place = waiting.findIndex((one) => timeOf(one) < timeOf(parent))
        waiting.splice(place === -1 ? waiting.length : place, 0, parent)
      }
    }
    return [...past]
  }

  /**
   * The commits of `<a>..<b>`, or of a name with all before it, the newest first; `null` where one stands for none. The
   * options are those of `log` and `rev-list` that leave some out.
   */
  const rangeOf = (range: string, at: Checkout, args: readonly string[]): readonly string[] | null => {
    const [from = '', to] = range.split('..')
    const [first, last] = [resolve(from, at), resolve(to ?? from, at)]
    if (first === null || last === null) return null
    const known = to === undefined ? [] : pastOf(first)
    const isMerge = (commit: string): boolean => (commits.get(commit)?.parents.length ?? 0) > 1
    return pastOf(last, args.includes('--first-parent')).filter(
      (commit) =>
        !known.includes(commit) &&
        !(args.includes('--merges') && !isMerge(commit)) &&
        !(args.includes('--no-merges') && isMerge(commit)),
    )
  }

  const commitTree = (parents: readonly string[], tree: Tree, message: string, writtenAt = clock.now): string => {
    const id = (commits.size + 0xa0).toString(16).padEnd(40, 'e')
    commits.set(id, { id, parents, tree: new Map(tree), message, at: clock.now, writtenAt })
    return id
  }

  /** The names git gives to texts and to whole trees: one that was seen before keeps its own, whichever call asks. */
  const objects = new Map<string, string>()
  const objectOf = (content: string): string => {
    const id = objects.get(content) ?? (objects.size + 0xa0).toString(16).padEnd(40, 'b')
    objects.set(content, id)
    return id
  }
  const treeId = (tree: Tree): string => objectOf(JSON.stringify([...tree].sort()))

  /** The files that a commit's name or a tree's own id stands for, or `null`. */
  const treeNamed = (name: string, at: Checkout): Tree | null => {
    if (name === emptyTree) return new Map()
    const commit = resolve(name, at)
    const content = [...objects].find(([text, id]) => id === name && text.startsWith('['))?.[0]
    if (commit !== null || content === undefined) return commit === null ? null : treeOf(commit)
    return new Map(JSON.parse(content) as [string, string][])
  }

  const namesBelow = (folder: string): readonly string[] =>
    [...files.keys(), ...links.keys()].filter((path) => path.startsWith(`${folder}/`))
  /** Whether git takes the folder for a checkout, which it does by its `.git`. */
  const hasGit = (one: Checkout): boolean => files.has(`${one.path}/.git${one === checkouts[0] ? '/HEAD' : ''}`)

  /** The submodules below a folder by their ways from there, and whether one, or one further down in it, is not clean. */
  const submodulesOf = (folder: string) =>
    [...submodules]
      .filter(([path]) => path.startsWith(`${folder}/`))
      .sort()
      .map(([path, state], _index, all) => ({
        name: path.slice(folder.length + 1),
        state,
        isTop: !all.some(([other]) => path.startsWith(`${other}/`)),
        isDirty: all.some(([other, its]) => `${other}/`.startsWith(`${path}/`) && its !== 'clean'),
      }))

  /** The files below a checkout as its git sees them, and each folder below that is a repository of its own. */
  const diskOf = ({ path }: Checkout) => {
    const own = new Map<string, string>()
    const inner = new Set<string>()
    const leads = [...links].map(([link, lead]) => [link, `${linkSign}${lead ?? ''}`] as const)
    const below = [...files, ...leads].flatMap(([file, text]) =>
      file.startsWith(`${path}/`) && ![...submodules.keys()].some((one) => file.startsWith(`${one}/`))
        ? [[file.slice(path.length + 1), text] as const]
        : [],
    )
    for (const [file] of below) {
      const [, folder] = /^(.+)\/\.git(?:\/|$)/.exec(file) ?? []
      if (folder !== undefined) inner.add(folder)
    }
    for (const [file, text] of below) {
      if (/^\.git(?:\/|$)/.test(file) || [...inner].some((folder) => file.startsWith(`${folder}/`))) continue
      own.set(file, text)
    }
    return { own, inner }
  }

  const isIgnored = (at: Checkout, path: string): boolean =>
    [`${checkouts[0]?.path ?? ''}/.git/info/exclude`, `${at.path}/.gitignore`]
      .flatMap((file) => (files.get(file) ?? '').split('\n'))
      .some((line) => line !== '' && !line.startsWith('#') && takesIn(line, path))

  /** Each line of the status as its two letters and its path, what is tracked first. */
  const statusOf = (at: Checkout, isEach: boolean, isDirtLeftOut = false): readonly (readonly [string, string])[] => {
    const head = treeOf(headOf(at))
    const { own, inner } = diskOf(at)
    const { index } = at
    const unmerged = at.open?.unmerged ?? new Map<string, string>()
    const tracked = [...new Set([...head.keys(), ...index.keys(), ...unmerged.keys()])].sort().flatMap((path) => {
      const met = unmerged.get(path)
      if (met !== undefined) return [[met, path] as const]
      const [was, staged, now] = [head.get(path), index.get(path), own.get(path)]
      const first = was === staged ? ' ' : was === undefined ? 'A' : staged === undefined ? 'D' : 'M'
      const second = staged === undefined || staged === now ? ' ' : now === undefined ? 'D' : 'M'
      return first + second === '  ' ? [] : [[first + second, path] as const]
    })
    const moved = submodulesOf(at.path).flatMap(({ name, state, isTop, isDirty }) =>
      isTop && (isDirtLeftOut ? state === 'moved' : isDirty) ? [[' M', name] as const] : [],
    )
    const changed = [...tracked, ...moved].sort(([, one], [, other]) => (one < other ? -1 : 1))
    const names = [...index.keys(), ...unmerged.keys()]
    const isTracked = (folder: string): boolean => names.some((path) => path.startsWith(`${folder}/`))
    const rest = [...own.keys()].filter((path) => !names.includes(path))
    const untracked = [...rest, ...[...inner].map((folder) => `${folder}/`)]
      .filter((path) => !isIgnored(at, path))
      .map((path) => {
        // The topmost folder that holds nothing tracked stands for all of it.
        const parts = path.split('/')
        const top = parts.slice(0, -1).findIndex((_part, count) => !isTracked(parts.slice(0, count + 1).join('/')))
        return isEach || top === -1 ? path : `${parts.slice(0, top + 1).join('/')}/`
      })
    return [...changed, ...[...new Set(untracked)].sort().map((path) => ['??', path] as const)]
  }

  const isHeld = (at: Checkout, path: string): boolean =>
    [held, unreadable].some((paths) => paths.has(`${at.path}/${path}`))
  /** Puts a file on the disk, or deletes it where there is no text, but for one that another program holds. */
  const put = (at: Checkout, path: string, text: string | undefined): void => {
    if (isHeld(at, path)) return
    const whole = `${at.path}/${path}`
    files.delete(whole)
    links.delete(whole)
    if (text?.startsWith(linkSign) === true) links.set(whole, text.slice(linkSign.length) || null)
    else if (text !== undefined) files.set(whole, text)
  }
  const unlinkFailed = (path: string): string => `error: unable to unlink old '${path}': Invalid argument\n`

  /** The checkout's own folder of git's, which for a worktree lies in that of the main one. */
  const gitFolderOf = (at: Checkout): string =>
    files.get(`${at.path}/.git`)?.replace(/^gitdir: |\n$/g, '') ?? `${at.path}/.git`

  /**
   * Git's refusal where `index.lock` stands in the checkout's own folder of git's, as a kill leaves it, or `null`: a test
   * writes that file, `/shop/.git/index.lock` or `/shop/.git/worktrees/<folder>/index.lock` for a worktree.
   */
  const lockedBy = (at: Checkout): GitAnswer | null => {
    const lock = `${gitFolderOf(at)}/index.lock`
    return files.has(lock) ? fatal(`Unable to create '${lock}': File exists.`) : null
  }

  /** Why the commit that this command makes is refused: by the first of its hooks that does, or since no key signs it. */
  const refusalOf = (names: readonly string[]): { readonly isHook: boolean; readonly text: string } | null => {
    const hook = names.find((name) => hooks.has(name))
    if (hook !== undefined) return { isHook: true, text: hooks.get(hook) ?? '' }
    const isSigned = (config.local.get('commit.gpgsign') ?? config.global.get('commit.gpgsign')) === 'true'
    return isSigned ? { isHook: false, text: 'error: gpg failed to sign the data\n' } : null
  }

  /**
   * Each ignored path as `--ignored=matching` lists it: the topmost folder that is ignored itself, and holds nothing
   * tracked, stands for all of it.
   */
  const ignoredOf = (at: Checkout): readonly (readonly [string, string])[] => {
    const { own, inner } = diskOf(at)
    const isTracked = (folder: string): boolean => [...at.index.keys()].some((path) => path.startsWith(folder))
    const paths = [...own.keys(), ...[...inner].map((folder) => `${folder}/`)]
    const shown = paths
      .filter((path) => !at.index.has(path) && isIgnored(at, path))
      .map((path) => {
        const parts = path.split('/')
        const above = parts.slice(1).map((_part, count) => `${parts.slice(0, count + 1).join('/')}/`)
        return above.find((folder) => isIgnored(at, folder) && !isTracked(folder)) ?? path
      })
    return [...new Set(shown)].sort().map((path) => ['!!', path] as const)
  }

  /** Puts the files of `to` where they differ from `from`, on the disk and in the index. */
  const lay = (at: Checkout, from: Tree, to: Tree): readonly string[] => {
    const paths = [...new Set([...from.keys(), ...to.keys()])].filter((path) => from.get(path) !== to.get(path))
    for (const path of paths) {
      const text = to.get(path)
      put(at, path, text)
      if (text === undefined) at.index.delete(path)
      else at.index.set(path, text)
    }
    return paths
  }

  /**
   * The paths the change from one tree to the other would write over, in which the checkout holds something of its own. Git
   * writes over an ignored file, unless told not to, and makes a file anew that was deleted without it.
   */
  const inTheWay = (at: Checkout, from: Tree, to: Tree, sparesIgnored = false): readonly string[] => {
    const { own } = diskOf(at)
    return [...new Set([...from.keys(), ...to.keys()])].filter((path) => {
      const [was, will, now, staged] = [from.get(path), to.get(path), own.get(path), at.index.get(path)]
      if (was === will || (now === will && staged === will)) return false
      if (staged !== was) return true
      if (now === undefined || now === was) return false
      return staged !== undefined || sparesIgnored || !isIgnored(at, path)
    })
  }
  /** Git's words over files in the way, the tracked ones and the others each in a list of their own. */
  const overwritten = (at: Checkout, paths: readonly string[], exitCode: number): GitAnswer => {
    const isTracked = (path: string): boolean => at.index.has(path) || treeOf(headOf(at)).has(path)
    const lists = [
      ['Your local changes to the following files', paths.filter(isTracked)],
      ['The following untracked working tree files', paths.filter((path) => !isTracked(path))],
    ] as const
    const said = lists.flatMap(([what, some]) =>
      some.length === 0 ? [] : [`error: ${what} would be overwritten by merge:`, ...some.map((path) => `\t${path}`)],
    )
    return ended(exitCode, '', printed([...said, 'Aborting']))
  }

  /** Merges what lies between `base` and `theirs` into the checkout, as `merge`, `revert` and `cherry-pick` do. */
  const bringIn = (
    at: Checkout,
    kind: Kind,
    [base, theirs]: readonly [Tree, Tree],
    { message, commit }: { readonly message: string; readonly commit: string },
  ): GitAnswer => {
    const isMerge = kind === 'merge'
    const locked = lockedBy(at)
    if (locked !== null) return locked
    const { own } = diskOf(at)
    const shut = [...at.index].find(
      ([path, text]) => own.has(path) && own.get(path) !== text && unreadable.has(`${at.path}/${path}`),
    )
    if (isMerge && shut !== undefined) {
      return ended(128, '', `error: open("${shut[0]}"): Permission denied\nfatal: stash failed\n`)
    }
    const head = treeOf(headOf(at))
    const staged = [...new Set([...head.keys(), ...at.index.keys()])].filter(
      (path) => head.get(path) !== at.index.get(path),
    )
    if (staged.length > 0) {
      // Beside a revert git names no file here.
      return isMerge
        ? overwritten(at, staged, 2)
        : ended(128, '', `error: your local changes would be overwritten by ${kind}.\n`)
    }
    if (at.open !== null)
      throw new Error(`The made-up git begins no ${kind} beside an open ${at.open.kind} with nothing staged.`)
    const { files: result, unmerged } = mergeTrees(base, head, theirs)
    const ways = inTheWay(at, head, result)
    if (ways.length > 0) return overwritten(at, ways, isMerge ? 2 : 128)
    if (kind === 'revert' && unmerged.size === 0 && same(head, result)) return ended(1, 'nothing to commit\n')
    const changed = [...new Set([...head.keys(), ...result.keys()])].filter(
      (path) => head.get(path) !== result.get(path),
    )
    const kept = changed.find((path) => head.has(path) && result.has(path) && isHeld(at, path))
    if (kept !== undefined) {
      if (unmerged.size > 0) throw new Error('The made-up git knows no conflict beside a file that is held.')
      // The index stays as it was. A merge puts the files back that it changed, and forgets those it brought.
      for (const path of changed) if (!isMerge || !head.has(path)) put(at, path, result.get(path))
      return ended(isMerge ? 2 : 128, '', `${unlinkFailed(kept)}${isMerge ? '' : `fatal: ${kind} failed\n`}`)
    }
    const open = { kind, commit, message, unmerged }
    const written = lay(at, head, result)
    if (unmerged.size > 0) {
      for (const path of unmerged.keys()) at.index.delete(path)
      at.open = open
      const conflicts = [...unmerged.keys()].map((path) => `CONFLICT (content): Merge conflict in ${path}`)
      return ended(1, printed([...conflicts, 'Automatic merge failed; fix conflicts and then commit the result.']))
    }
    if (kind === 'cherry-pick' && written.length === 0) {
      at.open = open
      return ended(1, 'nothing to commit\n')
    }
    const refusal = refusalOf(
      isMerge ? ['pre-merge-commit', 'prepare-commit-msg', 'commit-msg'] : ['prepare-commit-msg'],
    )
    if (refusal !== null) {
      // A revert leaves all of it staged, and nothing by which it could be taken back.
      if (kind !== 'revert') at.open = open
      const isStopped = isMerge && refusal.isHook
      const last = "Not committing merge; use 'git commit' to complete the merge.\n"
      return ended(isStopped ? 1 : 128, '', `${refusal.text}${isStopped ? last : ''}`)
    }
    setHead(
      at,
      commitTree(
        [headOf(at), isMerge ? commit : null].filter((one) => one !== null),
        at.index,
        message,
        kind === 'cherry-pick' ? commits.get(commit)?.writtenAt : undefined,
      ),
    )
    return ok()
  }

  /**
   * Takes these commits back one behind the other, into the index and onto the disk, as `revert --no-commit` does: no
   * commit is made, and at a conflict it stops where it is.
   */
  const revertInto = (at: Checkout, names: readonly string[]): GitAnswer => {
    if (at.open !== null || statusOf(at, true).length > 0) {
      throw new Error('The made-up git takes commits back without a commit in a clean checkout alone.')
    }
    for (const name of names) {
      const commit = commits.get(resolve(name, at) ?? '')
      if (commit === undefined) return fatal(`bad revision '${name}'`)
      if (commit.parents.length > 1) return fatal(`commit ${commit.id} is a merge but no -m option was given.`)
      const { files: result, unmerged } = mergeTrees(commit.tree, at.index, treeOf(commit.parents[0] ?? null))
      lay(at, at.index, result)
      for (const path of unmerged.keys()) at.index.delete(path)
      at.open = { kind: 'revert', commit: commit.id, message: `Revert "${commit.message}"`, unmerged }
      if (unmerged.size > 0) return ended(1, printed([...unmerged.keys()].map((path) => `CONFLICT in ${path}`)))
    }
    return ok()
  }

  /**
   * Moves the checkout on to a commit that comes after its own, as `merge --ff-only` does. It neither stashes nor resets, so
   * a change stays wherever the commit brings nothing. Where a file is held the others are written, and nothing else moves.
   */
  const follows = (at: Checkout, commit: string, sparesIgnored: boolean): GitAnswer => {
    const head = headOf(at)
    if (head !== null && !pastOf(commit).includes(head)) return fatal('Not possible to fast-forward, aborting.')
    const locked = lockedBy(at)
    // It ends with 1 here, where every other command ends with 128.
    if (locked !== null) return { ...locked, exitCode: 1 }
    const [from, to] = [treeOf(head), treeOf(commit)]
    const ways = inTheWay(at, from, to, sparesIgnored)
    if (ways.length > 0) return overwritten(at, ways, 1)
    const changed = [...new Set([...from.keys(), ...to.keys()])].filter((path) => from.get(path) !== to.get(path))
    const kept = changed.find((path) => from.has(path) && to.has(path) && isHeld(at, path))
    if (kept !== undefined) {
      for (const path of changed) put(at, path, to.get(path))
      return ended(1, '', unlinkFailed(kept))
    }
    lay(at, from, to)
    setHead(at, commit)
    return ok()
  }

  /**
   * Puts the branch, the index and what differs from it on the disk back to a commit, as `reset --merge` does. A change that
   * is not staged stays, and one in a file that would have to go back keeps all of it as it is.
   */
  const takeBack = (at: Checkout, name: string): GitAnswer => {
    const commit = resolve(name, at)
    if (commit === null) return fatal(`ambiguous argument '${name}': unknown revision or path not in the working tree.`)
    const to = treeOf(commit)
    const { own } = diskOf(at)
    const unmerged = at.open?.unmerged ?? new Map<string, string>()
    const differing = [...new Set([...to.keys(), ...at.index.keys()])].filter(
      (path) => to.get(path) !== at.index.get(path),
    )
    const stuck = differing.find((path) => !unmerged.has(path) && own.has(path) && own.get(path) !== at.index.get(path))
    if (stuck !== undefined) {
      const why = `error: Entry '${stuck}' not uptodate. Cannot merge.\n`
      return ended(128, '', `${why}fatal: Could not reset index file to revision '${name}'.\n`)
    }
    const paths = new Set([...differing, ...unmerged.keys()])
    if ([...paths].some((path) => isHeld(at, path))) {
      throw new Error('The made-up git takes nothing back over a file that is held.')
    }
    for (const path of paths) put(at, path, to.get(path))
    setHead(at, commit)
    at.index = new Map(to)
    at.open = null
    return ok()
  }

  /** Takes back what is left open, and leaves every other change as it is: a revert's end takes a cherry-pick back too. */
  const abort = (at: Checkout, kind: Kind): GitAnswer => {
    if (at.open === null || (at.open.kind === 'merge') !== (kind === 'merge'))
      return fatal(`There is no ${kind} to abort.`)
    const locked = lockedBy(at)
    if (locked !== null) return locked
    return takeBack(at, 'HEAD')
  }

  const stage = (at: Checkout, isOwn: (path: string) => boolean): void => {
    const { own } = diskOf(at)
    for (const path of new Set([...own.keys(), ...at.index.keys(), ...(at.open?.unmerged.keys() ?? [])])) {
      if (!isOwn(path)) continue
      const text = own.get(path)
      if (text === undefined) at.index.delete(path)
      else if (at.index.has(path) || at.open?.unmerged.has(path) === true || !isIgnored(at, path)) {
        at.index.set(path, text)
      }
      at.open?.unmerged.delete(path)
    }
  }

  /** What follows an option, or `undefined` where it is not given. */
  const valueOf = (args: readonly string[], option: string): string | undefined => {
    const place = args.indexOf(option)
    return place === -1 ? undefined : args[place + 1]
  }
  /** The arguments that are no option and no option's value. */
  const wordsOf = (args: readonly string[], valued: readonly string[] = []): readonly string[] =>
    args.filter((arg, index) => !arg.startsWith('-') && !valued.includes(args[index - 1] ?? ''))
  /**
   * Throws at an option that is not one of these or stands there twice, and at more than `most` words, the values of the
   * `valued` options not counted, so that no word is dropped that git would act on.
   */
  const allow = (
    command: string,
    args: readonly string[],
    options: readonly string[],
    most: number,
    valued: readonly string[] = [],
  ): void => {
    const strange =
      args.find((arg) => arg.startsWith('-') && arg !== '--' && !options.includes(arg)) ??
      args.find((arg, index) => options.includes(arg) && arg !== '--force' && args.indexOf(arg) !== index) ??
      wordsOf(args, valued)[most]
    if (strange !== undefined)
      throw new Error(`The made-up git does not know "git ${command}" with "${strange}" there.`)
  }
  /**
   * The answer that lists paths, each in its line. Without `-z` git writes a name in quotes where `quoted` finds a sign in
   * it, and a program that reads the line as the name misses the file, so there it throws.
   */
  const listed = (
    command: string,
    args: readonly string[],
    entries: readonly { readonly path: string; readonly line: string }[],
    quoted = /[^ -~]|["\\]/,
  ): GitAnswer => {
    if (args.includes('-z')) return ok(entries.map(({ line }) => `${line}\0`).join(''))
    const strange = entries.find(({ path }) => quoted.test(path))
    if (strange !== undefined) {
      throw new Error(
        `Git writes "${strange.path}" in quotes, as the made-up one does not: call "git ${command}" with "-z".`,
      )
    }
    return ok(printed(entries.map(({ line }) => line)))
  }
  /**
   * Each new path with the old one of the same text, unless `--no-renames` is given: git shows the two as one file that was
   * renamed. Where a path went and another came that differ, it goes by a measure of its own, so there it throws.
   */
  const renamesOf = (command: string, args: readonly string[], gone: Tree, come: Tree): ReadonlyMap<string, string> => {
    if (args.includes('--no-renames')) return new Map()
    const pairs = [...come].flatMap(([path, text]) =>
      [...gone].filter(([, was]) => was === text).map(([old]) => [path, old] as const),
    )
    const moved = new Map(pairs)
    const isPlain = pairs.length === moved.size && new Set(moved.values()).size === moved.size
    if (!isPlain || (moved.size < gone.size && moved.size < come.size)) {
      throw new Error(
        `The made-up git follows no file that was changed too: call "git ${command}" with "--no-renames".`,
      )
    }
    return moved
  }
  /** For each file that differs the line that names it, and the lines that went and came. */
  const patchOf = (args: readonly string[], was: Tree, now: Tree): readonly string[] => {
    const gone = new Map([...was].filter(([path]) => !now.has(path)))
    const come = new Map([...now].filter(([path]) => !was.has(path)))
    const moved = renamesOf('diff', args, gone, come)
    const old = new Set(moved.values())
    const paths = [...new Set([...was.keys(), ...now.keys()])].filter((path) => !old.has(path)).sort()
    return paths.flatMap((path) => {
      const before = moved.get(path) ?? path
      const [one = '', other = ''] = [was.get(before), now.get(path)]
      if (was.get(before) === now.get(path) && before === path) return []
      const lines = isBinary(one, other) ? [] : changedLines(one, other).map((line) => line.replace(/\n$/, ''))
      return [`diff --git a/${before} b/${path}`, ...lines]
    })
  }
  // Into a file what each of these commits changes, that of a merge against its first parent.
  const showInto = (at: Checkout, args: readonly string[]): GitAnswer => {
    const output = args.find((arg) => arg.startsWith('--output='))
    const named = ['--format=commit %H', '--diff-merges=first-parent']
    allow('log', args, [output ?? '', '--no-walk=unsorted', '-p', ...named, '--no-ext-diff', '--no-textconv'], Infinity)
    const file = output?.slice('--output='.length) ?? ''
    if (!named.every((one) => args.includes(one)) || namesBelow(file.slice(0, file.lastIndexOf('/'))).length === 0) {
      throw new Error('The made-up git shows commits by "--output" into a folder that is there, each named by its id.')
    }
    const shown = wordsOf(args).map((name) => commits.get(resolve(name, at) ?? ''))
    if (shown.includes(undefined)) return fatal('ambiguous argument')
    const said = shown.flatMap((commit) =>
      commit === undefined ? [] : [`commit ${commit.id}`, ...patchOf(args, treeOf(commit.parents[0] ?? null), commit.tree)],
    )
    files.set(file, printed(said))
    return ok()
  }
  const fromInput = ['--pathspec-from-file=-', '--pathspec-file-nul']
  /** What stands before `--`, and the paths: those behind it, those that standard input gives, or `null` without either. */
  const pathsOf = (args: readonly string[], stdin: string) => {
    const end = args.indexOf('--')
    const before = end === -1 ? args : args.slice(0, end)
    const fed = stdin.split(before.includes('--pathspec-file-nul') ? '\0' : '\n').filter((path) => path !== '')
    return { before, paths: before.includes('--pathspec-from-file=-') ? fed : end === -1 ? null : args.slice(end + 1) }
  }
  /** The path from the top that a word names in this folder, an empty text for the top itself. */
  const nameOf = (at: Checkout, folder: string, word: string, isLiteral: boolean): string => {
    if (!isLiteral && /[*?[\\]|^:/.test(word)) {
      throw new Error(`Git reads "${word}" as a pattern: put "--literal-pathspecs" before the command.`)
    }
    const whole = /^(?:\/|[A-Za-z]:\/)/.test(word) ? word : `${folder}/${word}`
    const path = whole.replace(/\/(?:\.?\/)+/g, '/').replace(/\/\.?$/, '')
    if (path.split('/').includes('..') || !`${path}/`.startsWith(`${at.path}/`)) {
      throw new Error(`The made-up git finds no path of the checkout in "${word}".`)
    }
    return path.slice(at.path.length + 1)
  }
  const isBelow = (path: string, name: string): boolean => name === '' || `${path}/`.startsWith(`${name}/`)

  /**
   * Puts paths back on the disk, from the index where `source` is `null`, and otherwise from that commit's files and into
   * the index too. With `isWhole` a path the commit lacks goes, as `restore` has it, and `checkout` finds none there.
   */
  const bringBack = (at: Checkout, source: Tree | null, names: readonly string[], isWhole: boolean): GitAnswer => {
    const from = source ?? new Map(at.index)
    const unmerged = at.open?.unmerged ?? new Map<string, string>()
    const others = source === null || isWhole ? [...at.index.keys(), ...unmerged.keys()] : []
    const known = [...new Set([...from.keys(), ...others])]
    const lost = names.find((name) => !known.some((path) => isBelow(path, name)))
    if (lost !== undefined) return ended(1, '', `error: pathspec '${lost}' did not match any file(s) known to git\n`)
    const paths = known.filter((path) => names.some((name) => isBelow(path, name)))
    const stuck = source === null ? paths.find((path) => unmerged.has(path)) : undefined
    if (stuck !== undefined) return ended(1, '', `error: path '${stuck}' is unmerged\n`)
    const { own } = diskOf(at)
    const kept = paths.find((path) => own.has(path) && own.get(path) !== from.get(path) && isHeld(at, path))
    for (const path of paths) {
      const text = from.get(path)
      put(at, path, text)
      if (source === null) continue
      if (text === undefined) at.index.delete(path)
      else at.index.set(path, text)
      unmerged.delete(path)
    }
    return kept === undefined ? ok() : ended(255, '', unlinkFailed(kept))
  }

  /** The remote of this name, which no other word than a remote's name reaches here. */
  const unknownRemote = (name: string): GitAnswer => fatal(`'${name}' does not appear to be a git repository`)
  /** Has a new branch that was cut from a remote's follow that one, as git does unless told not to. */
  const follow = (branch: string, from: string): void => {
    const [, there] = trackedAt(from) ?? []
    if (there === undefined || branches.has(from)) return
    config.local.set(`branch.${branch}.remote`, from.replace(/^refs\/remotes\//, '').split('/')[0] ?? '')
    config.local.set(`branch.${branch}.merge`, `refs/heads/${there}`)
  }
  const isUsed = (branch: string): boolean => checkouts.some((one) => one.branch === branch)

  /** Checks another branch out, a new one, or by "--detach" a commit alone. */
  const switchTo = (at: Checkout, args: readonly string[]): GitAnswer => {
    const isNew = args.includes('-c')
    const ignoring = ['--no-overwrite-ignore', '--overwrite-ignore']
    allow('switch', args, ['-c', '--detach', '--no-track', '--no-guess', ...ignoring], isNew ? 2 : 1)
    // The last of the two counts.
    const sparesIgnored = args.findLast((arg) => ignoring.includes(arg)) === ignoring[0]
    const words = wordsOf(args)
    const [name = '', base = 'HEAD'] = words
    if (at.open !== null) {
      const doing = { merge: 'merging', revert: 'reverting', 'cherry-pick': 'cherry-picking' }[at.open.kind]
      return fatal(`cannot switch branch while ${doing}`)
    }
    if (isNew && branches.has(name)) return fatal(`a branch named '${name}' already exists`)
    const isGuessed = !isNew && !args.includes('--no-guess') && !branches.has(name)
    if (isGuessed && [...remotes.values()].some(({ tracked }) => tracked.has(name))) {
      throw new Error('The made-up git makes no branch by the name of a remote one: name it by "-c".')
    }
    if (!isNew && !args.includes('--detach') && !branches.has(name)) return fatal(`invalid reference: ${name}`)
    if (!isNew && isUsed(name) && at.branch !== name && !args.includes('--detach')) {
      return fatal(`'${name}' is already used by worktree`)
    }
    const to = resolve(isNew ? base : name, at)
    if (to === null) return fatal(`invalid reference: ${isNew ? base : name}`)
    // A new branch where the checkout stands touches no file, so git asks for no lock.
    const locked = isNew && words.length === 1 ? null : lockedBy(at)
    if (locked !== null) return locked
    const from = treeOf(headOf(at))
    const ways = inTheWay(at, from, treeOf(to), sparesIgnored)
    if (ways.length > 0) return overwritten(at, ways, 1)
    const kept = lay(at, from, treeOf(to)).filter((path) => treeOf(to).has(path) && isHeld(at, path))
    at.branch = args.includes('--detach') ? null : name
    at.detached = args.includes('--detach') ? to : null
    if (isNew) branches.set(name, to)
    if (isNew && !args.includes('--no-track')) follow(name, base)
    return ended(0, '', kept.map(unlinkFailed).join(''))
  }

  /** Each by its name, a hyphen and the letter behind it written as a capital. */
  const commands: Readonly<
    Record<
      string,
      (at: Checkout, args: readonly string[], stdin: string, folder: string, isLiteral: boolean) => GitAnswer
    >
  > = {
    revParse: (at, args, _stdin, folder) => {
      const options = ['--verify', '--quiet', '--show-toplevel', '--git-common-dir', '--git-path', '--abbrev-ref']
      const absolute = '--path-format=absolute'
      allow('rev-parse', args, [...options, absolute], args.includes('--verify') ? 1 : Infinity, ['--git-path'])
      const main = checkouts[0]?.path ?? ''
      // From a folder of the main checkout git writes the way to its own folder, unless told otherwise before that.
      const up = '../'.repeat(folder.slice(main.length).split('/').length - 1)
      const ownFolder = (index: number): string =>
        at === checkouts[0] && !args.slice(0, index).includes(absolute) ? `${up}.git` : `${main}/.git`
      // A worktree has its own index and heads, and shares the rest.
      const isShared = (path: string): boolean =>
        at === checkouts[0] || /^(?:info|hooks|config|refs|objects|packed-refs)(?:\/|$)/.test(path)
      const lines: string[] = []
      for (const [index, arg] of args.entries()) {
        const before = args[index - 1]
        if (arg === '--show-toplevel') lines.push(at.path)
        else if (arg === '--git-common-dir') lines.push(ownFolder(index))
        else if (before === '--git-path') {
          if (arg.endsWith('_HEAD'))
            throw new Error(`The made-up git writes no ${arg}: ask "rev-parse --verify --quiet".`)
          lines.push(`${isShared(arg) ? ownFolder(index - 1) : gitFolderOf(at)}/${arg}`)
        } else if (!arg.startsWith('-')) {
          const [name = '', behind] = arg.split('^{tree}')
          const known = resolve(name, at)
          // A whole id is taken for one unseen, unless "^{commit}" or "^{tree}" behind it asks what it is.
          const seen = known !== null && behind !== undefined ? treeId(treeOf(known)) : known
          const commit = seen ?? (/^[0-9a-f]{40}$/.test(arg) ? arg : null)
          if (commit === null) return args.includes('--quiet') ? ended(1) : fatal(`ambiguous argument '${arg}'`)
          // `origin/HEAD` is written as the branch it points to.
          const short =
            arg === 'HEAD' ? (at.branch ?? 'HEAD') : arg.replace(/(?<=\/)HEAD$/, trackedAt(arg)?.[1] ?? 'HEAD')
          lines.push(args.slice(0, index).includes('--abbrev-ref') ? short : commit)
        }
      }
      return ok(printed(lines))
    },
    // "--contains <commit>" lists the branches alone that hold it.
    forEachRef: (at, args) => {
      const [form, ...rest] = args
      if (form === '--format=%(push:remotename)') {
        allow('for-each-ref', rest, [], 1)
        const branch = (rest[0] ?? '').replace('refs/heads/', '')
        const ofBranch = config.local.get(`branch.${branch}.remote`) ?? ''
        return ok(branches.has(branch) ? printed([config.local.get('remote.pushDefault') ?? ofBranch]) : '')
      }
      if (form !== '--format=%(refname)' && form !== refForm) {
        throw new Error('The made-up git lists its branches by their names, or as a push asks for them.')
      }
      allow('for-each-ref', rest, ['--contains'], Infinity, ['--contains'])
      const places = wordsOf(rest, ['--contains'])
      const name = valueOf(rest, '--contains')
      const commit = name === undefined ? undefined : resolve(name, at)
      if (commit === null) return ended(129, '', `error: no such commit ${name ?? ''}\n`)
      const refs = [...branches].map(([branch, tip]) => [`refs/heads/${branch}`, tip] as const)
      const there = [...remotes].flatMap(([remote, { tracked, head }]) => {
        const main = tracked.get(head ?? '')
        const all = main === undefined ? [...tracked] : [...tracked, ['HEAD', main] as const]
        return all.map(([branch, tip]) => [`refs/remotes/${remote}/${branch}`, tip] as const)
      })
      const found = [...refs, ...there]
        .filter(([, tip]) => commit === undefined || pastOf(tip).includes(commit))
        .filter(([ref]) => places.length === 0 || places.some((place) => `${ref}/`.startsWith(`${place}/`)))
        .sort(([one], [other]) => (one < other ? -1 : 1))
      // It has no tags, so that no ref has a message.
      return ok(printed(found.map(([ref, tip]) => (form === refForm ? `${tip} ${ref}\0\0` : ref))))
    },
    symbolicRef: (at, args) => {
      allow('symbolic-ref', args, ['--quiet', '-q', '--short'], 1)
      const [name = ''] = wordsOf(args)
      const remote = /^refs\/remotes\/([^/]+)\/HEAD$/.exec(name)?.[1]
      if (name !== 'HEAD' && remote === undefined) throw new Error('The made-up git follows the ref HEAD alone.')
      const branch = remote === undefined ? at.branch : (remotes.get(remote)?.head ?? null)
      if (branch === null) {
        return args.includes('--quiet') || args.includes('-q') ? ended(1) : fatal(`ref ${name} is not a symbolic ref`)
      }
      const [above, short] = remote === undefined ? ['refs/heads/', branch] : ['refs/remotes/', `${remote}/${branch}`]
      return ok(`${args.includes('--short') ? '' : above}${short}\n`)
    },
    config: (_at, args) => {
      allow('config', args, ['--get', '--get-all', '--get-regexp', '--show-scope', '--global'], 2)
      const [key = '', value] = wordsOf(args)
      const isGlobal = args.includes('--global')
      if (args.includes('--get-regexp')) {
        const small = (name: string): string => name.replace(/^[^.]*|[^.]*$/g, (part) => part.toLowerCase())
        const scoped = Object.entries({ ...config, command: typed }).flatMap(([scope, set]) =>
          [...set].map(([name, one]) => ({ scope, name: small(name), one })),
        )
        const found = scoped.filter(({ name }) => new RegExp(key).test(name))
        const front = (scope: string): string => (args.includes('--show-scope') ? `${scope}\t` : '')
        return found.length === 0 ? ended(1) : ok(printed(found.map(({ scope, name, one }) => `${front(scope)}${name} ${one}`)))
      }
      if (value !== undefined) {
        config[isGlobal ? 'global' : 'local'].set(key, value)
        return ok()
      }
      const kept = (isGlobal ? (['global'] as const) : (['global', 'local'] as const)).flatMap((scope) => {
        const one = config[scope].get(key)
        return one === undefined ? [] : [args.includes('--show-scope') ? `${scope}\t${one}` : one]
      })
      return kept.length === 0 ? ended(1) : ok(printed(args.includes('--get-all') ? kept : kept.slice(-1)))
    },
    remote: (_at, [action, ...words]) => {
      const isAsked = action === 'get-url'
      allow(`remote ${action ?? ''}`, words, isAsked ? ['--push', '--all'] : [], isAsked ? 1 : 2)
      const [name = '', given = ''] = wordsOf(words)
      const remote = remotes.get(name)
      if (action === undefined) return ok(printed([...remotes.keys()].sort()))
      if (action === 'add') {
        if (remote !== undefined) return ended(3, '', `error: remote ${name} already exists.\n`)
        remotes.set(name, { url: given, branches: new Map(), tracked: new Refs(clock), head: null })
        return ok()
      }
      if (action === 'get-url') {
        if (remote === undefined) return ended(2, '', `error: No such remote '${name}'\n`)
        const pushed = words.includes('--push') ? config.local.get(`remote.${name}.pushurl`) : undefined
        return ok(`${pushed ?? remote.url}\n`)
      }
      // Another address is another place, which holds nothing yet. What is noted here of the one before stays.
      if (action === 'set-url') {
        if (remote === undefined) return ended(2, '', `error: No such remote '${name}'\n`)
        remotes.set(name, { ...remote, url: given, branches: new Map() })
        return ok()
      }
      if (action !== 'set-head') throw new Error(`The made-up git does not know "git remote ${action}".`)
      if (remote?.tracked.has(given) !== true) return ended(1, '', `error: Not a valid ref: ${name}/${given}\n`)
      remote.head = given
      return ok()
    },
    lsRemote: (_at, args) => {
      // It has no tags.
      allow('ls-remote', args, ['--heads', '--tags'], Infinity)
      if (!args.includes('--heads')) throw new Error('The made-up git lists the branches of a remote, by "--heads".')
      const [name = '', ...wanted] = wordsOf(args)
      const remote = remotes.get(name) ?? [...remotes.values()].find(({ url }) => url === name)
      if (remote === undefined) return unknownRemote(name)
      const refs = [...remote.branches].sort().map(([branch, commit]) => ({ commit, ref: `refs/heads/${branch}` }))
      const isWanted = (ref: string): boolean =>
        wanted.length === 0 || wanted.some((one) => `/${ref}`.endsWith(`/${one}`))
      return ok(printed(refs.filter(({ ref }) => isWanted(ref)).map(({ commit, ref }) => `${commit}\t${ref}`)))
    },
    push: (_at, args) => {
      allow('push', args, ['-u', '--delete'], 2)
      const [name = '', branch = ''] = wordsOf(args)
      if (branch === '' || /[:+]/.test(branch)) {
        throw new Error('The made-up git pushes or deletes one branch by its name.')
      }
      const remote = remotes.get(name)
      if (remote === undefined) return unknownRemote(name)
      const there = remote.branches.get(branch)
      if (args.includes('--delete')) {
        if (there === undefined) return ended(1, '', `error: unable to delete '${branch}': remote ref does not exist\n`)
        remote.branches.delete(branch)
        remote.tracked.delete(branch)
        return ok()
      }
      const tip = branches.get(branch)
      if (tip === undefined) return ended(1, '', `error: src refspec ${branch} does not match any\n`)
      if (there !== undefined && !pastOf(tip).includes(there)) return ended(1, '', `! [rejected] ${branch}\n`)
      remote.branches.set(branch, tip)
      remote.tracked.set(branch, tip)
      if (args.includes('-u')) config.local.set(`branch.${branch}.remote`, name)
      return ok()
    },
    // One branch by its two whole names: "fetch <remote> +refs/heads/<branch>:refs/remotes/<remote>/<branch>", and from
    // here "fetch . refs/remotes/<remote>/<branch>:refs/heads/<branch>", which moves a branch by a fast-forward alone.
    fetch: (at, args) => {
      allow('fetch', args, ['--no-tags'], 2)
      const [name = '', words = ''] = wordsOf(args)
      const [from = '', to = ''] = words.replace(/^\+/, '').split(':')
      const branch = to.replace(/^refs\/(?:heads|remotes\/[^/]+)\//, '')
      const remote = remotes.get(name)
      if (name !== '.' && remote === undefined) return unknownRemote(name)
      const isToHere = name === '.' && !words.startsWith('+') && /^refs\/heads\/./.test(to)
      const isFromThere = words.startsWith('+refs/heads/') && to.startsWith(`refs/remotes/${name}/`)
      if (branch === '' || !(isToHere || isFromThere)) {
        throw new Error('The made-up git fetches one branch by its two whole names, with "+" from a remote alone.')
      }
      const tip = remote === undefined ? resolve(from, at) : remote.branches.get(from.replace('refs/heads/', ''))
      if (tip === null || tip === undefined) return fatal(`couldn't find remote ref ${from}`)
      if (remote !== undefined) remote.tracked.set(branch, tip)
      else {
        if (isUsed(branch)) return fatal(`refusing to fetch into branch '${to}' checked out`)
        const own = branches.get(branch)
        if (own !== undefined && !pastOf(tip).includes(own)) return ended(1, '', `! [rejected] ${from} -> ${branch}\n`)
        branches.set(branch, tip)
      }
      return ok()
    },
    checkIgnore: (at, args, _stdin, folder) => {
      allow('check-ignore', args, ['-q'], 1)
      const [path = ''] = wordsOf(args)
      const name = nameOf(at, folder, path, true)
      // A name that ends with no "/" is a folder's only where one is there, and what is tracked is not ignored.
      const isFolder = path.endsWith('/') || [...files.keys()].some((file) => file.startsWith(`${at.path}/${name}/`))
      const isTracked = [...at.index.keys()].some((one) => isBelow(one, name))
      if (name === '' || isTracked || !isIgnored(at, isFolder ? `${name}/` : name)) return ended(1)
      return ok(args.includes('-q') ? '' : `${path}\n`)
    },
    // Behind "--" it lists what lies below the paths alone.
    status: (at, words, stdin, folder, isLiteral) => {
      const { before: args, paths } = pathsOf(words, stdin)
      if (paths !== null && !args.includes('--no-renames')) {
        throw new Error('The made-up git does not know a status of paths but by "--no-renames".')
      }
      const names = paths?.map((path) => nameOf(at, folder, path, isLiteral))
      const isListed = ([, path]: readonly [string, string]): boolean =>
        names === undefined || names.some((name) => isBelow(path, name))
      const dirtLeftOut = '--ignore-submodules=dirty'
      const known = ['--porcelain', '-z', '-uall', '-unormal', '--no-renames', '--ignored=matching', dirtLeftOut]
      allow('status', args, known, 0)
      if (!args.includes('--porcelain')) throw new Error('The made-up git gives its status by "--porcelain" alone.')
      const changes = statusOf(at, args.includes('-uall'), args.includes(dirtLeftOut)).filter(isListed)
      const staged = (letter: string, tree: Tree): Tree =>
        new Map(
          changes.flatMap(([code, path]) =>
            /^.[ MD]$/.test(code) && code.startsWith(letter) ? [[path, tree.get(path) ?? ''] as const] : [],
          ),
        )
      const moved = renamesOf('status', args, staged('D', treeOf(headOf(at))), staged('A', at.index))
      const old = new Set(moved.values())
      const ignored = args.includes('--ignored=matching') ? ignoredOf(at).filter(isListed) : []
      const entries = [...changes, ...ignored]
        .filter(([code, path]) => !(code.startsWith('D') && old.has(path)))
        .map(([code, path]) => {
          const was = code.startsWith('A') ? moved.get(path) : undefined
          if (was === undefined) return { path, line: `${code} ${path}` }
          const both = args.includes('-z') ? `${path}\0${was}` : `${was} -> ${path}`
          return { path: `${path}${was}`, line: `R${code.slice(1)} ${both}` }
        })
      // A space too is quoted here.
      return listed('status', args, entries, /[^!-~]|["\\]/)
    },
    branch: (at, args) => {
      allow('branch', args, ['--show-current', '-d', '-D'], args.includes('--show-current') ? 0 : 1)
      if (args.includes('--show-current')) return ok(at.branch === null ? '' : `${at.branch}\n`)
      const [name] = wordsOf(args)
      if (name === undefined || !(args.includes('-d') || args.includes('-D'))) {
        throw new Error('The made-up git deletes a branch by its name, or shows the one checked out.')
      }
      const tip = branches.get(name)
      if (tip === undefined) return ended(1, '', `error: branch '${name}' not found\n`)
      if (isUsed(name)) return ended(1, '', `error: cannot delete branch '${name}' used by worktree\n`)
      if (args.includes('-d') && !pastOf(headOf(at)).includes(tip)) {
        return ended(1, '', `error: the branch '${name}' is not fully merged\n`)
      }
      branches.delete(name)
      return ok()
    },
    switch: (at, args) => switchTo(at, args),
    // Its paths behind the options, or by "--pathspec-from-file=-" with "--pathspec-file-nul" from standard input.
    add: (at, args, stdin, folder, isLiteral) => {
      const { before, paths } = pathsOf(args, stdin)
      allow('add', before, ['-A', '--ignore-errors', ...fromInput], paths === null ? Infinity : 0)
      const given = paths ?? wordsOf(before)
      const out = ':(exclude,top,literal)'
      const isOut = (word: string): boolean => !isLiteral && word.startsWith(out)
      const left = given.filter(isOut).map((word) => word.slice(out.length))
      const words = given
        .filter((word) => !isOut(word))
        .map((word) => (word === ':/' && !isLiteral ? '' : nameOf(at, folder, word, isLiteral)))
      if (left.length > 0 && words.length === 0) {
        throw new Error('The made-up git leaves paths out of others alone: give ":/" beside them.')
      }
      const { own, inner } = diskOf(at)
      const names = [...own.keys(), ...at.index.keys(), ...(at.open?.unmerged.keys() ?? [])]
      const lost = words.find((word) => word !== '' && ![...names, ...inner].some((path) => isBelow(path, word)))
      if (lost !== undefined) return fatal(`pathspec '${lost}' did not match any files`)
      if (words.length === 0 && !args.includes('-A')) return ok()
      const isTaken = (path: string): boolean =>
        (words.length === 0 || words.some((word) => isBelow(path, word))) && !left.some((word) => isBelow(path, word))
      const inside = [...inner].find((path) => isTaken(path) && !isIgnored(at, `${path}/`))
      if (inside !== undefined) throw new Error(`The made-up git adds no repository, as the one in ${inside} is.`)
      // What is ignored and named is left out, the others are added, and the call ends with 1.
      const ignored = words.filter(
        (word) =>
          word !== '' &&
          !at.index.has(word) &&
          ![...at.index.keys()].some((path) => isBelow(path, word)) &&
          isIgnored(at, own.has(word) ? word : `${word}/`),
      )
      const isShut = (path: string): boolean =>
        unreadable.has(`${at.path}/${path}`) && own.get(path) !== at.index.get(path) && !isIgnored(at, path)
      const shut = [...own.keys()].filter((path) => isTaken(path) && isShut(path))
      if (shut.length > 0 && !args.includes('--ignore-errors')) {
        const lines = [`open("${shut[0] ?? ''}"): Permission denied`, `unable to index file '${shut[0] ?? ''}'`]
        return ended(128, '', printed([...lines.map((line) => `error: ${line}`), 'fatal: adding files failed']))
      }
      stage(at, (path) => isTaken(path) && !shut.includes(path))
      if (shut.length > 0) return ended(1, '', `error: unable to index file '${shut[0] ?? ''}'\n`)
      return ignored.length > 0 ? ended(1, '', `The following paths are ignored:\n${printed(ignored)}`) : ok()
    },
    readTree: (at, args) => {
      if (args.join(' ') !== '--empty') throw new Error('The made-up git empties the index alone, by "--empty".')
      at.index = new Map()
      return ok()
    },
    lsFiles: (at, args, stdin, folder, isLiteral) => {
      if (folder !== at.path)
        throw new Error('The made-up git lists files from the top alone, since git lists those below.')
      const { before, paths: named } = pathsOf(args, stdin)
      allow('ls-files', before, ['--others', '--modified', '--exclude-standard', '-z'], 0)
      const names = named?.map((path) => nameOf(at, folder, path, isLiteral)) ?? ['']
      if (args.includes('--others') !== args.includes('--exclude-standard')) {
        throw new Error('The made-up git lists what is tracked, or "--others" with "--exclude-standard".')
      }
      const paths = args.includes('--others')
        ? statusOf(at, true).flatMap(([code, path]) => (code === '??' || (args.includes('--modified') && /^.[MD]$/.test(code)) ? [path] : []))
        : [...at.index.keys()].sort()
      return listed(
        'ls-files',
        args,
        paths.filter((path) => names.some((name) => isBelow(path, name))).map((path) => ({ path, line: path })),
      )
    },
    // "commit -- <path>" takes the paths as they stand on the disk, and what else is staged stays staged. "commit --amend"
    // puts another commit in the place of the last one.
    commit: (at, given, stdin, folder, isLiteral) => {
      const { before: args, paths } = pathsOf(given, stdin)
      const messages = ['-m', '-am', '-C']
      allow('commit', args, [...messages, '--amend', '--no-edit', '--allow-empty', '--no-verify'], 0, messages)
      if (messages.filter((option) => args.includes(option)).length > 1) {
        throw new Error('The made-up git takes the message of a commit from one place.')
      }
      const isAll = args.includes('-am')
      const amended = args.includes('--amend') ? commits.get(headOf(at) ?? '') : undefined
      if (args.includes('--amend') && (amended === undefined || paths !== null || at.open !== null)) {
        throw new Error('The made-up git amends a commit that is there, with nothing left open and no path named.')
      }
      if (paths !== null && (args[0] !== '-m' || args.length > 2 || at.open !== null)) {
        throw new Error('The made-up git does not know a commit of paths but by "-m" alone and with nothing left open.')
      }
      const names = (paths ?? []).map((path) => nameOf(at, folder, path, isLiteral))
      const isNamed = (path: string): boolean => names.some((name) => isBelow(path, name))
      const strange = names.find((name) => ![...at.index.keys()].some((path) => isBelow(path, name)))
      if (strange !== undefined) return ended(1, '', `error: pathspec '${strange}' did not match any file(s)\n`)
      if (at.open !== null && at.open.unmerged.size > 0 && !isAll) {
        return fatal('Exiting because of an unresolved conflict.')
      }
      const before = new Map(at.index)
      const conflicts = new Map(at.open?.unmerged)
      if (isAll) stage(at, (path) => before.has(path) || at.open?.unmerged.has(path) === true)
      const head = headOf(at)
      const { own } = diskOf(at)
      const tree =
        paths === null
          ? at.index
          : new Map([
              ...[...treeOf(head)].filter(([path]) => !isNamed(path)),
              ...[...own].filter(([path]) => isNamed(path) && at.index.has(path)),
            ])
      if (at.open === null && amended === undefined && !args.includes('--allow-empty') && same(treeOf(head), tree)) {
        return ended(1, 'nothing to commit\n')
      }
      const kept = commits.get(resolve(valueOf(args, '-C') ?? '', at) ?? '') ?? amended
      if (args.includes('-C') && kept === undefined)
        return fatal(`could not lookup commit '${valueOf(args, '-C') ?? ''}'`)
      const message = valueOf(args, '-m') ?? valueOf(args, '-am') ?? kept?.message ?? at.open?.message
      if (message === undefined) return fatal('no message', 1)
      const isUnchecked = args.includes('--no-verify')
      const refusal = refusalOf(
        isUnchecked ? ['prepare-commit-msg'] : ['pre-commit', 'prepare-commit-msg', 'commit-msg'],
      )
      if (refusal !== null) {
        // What "-a" staged is staged no more.
        at.index = before
        if (at.open !== null) at.open = { ...at.open, unmerged: conflicts }
        return ended(refusal.isHook ? 1 : 128, '', refusal.text)
      }
      setHead(
        at,
        commitTree(
          amended?.parents ?? [head, at.open?.kind === 'merge' ? at.open.commit : null].filter((one) => one !== null),
          tree,
          message,
          (at.open?.kind === 'cherry-pick' ? commits.get(at.open.commit) : kept)?.writtenAt,
        ),
      )
      if (paths !== null) stage(at, isNamed)
      at.open = null
      return ok()
    },
    // "reset" takes the index back alone, and "reset --merge", or "reset --merge <commit>", the disk too.
    reset: (at, args) => {
      const isMerge = args.includes('--merge')
      allow('reset', args, ['--merge'], isMerge ? 1 : 0)
      if (isMerge) return takeBack(at, wordsOf(args)[0] ?? 'HEAD')
      at.index = new Map(treeOf(headOf(at)))
      at.open = null
      return ok()
    },
    // "checkout -- <path>" from the index, "checkout HEAD -- <path>" from the commit; the paths may come as those of "add".
    // "checkout --force <branch> --" checks a branch out over everything that stands in the way, an open merge too.
    // "checkout --detach <commit>" does what "switch --detach" does, and by "--force" goes over everything as well.
    checkout: (at, args, stdin, folder, isLiteral) => {
      const { before, paths } = pathsOf(args, stdin)
      const isForced = before.includes('--force')
      const isDetached = before.includes('--detach')
      allow('checkout', before, ['--force', '--detach', ...fromInput], 1)
      if (isDetached && (paths !== null || at.open !== null)) {
        throw new Error('The made-up git checks out by "--detach" one commit alone, with nothing left open.')
      }
      if (isDetached && !isForced) return switchTo(at, before)
      if (paths === null && !isDetached) throw new Error('The made-up git checks out paths alone, behind "--".')
      const [name] = wordsOf(before)
      const commit = name === undefined ? null : resolve(name, at)
      if (isForced) {
        if (isDetached && commit === null) return fatal(`reference is not a tree: ${name ?? ''}`)
        const isBranch = paths?.length === 0 && name !== undefined && branches.has(name)
        if (commit === null || !(isDetached || isBranch)) {
          throw new Error('The made-up git checks out by "--force" one branch alone, with "--" behind it.')
        }
        const [to, { own }] = [treeOf(commit), diskOf(at)]
        const known = [
          ...treeOf(headOf(at)).keys(),
          ...at.index.keys(),
          ...(at.open?.unmerged.keys() ?? []),
          ...to.keys(),
        ]
        const differing = [...new Set(known)].filter((path) => own.get(path) !== to.get(path))
        const kept = differing.find((path) => to.has(path) && isHeld(at, path))
        for (const path of differing) put(at, path, to.get(path))
        at.branch = isDetached ? null : (name ?? null)
        at.detached = isDetached ? commit : null
        at.index = new Map(to)
        at.open = null
        return kept === undefined ? ok() : ended(1, '', unlinkFailed(kept))
      }
      if (name !== undefined && commit === null) return fatal(`invalid reference: ${name}`)
      const names = (paths ?? []).map((path) => nameOf(at, folder, path, isLiteral))
      return bringBack(at, name === undefined ? null : treeOf(commit), names, false)
    },
    // "restore --source=HEAD --staged --worktree" puts back what is staged too and takes a new file away that is staged.
    restore: (at, args, stdin, folder, isLiteral) => {
      const { before, paths } = pathsOf(args, stdin)
      const source = before.find((arg) => arg.startsWith('--source='))
      allow('restore', before, [source ?? '', '--staged', '--worktree', ...fromInput], paths === null ? Infinity : 0)
      if (source === undefined || !before.includes('--staged') || !before.includes('--worktree')) {
        throw new Error('The made-up git restores by "--source=<commit> --staged --worktree" alone.')
      }
      const commit = resolve(source.slice('--source='.length), at)
      if (commit === null) return fatal(`could not resolve ${source.slice('--source='.length)}`)
      const names = (paths ?? wordsOf(before)).map((path) => nameOf(at, folder, path, isLiteral))
      return bringBack(at, treeOf(commit), names, true)
    },
    merge: (at, args) => {
      const isFast = args.includes('--ff-only')
      const options = isFast ? ['--ff-only', '--no-overwrite-ignore'] : ['--no-ff', '--no-edit', '-m', '--abort']
      allow('merge', args, options, args.includes('--abort') ? 0 : 1, ['-m'])
      if (args.includes('--abort')) return abort(at, 'merge')
      if (!isFast && !args.includes('--no-ff')) {
        throw new Error('The made-up git merges with "--no-ff" or "--ff-only" alone.')
      }
      const [name = ''] = wordsOf(args, ['-m'])
      if (at.open !== null && at.open.unmerged.size > 0) return fatal('Exiting because of an unresolved conflict.')
      if (at.open?.kind === 'revert') throw new Error('The made-up git merges beside no open revert that is solved.')
      if (at.open !== null) return fatal(`You have not concluded your ${at.open.kind}.`)
      const theirs = resolve(name, at)
      if (theirs === null) return ended(1, '', `merge: ${name} - not something we can merge\n`)
      const head = headOf(at)
      if (pastOf(head).includes(theirs)) return ok('Already up to date.\n')
      if (isFast) return follows(at, theirs, args.includes('--no-overwrite-ignore'))
      const base = baseOf(head ?? '', theirs)
      const into = at.branch === null || at.branch === 'main' ? '' : ` into ${at.branch}`
      const message = valueOf(args, '-m') ?? `Merge branch '${name}'${into}`
      return bringIn(at, 'merge', [treeOf(base), treeOf(theirs)], { message, commit: theirs })
    },
    cherryPick: (at, args) => {
      allow('cherry-pick', args, ['--abort'], args.includes('--abort') ? 0 : 1)
      if (args.includes('--abort')) return abort(at, 'cherry-pick')
      const [name = ''] = args
      if (at.open !== null && at.open.unmerged.size > 0) return fatal('cherry-pick failed')
      const commit = commits.get(resolve(name, at) ?? '')
      if (commit === undefined) return fatal(`bad revision '${name}'`)
      if (commit.parents.length > 1) return fatal(`commit ${commit.id} is a merge but no -m option was given.`)
      const { id, message, tree } = commit
      return bringIn(at, 'cherry-pick', [treeOf(commit.parents[0] ?? null), tree], { message, commit: id })
    },
    revert: (at, args) => {
      const isKept = args.includes('--no-commit')
      const most = args.includes('--abort') ? 0 : isKept ? Infinity : 1
      allow('revert', args, ['--no-edit', '-m', '--abort', '--no-commit'], most, ['-m'])
      if (args.includes('--abort')) return abort(at, 'revert')
      if (at.open !== null && at.open.unmerged.size > 0) return fatal('revert failed')
      if (isKept) return revertInto(at, wordsOf(args, ['-m']))
      const [name = ''] = wordsOf(args, ['-m'])
      const commit = commits.get(resolve(name, at) ?? '')
      if (commit === undefined) return fatal(`bad revision '${name}'`)
      const mainline = valueOf(args, '-m')
      if (commit.parents.length > 1 && mainline === undefined) {
        return fatal(`commit ${commit.id} is a merge but no -m option was given.`)
      }
      const parent = commit.parents[Number(mainline ?? '1') - 1] ?? null
      const [subject = ''] = commit.message.split('\n')
      const title = subject.startsWith('Revert "')
        ? `Reapply ${subject.slice('Revert '.length)}`
        : `Revert "${subject}"`
      const of =
        commit.parents.length > 1 ? `${commit.id}, reversing\nchanges made to ${parent ?? ''}.` : `${commit.id}.`
      const message = `${title}\n\nThis reverts commit ${of}`
      return bringIn(at, 'revert', [commit.tree, treeOf(parent)], { message, commit: commit.id })
    },
    mergeBase: (at, args) => {
      allow('merge-base', args, ['--is-ancestor'], 2)
      const [one = '', other = ''] = wordsOf(args)
      const [first, second] = [resolve(one, at), resolve(other, at)]
      if (first === null || second === null) return fatal(`Not a valid object name ${first === null ? one : other}`)
      if (args.includes('--is-ancestor')) return ended(pastOf(second).includes(first) ? 0 : 1)
      const base = baseOf(first, second)
      return base === null ? ended(1) : ok(`${base}\n`)
    },
    // "update-ref -d refs/heads/<branch> <commit>" deletes the branch where it stands there, also one that is checked out.
    updateRef: (at, args) => {
      allow('update-ref', args, ['-d'], 2)
      const [ref = '', name = ''] = wordsOf(args)
      const [, remote, branch = ''] = /^refs\/(?:heads|remotes\/([^/]+))\/(.+)$/.exec(ref) ?? []
      const place = remote === undefined ? branches : remotes.get(remote)?.tracked
      if (!args.includes('-d') || branch === '' || name === '') {
        throw new Error('The made-up git deletes a branch by "-d", its whole name and the commit it stands at.')
      }
      const commit = resolve(name, at)
      if (commit === null) return fatal(`${name}: not a valid SHA1`)
      if (place?.get(branch) !== commit) return ended(1, '', `error: cannot lock ref '${ref}'\n`)
      place.delete(branch)
      return ok()
    },
    // The tree the index holds, by an id that "merge-tree" gives to the same files.
    writeTree: (at, args) => {
      allow('write-tree', args, [], 0)
      return (at.open?.unmerged.size ?? 0) > 0
        ? fatal('git-write-tree: error building trees')
        : ok(`${treeId(at.index)}\n`)
    },
    // What a merge of two commits would hold, with nothing written: 1 at a conflict, whose tree git builds with its signs.
    mergeTree: (at, args) => {
      const from = args.find((arg) => arg.startsWith('--merge-base='))
      allow('merge-tree', args, ['--write-tree', from ?? ''], 2)
      if (!args.includes('--write-tree')) throw new Error('The made-up git merges two trees by "--write-tree" alone.')
      const [one = '', other = ''] = wordsOf(args)
      const [ours, theirs] = [resolve(one, at), resolve(other, at)]
      if (ours === null || theirs === null)
        return ended(1, '', `merge-tree: ${one} ${other} - not something we can merge\n`)
      const base = from === undefined ? baseOf(ours, theirs) : resolve(from.slice('--merge-base='.length), at)
      const { files: result, unmerged } = mergeTrees(treeOf(base), treeOf(ours), treeOf(theirs))
      return ended(unmerged.size > 0 ? 1 : 0, `${treeId(result)}\n`)
    },
    // The id of each file on the disk whose name a line of standard input gives, as "diff --raw" has it.
    hashObject: (at, args, stdin, folder) => {
      if (args.join(' ') !== '--stdin-paths') throw new Error('The made-up git hashes files by "--stdin-paths" alone.')
      const ids: string[] = []
      for (const line of stdin.split('\n').filter((name) => name !== '')) {
        const text = files.get(`${at.path}/${nameOf(at, folder, line, true)}`)
        if (text === undefined) return ended(128, printed(ids), `fatal: could not open '${line}' for reading\n`)
        ids.push(objectOf(text))
      }
      return ok(printed(ids))
    },
    revList: (at, args, stdin) => {
      // Every commit that a name leads to and none behind a "^", where a name git does not know counts for nothing.
      if (args.includes('--ignore-missing')) {
        allow('rev-list', args, ['--ignore-missing', '--stdin'], args.length)
        const names = [...wordsOf(args), ...(args.includes('--stdin') ? linesOf(stdin).map((line) => line.trim()) : [])]
        const pastsOf = (some: readonly string[]): ReadonlySet<string> =>
          new Set(some.map((name) => resolve(name, at)).flatMap((commit) => (commit === null ? [] : pastOf(commit))))
        const isOut = (word: string): boolean => word.startsWith('^')
        const left = pastsOf(names.filter(isOut).map((word) => word.slice(1)))
        return ok(printed([...pastsOf(names.filter((word) => !isOut(word)))].filter((one) => !left.has(one))))
      }
      allow('rev-list', args, choosing, 1)
      const [range = ''] = wordsOf(args)
      if (!range.includes('..')) {
        throw new Error('The made-up git lists the commits of "<a>..<b>", or of the names it takes with "--ignore-missing".')
      }
      const commits = rangeOf(range, at, args)
      return commits === null ? fatal(`bad revision '${range}'`) : ok(printed(commits))
    },
    // "log -g --branches --remotes" lists what the reflog of each branch holds, the newest first.
    log: (at, args) => {
      if (args.includes('--no-walk=unsorted')) return showInto(at, args)
      if (args.includes('-g')) {
        const known = ['-g', '--branches', '--remotes', '--format=%gD %H']
        allow('log', args, known, 0)
        if (args.length < known.length) throw new Error(`The made-up git shows its reflogs by "log ${known.join(' ')}" alone.`)
        const all = [branches, ...[...remotes.values()].map(({ tracked }) => tracked)]
        const places = ['', ...[...remotes.keys()].map((name) => `refs/remotes/${name}/`)]
        const entries = all.flatMap(({ logs }, place) =>
          [...logs].flatMap(([name, log]) => log.map((one, index) => ({ ...one, line: `${places[place] ?? ''}${name}@{${String(index)}} ${one.commit}` }))),
        )
        return ok(printed(entries.sort((one, other) => other.at - one.at).map(({ line }) => line)))
      }
      const form = args.find((arg) => arg.startsWith('--format='))
      const words = args.find((arg) => arg.startsWith('--grep='))
      const most = args.find((arg) => /^-\d+$/.test(arg))
      allow('log', args, [form ?? '', words ?? '', most ?? '', '-z', '--no-show-signature', ...choosing], 1)
      const [range = 'HEAD'] = wordsOf(args)
      if (form === undefined) {
        throw new Error('The made-up git logs one name or one range, in the form that "--format=" gives.')
      }
      const all = rangeOf(range, at, args)
      if (all === null) return fatal(`bad revision '${range}'`)
      const wanted = words?.slice('--grep='.length) ?? ''
      if (/[^ \w]/.test(wanted)) throw new Error('The made-up git finds a message by plain words alone.')
      const isWanted = (line: string): boolean => line.includes(wanted)
      const found = all.filter((id) => (commits.get(id)?.message ?? '').split('\n').some(isWanted))
      const say = (id: string): string => {
        const {
          parents,
          tree,
          message,
          at: made,
          writtenAt,
        } = commits.get(id) ?? {
          parents: [],
          tree: new Map<string, string>(),
          message: '',
          at: 0,
          writtenAt: 0,
        }
        const known = {
          H: id,
          P: parents.join(' '),
          T: treeId(tree),
          s: message.split('\n')[0] ?? '',
          B: `${message}\n`,
          // An hour ahead of UTC, since git writes UTC itself as "Z" or as "+00:00" by its release.
          cI: `${new Date(made + 3_600_000).toISOString().slice(0, 19)}+01:00`,
          ct: String(Math.floor(made / 1000)),
          at: String(Math.floor(writtenAt / 1000)),
          ae: 'ada@localhost',
          x00: '\0',
          n: '\n',
        }
        return form.slice('--format='.length).replace(/%(x00|c[It]|a[et]|.)/g, (sign, name: string) => {
          if (!Object.hasOwn(known, name)) throw new Error(`The made-up git does not know "${sign}" of a log.`)
          return known[name as keyof typeof known]
        })
      }
      const end = args.includes('-z') ? '\0' : '\n'
      const shown = most === undefined ? found : found.slice(0, Number(most.slice(1)))
      return ok(shown.map((id) => `${say(id)}${end}`).join(''))
    },
    // With "--output=<whole path>" it writes what differs between the index and the disk into that file, here a line for each
    // path in place of the change, or what differs between two commits: here the line that names each file and the lines that
    // went and came, without their places. The file's folder has to hold something, since an empty one is not seen.
    diff: (at, args, stdin, folder, isLiteral) => {
      const output = args.find((arg) => arg.startsWith('--output='))
      if (output !== undefined) {
        const { before, paths } = pathsOf(args, stdin)
        const isOfTwo = wordsOf(before).length === 2
        allow('diff --output', before, [output, '--binary', '--no-ext-diff', '--no-textconv'], isOfTwo ? 2 : 0)
        const file = output.slice('--output='.length)
        const names = paths?.map((path) => nameOf(at, folder, path, isLiteral)) ?? ['']
        const { own } = diskOf(at)
        const isNamed = (path: string): boolean => names.some((name) => isBelow(path, name))
        if ([...(at.open?.unmerged.keys() ?? [])].some(isNamed)) {
          throw new Error('The made-up git writes no difference of a path in conflict.')
        }
        if (namesBelow(file.slice(0, file.lastIndexOf('/'))).length === 0 || unreadable.has(file)) {
          return fatal(`could not open '${file}' for writing: No such file or directory`)
        }
        if (isOfTwo) {
          const [was, now] = wordsOf(before).map((name) => {
            const tree = treeNamed(name, at)
            return tree === null ? undefined : new Map([...tree].filter(([path]) => isNamed(path)))
          })
          if (was === undefined || now === undefined) return fatal(`ambiguous argument '${wordsOf(before).join(' ')}'`)
          files.set(file, printed(patchOf(args, was, now)))
          return ok()
        }
        const differing = [...at.index].filter(([path, text]) => isNamed(path) && own.get(path) !== text)
        const shut = differing.find(([path]) => own.has(path) && unreadable.has(`${at.path}/${path}`))
        if (shut !== undefined) return fatal(`cannot hash ${shut[0]}`)
        files.set(file, printed(differing.map(([path]) => path).sort()))
        return ok()
      }
      const forms = ['--name-only', '--numstat', '--raw']
      const { before: options, paths: limits } = pathsOf(args, stdin)
      allow('diff', options, [...forms, '--no-renames', '--no-abbrev', '-z'], 2)
      const limitedTo = limits?.map((path) => nameOf(at, folder, path, isLiteral)) ?? ['']
      const names = wordsOf(options)
      const isCounted = args.includes('--numstat')
      const isRaw = args.includes('--raw')
      if (forms.filter((form) => args.includes(form)).length !== 1 || names.length < 1) {
        throw new Error('The made-up git compares with one commit or two, by "--name-only", "--numstat" or "--raw".')
      }
      if (isRaw && (names.length < 2 || !['--no-renames', '--no-abbrev', '-z'].every((one) => args.includes(one)))) {
        throw new Error(
          'The made-up git gives "--raw" of two commits alone, with "--no-renames", "--no-abbrev" and "-z".',
        )
      }
      const trees = names.map((name) => treeNamed(name, at))
      const lost = names[trees.indexOf(null)]
      if (lost !== undefined) return fatal(`ambiguous argument '${lost}'`)
      const [was, second] = trees
      // With one commit the other side is the disk, in what the index holds.
      const { own } = diskOf(at)
      const now = second ?? new Map([...own].filter(([path]) => at.index.has(path)))
      const paths = [...new Set([...(was ?? []), ...now].map(([path]) => path))]
        .filter((path) => was?.get(path) !== now.get(path) && limitedTo.some((name) => isBelow(path, name)))
        .sort()
      const gone = paths.filter((path) => !now.has(path)).map((path) => [path, was?.get(path) ?? ''] as const)
      const come = paths.filter((path) => was?.has(path) !== true).map((path) => [path, now.get(path) ?? ''] as const)
      const moved = renamesOf('diff', args, new Map(gone), new Map(come))
      const old = new Set(moved.values())
      const shown = paths.filter((path) => !old.has(path))
      const entries = shown.map((path) => {
        const before = moved.get(path)
        if (before !== undefined && isCounted) {
          if (args.includes('-z')) return { path, line: `0\t0\t\0${before}\0${path}` }
          if (`${before}${path}`.includes('/')) {
            throw new Error('Git shortens the two names of a renamed file: call "git diff --numstat" with "-z".')
          }
          return { path: `${before}${path}`, line: `0\t0\t${before} => ${path}` }
        }
        if (isRaw) {
          const [old, young] = [was?.get(path), now.get(path)]
          const modeOf = (text?: string): string => (text === undefined ? '000000' : '100644')
          const idOf = (text?: string): string => (text === undefined ? '0'.repeat(40) : objectOf(text))
          const letter = old === undefined ? 'A' : young === undefined ? 'D' : 'M'
          return { path, line: `:${modeOf(old)} ${modeOf(young)} ${idOf(old)} ${idOf(young)} ${letter}\0${path}` }
        }
        const counts = isCounted ? countLines(was?.get(path) ?? '', now.get(path) ?? '') : []
        return { path, line: [...counts, path].join('\t') }
      })
      return listed('diff', args, entries)
    },
    // The submodules of the checkout, each in a line: a sign, a space or a "+" where it moved, the commit, the way to it.
    submodule: (at, [action, ...args], _stdin, folder) => {
      allow('submodule status', args, ['--recursive'], 0)
      if (action !== 'status' || folder !== at.path) {
        throw new Error('The made-up git gives the status of its submodules alone, from the top.')
      }
      const shown = submodulesOf(at.path).filter(({ isTop }) => isTop || args.includes('--recursive'))
      const signs = { clean: ' ', changed: ' ', moved: '+' }
      return ok(
        printed(
          shown.map(({ name, state }) => `${signs[state]}${objectOf(`${name} ${signs[state]}`)} ${name} (heads/main)`),
        ),
      )
    },
    worktree: (at, [action = '', ...args], _stdin, folder) => {
      const placed = (path: string): string => (/^(?:\/|[A-Za-z]:\/)/.test(path) ? path : `${folder}/${path}`)
      // One whose folder was deleted by hand is still listed. A folder that holds nothing counts as gone here.
      const isGone = (one: Checkout): boolean => namesBelow(one.path).length === 0
      const forces = args.filter((arg) => arg === '--force').length
      if (action === 'list') {
        if (args.join(' ') !== '--porcelain') throw new Error('The made-up git lists its worktrees by "--porcelain".')
        const block = (one: Checkout): string =>
          printed([
            `worktree ${one.path}`,
            `HEAD ${headOf(one) ?? '0'.repeat(40)}`,
            one.branch === null ? 'detached' : `branch refs/heads/${one.branch}`,
            ...(one.lock === null ? [] : [`locked ${one.lock}`.trimEnd()]),
            ...(one.lock === null && !hasGit(one) ? ['prunable gitdir file points to non-existent location'] : []),
            '',
          ])
        return ok(checkouts.map(block).join(''))
      }
      if (action === 'remove' || action === 'lock' || action === 'unlock') {
        allow(`worktree ${action}`, args, { remove: ['--force'], lock: ['--reason'], unlock: [] }[action], 1, [
          '--reason',
        ])
        const [name = ''] = wordsOf(args, ['--reason'])
        const one = checkouts.find(({ path }) => path === placed(name))
        if (one === undefined) return fatal(`'${name}' is not a working tree`)
        if (one === checkouts[0]) return fatal(`'${name}' is a main working tree`)
        if (action !== 'remove') {
          if ((one.lock === null) !== (action === 'lock')) return fatal(`'${name}' cannot be ${action}ed`)
          one.lock = action === 'lock' ? (valueOf(args, '--reason') ?? '') : null
          return ok()
        }
        if (one.lock !== null && forces < 2) return fatal('cannot remove a locked working tree')
        // Without its ".git" the folder is no checkout, and git takes it away by no option.
        if (!isGone(one) && !hasGit(one))
          return fatal(`validation failed, cannot remove working tree: '${one.path}/.git'`)
        if (forces === 0 && submodulesOf(one.path).length > 0) {
          return fatal('working trees containing submodules cannot be moved or removed')
        }
        if (forces === 0 && !isGone(one) && statusOf(one, false).length > 0) {
          return fatal(`'${name}' contains modified or untracked files, use --force to delete it`)
        }
        // It stops at a file that is held, and the worktree is off the list all the same.
        const below = [...namesBelow(one.path)].sort()
        const stuck = below.findIndex((path) => held.has(path) || unreadable.has(path))
        for (const path of stuck === -1 ? below : below.slice(0, stuck)) {
          files.delete(path)
          links.delete(path)
        }
        for (const path of [...submodules.keys()]) if (path.startsWith(`${one.path}/`)) submodules.delete(path)
        checkouts.splice(checkouts.indexOf(one), 1)
        return stuck === -1 ? ok() : ended(255, '', `error: failed to delete '${one.path}': Invalid argument\n`)
      }
      if (action !== 'add') throw new Error(`The made-up git does not know "git worktree ${action}".`)
      allow('worktree add', args, ['-b', '--detach', '--force'], 2, ['-b'])
      const branch = valueOf(args, '-b')
      const [name = '', ref = 'HEAD'] = wordsOf(args, ['-b'])
      const path = placed(name)
      if (branch !== undefined && branches.has(branch)) return fatal(`a branch named '${branch}' already exists`, 255)
      const commit = resolve(ref, at)
      if (commit === null) return fatal(`invalid reference: ${ref}`)
      const isDetached = args.includes('--detach')
      if (branch === undefined && !isDetached && !branches.has(ref)) {
        throw new Error(
          'The made-up git adds a worktree on a branch that is there, a new one by "-b", or by "--detach".',
        )
      }
      if (namesBelow(path).length > 0) return fatal(`'${name}' already exists`)
      // "--force" takes the place of one whose folder is gone, and given twice that of a locked one.
      const old = checkouts.find((one) => one.path === path)
      if (old !== undefined && forces < (old.lock === null ? 1 : 2)) {
        return fatal(`'${name}' is a missing but already registered worktree`)
      }
      const isTaken = checkouts.some((one) => one.branch === ref && one !== old)
      if (branch === undefined && !isDetached && isTaken && forces === 0) {
        return fatal(`'${ref}' is already used by worktree`)
      }
      if (old !== undefined) checkouts.splice(checkouts.indexOf(old), 1)
      if (branch !== undefined) {
        branches.set(branch, commit)
        follow(branch, ref)
      }
      const last = path.split('/').at(-1) ?? ''
      const names = checkouts.map((one) => one.name)
      let own = last
      for (let number = 1; names.includes(own); number += 1) own = `${last}${String(number)}`
      const made: Checkout = {
        path,
        name: own,
        branch: isDetached ? null : (branch ?? ref),
        detached: isDetached ? commit : null,
        index: new Map(),
        open: null,
        lock: null,
      }
      checkouts.push(made)
      files.set(`${path}/.git`, `gitdir: ${checkouts[0]?.path ?? ''}/.git/worktrees/${own}\n`)
      lay(made, new Map(), treeOf(commit))
      return ok()
    },
  }

  return {
    run: (folder, given, stdin = '') => {
      let first = 0
      typed = []
      while (given[first] === '-c' || given[first] === '--literal-pathspecs') {
        const [, key = '', value = ''] = /^([^=]*)=(.*)$/.exec(given[first] === '-c' ? (given[first + 1] ?? '') : '') ?? []
        if (key !== '') typed.push([key, value])
        first += given[first] === '-c' ? 2 : 1
      }
      const [command = '', ...args] = given.slice(first)
      const isLiteral = given.slice(0, first).includes('--literal-pathspecs')
      if (command === 'init') {
        allow('init', args, ['-b'], 0, ['-b'])
        const branch = valueOf(args, '-b')
        if (branch === undefined)
          throw new Error('The made-up git names its first branch by "-b", since git asks a setting.')
        if (checkouts.some(({ path }) => path === folder)) return ok()
        if (checkouts.length > 0) throw new Error(`The made-up git holds one repository, and makes none in ${folder}.`)
        checkouts.push({ path: folder, name: '', branch, detached: null, index: new Map(), open: null, lock: null })
        files.set(`${folder}/.git/HEAD`, `ref: refs/heads/${branch}\n`)
        return ok()
      }
      const inside = [...submodules.keys()].sort().findLast((path) => `${folder}/`.startsWith(`${path}/`))
      if (inside !== undefined) {
        if (command !== 'status' || folder !== inside) {
          throw new Error('The made-up git answers in the folder of a submodule for its status alone.')
        }
        allow('status', args, ['--porcelain', '-z', '-uall', '--no-renames'], 0)
        const deeper = submodulesOf(inside).flatMap(({ name, isTop, isDirty }) => (isTop && isDirty ? [name] : []))
        const changed = [...(submodules.get(inside) === 'changed' ? ['changed.txt'] : []), ...deeper]
        return ok(changed.map((name) => ` M ${name}${args.includes('-z') ? '\0' : '\n'}`).join(''))
      }
      const around = checkouts.filter(({ path }) => `${folder}/`.startsWith(`${path}/`))
      // The nearest that still has its ".git": in a worktree that lost it git answers for the checkout around it.
      const at = around.filter(hasGit).sort((one, other) => other.path.length - one.path.length)[0]
      if (around.length > 0 && folder !== checkouts[0]?.path && namesBelow(folder).length === 0) {
        throw new Error(`$.process.run(git) failed to start: ENOENT, there is no folder ${folder}`)
      }
      if (at === undefined) return fatal('not a git repository (or any of the parent directories): .git')
      const known = commands[command.replace(/-([a-z])/g, (_sign, letter: string) => letter.toUpperCase())]
      if (known === undefined) throw new Error(`The made-up git does not know "git ${command}".`)
      const locked = takesLock.includes(command) ? lockedBy(at) : null
      return locked ?? known(at, args, stdin, folder, isLiteral)
    },
    unreadable,
    held,
    submodules,
    hooks,
    dropOnRemote: (remote, branch) => {
      if (remotes.get(remote)?.branches.delete(branch) !== true) throw new Error(`${remote} holds no ${branch}.`)
    },
    moveOnRemote: (remote, branch, commit) => {
      if (remotes.get(remote)?.branches.has(branch) !== true) throw new Error(`${remote} holds no ${branch}.`)
      remotes.get(remote)?.branches.set(branch, commit)
    },
    clock,
    commitOf: (name) => resolve(name, checkouts[0] ?? null),
    checkouts: () => checkouts.map(({ path, branch }) => ({ path, branch })),
  }
}
