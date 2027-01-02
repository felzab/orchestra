// How the Git branches of a folder stand, for the commands that `begin`, `open` and `end` give Claude.
import type { EngineInterface } from 'claude-code'
import { isSeen } from '../core/check.ts'
import { refuseName } from '../core/names.ts'
import type { Work } from '../core/work.ts'
import { branchTexts } from '../text/branches.ts'
import { ask, commitAt, git, isWithin, listCheckouts, unasked, usualRemote } from './git.ts'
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

async function findRemote($: EngineInterface, folder: string): Promise<string | null> {
  return usualRemote(await ask($, folder, ['remote']))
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
  const here = await checkedOut($, folder)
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
  const others = (await listCheckouts($, folder)).filter(({ path }) => path !== folder)
  return {
    here,
    main,
    remote,
    isLinked: (await mainCheckoutOf($, folder)) !== folder,
    elsewhere: new Map(others.flatMap(({ path, branch }) => (branch === null ? [] : [[branch, path]]))),
  }
}

/** The branch of a work, by the last look at the folder, or else of its name. */
export const branchOf = ({ branch, name }: Pick<Work, 'branch' | 'name'>): string => branch ?? name

/** The branch that is checked out, or `null` where none is. */
export async function checkedOut($: EngineInterface, folder: string): Promise<string | null> {
  return line(await ask($, folder, ['branch', '--show-current']))
}

/** Whether the folder stands elsewhere than on the branch of a work, at a commit that does not hold all of that. */
async function isLeft($: EngineInterface, work: Work, here: string | null): Promise<boolean> {
  const own = `refs/heads/${branchOf(work)}`
  return here !== branchOf(work) && (await isThere($, work.folder, own)) && !(await isWithin($, work.folder, own, 'HEAD'))
}

/**
 * The branch to keep in the record of a work: the one checked out, where the work was begun on another one and has not left its
 * own. A project may name its branches its own way, and nothing else tells later on which one the work stands. A question or a
 * review has none, and beside it another work may have the folder on its own.
 */
export async function seeBranch($: EngineInterface, work: Work): Promise<string | null> {
  const { kind, folder, stoodOn, branch } = work
  if (kind !== 'build') return branch
  const here = await checkedOut($, folder)
  if (here === null || here === branchOf(work) || here === stoodOn || (await isLeft($, work, here))) return branch
  return here === (await readBranches($, folder, stoodOn))?.main.name ? branch : here
}

/** What brings the folder back to the branch of a work, where something of the work would be missing here, or `null`. */
export async function sayReturn($: EngineInterface, work: Work): Promise<string | null> {
  const here = await checkedOut($, work.folder)
  if (work.kind === 'question' || !(await isLeft($, work, here))) return null
  const branches = await readBranches($, work.folder, work.stoodOn)
  const isIn = branches === null || (await mergedInto($, work.folder, branchOf(work), work.stoodOn, branches)) !== null
  return isIn ? null : `${branchTexts.returns(branchOf(work), here)} ${branchTexts.andBringOver}`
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

/**
 * The branch that a work goes back into: the person's own that it began on, where that holds more than the main version. `built`
 * is the branch the work stands on, or `null` for none.
 */
async function baseOf(
  $: EngineInterface,
  { folder, stoodOn: own }: Pick<Work, 'folder' | 'stoodOn'>,
  branches: Branches,
  built: string | null,
): Promise<Branch> {
  if (own === null || own === built || (await countOwn($, folder, branches, own)) === 0) return branches.main
  const tip = built === null ? 'HEAD' : `refs/heads/${built}`
  // Theirs may have gone on since. What the work holds of it and the main version lacks tells that it began there.
  const parted = line(await ask($, folder, ['merge-base', `refs/heads/${own}`, tip]))
  return parted === null || (await isWithin($, folder, parted, branches.main.ref)) ? branches.main : { name: own, ref: own }
}

async function isPushed($: EngineInterface, folder: string, remote: string | null, branch: string): Promise<boolean> {
  return remote !== null && (await isThere($, folder, `refs/remotes/${remote}/${branch}`))
}

/** Whether a branch has this name, here or on the server as last fetched. */
export async function isBranch($: EngineInterface, folder: string, name: string): Promise<boolean> {
  return (await isThere($, folder, `refs/heads/${name}`)) || isPushed($, folder, await findRemote($, folder), name)
}

/**
 * The main version where that holds all of a branch, or `own`, the branch of the person's own on which the work began, where that
 * one does, or else `null`. Git does not see that GitHub merged one as a single commit, so `gh` is asked.
 * It names an earlier pull request of the branch too, and only one that holds the last commit here brought all of it in.
 */
async function mergedInto($: EngineInterface, folder: string, branch: string, own: string | null, { main, remote }: Branches): Promise<string | null> {
  const tip = await commitAt($, folder, `refs/heads/${branch}`)
  if (tip === null || (await isWithin($, folder, tip, main.ref))) return main.name
  if (own !== null && own !== branch && (await isWithin($, folder, tip, `refs/heads/${own}`))) return own
  // It is asked wherever there is a remote: the server drops a merged branch, and Git then forgets that it was pushed.
  if (remote === null) return null
  const argv = ['gh', 'pr', 'view', branch, '--json', 'state,baseRefName,headRefOid,commits']
  // It asks for no sign-in then: `gh help environment`.
  const init = { cwd: folder, env: { GH_PROMPT_DISABLED: '1' }, timeoutMs: 5000 }
  const answer = await $.process.run(argv, init).catch(() => null)
  if (answer?.exitCode !== 0) return null
  const { state, baseRefName, headRefOid, commits } = JSON.parse(answer.stdout) as {
    readonly state: string
    /** One that builds on another went into that one's branch, and the main version lacks it. */
    readonly baseRefName: string
    readonly headRefOid: string
    /** The first hundred. */
    readonly commits: readonly { readonly oid: string }[]
  }
  const isWhole = state === 'MERGED' && [headRefOid, ...commits.map(({ oid }) => oid)].includes(tip)
  return isWhole && (baseRefName === main.name || baseRefName === own) ? baseRefName : null
}

/** Where a work begins, or goes on. */
export interface Place {
  /** The commit at which its branch begins, or `null` where it goes on and where Git has no commit. */
  readonly from: string | null
  /** The branch it goes on with, where that has another name than the work, or `null`. */
  readonly branch: string | null
  /** What `open` says of the branch. */
  readonly said: string | null
}

/**
 * Where a work begins, or its branch goes on, and what brings in what is new before the check. `begins` is `again` for a later
 * wish or a stage, and `no` where the work goes on after a break or takes a wish in on the way.
 */
export async function placeWork(
  $: EngineInterface,
  work: Pick<Work, 'folder' | 'name' | 'stoodOn' | 'branch'>,
  begins: 'new' | 'again' | 'no',
): Promise<Place> {
  const { folder, name, stoodOn } = work
  const branches = await readBranches($, folder, stoodOn, begins !== 'no')
  if (branches === null) return { from: null, branch: null, said: null }
  const { here, main, isLinked } = branches
  const known = branchOf(work)
  const hasBranch = await isThere($, folder, `refs/heads/${known}`)
  let isAnew = false
  let base = await baseOf($, work, branches, here)
  /** The ref at which the work begins. */
  let start = 'HEAD'
  let said: string | null = null
  if (isLinked && here !== null) {
    if (begins !== 'no') said = branchTexts.staysOn(here)
  } else if (begins === 'no' && hasBranch) {
    if (here !== known) said = branchTexts.returns(known, here)
  } else if (begins !== 'no' || here === stoodOn) {
    if (hasBranch && (await mergedInto($, folder, known, stoodOn, branches)) === null) {
      start = `refs/heads/${known}`
      said = branchTexts.buildsOn(known, here === known, main.name)
    } else {
      isAnew = true
      const own = (await countOwn($, folder, branches, here)) > 0 ? here : null
      if (own === null && here !== null) start = main.ref
      said = branchTexts.begins(name, start === 'HEAD' ? null : start, hasBranch && known === name)
      if (own !== null) {
        base = { name: own, ref: own }
        said += ` ${branchTexts.goesBack(own)}`
      }
    }
  }
  const from = begins === 'no' ? null : await commitAt($, folder, start)
  const bringsIn = branchTexts.bringsIn(base.ref, base.ref === base.name ? null : branches.remote)
  return { from, branch: isAnew ? null : work.branch, said: said === null ? bringsIn : `${said}\n${bringsIn}` }
}

/** The line for whoever checks a work that began with commits which are not merged, as long as nobody has looked at all of it, or `null`. */
export async function sayOlder($: EngineInterface, work: Work): Promise<string | null> {
  const { folder, stoodOn, from } = work
  if (from === null || isSeen(work)) return null
  const branches = await readBranches($, folder, stoodOn)
  if (branches === null) return null
  const before = line(await ask($, folder, ['merge-base', from, branches.main.ref]))
  return before === null || before === from ? null : branchTexts.beginsBehind(branches.main.name, before)
}

/** What `begin` says before a new work: of the last work's branch, unless that is gone, or of the person's own that is checked out. */
export async function sayStanding($: EngineInterface, folder: string, last: Work | null): Promise<string | null> {
  const branches = await readBranches($, folder, last?.stoodOn ?? null)
  if (branches === null || branches.isLinked) return null
  const { here, main, elsewhere } = branches
  const old = last === null ? null : branchOf(last)
  const into = last === null ? null : await mergedInto($, folder, branchOf(last), last.stoodOn, branches)
  if (last !== null && old !== null && into === null) {
    const { name } = await baseOf($, last, branches, old)
    return branchTexts.notMerged(old, name, elsewhere.has(name))
  }
  const isIn = last?.kind === 'build' && old !== main.name && into === main.name
  const count = await countOwn($, folder, branches, here)
  const said = []
  // Only a branch of the work's own name was surely made for it.
  if (isIn && old === last.name) said.push(await sayMerged($, folder, old, branches))
  if (count > 0 && here !== null) {
    said.push(isIn && here === old ? branchTexts.leaves(here, main.name, branches.remote) : branchTexts.ownBranch(here, count, main.name))
  }
  return said.filter((one) => one !== null).join('\n') || null
}

/** What takes a merged branch away, since a pull request is mostly merged once its conversation is closed, or `null`. */
async function sayMerged($: EngineInterface, folder: string, branch: string, branches: Branches): Promise<string | null> {
  const { here, main, remote, elsewhere } = branches
  const tip = await commitAt($, folder, `refs/heads/${branch}`)
  if (tip === null || elsewhere.has(branch) || (here === branch && elsewhere.has(main.name))) return null
  const gone = branchTexts.isIn(branch, here === branch ? main.name : null, remote)
  if (remote === null || !(await isPushed($, folder, remote, branch))) return gone
  // Merged here alone, it is all that the server has of the work.
  const isHereAlone = (await isWithin($, folder, tip, main.ref)) && !(await isWithin($, folder, tip, `refs/remotes/${remote}/${main.name}`))
  return isHereAlone ? gone : `${gone} ${branchTexts.goesThere(branch, tip, remote)}`
}

/**
 * What `end` says of the branch: how it is brought in and goes. Where the person's own words end the work, they may give it up or
 * call it good enough, so it says how the folder is put back too.
 */
export async function sayEnding($: EngineInterface, work: Work, isByTheirWords: boolean): Promise<string | null> {
  const { folder, stoodOn } = work
  const branches = await readBranches($, folder, stoodOn)
  if (branches === null) return null
  // By their words it ends also where the folder has left its branch.
  const built = (await isLeft($, work, branches.here)) ? branchOf(work) : branches.here
  const base = await baseOf($, work, branches, built)
  const brings = await sayBringing($, folder, built, base, branches)
  if (!isByTheirWords) return brings
  const isIn = work.from === null || (await isWithin($, folder, work.from, base.ref))
  const givesUp = branchTexts.givesUp(built, stoodOn === built ? null : (stoodOn ?? base.name), isIn ? null : work.from)
  return brings === null ? givesUp : `${givesUp}\n${branchTexts.goodEnough(brings)}`
}

async function sayBringing(
  $: EngineInterface,
  folder: string,
  built: string | null,
  base: Branch,
  { remote, isLinked, elsewhere }: Branches,
): Promise<string | null> {
  if (built === null || built === base.name || (await isWithin($, folder, `refs/heads/${built}`, base.ref))) return null
  const path = elsewhere.get(base.name)
  const brings =
    path === undefined
      ? branchTexts.merges(built, base.name, remote, await isPushed($, folder, remote, built), isLinked)
      : branchTexts.mergesElsewhere(built, base.name, path)
  return remote === null ? brings : `${brings}\n${branchTexts.byPull(built, base.name, remote, isLinked)}`
}
