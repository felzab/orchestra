// How the Git branches of a folder stand, for the commands that `begin`, `open` and `end` give Claude.
import type { EngineInterface } from 'claude-code'
import { numberedName, refuseName } from '../core/names.ts'
import type { Work } from '../core/work.ts'
import { branchTexts } from '../text/branches.ts'
import { ask, commitAt } from './git.ts'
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

/** The branches of a folder, or `null` where Git has no commit there or no main version is to be told. */
async function readBranches($: EngineInterface, folder: string): Promise<Branches | null> {
  if (!(await isThere($, folder, 'HEAD'))) return null
  const here = line(await ask($, folder, ['branch', '--show-current']))
  const remotes = ((await ask($, folder, ['remote'])) ?? '').split('\n').filter((one) => one !== '')
  const remote = remotes.includes('origin') ? 'origin' : remotes.length === 1 ? (remotes[0] ?? null) : null
  const ofRemote =
    remote === null ? null : line(await ask($, folder, ['symbolic-ref', '--quiet', '--short', `refs/remotes/${remote}/HEAD`]))
  let main: Branch | null = null
  for (const name of [ofRemote?.slice(`${remote ?? ''}/`.length), 'main', 'master', here]) {
    if (main === null && typeof name === 'string') main = await findBranch($, folder, name, remote)
  }
  if (main === null) return null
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

/** Whether a branch bears the name of a work of this folder, as `open` has it named. */
async function isOfWork($: EngineInterface, folder: string, branch: string): Promise<boolean> {
  if (refuseName(branch) !== null) return false
  const read = await readWork($, branch)
  return read.kind === 'found' && read.value.folder === folder
}

/** How many commits a branch of the person's own holds that the main version lacks, and 0 for a work's or the main version itself. */
async function countOwn($: EngineInterface, folder: string, { main }: Branches, branch: string | null): Promise<number> {
  if (branch === null || branch === main.name || (await isOfWork($, folder, branch))) return 0
  return (await countBeyond($, folder, `refs/heads/${branch}`, main.ref)) ?? 0
}

/** The branch that a work goes back into: the person's own that it began on, where that holds more than the main version. */
async function baseOf($: EngineInterface, { folder, stoodOn: own }: Work, branches: Branches): Promise<Branch> {
  const isOwn = own !== branches.here && (await countOwn($, folder, branches, own)) > 0
  return own !== null && isOwn && (await isWithin($, folder, `refs/heads/${own}`, 'HEAD')) ? { name: own, ref: own } : branches.main
}

async function isPushed($: EngineInterface, folder: string, remote: string | null, branch: string): Promise<boolean> {
  return remote !== null && (await isThere($, folder, `refs/remotes/${remote}/${branch}`))
}

/**
 * What `open` says of the branch: where the work begins or goes on, and what brings in what is new before the check. `begins`
 * is `again` for a later wish or a stage, whose work may have a branch, and `no` where the work goes on after a break.
 */
export async function sayBranch($: EngineInterface, work: Work, begins: 'new' | 'again' | 'no'): Promise<string | null> {
  const { folder, name, stoodOn } = work
  const branches = await readBranches($, folder)
  if (branches === null) return null
  const { here, main, remote, isLinked } = branches
  const hasBranch = await isThere($, folder, `refs/heads/${name}`)
  let base = await baseOf($, work, branches)
  let said: string | null = null
  if (isLinked && here !== null) {
    if (begins !== 'no') said = branchTexts.staysOn(here)
  } else if (begins === 'no' && hasBranch) {
    if (here !== name) said = branchTexts.returns(name, here)
  } else if (begins !== 'no' || here === stoodOn) {
    const isLeft = begins !== 'new' && hasBranch
    if (isLeft && !(await isWithin($, folder, `refs/heads/${name}`, main.ref))) {
      said = branchTexts.buildsOn(name, here === name, main.name, main.ref, await isPushed($, folder, remote, name))
    } else {
      const own = (await countOwn($, folder, branches, here)) > 0 ? here : null
      const branch = isLeft ? name : await freeBranch($, folder, name)
      said = branchTexts.begins(branch, own !== null || here === null ? null : main.ref, remote, isLeft)
      if (own !== null) {
        base = { name: own, ref: own }
        said += ` ${branchTexts.goesBack(own, main.name)}`
      }
    }
  }
  const bringsIn = branchTexts.bringsIn(base.ref, base.ref === base.name ? null : remote)
  return said === null ? bringsIn : `${said}\n${bringsIn}`
}

async function freeBranch($: EngineInterface, folder: string, name: string): Promise<string> {
  for (let number = 1; ; number += 1) {
    const branch = numberedName(name, number)
    if (!(await isThere($, folder, `refs/heads/${branch}`))) return branch
  }
}

/** What `begin` says before a new work: of the last work's branch that is not merged, or of the person's own that is checked out. */
export async function sayStanding($: EngineInterface, folder: string, last: string | null): Promise<string | null> {
  const branches = await readBranches($, folder)
  if (branches === null || branches.isLinked) return null
  const { here, main, remote, elsewhere } = branches
  if (last !== null && ((await countBeyond($, folder, `refs/heads/${last}`, main.ref)) ?? 0) > 0) {
    return branchTexts.notMerged(last, main.name, await isPushed($, folder, remote, last), elsewhere.has(main.name))
  }
  const count = await countOwn($, folder, branches, here)
  return count === 0 || here === null ? null : branchTexts.ownBranch(here, count, main.name)
}

/** What `end` says of the branch: how it is brought in and goes, or how the folder is put back. */
export async function sayEnding($: EngineInterface, work: Work, isGivenUp: boolean): Promise<string | null> {
  const { folder, stoodOn } = work
  const branches = await readBranches($, folder)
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
