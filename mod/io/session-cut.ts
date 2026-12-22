// The branch of a session.
import type { EngineInterface } from 'claude-code'
import { workFile, workFolder } from '../core/paths.ts'
import { asWork, type Session } from '../core/records.ts'
import type { Phase, Scope } from '../core/types.ts'
import { sessionCutTexts } from '../text/session-cut.ts'
import { workTexts } from '../text/work.ts'
import { readSettings } from './config.ts'
import { git } from './git.ts'
import { historyOf } from './history.ts'
import { isHomeBranch } from './home-branch.ts'
import { changeJson, readJson } from './store.ts'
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
 * set up, neither of which is ever deleted. `base` is what `open` was given, `null` for the project's own.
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
  if (standing !== null) {
    if (standing === recorded?.branch) return goes
    if (mainCheckout !== null || (await isHomeBranch($, scope))) {
      const unwritten = await note({ branch: standing, base: null, isBranchOurs: false })
      return unwritten === undefined ? goes : stops(unwritten)
    }
  }

  const made = recorded?.branch ?? null
  if (made !== null && (await isCommit($, workspace, `refs/heads/${made}`))) {
    const refusal = await switchTo($, workspace, [made])
    // The record stands: emptied, it would have the next call make a branch that is there.
    return refusal === null ? goes : stops(sessionCutTexts.notSwitched(made, refusal))
  }

  // After a kill the record alone may still hold the base that call was given.
  const from = await findBase($, scope, base ?? recorded?.base ?? null, standing)
  const unwritten = await note({ branch: session, base: from?.name ?? null, isBranchOurs: true })
  if (unwritten !== undefined) return stops(unwritten)
  // Without a base git begins at the commit that is checked out.
  const refusal = await switchTo($, workspace, ['--no-track', '-c', session, ...(from === null ? [] : [from.ref])])
  if (refusal === null) return goes
  const unemptied = await note({ branch: null, base: null, isBranchOurs: undefined })
  return stops(sessionCutTexts.notCut(session, refusal), unemptied)
}

/** Checks a branch out by these arguments, and gives git's words where it refused, which leaves the checkout as it was. */
async function switchTo($: EngineInterface, folder: string, args: readonly string[]): Promise<string | null> {
  // Without the option git writes over a file of the person's that it ignores, and says nothing (git-switch,
  // "--no-overwrite-ignore").
  const answer = await git($, folder, ['switch', '--no-overwrite-ignore', ...args], { timeoutMs: switchLimit })
  if (answer === 'missing') return sessionCutTexts.gitMissing
  return answer.exitCode === 0 ? null : answer.stderr.trim()
}

/** A branch to begin at: its name without the remote's, and the ref that counts, whose form no option of git's has. */
interface Base {
  readonly name: string
  readonly ref: string
}

/** The branch that was given or set, whether or not it is there, and otherwise the repository's default one. */
async function findBase(
  $: EngineInterface,
  scope: Scope,
  given: string | null,
  standing: string | null,
): Promise<Base | null> {
  const { workspace } = scope.place
  const named = given ?? (await readSetBase($, scope))
  if (named !== null) {
    const name = withoutRemote(named)
    return (await findRef($, workspace, name)) ?? { name, ref: `refs/heads/${name}` }
  }
  // It goes on naming a branch the remote has renamed since, so each name counts only where a commit stands behind it.
  const head = await git($, workspace, ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'])
  const ofRemote = head === 'missing' ? '' : withoutRemote(head.stdout.trim())
  for (const name of [ofRemote, 'main', 'master', standing]) {
    const found = name === null || name === '' ? null : await findRef($, workspace, name)
    if (found !== null) return found
  }
  return null
}

/** The project's entry `base` where somebody set it. Its default is Claude Code's own guess, which is another rule. */
async function readSetBase($: EngineInterface, scope: Scope): Promise<string | null> {
  const { value, source } = (await readSettings($, scope)).inForce.base
  return source !== 'default' && typeof value === 'string' ? value : null
}

const withoutRemote = (name: string): string => name.replace(/^(?:refs\/remotes\/)?origin\//, '')

/**
 * Of the local branch of this name and the remote's as last fetched the one that holds the other, and the local one where
 * neither does, so that commits nobody pushed are in the session. `null` where there is neither.
 */
async function findRef($: EngineInterface, folder: string, name: string): Promise<Base | null> {
  const [local, remote] = [`refs/heads/${name}`, `refs/remotes/origin/${name}`]
  const [isHere, isThere] = await Promise.all([isCommit($, folder, local), isCommit($, folder, remote)])
  if (!isHere) return isThere ? { name, ref: remote } : null
  const isBehind = isThere && (await succeeds($, folder, ['merge-base', '--is-ancestor', local, remote]))
  return { name, ref: isBehind ? remote : local }
}

const isCommit = ($: EngineInterface, folder: string, ref: string): Promise<boolean> =>
  succeeds($, folder, ['rev-parse', '--verify', '--quiet', ref])

async function succeeds($: EngineInterface, folder: string, args: readonly string[]): Promise<boolean> {
  const answer = await git($, folder, args)
  return answer !== 'missing' && answer.exitCode === 0
}
