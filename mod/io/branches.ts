// How the Git branches of a folder stand, for the commands that `begin`, `open` and `end` give Claude.
import type { EngineInterface } from 'claude-code'
import { refuseName } from '../core/names.ts'
import type { Work } from '../core/work.ts'
import { branchTexts } from '../text/branches.ts'
import { ask, commitAt, git, unasked } from './git.ts'
import { mainCheckoutOf } from './scope.ts'
import { readWork } from './store.ts'

interface Branch {
  readonly name: string
  /** The ref to begin at: of the branch here and the server's, as last fetched, the one that holds the other. */
  readonly ref: string
}

interface Branches {
  /** The branch checked out, or `null` where none is. */
  readonly here: string | null
  /** The project's main version. */
  readonly main: Branch
  /** `origin`, or the only other remote, or `null`. */
  readonly remote: string | null
  /** Whether the folder is a linked worktree, which has a branch of its own. */
  readonly isLinked: boolean
  /** The other folder in which each branch is checked out. */
  readonly elsewhere: ReadonlyMap<string, string>
}

const line = (printed: string | null): string | null => printed?.trim() || null

/** How many commits `ref` holds that `within` lacks, or `null` where git knows one of them not. */
async function countBeyond($: EngineInterface, folder: string, ref: string, within: string): Promise<number | null> {
  const count = line(await ask($, folder, ['rev-list', '--count', `${within}..${ref}`]))
  return count === null ? null : Number(count)
}

async function isWithin($: EngineInterface, folder: string, ref: string, within: string): Promise<boolean> {
  return (await countBeyond($, folder, ref, within)) === 0
}

async function isThere($: EngineInterface, folder: string, ref: string): Promise<boolean> {
  return (await commitAt($, folder, ref)) !== null
}

async function findBranch($: EngineInterface, folder: string, name: string, remote: string | null): Promise<Branch | null> {
  const there = remote === null ? null : `${remote}/${name}`
  const isTracked = there !== null && (await isThere($, folder, `refs/remotes/${there}`))
  if (!(await isThere($, folder, `refs/heads/${name}`))) return isTracked ? { name, ref: there } : null
  const isBehind = isTracked && (await isWithin($, folder, `refs/heads/${name}`, `refs/remotes/${there}`))
  return { name, ref: isBehind ? there : name }
}

/** `origin`, or the only other remote, or `null`. */
async function findRemote($: EngineInterface, folder: string): Promise<string | null> {
  const remotes = ((await ask($, folder, ['remote'])) ?? '').split('\n').filter((one) => one !== '')
  return remotes.includes('origin') ? 'origin' : remotes.length === 1 ? (remotes[0] ?? null) : null
}

/**
 * Brings the newest state of one branch from the server. Nobody is asked to sign in, and where the server does not answer, what
 * was fetched last counts. By default git takes along each submodule that changed (git-config, "fetch.recurseSubmodules").
 */
async function fetchBranch($: EngineInterface, folder: string, remote: string, name: string): Promise<void> {
  const refs = `+refs/heads/${name}:refs/remotes/${remote}/${name}`
  const args = ['-c', 'fetch.recurseSubmodules=false', 'fetch', '--no-tags', remote, refs]
  await git($, folder, args, { env: unasked, timeoutMs: 60_000 }).catch(() => null)
}

/**
 * The branches of a folder, or `null` where Git has no commit there or no main version is to be told. `stoodOn` is where the
 * work began, which is the main version where neither the server nor a usual name tells it. `isFetched` brings its newest state.
 */
async function readBranches(
  $: EngineInterface,
  folder: string,
  stoodOn: string | null,
  isFetched = false,
): Promise<Branches | null> {
  const here = line(await ask($, folder, ['branch', '--show-current']))
  const remote = await findRemote($, folder)
  const ofRemote =
    remote === null ? null : line(await ask($, folder, ['symbolic-ref', '--quiet', '--short', `refs/remotes/${remote}/HEAD`]))
  // One that began on the branch of an earlier work goes back to where that one began.
  const began = stoodOn === null ? null : ((await workOf($, folder, stoodOn))?.stoodOn ?? stoodOn)
  let main: Branch | null = null
  for (const name of [ofRemote?.slice(`${remote ?? ''}/`.length), 'main', 'master', began, here]) {
    if (main === null && typeof name === 'string') main = await findBranch($, folder, name, remote)
  }
  if (main === null) return null
  if (isFetched && remote !== null) {
    await fetchBranch($, folder, remote, main.name)
    main = (await findBranch($, folder, main.name, remote)) ?? main
  }
  const blocks = ((await ask($, folder, ['worktree', 'list', '--porcelain'])) ?? '').split('\n\n')
  const checkouts = blocks.flatMap((block) => {
    const [, path = '', branch = ''] = /^worktree (.+)\n(?:.*\n)*?branch refs\/heads\/(.+)/.exec(block) ?? []
    return path === '' ? [] : [{ path, branch }]
  })
  return {
    here,
    main,
    remote,
    isLinked: (await mainCheckoutOf($, folder)) !== folder,
    elsewhere: new Map(checkouts.filter(({ path }) => path !== folder).map(({ path, branch }) => [branch, path])),
  }
}

/** The work of this folder whose name a branch bears, as `open` has it named, or `null`. */
async function workOf($: EngineInterface, folder: string, branch: string): Promise<Work | null> {
  if (refuseName(branch) !== null) return null
  const read = await readWork($, branch)
  return read.kind === 'found' && read.value.folder === folder ? read.value : null
}

/** How many commits a branch of the person's own holds that the main version lacks, and 0 for a work's or the main version itself. */
async function countOwn($: EngineInterface, folder: string, { main }: Branches, branch: string | null): Promise<number> {
  if (branch === null || branch === main.name || (await workOf($, folder, branch)) !== null) return 0
  return (await countBeyond($, folder, `refs/heads/${branch}`, main.ref)) ?? 0
}

/** The branch that a work goes back into: the person's own that it began on, where that holds more than the main version. */
async function baseOf($: EngineInterface, { folder, stoodOn: own }: Pick<Work, 'folder' | 'stoodOn'>, branches: Branches): Promise<Branch> {
  const isOwn = own !== branches.here && (await countOwn($, folder, branches, own)) > 0
  return own !== null && isOwn && (await isWithin($, folder, `refs/heads/${own}`, 'HEAD')) ? { name: own, ref: own } : branches.main
}

async function isPushed($: EngineInterface, folder: string, remote: string | null, branch: string): Promise<boolean> {
  return remote !== null && (await isThere($, folder, `refs/remotes/${remote}/${branch}`))
}

/** Whether a branch has this name, here or on the server as last fetched. */
export async function isBranch($: EngineInterface, folder: string, name: string): Promise<boolean> {
  return (await isThere($, folder, `refs/heads/${name}`)) || isPushed($, folder, await findRemote($, folder), name)
}

/**
 * Whether the main version holds all of a branch. Git does not see that GitHub merged one as a single commit, so `gh` is asked.
 * It names an earlier pull request of the branch too, and only one that holds the last commit here brought all of it in.
 */
async function isMerged($: EngineInterface, folder: string, branch: string, { main, remote }: Branches): Promise<boolean> {
  const tip = await commitAt($, folder, `refs/heads/${branch}`)
  if (tip === null || (await isWithin($, folder, tip, main.ref))) return true
  if (!(await isPushed($, folder, remote, branch))) return false
  const argv = ['gh', 'pr', 'view', branch, '--json', 'state,headRefOid,commits']
  // It asks for no sign-in then: `gh help environment`.
  const init = { cwd: folder, env: { GH_PROMPT_DISABLED: '1' }, timeoutMs: 5000 }
  const answer = await $.process.run(argv, init).catch(() => null)
  if (answer?.exitCode !== 0) return false
  const { state, headRefOid, commits } = JSON.parse(answer.stdout) as {
    readonly state: string
    readonly headRefOid: string
    /** The first hundred. */
    readonly commits: readonly { readonly oid: string }[]
  }
  return state === 'MERGED' && [headRefOid, ...commits.map(({ oid }) => oid)].includes(tip)
}

/** Where a work begins, or goes on. */
export interface Place {
  /** The commit at which its branch begins, or `null` where it goes on and where Git has no commit. */
  readonly from: string | null
  /** What `open` says of the branch. */
  readonly said: string | null
}

/**
 * Where a work begins, or its branch goes on, and what brings in what is new before the check. `begins` is `again` for a later
 * wish or a stage, and `no` where the work goes on after a break or takes a wish in on the way.
 */
export async function placeWork(
  $: EngineInterface,
  work: Pick<Work, 'folder' | 'name' | 'stoodOn'>,
  begins: 'new' | 'again' | 'no',
): Promise<Place> {
  const { folder, name, stoodOn } = work
  const branches = await readBranches($, folder, stoodOn, begins !== 'no')
  if (branches === null) return { from: null, said: null }
  const { here, main, isLinked } = branches
  const hasBranch = await isThere($, folder, `refs/heads/${name}`)
  let base = await baseOf($, work, branches)
  /** The ref at which the work begins. */
  let start = 'HEAD'
  let said: string | null = null
  if (isLinked && here !== null) {
    if (begins !== 'no') said = branchTexts.staysOn(here)
  } else if (begins === 'no' && hasBranch) {
    if (here !== name) said = branchTexts.returns(name, here)
  } else if (begins !== 'no' || here === stoodOn) {
    if (hasBranch && !(await isMerged($, folder, name, branches))) {
      start = `refs/heads/${name}`
      said = branchTexts.buildsOn(name, here === name, main.name)
    } else {
      const own = (await countOwn($, folder, branches, here)) > 0 ? here : null
      if (own === null && here !== null) start = main.ref
      said = branchTexts.begins(name, start === 'HEAD' ? null : start, hasBranch)
      if (own !== null) {
        base = { name: own, ref: own }
        said += ` ${branchTexts.goesBack(own)}`
      }
    }
  }
  const from = begins === 'no' ? null : await commitAt($, folder, start)
  if (begins === 'new') {
    const before = line(await ask($, folder, ['merge-base', start, main.ref]))
    if (before !== null && before !== from) said = `${said ?? ''} ${branchTexts.beginsBehind(main.name, before)}`
  }
  const bringsIn = branchTexts.bringsIn(base.ref, base.ref === base.name ? null : branches.remote)
  return { from, said: said === null ? bringsIn : `${said}\n${bringsIn}` }
}

/** What `begin` says before a new work: of the last work's branch that is not merged, or of the person's own that is checked out. */
export async function sayStanding($: EngineInterface, folder: string, last: Work | null): Promise<string | null> {
  const branches = await readBranches($, folder, last?.stoodOn ?? null)
  if (branches === null || branches.isLinked) return null
  const { here, main, elsewhere } = branches
  if (last !== null && !(await isMerged($, folder, last.name, branches))) {
    return branchTexts.notMerged(last.name, main.name, elsewhere.has(main.name))
  }
  const count = await countOwn($, folder, branches, here)
  return count === 0 || here === null ? null : branchTexts.ownBranch(here, count, main.name)
}

/** What `end` says of the branch: how it is brought in and goes, or how the folder is put back. */
export async function sayEnding($: EngineInterface, work: Work, isGivenUp: boolean): Promise<string | null> {
  const { folder, stoodOn } = work
  const branches = await readBranches($, folder, stoodOn)
  if (branches === null) return null
  const { here, remote, isLinked, elsewhere } = branches
  const base = await baseOf($, work, branches)
  if (isGivenUp) return branchTexts.givesUp(here, stoodOn === here ? null : (stoodOn ?? base.name))
  if (here === null || here === base.name || (await isWithin($, folder, 'HEAD', base.ref))) return null
  const path = elsewhere.get(base.name)
  const brings =
    path === undefined
      ? branchTexts.merges(here, base.name, remote, await isPushed($, folder, remote, here), isLinked)
      : branchTexts.mergesElsewhere(here, base.name, path)
  return remote === null ? brings : `${brings}\n${branchTexts.byPull(here, base.name, remote, isLinked)}`
}
