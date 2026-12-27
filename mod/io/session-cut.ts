// The branch of a session.
import type { EngineInterface } from 'claude-code'
import { planFile, workFile, workFolder } from '../core/paths.ts'
import { asPlan, asWork, type Session } from '../core/records.ts'
import type { Phase, Scope } from '../core/types.ts'
import { sessionCutTexts } from '../text/session-cut.ts'
import { workTexts } from '../text/work.ts'
import { readSettings } from './config.ts'
import { git, isIn } from './git.ts'
import { historyOf } from './history.ts'
import { isHomeBranch } from './home-branch.ts'
import { askPull, isOf } from './merged-branch.ts'
import { remoteName } from './remote.ts'
import { changeJson, readJson } from './store.ts'
import { commitOf } from './tree-record.ts'
import { endUnwritten, nameFile } from './work.ts'

/**
 * The most `$.process.run` takes, in milliseconds. Its default of 30 seconds would end the switch of a large checkout, and
 * a git that is ended there leaves its `index.lock`.
 */
const switchLimit = 600_000

const goes: Phase = { kind: 'goes', said: [] }
const stops = (...said: readonly (string | undefined)[]): Phase => ({
  kind: 'stops',
  text: said.filter((text) => text !== undefined).join('\n\n'),
})

/**
 * Sees to it that the session of this name stands on its branch: it makes that branch and checks it out, or checks out the
 * one an earlier call made. It writes `branch`, `base` and `isBranchOurs` into the session's record itself, before the
 * switch, so that after a kill the same call goes on from there, and empties them again where git makes no branch.
 * `isBranchOurs` is false for the branch a linked worktree stands on already and for the one branch of a folder orchestra
 * set up, neither of which is ever deleted. `base` is what `open` was given, `null` for the project's own. Where the branch
 * stays that is checked out, it has to hold that base already, and the call that records it says so.
 */
export async function cutBranch(
  $: EngineInterface,
  scope: Scope,
  session: string,
  base: string | null,
): Promise<Phase> {
  const { roots, workspace } = scope.place
  const name = session.slice(0, session.lastIndexOf('-'))
  const file = workFile(workFolder(roots, name))
  const work = await readJson($, file, asWork)
  if (work.kind !== 'found') return stops(work.kind === 'missing' ? workTexts.noWork(name) : nameFile(work.file))
  const recorded = work.value.sessions.find((one) => one.name === session)
  const note = async (fields: Partial<Session>): Promise<string | undefined> => {
    const written = await changeJson($, scope, file, asWork, (old) =>
      old === null
        ? null
        : { sessions: old.sessions.map((one) => (one.name === session ? { ...one, ...fields } : one)) },
    )
    return endUnwritten(written)?.text
  }

  const history = await historyOf($, workspace)
  const { branch: standing, mainCheckout } = history.git === 'yes' ? history : { branch: null, mainCheckout: null }
  const named = recorded?.branch ?? null
  if (standing !== null && standing === named) return goes
  const made = named !== null && (await commitOf($, workspace, `refs/heads/${named}`)) !== null ? named : null
  if (made === null && standing !== null && (mainCheckout !== null || (await isHomeBranch($, scope)))) {
    const wanted = base === null ? null : await findBase($, scope, base, standing)
    // The one branch of a folder orchestra set up is its own base, and a call that names it leaves it as it stands.
    const isItself = mainCheckout === null && wanted?.name === standing
    if (wanted !== null && !isItself && !(await isIn($, workspace, wanted.ref, 'HEAD', 'no'))) {
      return stops(sessionCutTexts.notIn(wanted.ref.replace(/^refs\/(?:heads|remotes)\//, ''), standing))
    }
    const unwritten = await note({ branch: standing, base: null, isBranchOurs: false })
    if (unwritten !== undefined) return stops(unwritten)
    // In a linked worktree it lands on a branch beside the main version.
    const isMain = mainCheckout === null && (await readJson($, planFile(workFolder(roots, name)), asPlan)).kind !== 'missing'
    return { kind: 'goes', said: [sessionCutTexts.stays(standing, isMain)] }
  }

  // After a kill the record alone may still hold the base that call was given.
  const from = made === null ? await findBase($, scope, base ?? recorded?.base ?? null, baseBelow(work.value.sessions, standing)) : null
  // Without a base the new branch begins at the commit that is checked out, and holds it.
  const isLeft = standing === null && (made !== null || from !== null)
  if (isLeft && history.git === 'yes' && !(await isReachable($, workspace, history.commit))) {
    return stops(sessionCutTexts.onNoBranch)
  }
  if (made !== null) {
    const switched = await switchTo($, workspace, [made])
    // The record stands: emptied, it would have the next call make a branch that is there.
    return switched.kind === 'refused' ? stops(sessionCutTexts.notSwitched(made, switched.words)) : endOf(switched)
  }

  const unwritten = await note({ branch: session, base: from?.name ?? null, isBranchOurs: true })
  if (unwritten !== undefined) return stops(unwritten)
  const switched = await switchTo($, workspace, ['--no-track', '-c', session, ...(from === null ? [] : [from.ref])])
  if (switched.kind !== 'refused') {
    const isLeftBehind =
      standing !== null && from !== null && standing !== from.name && !(await isHeldBy($, workspace, standing, from.ref))
    const told = isLeftBehind
      ? sessionCutTexts.leftBehind(standing, session, from.name)
      : sessionCutTexts.isCut(standing, session)
    return endOf(switched, told)
  }
  const unemptied = await note({ branch: null, base: null, isBranchOurs: undefined })
  return stops(sessionCutTexts.notCut(session, switched.words), unemptied)
}

/**
 * Whether this base holds all the work of the branch, by its commits or by the one GitHub made of them as it merged their
 * pull request. Where neither git nor GitHub says so, it does not.
 */
async function isHeldBy($: EngineInterface, folder: string, branch: string, base: string): Promise<boolean> {
  const tip = await commitOf($, folder, `refs/heads/${branch}`)
  if (tip === null) return false
  if (await isIn($, folder, tip, base, 'no')) return true
  const pull = (await remoteName($, folder)) === null ? null : await askPull($, folder, branch)
  if (pull?.state !== 'MERGED' || pull.merge === null || !isOf(pull, tip)) return false
  return isIn($, folder, pull.merge, base, 'no')
}

/**
 * The branch checked out, or the base it was cut from where it is a session's own, which ends no project's search for its
 * default branch: the work on it may not be merged.
 */
export const baseBelow = (sessions: readonly Session[], standing: string | null): string | null =>
  sessions.find(({ branch, isBranchOurs }) => isBranchOurs === true && branch === standing)?.base ?? standing

/** What became of a switch, with git's words where it did not do all of it. */
type Switched =
  | { readonly kind: 'done' }
  /** The branch is checked out, and files that another program holds still have the version of the one before. */
  | { readonly kind: 'partly'; readonly words: string }
  /** The branch is not checked out. */
  | { readonly kind: 'refused'; readonly words: string }

const endOf = (switched: Exclude<Switched, { kind: 'refused' }>, ...said: readonly string[]): Phase =>
  switched.kind === 'done' ? { kind: 'goes', said } : stops(...said, sessionCutTexts.filesHeld(switched.words))

/** Checks a branch out by these arguments of `git switch`. */
export async function switchTo($: EngineInterface, folder: string, args: readonly string[]): Promise<Switched> {
  // Without the option git writes over a file of the person's that it ignores, and says nothing (git-checkout,
  // "--no-overwrite-ignore").
  const answer = await git($, folder, ['switch', '--no-overwrite-ignore', ...args], { timeoutMs: switchLimit })
  if (answer === 'missing') throw new Error('git is missing')
  const { exitCode, stderr } = answer
  if (exitCode !== 0) return { kind: 'refused', words: stderr.trim() }
  // Git ends with 0 too where it could not write a file, and names each in such a line.
  const errors = stderr.split('\n').filter((line) => line.startsWith('error: '))
  return errors.length === 0 ? { kind: 'done' } : { kind: 'partly', words: errors.join('\n') }
}

/** Whether a branch or a tag leads to this commit. To another one nothing leads back once the checkout leaves it. */
export async function isReachable($: EngineInterface, folder: string, commit: string | null): Promise<boolean> {
  if (commit === null) return true
  // Without these a stash made on that commit counts too, and nothing leads back once it is dropped.
  const places = ['refs/heads', 'refs/remotes', 'refs/tags']
  const answer = await git($, folder, ['for-each-ref', '--format=%(refname)', '--contains', commit, ...places])
  return answer !== 'missing' && answer.stdout !== ''
}

/** A branch to begin at: its name without the remote's, and the ref that counts, whose form no option of git's has. */
interface Base {
  readonly name: string
  readonly ref: string
}

/**
 * The branch that was given or set, whether or not it is there, and otherwise the repository's default one, or `standing`
 * where it has none. By this one rule a base is fetched, brought up and cut from.
 */
export async function findBase(
  $: EngineInterface,
  scope: Scope,
  given: string | null,
  standing: string | null,
): Promise<Base | null> {
  const { workspace } = scope.place
  const named = given ?? (await readSetBase($, scope))
  const remote = (await remoteName($, workspace)) ?? 'origin'
  if (named !== null) {
    const name = withoutRemote(named, remote)
    const found = await findRef($, workspace, name, remote)
    if (found !== null) return found
    // A branch of another remote, as `upstream/main` in a fork.
    const other = `refs/remotes/${named}`
    if ((await commitOf($, workspace, other)) !== null) return { name: named.replace(/^[^/]+\//, ''), ref: other }
    return { name, ref: `refs/heads/${name}` }
  }
  // It goes on naming a branch the remote has renamed since, so each name counts only where a commit stands behind it.
  const head = await git($, workspace, ['symbolic-ref', '--quiet', `refs/remotes/${remote}/HEAD`])
  const ofRemote = head === 'missing' ? '' : withoutRemote(head.stdout.trim(), remote)
  for (const name of [ofRemote, 'main', 'master', standing]) {
    const found = name === null || name === '' ? null : await findRef($, workspace, name, remote)
    if (found !== null) return found
  }
  return null
}

/** The project's entry `base` where somebody set it. Its default is Claude Code's own guess, which is another rule. */
async function readSetBase($: EngineInterface, scope: Scope): Promise<string | null> {
  const { value, source } = (await readSettings($, scope)).inForce.base
  return source !== 'default' && typeof value === 'string' ? value : null
}

function withoutRemote(name: string, remote: string): string {
  const short = name.replace(/^refs\/remotes\//, '')
  return short.startsWith(`${remote}/`) ? short.slice(remote.length + 1) : name
}

/**
 * Of the local branch of this name and the remote's as last fetched the one that holds the other, and the local one where
 * neither does, so that commits nobody pushed are in the session. `null` where there is neither.
 */
async function findRef($: EngineInterface, folder: string, name: string, remote: string): Promise<Base | null> {
  const [local, tracked] = [`refs/heads/${name}`, `refs/remotes/${remote}/${name}`]
  const [here, there] = await Promise.all([commitOf($, folder, local), commitOf($, folder, tracked)])
  if (here === null) return there === null ? null : { name, ref: tracked }
  const isBehind = there !== null && (await isIn($, folder, local, tracked, 'no'))
  return { name, ref: isBehind ? tracked : local }
}
