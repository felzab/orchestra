// A made-up git for the tests of what works with branches, trees and merges. It holds one repository in the files of the
// made-up disk, so that a test writes a file and git sees it. It knows the calls that the mod and its tests make, and no
// more: a command, an option or a word it does not know throws, and so does a call whose answer it would have to guess, so
// that no test stands on a guess. `checks/git-made-up.check.ts` compares it with the real one.
//
// It is simpler than git in two ways. The lines that `info/exclude` and `.gitignore` hold are a name, a path from the top or
// a folder, with `*` alone as a sign. And a remote is no repository of its own: it holds what was pushed to it from here.

import { refForm } from '../mod/core/push-log.ts'

interface GitAnswer {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

/** The files of one commit, or of an index, by their paths from the top. */
type Tree = ReadonlyMap<string, string>

interface Commit {
  readonly parents: readonly string[]
  readonly tree: Tree
}

/** One folder with a checkout: the main one, or a worktree. */
interface Checkout {
  readonly path: string
  /** `null` where it stands on a commit alone. */
  branch: string | null
  /** The commit where there is no branch. */
  detached: string | null
  index: Map<string, string>
  isLocked: boolean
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
  /**
   * What git prints and ends with for these arguments, run in this folder. A `-c <key>=<value>` before the command counts for
   * `config --get-regexp` alone, and a text on standard input throws.
   */
  readonly run: (folder: string, args: readonly string[], stdin?: string) => GitAnswer
  /** The commit a name stands for, or `null`. */
  readonly commitOf: (name: string) => string | null
}

const ended = (exitCode: number, stdout = '', stderr = ''): GitAnswer => ({ exitCode, stdout, stderr })
const ok = (stdout = ''): GitAnswer => ended(0, stdout)
const fatal = (text: string, exitCode = 128): GitAnswer => ended(exitCode, '', `fatal: ${text}\n`)
const printed = (lines: readonly string[]): string => lines.map((line) => `${line}\n`).join('')

const linesOf = (text: string): readonly string[] => (text === '' ? [] : text.split(/(?<=\n)/))

/** How many lines the change adds and deletes, as `--numstat` counts them. */
function countLines(was: string, now: string): string {
  const [old, young] = [linesOf(was), linesOf(now)]
  const most = Math.min(old.length, young.length)
  let start = 0
  while (start < most && old[start] === young[start]) start += 1
  let end = 0
  while (end < most - start && old.at(-1 - end) === young.at(-1 - end)) end += 1
  const [gone, come] = [old, young].map((lines) => lines.slice(start, lines.length - end))
  if (gone?.some((line) => come?.includes(line)) !== false || `${was}${now}`.includes('\0')) {
    throw new Error('The made-up git counts the lines of a text in which one stretch was changed.')
  }
  return `${String(come?.length)}\t${String(gone.length)}`
}

/** What a three-way merge gives. */
function mergeTrees(base: Tree, ours: Tree, theirs: Tree): Tree {
  const files = new Map(ours)
  for (const path of new Set([...base.keys(), ...ours.keys(), ...theirs.keys()])) {
    const [was, own, other] = [base.get(path), ours.get(path), theirs.get(path)]
    if (own === other || was === other) continue
    if (was !== own) throw new Error(`The made-up git merges no file that both sides changed, as ${path} is.`)
    if (other === undefined) files.delete(path)
    else files.set(path, other)
  }
  return files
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

const isBelow = (path: string, name: string): boolean => `${path}/`.startsWith(`${name}/`)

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
function allow(
  command: string,
  args: readonly string[],
  options: readonly string[],
  most: number,
  valued: readonly string[] = [],
): void {
  const strange =
    args.find((arg, index) => arg.startsWith('-') && (!options.includes(arg) || args.indexOf(arg) !== index)) ??
    wordsOf(args, valued)[most]
  if (strange !== undefined) throw new Error(`The made-up git does not know "git ${command}" with "${strange}" there.`)
}
/** As `allow`, where each of the options has to stand there. */
function need(command: string, args: readonly string[], options: readonly string[], most: number): void {
  allow(command, args, options, most)
  const missing = options.find((option) => !args.includes(option))
  if (missing !== undefined) throw new Error(`The made-up git knows "git ${command}" with "${missing}" alone.`)
}

/** `files` is the made-up disk, each file by its path with forward slashes. */
export function makeGit(files: Map<string, string>): MadeUpGit {
  const commits = new Map<string, Commit>()
  const branches = new Map<string, string>()
  const config = { global: new Map<string, string>(), local: new Map<string, string>() }
  /** The settings that the call at hand gives by `-c`. */
  let typed: (readonly [key: string, value: string])[] = []
  const remotes = new Map<string, Remote>()
  const checkouts: Checkout[] = []

  const treeOf = (commit: string | null): Tree => commits.get(commit ?? '')?.tree ?? new Map<string, string>()
  const headOf = ({ branch, detached }: Checkout): string | null =>
    branch === null ? detached : (branches.get(branch) ?? null)

  /** The commit that a branch, one of a remote's, an id, or `HEAD` stands for, also with `^{commit}` or `~1` behind it. */
  const resolve = (name: string, at: Checkout | undefined): string | null => {
    const start = name.replace(/\^\{commit\}$/, '')
    if (start.endsWith('~1')) return commits.get(resolve(start.slice(0, -2), at) ?? '')?.parents[0] ?? null
    if (/[~^:{]|\.\.|\/HEAD$/.test(start)) throw new Error(`The made-up git reads no commit from "${name}".`)
    if (start === 'HEAD') return at === undefined ? null : headOf(at)
    const [, remote = '', there = ''] = /^(?:refs\/remotes\/)?([^/]+)\/(.+)$/.exec(start) ?? []
    const named = branches.get(start.replace(/^refs\/heads\//, '')) ?? remotes.get(remote)?.tracked.get(there)
    return named ?? (start.length < 7 ? null : ([...commits.keys()].find((id) => id.startsWith(start)) ?? null))
  }

  /** The commit and all before it. */
  const pastOf = (commit: string | null): readonly string[] => {
    const past = new Set(commit === null ? [] : [commit])
    for (const one of past) for (const parent of commits.get(one)?.parents ?? []) past.add(parent)
    return [...past]
  }

  /** The commit two tips were parted at, or `null`. With more than one git has a rule of its own. */
  const baseOf = (one: string, other: string): string | null => {
    const shared = pastOf(other).filter((commit) => pastOf(one).includes(commit))
    const [best = null, second] = shared.filter(
      (commit) => !shared.some((later) => later !== commit && pastOf(later).includes(commit)),
    )
    if (second !== undefined) throw new Error('The made-up git knows no two branches that were merged crosswise.')
    return best
  }

  const commitTree = (at: Checkout, parents: readonly string[], tree: Tree): void => {
    const id = (commits.size + 0xa0).toString(16).padEnd(40, 'e')
    commits.set(id, { parents, tree: new Map(tree) })
    if (at.branch === null) at.detached = id
    else branches.set(at.branch, id)
  }

  const namesBelow = (folder: string): readonly string[] => [...files.keys()].filter((path) => path.startsWith(`${folder}/`))

  /** The files below a checkout as its git sees them, and each folder below that is a repository of its own. */
  const diskOf = ({ path }: Checkout) => {
    const below = namesBelow(path).map((file) => file.slice(path.length + 1))
    const inner = new Set(below.flatMap((file) => /^(.+)\/\.git(?:\/|$)/.exec(file)?.[1] ?? []))
    const own = below.filter((file) => !isBelow(file, '.git') && ![...inner].some((folder) => isBelow(file, folder)))
    return { own: new Map(own.map((file) => [file, files.get(`${path}/${file}`) ?? ''])), inner }
  }

  const isIgnored = (at: Checkout, path: string): boolean =>
    [`${checkouts[0]?.path ?? ''}/.git/info/exclude`, `${at.path}/.gitignore`]
      .flatMap((file) => (files.get(file) ?? '').split('\n'))
      .some((line) => line !== '' && !line.startsWith('#') && takesIn(line, path))

  /** Lays a tree into the checkout, over one that stands there without a change of its own in what differs. */
  const lay = (at: Checkout, from: Tree, to: Tree): void => {
    const { own } = diskOf(at)
    for (const path of new Set([...from.keys(), ...to.keys()])) {
      const [was, will] = [from.get(path), to.get(path)]
      if (was === will) continue
      if (own.get(path) !== was || at.index.get(path) !== was) {
        throw new Error(`The made-up git writes over nothing that was changed, as ${path} is.`)
      }
      put(at, path, will)
    }
  }
  const put = (at: Checkout, path: string, text: string | undefined): void => {
    if (text === undefined) {
      files.delete(`${at.path}/${path}`)
      at.index.delete(path)
    } else {
      files.set(`${at.path}/${path}`, text)
      at.index.set(path, text)
    }
  }

  const stage = (at: Checkout, isOwn: (path: string) => boolean): void => {
    const { own } = diskOf(at)
    for (const path of new Set([...own.keys(), ...at.index.keys()])) {
      const text = own.get(path)
      if (!isOwn(path) || (!at.index.has(path) && isIgnored(at, path))) continue
      if (text === undefined) at.index.delete(path)
      else at.index.set(path, text)
    }
  }

  const placed = (folder: string, path: string): string => (/^(?:\/|[A-Za-z]:\/)/.test(path) ? path : `${folder}/${path}`)
  /** The path from the top that a word names in this folder, an empty text for the top itself. */
  const nameOf = (at: Checkout, folder: string, word: string): string => {
    const path = placed(folder, word).replace(/\/\.?$/, '')
    if (/(?:^|\/)\.{0,2}\//.test(path.slice(1)) || !isBelow(path, at.path)) {
      throw new Error(`The made-up git finds no path of the checkout in "${word}".`)
    }
    return path.slice(at.path.length + 1)
  }

  const unknownRemote = (name: string): GitAnswer => fatal(`'${name}' does not appear to be a git repository`)
  const isUsed = (branch: string): boolean => checkouts.some((one) => one.branch === branch)

  /** Each by its name, a hyphen and the letter behind it written as a capital. */
  const commands: Readonly<Record<string, (at: Checkout, args: readonly string[], folder: string) => GitAnswer>> = {
    revParse: (at, args) => {
      const main = checkouts[0]?.path ?? ''
      const [first = '', second = ''] = args
      if (first === '--path-format=absolute') {
        const asked = args.slice(1).join(' ')
        // A worktree shares these two with the main checkout.
        if (asked === '--git-common-dir') return ok(`${main}/.git\n`)
        if (asked === '--git-path info/exclude') return ok(`${main}/.git/info/exclude\n`)
        throw new Error(`The made-up git tells of its own folder no "${asked}".`)
      }
      if (args.join(' ') === '--show-toplevel') return ok(`${at.path}\n`)
      const isQuiet = first === '--verify' && second === '--quiet'
      const [name = '', ...more] = isQuiet ? args.slice(2) : args
      if (more.length > 0 || name.startsWith('-')) throw new Error(`The made-up git does not know "rev-parse ${args.join(' ')}".`)
      const commit = resolve(name, at)
      if (commit !== null) return ok(`${commit}\n`)
      // It takes a whole id for one unseen, unless "^{commit}" behind it asks what it is.
      if (/^[0-9a-f]{40}$/.test(name)) throw new Error('The made-up git finds an id by "^{commit}" behind it.')
      return isQuiet ? ended(1) : fatal(`ambiguous argument '${name}'`)
    },
    forEachRef: (_at, [form, ...places]) => {
      allow('for-each-ref', places, [], Infinity)
      const refs = [...branches].map(([branch, tip]) => ({ branch, tip, ref: `refs/heads/${branch}` }))
      if (places.length === 0 || !places.every((place) => /^refs\/(?:heads|tags)(?:\/|$)/.test(place))) {
        throw new Error('The made-up git lists its branches and tags by where they stand.')
      }
      // It has no tags.
      const found = refs.filter(({ ref }) => places.some((place) => isBelow(ref, place)))
      if (form === '--format=%(push:remotename)') {
        const usual = config.local.get('remote.pushDefault')
        return ok(printed(found.map(({ branch }) => usual ?? config.local.get(`branch.${branch}.remote`) ?? '')))
      }
      if (form !== refForm) throw new Error('The made-up git lists its branches as a push asks for them.')
      return ok(printed(found.map(({ tip, ref }) => `${tip} ${ref}\0\0`).sort()))
    },
    symbolicRef: (at, args) => {
      need('symbolic-ref', args, ['--quiet', '--short'], 1)
      const [name = ''] = wordsOf(args)
      const remote = /^refs\/remotes\/([^/]+)\/HEAD$/.exec(name)?.[1]
      if (name !== 'HEAD' && remote === undefined) throw new Error('The made-up git follows the ref HEAD alone.')
      if (remote === undefined) return at.branch === null ? ended(1) : ok(`${at.branch}\n`)
      const head = remotes.get(remote)?.head ?? null
      return head === null ? ended(1) : ok(`${remote}/${head}\n`)
    },
    config: (_at, args) => {
      const [key = '', value] = wordsOf(args)
      if (args.includes('--get-regexp')) {
        need('config', args, ['--get-regexp', '--show-scope'], 1)
        const small = (name: string): string => name.replace(/^[^.]*|[^.]*$/g, (part) => part.toLowerCase())
        const found = Object.entries({ ...config, command: typed }).flatMap(([scope, set]) =>
          [...set].map(([name, one]) => [small(name), `${scope}\t${small(name)} ${one}`] as const),
        )
        const lines = found.filter(([name]) => new RegExp(key).test(name)).map(([, line]) => line)
        return lines.length === 0 ? ended(1) : ok(printed(lines))
      }
      allow('config', args, ['--global'], 2)
      if (value === undefined) throw new Error('The made-up git sets a setting, or gives those that "--get-regexp" finds.')
      config[args.includes('--global') ? 'global' : 'local'].set(key, value)
      return ok()
    },
    remote: (_at, [action, ...words]) => {
      if (action === undefined) return ok(printed([...remotes.keys()].sort()))
      const [name = '', given = ''] = wordsOf(words)
      const remote = remotes.get(name)
      if (action === 'get-url') {
        need('remote get-url', words, ['--push', '--all'], 1)
        if (remote === undefined) return ended(2, '', `error: No such remote '${name}'\n`)
        return ok(`${config.local.get(`remote.${name}.pushurl`) ?? remote.url}\n`)
      }
      allow(`remote ${action}`, words, [], 2)
      if (action === 'add' && remote === undefined) {
        remotes.set(name, { url: given, branches: new Map(), tracked: new Map(), head: null })
      } else if (action === 'set-url' && remote !== undefined) {
        // Another address is another place, which holds nothing yet. What is noted here of the one before stays.
        remotes.set(name, { ...remote, url: given, branches: new Map() })
      } else if (action === 'set-head' && remote?.tracked.has(given) === true) {
        remote.head = given
      } else throw new Error(`The made-up git does not know "git remote ${action}" of ${name} so.`)
      return ok()
    },
    lsRemote: (_at, args) => {
      need('ls-remote', args, ['--heads', '--tags'], 1)
      const [name = ''] = wordsOf(args)
      const remote = remotes.get(name) ?? [...remotes.values()].find(({ url }) => url === name)
      if (remote === undefined) return unknownRemote(name)
      // It has no tags.
      return ok(printed([...remote.branches].sort().map(([branch, commit]) => `${commit}\trefs/heads/${branch}`)))
    },
    push: (_at, args) => {
      allow('push', args, ['-u'], 2)
      const [name = '', branch = ''] = wordsOf(args)
      const [remote, tip] = [remotes.get(name), branches.get(branch)]
      if (remote === undefined) return unknownRemote(name)
      const there = remote.branches.get(branch)
      if (tip === undefined || (there !== undefined && !pastOf(tip).includes(there))) {
        throw new Error('The made-up git pushes one branch by its name, by a fast-forward.')
      }
      remote.branches.set(branch, tip)
      remote.tracked.set(branch, tip)
      if (args.includes('-u')) config.local.set(`branch.${branch}.remote`, name)
      return ok()
    },
    // One branch by its two whole names: "fetch <remote> +refs/heads/<branch>:refs/remotes/<remote>/<branch>".
    fetch: (_at, args) => {
      need('fetch', args, ['--no-tags'], 2)
      const [name = '', refs = ''] = wordsOf(args)
      const [, branch = '', to = ''] = /^\+refs\/heads\/(.+):refs\/remotes\/(.+)$/.exec(refs) ?? []
      if (branch === '' || to !== `${name}/${branch}`) throw new Error('The made-up git fetches one branch by its two whole names.')
      const remote = remotes.get(name)
      if (remote === undefined) return unknownRemote(name)
      const tip = remote.branches.get(branch)
      if (tip === undefined) return fatal(`couldn't find remote ref refs/heads/${branch}`)
      remote.tracked.set(branch, tip)
      return ok()
    },
    checkIgnore: (at, args, folder) => {
      need('check-ignore', args, ['-q'], 1)
      const name = nameOf(at, folder, wordsOf(args)[0] ?? '')
      // A name is a folder's only where one is there, and what is tracked is not ignored.
      const isFolder = namesBelow(`${at.path}/${name}`).length > 0
      const isTracked = [...at.index.keys()].some((one) => isBelow(one, name))
      return ended(name !== '' && !isTracked && isIgnored(at, isFolder ? `${name}/` : name) ? 0 : 1)
    },
    status: (at, args) => {
      need('status', args, ['--porcelain', '-z', '--no-renames'], 0)
      const head = treeOf(headOf(at))
      const { own, inner } = diskOf(at)
      const { index } = at
      const changed = [...new Set([...head.keys(), ...index.keys()])].sort().flatMap((path) => {
        const [was, staged, now] = [head.get(path), index.get(path), own.get(path)]
        const first = was === staged ? ' ' : was === undefined ? 'A' : staged === undefined ? 'D' : 'M'
        const second = staged === undefined || staged === now ? ' ' : now === undefined ? 'D' : 'M'
        return first + second === '  ' ? [] : [`${first}${second} ${path}`]
      })
      const isTracked = (folder: string): boolean => [...index.keys()].some((path) => isBelow(path, folder))
      const untracked = [...own.keys(), ...[...inner].map((folder) => `${folder}/`)]
        .filter((path) => !index.has(path) && !isIgnored(at, path))
        .map((path) => {
          // The topmost folder that holds nothing tracked stands for all of it.
          const parts = path.split('/')
          const top = parts.slice(0, -1).findIndex((_part, count) => !isTracked(parts.slice(0, count + 1).join('/')))
          return top === -1 ? path : `${parts.slice(0, top + 1).join('/')}/`
        })
      return ok([...changed, ...[...new Set(untracked)].sort().map((path) => `?? ${path}`)].map((line) => `${line}\0`).join(''))
    },
    branch: (at, args) => {
      if (args.join(' ') === '--show-current') return ok(at.branch === null ? '' : `${at.branch}\n`)
      need('branch', args, ['-D'], 1)
      const [name = ''] = wordsOf(args)
      if (isUsed(name)) return ended(1, '', `error: cannot delete branch '${name}' used by worktree\n`)
      return branches.delete(name) ? ok() : ended(1, '', `error: branch '${name}' not found\n`)
    },
    /** Checks another branch out, a new one, or by "--detach" a commit alone. */
    switch: (at, args) => {
      const [isNew, isAlone] = ['-c', '--detach'].map((option) => args.includes(option))
      allow('switch', args, isNew === true ? ['-c'] : ['--detach'], 1)
      const [name = ''] = wordsOf(args)
      if (isNew === true) {
        const head = headOf(at)
        if (head === null || branches.has(name)) return fatal(`cannot make a branch named '${name}'`)
        branches.set(name, head)
        at.branch = name
        return ok()
      }
      const to = resolve(name, at)
      if (isAlone !== true && (!branches.has(name) || checkouts.some((one) => one !== at && one.branch === name))) {
        throw new Error('The made-up git switches to a branch that is here and stands in no other checkout.')
      }
      if (to === null) return fatal(`invalid reference: ${name}`)
      lay(at, treeOf(headOf(at)), treeOf(to))
      at.branch = isAlone === true ? null : name
      at.detached = isAlone === true ? to : null
      return ok()
    },
    /** Checks a commit out by force, so that each file is written anew, whatever stands in it. */
    checkout: (at, args) => {
      need('checkout', args, ['--force', '--detach'], 1)
      const [name = ''] = wordsOf(args)
      const to = resolve(name, at)
      if (to === null) return fatal(`invalid reference: ${name}`)
      for (const path of [...at.index.keys(), ...treeOf(to).keys()]) put(at, path, treeOf(to).get(path))
      at.branch = null
      at.detached = to
      return ok()
    },
    add: (at, args, folder) => {
      if (args.join(' ') === '-A') {
        stage(at, () => true)
        return ok()
      }
      allow('add', args, [], 1)
      const name = nameOf(at, folder, args[0] ?? '')
      if (!diskOf(at).own.has(name) || /[*?[\\]|^:/.test(name) || (!at.index.has(name) && isIgnored(at, name))) {
        throw new Error('The made-up git adds everything by "-A", or one file by its name that is not ignored.')
      }
      stage(at, (path) => path === name)
      return ok()
    },
    commit: (at, args) => {
      allow('commit', args, ['-m', '-am', '--allow-empty'], 0, ['-m', '-am'])
      const tracked = new Set(at.index.keys())
      if (args.includes('-am')) stage(at, (path) => tracked.has(path))
      else if (!args.includes('-m')) throw new Error('The made-up git commits with a message, by "-m" or "-am".')
      const head = headOf(at)
      if (!args.includes('--allow-empty') && same(treeOf(head), at.index)) return ended(1, 'nothing to commit\n')
      commitTree(at, head === null ? [] : [head], at.index)
      return ok()
    },
    merge: (at, args) => {
      need('merge', args, ['--no-ff'], 1)
      const [name = ''] = wordsOf(args)
      const [head, theirs] = [headOf(at), resolve(name, at)]
      if (theirs === null) return ended(1, '', `merge: ${name} - not something we can merge\n`)
      if (head === null || pastOf(head).includes(theirs)) return ok('Already up to date.\n')
      if (!same(treeOf(head), at.index)) throw new Error('The made-up git merges where nothing is staged.')
      lay(at, treeOf(head), mergeTrees(treeOf(baseOf(head, theirs)), treeOf(head), treeOf(theirs)))
      commitTree(at, [head, theirs], at.index)
      return ok()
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
      need('update-ref', args, ['-d'], 2)
      const [ref = '', name = ''] = wordsOf(args)
      const [, remote, branch = ''] = /^refs\/(?:heads|remotes\/([^/]+))\/(.+)$/.exec(ref) ?? []
      const place = remote === undefined ? branches : remotes.get(remote)?.tracked
      const tip = place?.get(branch)
      if (tip === undefined || resolve(name, at) !== tip) {
        throw new Error('The made-up git deletes a branch by "-d", its whole name and the commit it stands at.')
      }
      place?.delete(branch)
      return ok()
    },
    revList: (at, args) => {
      need('rev-list', args, ['--count'], 1)
      const [range = ''] = wordsOf(args)
      const [from = '', to, ...more] = range.split('..')
      if (to === undefined || more.length > 0) throw new Error('The made-up git counts the commits of "<a>..<b>".')
      const [first, last] = [resolve(from, at), resolve(to, at)]
      if (first === null || last === null) return fatal(`bad revision '${range}'`)
      return ok(`${String(pastOf(last).filter((commit) => !pastOf(first).includes(commit)).length)}\n`)
    },
    diff: (at, args) => {
      need('diff', args, ['--numstat', '-z', '--find-renames'], 2)
      const [from = '', to = ''] = wordsOf(args)
      const [first, last] = [resolve(from, at), to === '' ? null : resolve(to, at)]
      if (first === null || last === null) return fatal(`ambiguous argument '${first === null ? from : to}'`)
      const [was, now] = [treeOf(first), treeOf(last)]
      const paths = [...new Set([...was.keys(), ...now.keys()])].filter((path) => was.get(path) !== now.get(path)).sort()
      if (paths.some((path) => !was.has(path)) && paths.some((path) => !now.has(path))) {
        throw new Error('The made-up git follows no file to another name.')
      }
      return ok(paths.map((path) => `${countLines(was.get(path) ?? '', now.get(path) ?? '')}\t${path}\0`).join(''))
    },
    worktree: (at, [action = '', ...args], folder) => {
      const name = placed(folder, wordsOf(args, ['-b'])[0] ?? '')
      if (action === 'list') {
        need('worktree list', args, ['--porcelain'], 0)
        const block = (one: Checkout): string =>
          printed([
            `worktree ${one.path}`,
            `HEAD ${headOf(one) ?? '0'.repeat(40)}`,
            one.branch === null ? 'detached' : `branch refs/heads/${one.branch}`,
            ...(one.isLocked ? ['locked'] : []),
            '',
          ])
        return ok(checkouts.map(block).join(''))
      }
      if (action === 'add') {
        allow('worktree add', args, ['-b'], 2, ['-b'])
        const branch = valueOf(args, '-b')
        const commit = resolve(wordsOf(args, ['-b'])[1] ?? 'HEAD', at)
        if (branch !== undefined && branches.has(branch)) return fatal(`a branch named '${branch}' already exists`, 255)
        if (branch === undefined || commit === null || namesBelow(name).length > 0) {
          throw new Error('The made-up git adds a worktree at a commit, on a new branch by "-b", where nothing stands.')
        }
        branches.set(branch, commit)
        const made: Checkout = { path: name, branch, detached: null, index: new Map(), isLocked: false }
        checkouts.push(made)
        files.set(`${name}/.git`, `gitdir: ${checkouts[0]?.path ?? ''}/.git/worktrees/${name.split('/').at(-1) ?? ''}\n`)
        lay(made, new Map(), treeOf(commit))
        return ok()
      }
      const one = checkouts.slice(1).find(({ path }) => path === name)
      if (one === undefined) return fatal(`'${name}' is not a working tree`)
      if (action === 'lock') {
        allow('worktree lock', args, [], 1)
        if (one.isLocked) return fatal(`'${name}' is already locked`)
        one.isLocked = true
        return ok()
      }
      if (action !== 'remove') throw new Error(`The made-up git does not know "git worktree ${action}".`)
      need('worktree remove', args, ['--force'], 1)
      if (one.isLocked) return fatal('cannot remove a locked working tree')
      for (const path of namesBelow(name)) files.delete(path)
      checkouts.splice(checkouts.indexOf(one), 1)
      return ok()
    },
  }

  return {
    run: (folder, given, stdin = '') => {
      if (stdin !== '') throw new Error('The made-up git reads nothing from standard input.')
      typed = []
      let first = 0
      for (; given[first] === '-c'; first += 2) {
        const [, key = '', value = ''] = /^([^=]*)=(.*)$/.exec(given[first + 1] ?? '') ?? []
        typed.push([key, value])
      }
      const [command = '', ...args] = given.slice(first)
      if (command === 'init') {
        need('init', args.slice(0, 1), ['-b'], 0)
        const [, branch = '', ...more] = args
        if (branch === '' || more.length > 0 || checkouts.length > 0) {
          throw new Error('The made-up git makes one repository, its first branch named by "-b".')
        }
        checkouts.push({ path: folder, branch, detached: null, index: new Map(), isLocked: false })
        files.set(`${folder}/.git/HEAD`, `ref: refs/heads/${branch}\n`)
        return ok()
      }
      const lost = checkouts.find(({ path }, index) => !files.has(`${path}/.git${index === 0 ? '/HEAD' : ''}`))
      if (lost !== undefined) throw new Error(`The made-up git knows no checkout without its ".git", as ${lost.path} is.`)
      // The nearest.
      const at = checkouts.filter(({ path }) => isBelow(folder, path)).sort((one, other) => other.path.length - one.path.length)[0]
      if (at === undefined) return fatal('not a git repository (or any of the parent directories): .git')
      const known = commands[command.replace(/-([a-z])/g, (_sign, letter: string) => letter.toUpperCase())]
      if (known === undefined) throw new Error(`The made-up git does not know "git ${command}".`)
      return known(at, args, folder)
    },
    commitOf: (name) => resolve(name, checkouts[0]),
  }
}
