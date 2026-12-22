// A made-up git for the tests of what works with branches, trees and merges. It holds one repository in the files of the
// made-up disk, so that a test writes a file and git sees it. A command, an option or a word it does not know throws, and so
// does a call whose answer it would have to guess, so that no test stands on a guess. checks/git.check.ts compares it with
// the real one.
//
// It is simpler than git in three ways. A file's change on one side of a merge is one stretch of lines, from the first that
// differs to the last. The lines that `info/exclude` and `.gitignore` hold are a name, a path from the top or a folder, with
// `*` alone as a sign. And a remote is no repository of its own: it holds what was pushed to it from here.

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
}

/** One folder with a checkout: the main one, or a worktree. */
interface Checkout {
  readonly path: string
  /** `null` where it stands on a commit alone. */
  branch: string | null
  /** The commit where there is no branch. */
  detached: string | null
  index: Map<string, string>
  /** What a merge or a revert left open: what its commit says and follows, and each path in conflict with its two letters. */
  open: {
    readonly kind: 'merge' | 'revert'
    readonly message: string
    readonly parent: string | null
    readonly unmerged: Map<string, string>
    /** Each path it wrote on the disk. */
    readonly written: readonly string[]
  } | null
  /** Why `worktree lock` locked it, an empty text where no reason was given, or `null` where it is not locked. */
  lock: string | null
}

interface Remote {
  readonly url: string
  /** Its own branches, and what is known of them here, as `refs/remotes/<name>/` holds it. */
  readonly branches: Map<string, string>
  readonly tracked: Map<string, string>
  /** The branch `refs/remotes/<name>/HEAD` points to, or `null` where that was never set. */
  head: string | null
}

export interface MadeUpGit {
  /** What git prints and ends with for these arguments, run in this folder with this text on its standard input. */
  readonly run: (folder: string, args: readonly string[], stdin?: string) => GitAnswer
  /** The files, by their whole paths, that git may not read, as where another program holds them: a test adds one. */
  readonly unreadable: Set<string>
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

/** The lines the change from one text to the other adds and deletes, as `--numstat` counts them. */
function countLines(was: string, now: string): readonly [string, string] {
  if (`${was}${now}`.includes('\0')) return ['-', '-']
  const [old, young] = [linesOf(was), linesOf(now)]
  // The most lines both hold in one order, row by row.
  let kept = new Array<number>(young.length + 1).fill(0)
  for (const line of old) {
    const row = [0]
    for (const [index, other] of young.entries()) {
      row.push(line === other ? (kept[index] ?? 0) + 1 : Math.max(kept[index + 1] ?? 0, row[index] ?? 0))
    }
    kept = row
  }
  const both = kept.at(-1) ?? 0
  return [String(young.length - both), String(old.length - both)]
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

/** `files` is the made-up disk, each file by its path with forward slashes. */
export function makeGit(files: Map<string, string>): MadeUpGit {
  const commits = new Map<string, Commit>()
  const branches = new Map<string, string>()
  const config = { global: new Map<string, string>(), local: new Map<string, string>() }
  const remotes = new Map<string, Remote>()
  const unreadable = new Set<string>()
  const clock = { now: Date.UTC(2026, 0, 2, 3, 4, 5) }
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
    let commit =
      start === 'HEAD'
        ? at === null
          ? null
          : headOf(at)
        : (branches.get(start.replace(/^refs\/heads\//, '')) ?? remote?.tracked.get(there) ?? null)
    if (commit === null && start.length >= 7) commit = [...commits.keys()].find((id) => id.startsWith(start)) ?? null
    for (const [, sign, count = ''] of way.matchAll(/([~^])(\d*)/g)) {
      const number = count === '' ? 1 : Number(count)
      if (sign === '^') commit = commits.get(commit ?? '')?.parents[number - 1] ?? null
      else for (let step = 0; step < number; step += 1) commit = commits.get(commit ?? '')?.parents[0] ?? null
    }
    return commit
  }

  /** The commit and all before it, the commit first. */
  const pastOf = (commit: string | null): readonly string[] => {
    const past = new Set<string>()
    const waiting = commit === null ? [] : [commit]
    for (let next = waiting.shift(); next !== undefined; next = waiting.shift()) {
      if (past.has(next)) continue
      past.add(next)
      waiting.push(...(commits.get(next)?.parents ?? []))
    }
    return [...past]
  }

  /** The commits of `<a>..<b>`, or of a name with all before it, the newest first; `null` where one stands for none. */
  const rangeOf = (range: string, at: Checkout): readonly string[] | null => {
    const [from = '', to] = range.split('..')
    const [first, last] = [resolve(from, at), resolve(to ?? from, at)]
    if (first === null || last === null) return null
    const known = to === undefined ? [] : pastOf(first)
    return pastOf(last).filter((commit) => !known.includes(commit))
  }

  const commitTree = (parents: readonly string[], tree: Tree, message: string): string => {
    const id = (commits.size + 0xa0).toString(16).padEnd(40, 'e')
    commits.set(id, { id, parents, tree: new Map(tree), message, at: clock.now })
    return id
  }

  /** The files below a checkout as its git sees them, and each folder below that is a repository of its own. */
  const diskOf = ({ path }: Checkout) => {
    const own = new Map<string, string>()
    const inner = new Set<string>()
    const below = [...files].flatMap(([file, text]) =>
      file.startsWith(`${path}/`) ? [[file.slice(path.length + 1), text] as const] : [],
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
  const statusOf = (at: Checkout, isEach: boolean): readonly (readonly [string, string])[] => {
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
    return [...tracked, ...[...new Set(untracked)].sort().map((path) => ['??', path] as const)]
  }

  /** Puts the files of `to` where they differ from `from`, on the disk and in the index. */
  const lay = (at: Checkout, from: Tree, to: Tree): readonly string[] => {
    const paths = [...new Set([...from.keys(), ...to.keys()])].filter((path) => from.get(path) !== to.get(path))
    for (const path of paths) {
      const text = to.get(path)
      if (text === undefined) files.delete(`${at.path}/${path}`)
      else files.set(`${at.path}/${path}`, text)
      if (text === undefined) at.index.delete(path)
      else at.index.set(path, text)
    }
    return paths
  }

  /** The paths the change from one tree to the other would write over, in which the checkout holds something of its own. */
  const inTheWay = (at: Checkout, from: Tree, to: Tree): readonly string[] => {
    const { own } = diskOf(at)
    return [...new Set([...from.keys(), ...to.keys()])].filter(
      (path) =>
        from.get(path) !== to.get(path) &&
        (own.get(path) !== from.get(path) || at.index.get(path) !== from.get(path)) &&
        !(own.get(path) === to.get(path) && at.index.get(path) === to.get(path)),
    )
  }
  const overwritten = (paths: readonly string[], exitCode: number): GitAnswer =>
    ended(
      exitCode,
      '',
      `error: Your local changes to the following files would be overwritten by merge:\n${printed(paths.map((path) => `\t${path}`))}Aborting\n`,
    )

  /** Merges what lies between `base` and `theirs` into the checkout, as `merge` and `revert` do. */
  const bringIn = (
    at: Checkout,
    kind: 'merge' | 'revert',
    [base, theirs]: readonly [Tree, Tree],
    { message, parent }: { readonly message: string; readonly parent: string | null },
  ): GitAnswer => {
    const refused = kind === 'merge' ? 2 : 128
    const head = treeOf(headOf(at))
    const staged = [...new Set([...head.keys(), ...at.index.keys()])].filter(
      (path) => head.get(path) !== at.index.get(path),
    )
    if (staged.length > 0) return overwritten(staged, refused)
    const { files: result, unmerged } = mergeTrees(base, head, theirs)
    const ways = inTheWay(at, head, result)
    if (ways.length > 0) return overwritten(ways, refused)
    if (kind === 'revert' && unmerged.size === 0 && same(head, result)) return ended(1, 'nothing to commit\n')
    const written = lay(at, head, result)
    if (unmerged.size > 0) {
      for (const path of unmerged.keys()) at.index.delete(path)
      at.open = { kind, message, parent, unmerged, written: [...new Set([...written, ...unmerged.keys()])] }
      const conflicts = [...unmerged.keys()].map((path) => `CONFLICT (content): Merge conflict in ${path}`)
      return ended(1, printed([...conflicts, 'Automatic merge failed; fix conflicts and then commit the result.']))
    }
    setHead(
      at,
      commitTree(
        [headOf(at), parent].filter((one) => one !== null),
        at.index,
        message,
      ),
    )
    return ok()
  }

  /** Takes back what an open merge or revert wrote, and leaves every other change as it is. */
  const abort = (at: Checkout, kind: 'merge' | 'revert'): GitAnswer => {
    if (at.open?.kind !== kind) return fatal(`There is no ${kind} to abort.`)
    const head = treeOf(headOf(at))
    for (const path of at.open.written) {
      const text = head.get(path)
      if (text === undefined) files.delete(`${at.path}/${path}`)
      else files.set(`${at.path}/${path}`, text)
    }
    at.index = new Map(head)
    at.open = null
    return ok()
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
   * Throws where one path went and another came, unless `--no-renames` is given: git shows the two as one file that was
   * renamed where they are alike by a measure of its own, and `--name-only` then leaves the old path out.
   */
  const holdRenames = (command: string, args: readonly string[], hasGone: boolean, hasCome: boolean): void => {
    if (hasGone && hasCome && !args.includes('--no-renames')) {
      throw new Error(`The made-up git follows no renamed file: call "git ${command}" with "--no-renames".`)
    }
  }
  /** The remote of this name, which no other word than a remote's name reaches here. */
  const unknownRemote = (name: string): GitAnswer => fatal(`'${name}' does not appear to be a git repository`)
  const isUsed = (branch: string): boolean => checkouts.some((one) => one.branch === branch)

  /** Each by its name, a hyphen and the letter behind it written as a capital. */
  const commands: Readonly<
    Record<string, (at: Checkout, args: readonly string[], stdin: string, folder: string) => GitAnswer>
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
      const lines: string[] = []
      for (const [index, arg] of args.entries()) {
        const before = args[index - 1]
        if (arg === '--show-toplevel') lines.push(at.path)
        else if (arg === '--git-common-dir') lines.push(ownFolder(index))
        else if (before === '--git-path') lines.push(`${ownFolder(index - 1)}/${arg}`)
        else if (!arg.startsWith('-')) {
          const commit = resolve(arg, at)
          if (commit === null) return args.includes('--quiet') ? ended(1) : fatal(`ambiguous argument '${arg}'`)
          // `origin/HEAD` is written as the branch it points to.
          const short =
            arg === 'HEAD' ? (at.branch ?? 'HEAD') : arg.replace(/(?<=\/)HEAD$/, trackedAt(arg)?.[1] ?? 'HEAD')
          lines.push(args.slice(0, index).includes('--abbrev-ref') ? short : commit)
        }
      }
      return ok(printed(lines))
    },
    forEachRef: (_at, args) => {
      const [form, ...places] = args
      if (form !== '--format=%(refname)') throw new Error('The made-up git lists the names of its branches alone.')
      const there = [...remotes].flatMap(([name, { tracked, head }]) =>
        [...tracked.keys(), ...(head === null ? [] : ['HEAD'])].map((branch) => `refs/remotes/${name}/${branch}`),
      )
      const all = [...[...branches.keys()].map((name) => `refs/heads/${name}`), ...there].sort()
      return ok(
        printed(all.filter((ref) => places.length === 0 || places.some((place) => `${ref}/`.startsWith(`${place}/`)))),
      )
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
      allow('config', args, ['--get', '--get-all', '--show-scope', '--global'], 2)
      const [key = '', value] = wordsOf(args)
      const isGlobal = args.includes('--global')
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
      const [name = '', given = ''] = words
      allow(`remote ${action ?? ''}`, words, [], action === 'get-url' ? 1 : 2)
      const remote = remotes.get(name)
      if (action === undefined) return ok(printed([...remotes.keys()].sort()))
      if (action === 'add') {
        if (remote !== undefined) return ended(3, '', `error: remote ${name} already exists.\n`)
        remotes.set(name, { url: given, branches: new Map(), tracked: new Map(), head: null })
        return ok()
      }
      if (action === 'get-url') {
        return remote === undefined ? ended(2, '', `error: No such remote '${name}'\n`) : ok(`${remote.url}\n`)
      }
      if (action !== 'set-head') throw new Error(`The made-up git does not know "git remote ${action}".`)
      if (remote?.tracked.has(given) !== true) return ended(1, '', `error: Not a valid ref: ${name}/${given}\n`)
      remote.head = given
      return ok()
    },
    lsRemote: (_at, args) => {
      allow('ls-remote', args, ['--heads'], Infinity)
      if (!args.includes('--heads')) throw new Error('The made-up git lists the branches of a remote, by "--heads".')
      const [name = '', ...wanted] = wordsOf(args)
      const remote = remotes.get(name)
      if (remote === undefined) return unknownRemote(name)
      const refs = [...remote.branches].map(([branch, commit]) => ({ commit, ref: `refs/heads/${branch}` }))
      const isWanted = (ref: string): boolean =>
        wanted.length === 0 || wanted.some((one) => `/${ref}`.endsWith(`/${one}`))
      return ok(
        printed(
          refs
            .filter(({ ref }) => isWanted(ref))
            .map(({ commit, ref }) => `${commit}\t${ref}`)
            .sort(),
        ),
      )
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
      return ok()
    },
    checkIgnore: (at, args) => {
      allow('check-ignore', args, ['-q'], 1)
      const [path = ''] = wordsOf(args)
      const inside = path.startsWith(`${at.path}/`) ? path.slice(at.path.length + 1) : path
      const name = inside.replace(/\/$/, '')
      const isBelow = (one: string): boolean => one.startsWith(`${name}/`)
      // A name that ends with no "/" is a folder's only where one is there, and what is tracked is not ignored.
      const isFolder = name !== inside || [...files.keys()].some((file) => file.startsWith(`${at.path}/${name}/`))
      const isTracked = at.index.has(name) || [...at.index.keys()].some(isBelow)
      if (isTracked || !isIgnored(at, isFolder ? `${name}/` : name)) return ended(1)
      return ok(args.includes('-q') ? '' : `${path}\n`)
    },
    status: (at, args) => {
      allow('status', args, ['--porcelain', '-z', '-uall', '--no-renames'], 0)
      if (!args.includes('--porcelain')) throw new Error('The made-up git gives its status by "--porcelain" alone.')
      const changes = statusOf(at, args.includes('-uall'))
      const isStaged = (letter: string): boolean =>
        changes.some(([code]) => /^.[ MD]$/.test(code) && code[0] === letter)
      holdRenames('status', args, isStaged('D'), isStaged('A'))
      // A space too is quoted here.
      const entries = changes.map(([code, path]) => ({ path, line: `${code} ${path}` }))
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
    switch: (at, args) => {
      const isNew = args.includes('-c')
      allow('switch', args, ['-c', '--detach'], isNew ? 2 : 1)
      const [name = '', base = 'HEAD'] = wordsOf(args)
      if (at.open !== null)
        return fatal(`cannot switch branch while ${at.open.kind === 'merge' ? 'merging' : 'reverting'}`)
      if (isNew && branches.has(name)) return fatal(`a branch named '${name}' already exists`)
      if (!isNew && !branches.has(name) && [...remotes.values()].some(({ tracked }) => tracked.has(name))) {
        throw new Error('The made-up git makes no branch by the name of a remote one: name it by "-c".')
      }
      if (!isNew && !args.includes('--detach') && !branches.has(name)) return fatal(`invalid reference: ${name}`)
      if (!isNew && isUsed(name) && at.branch !== name && !args.includes('--detach')) {
        return fatal(`'${name}' is already used by worktree`)
      }
      const to = resolve(isNew ? base : name, at)
      if (to === null) return fatal(`invalid reference: ${isNew ? base : name}`)
      const from = treeOf(headOf(at))
      const ways = inTheWay(at, from, treeOf(to))
      if (ways.length > 0) return overwritten(ways, 1)
      lay(at, from, treeOf(to))
      at.branch = args.includes('--detach') ? null : name
      at.detached = args.includes('--detach') ? to : null
      if (isNew) branches.set(name, to)
      return ok()
    },
    add: (at, args, stdin) => {
      allow('add', args, ['-A', '--ignore-errors', '--pathspec-from-file=-', '--pathspec-file-nul'], Infinity)
      const end = args.includes('--pathspec-file-nul') ? '\0' : '\n'
      const given = args.includes('--pathspec-from-file=-')
        ? stdin.split(end).filter((word) => word !== '')
        : wordsOf(args)
      const out = ':(exclude,top,literal)'
      const left = given.filter((word) => word.startsWith(out)).map((word) => word.slice(out.length))
      const words = given.filter((word) => !word.startsWith(out)).map((word) => (word === ':/' ? '.' : word))
      const strange = words.find((word) => word.startsWith(':'))
      if (strange !== undefined || (left.length > 0 && words.length === 0)) {
        throw new Error(`The made-up git takes the paths "${given.join(' ')}" in no such form.`)
      }
      const { own } = diskOf(at)
      const isBelow = (path: string, word: string): boolean =>
        word === '.' || path === word || path.startsWith(`${word.replace(/\/$/, '')}/`)
      for (const word of words) {
        if (word !== '.' && ![...own.keys(), ...at.index.keys()].some((path) => isBelow(path, word))) {
          return fatal(`pathspec '${word}' did not match any files`)
        }
        if (own.has(word) && !at.index.has(word) && isIgnored(at, word)) return ended(1, '', `${word} is ignored\n`)
      }
      if (words.length === 0 && !args.includes('-A')) return ok()
      const isTaken = (path: string): boolean =>
        (words.length === 0 || words.some((word) => isBelow(path, word))) && !left.some((word) => isBelow(path, word))
      const isShut = (path: string): boolean =>
        unreadable.has(`${at.path}/${path}`) && own.get(path) !== at.index.get(path) && !isIgnored(at, path)
      const shut = [...own.keys()].filter((path) => isTaken(path) && isShut(path))
      if (shut.length > 0 && !args.includes('--ignore-errors')) return fatal('adding files failed')
      stage(at, (path) => isTaken(path) && !shut.includes(path))
      return shut.length > 0 ? ended(1, '', `error: unable to index file '${shut[0] ?? ''}'\n`) : ok()
    },
    readTree: (at, args) => {
      if (args.join(' ') !== '--empty') throw new Error('The made-up git empties the index alone, by "--empty".')
      at.index = new Map()
      return ok()
    },
    lsFiles: (at, args) => {
      allow('ls-files', args, ['--others', '--exclude-standard', '-z'], 0)
      if (args.includes('--others') !== args.includes('--exclude-standard')) {
        throw new Error('The made-up git lists what is tracked, or "--others" with "--exclude-standard".')
      }
      const paths = args.includes('--others')
        ? statusOf(at, true).flatMap(([code, path]) => (code === '??' ? [path] : []))
        : [...at.index.keys()].sort()
      return listed(
        'ls-files',
        args,
        paths.map((path) => ({ path, line: path })),
      )
    },
    commit: (at, args) => {
      const messages = ['-m', '-am', '-C']
      allow('commit', args, [...messages, '--no-edit', '--allow-empty'], 0, messages)
      if (messages.filter((option) => args.includes(option)).length > 1) {
        throw new Error('The made-up git takes the message of a commit from one place.')
      }
      if (at.open !== null && at.open.unmerged.size > 0) return fatal('Exiting because of an unresolved conflict.')
      if (args.includes('-am')) {
        const { index } = at
        stage(at, (path) => index.has(path))
      }
      const head = headOf(at)
      if (at.open === null && !args.includes('--allow-empty') && same(treeOf(head), at.index)) {
        return ended(1, 'nothing to commit\n')
      }
      const kept = commits.get(resolve(valueOf(args, '-C') ?? '', at) ?? '')?.message
      const message = valueOf(args, '-m') ?? valueOf(args, '-am') ?? kept ?? at.open?.message
      if (message === undefined) return fatal('no message', 1)
      setHead(
        at,
        commitTree(
          [head, at.open?.parent ?? null].filter((one) => one !== null),
          at.index,
          message,
        ),
      )
      at.open = null
      return ok()
    },
    reset: (at, args) => {
      if (args.length > 0) throw new Error('The made-up git resets the index alone, as "git reset" does.')
      at.index = new Map(treeOf(headOf(at)))
      at.open = null
      return ok()
    },
    checkout: (at, args) => {
      if (args[0] !== '--') throw new Error('The made-up git checks out paths alone, behind "--".')
      const lost = args.slice(1).find((path) => !at.index.has(path))
      if (lost !== undefined) return ended(1, '', `error: pathspec '${lost}' did not match any file(s) known to git\n`)
      for (const path of args.slice(1)) files.set(`${at.path}/${path}`, at.index.get(path) ?? '')
      return ok()
    },
    merge: (at, args) => {
      allow('merge', args, ['--no-ff', '--no-edit', '--abort'], args.includes('--abort') ? 0 : 1)
      if (args.includes('--abort')) return abort(at, 'merge')
      if (!args.includes('--no-ff')) throw new Error('The made-up git merges with "--no-ff" alone.')
      const [name = ''] = wordsOf(args)
      const theirs = resolve(name, at)
      if (theirs === null) return ended(1, '', `merge: ${name} - not something we can merge\n`)
      if (at.open !== null) return fatal('You have not concluded your merge.')
      const past = pastOf(headOf(at))
      if (past.includes(theirs)) return ok('Already up to date.\n')
      const base = pastOf(theirs).find((one) => past.includes(one)) ?? null
      const into = at.branch === null || at.branch === 'main' ? '' : ` into ${at.branch}`
      const message = `Merge branch '${name}'${into}`
      return bringIn(at, 'merge', [treeOf(base), treeOf(theirs)], { message, parent: theirs })
    },
    revert: (at, args) => {
      allow('revert', args, ['--no-edit', '-m', '--abort'], args.includes('--abort') ? 0 : 1, ['-m'])
      if (args.includes('--abort')) return abort(at, 'revert')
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
      return bringIn(at, 'revert', [commit.tree, treeOf(parent)], { message, parent: null })
    },
    mergeBase: (at, args) => {
      allow('merge-base', args, ['--is-ancestor'], 2)
      const [one = '', other = ''] = wordsOf(args)
      const [first, second] = [resolve(one, at), resolve(other, at)]
      if (first === null || second === null) return fatal(`Not a valid object name ${first === null ? one : other}`)
      if (args.includes('--is-ancestor')) return ended(pastOf(second).includes(first) ? 0 : 1)
      const past = pastOf(first)
      const base = pastOf(second).find((commit) => past.includes(commit))
      return base === undefined ? ended(1) : ok(`${base}\n`)
    },
    revList: (at, args) => {
      allow('rev-list', args, [], 1)
      const [range = ''] = args
      if (!range.includes('..')) {
        throw new Error('The made-up git lists the commits of "<a>..<b>" alone.')
      }
      const commits = rangeOf(range, at)
      return commits === null ? fatal(`bad revision '${range}'`) : ok(printed(commits))
    },
    log: (at, args) => {
      const form = args.find((arg) => arg.startsWith('--format='))
      const most = args.find((arg) => /^-\d+$/.test(arg))
      allow('log', args, [form ?? '', most ?? '', '-z'], 1)
      const [range = 'HEAD'] = wordsOf(args)
      if (form === undefined) {
        throw new Error('The made-up git logs one name or one range, in the form that "--format=" gives.')
      }
      const found = rangeOf(range, at)
      if (found === null) return fatal(`bad revision '${range}'`)
      const say = (id: string): string => {
        const { parents, message, at: made } = commits.get(id) ?? { parents: [], message: '', at: 0 }
        const known = {
          H: id,
          P: parents.join(' '),
          s: message.split('\n')[0] ?? '',
          B: `${message}\n`,
          // An hour ahead of UTC, since git writes UTC itself as "Z" or as "+00:00" by its release.
          cI: `${new Date(made + 3_600_000).toISOString().slice(0, 19)}+01:00`,
          ct: String(Math.floor(made / 1000)),
          x00: '\0',
          n: '\n',
        }
        return form.slice('--format='.length).replace(/%(x00|c[It]|.)/g, (sign, name: string) => {
          if (!Object.hasOwn(known, name)) throw new Error(`The made-up git does not know "${sign}" of a log.`)
          return known[name as keyof typeof known]
        })
      }
      const end = args.includes('-z') ? '\0' : '\n'
      const shown = most === undefined ? found : found.slice(0, Number(most.slice(1)))
      return ok(shown.map((id) => `${say(id)}${end}`).join(''))
    },
    diff: (at, args) => {
      allow('diff', args, ['--name-only', '--numstat', '--no-renames', '-z'], 2)
      const names = wordsOf(args)
      const isCounted = args.includes('--numstat')
      if (isCounted === args.includes('--name-only') || names.length < 1) {
        throw new Error('The made-up git compares with one commit or two, by "--name-only" or "--numstat".')
      }
      const lost = names.find((name) => resolve(name, at) === null)
      if (lost !== undefined) return fatal(`ambiguous argument '${lost}'`)
      const [was, second] = names.map((name) => treeOf(resolve(name, at)))
      // With one commit the other side is the disk, in what the index holds.
      const { own } = diskOf(at)
      const now = second ?? new Map([...own].filter(([path]) => at.index.has(path)))
      const paths = [...new Set([...(was ?? []), ...now].map(([path]) => path))]
        .filter((path) => was?.get(path) !== now.get(path))
        .sort()
      const hasGone = paths.some((path) => !now.has(path))
      const hasCome = paths.some((path) => was?.has(path) !== true)
      holdRenames('diff', args, hasGone, hasCome)
      const entries = paths.map((path) => {
        const counts = isCounted ? countLines(was?.get(path) ?? '', now.get(path) ?? '') : []
        return { path, line: [...counts, path].join('\t') }
      })
      return listed('diff', args, entries)
    },
    worktree: (at, [action = '', ...args]) => {
      const placed = (path: string): string => (/^(?:\/|[A-Za-z]:\/)/.test(path) ? path : `${at.path}/${path}`)
      // One whose folder was deleted by hand is still listed.
      const isGone = (one: Checkout): boolean => ![...files.keys()].some((file) => file.startsWith(`${one.path}/`))
      const forces = args.filter((arg) => arg === '--force').length
      if (action === 'list') {
        if (args.join(' ') !== '--porcelain') throw new Error('The made-up git lists its worktrees by "--porcelain".')
        const block = (one: Checkout): string =>
          printed([
            `worktree ${one.path}`,
            `HEAD ${headOf(one) ?? '0'.repeat(40)}`,
            one.branch === null ? 'detached' : `branch refs/heads/${one.branch}`,
            ...(one.lock === null ? [] : [`locked ${one.lock}`.trimEnd()]),
            ...(one.lock === null && isGone(one) ? ['prunable gitdir file points to non-existent location'] : []),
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
        if (forces === 0 && !isGone(one) && statusOf(one, false).length > 0) {
          return fatal(`'${name}' contains modified or untracked files, use --force to delete it`)
        }
        for (const path of [...files.keys()]) if (path.startsWith(`${one.path}/`)) files.delete(path)
        checkouts.splice(checkouts.indexOf(one), 1)
        return ok()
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
      if ([...files.keys()].some((file) => file.startsWith(`${path}/`))) return fatal(`'${name}' already exists`)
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
      if (branch !== undefined) branches.set(branch, commit)
      const made: Checkout = {
        path,
        branch: isDetached ? null : (branch ?? ref),
        detached: isDetached ? commit : null,
        index: new Map(),
        open: null,
        lock: null,
      }
      checkouts.push(made)
      files.set(`${path}/.git`, `gitdir: ${checkouts[0]?.path ?? ''}/.git/worktrees/${path.split('/').at(-1) ?? ''}\n`)
      lay(made, new Map(), treeOf(commit))
      return ok()
    },
  }

  return {
    run: (folder, [command = '', ...args], stdin = '') => {
      if (command === 'init') {
        allow('init', args, ['-b'], 0, ['-b'])
        const branch = valueOf(args, '-b')
        if (branch === undefined)
          throw new Error('The made-up git names its first branch by "-b", since git asks a setting.')
        if (checkouts.some(({ path }) => path === folder)) return ok()
        if (checkouts.length > 0) throw new Error(`The made-up git holds one repository, and makes none in ${folder}.`)
        checkouts.push({ path: folder, branch, detached: null, index: new Map(), open: null, lock: null })
        files.set(`${folder}/.git/HEAD`, `ref: refs/heads/${branch}\n`)
        return ok()
      }
      const at = checkouts
        .filter(({ path }) => folder === path || folder.startsWith(`${path}/`))
        .sort((one, other) => other.path.length - one.path.length)[0]
      if (at === undefined) return fatal('not a git repository (or any of the parent directories): .git')
      const known = commands[command.replace(/-([a-z])/g, (_sign, letter: string) => letter.toUpperCase())]
      if (known === undefined) throw new Error(`The made-up git does not know "git ${command}".`)
      return known(at, args, stdin, folder)
    },
    unreadable,
    clock,
    commitOf: (name) => resolve(name, checkouts[0] ?? null),
    checkouts: () => checkouts.map(({ path, branch }) => ({ path, branch })),
  }
}
