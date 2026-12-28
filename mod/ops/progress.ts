// How a session of a work stands: what the work's folder and Git say of it, each asked for once for one answer.
import type { EngineInterface } from 'claude-code'
import type { Changes } from '../core/changed-lines.ts'
import { type Checked, checkedIn, type CheckFacts, wholeLooks } from '../core/check.ts'
import { once } from '../core/once.ts'
import type { Session, Work } from '../core/records.ts'
import { isNextStage } from '../core/stages.ts'
import type { Call, Unreadable } from '../core/types.ts'
import type { Live } from '../io/at-hand.ts'
import { readChanges } from '../io/changed-count.ts'
import { commitAt, isIn } from '../io/git.ts'
import { type WorkFiles, workFiles } from '../io/work-files.ts'

export interface Progress {
  /** The project's folder. */
  readonly workspace: string
  /** The work's. */
  readonly folder: string
  readonly session: Session
  readonly files: WorkFiles
  /** The commit at which the session's work stands, or `null` where it has no Git. */
  readonly tip: () => Promise<string | null>
  readonly changes: (from: string, to: string) => Promise<Changes>
  /** What changed in the session's work since this commit, or `null` where the result is in no commit. */
  readonly since: (commit: string | null) => Promise<Changes | null>
  readonly checked: () => Promise<Checked & { readonly unreadable: readonly Unreadable[] }>
}

/** `files` are handed over where somebody else reads them for the same answer. */
export function progressOf(
  $: EngineInterface,
  workspace: string,
  { folder, session }: Pick<Live, 'folder' | 'session'>,
  files: WorkFiles = workFiles($, folder),
): Progress {
  const spans = new Map<string, Promise<Changes>>()
  const changes = (from: string, to: string): Promise<Changes> => {
    const span = `${from} ${to}`
    const known = spans.get(span) ?? readChanges($, workspace, from, to)
    spans.set(span, known)
    return known
  }
  const tip = once(() => tipOfSession($, workspace, session))
  return {
    workspace,
    folder,
    session,
    files,
    tip,
    changes,
    since: async (commit) => {
      const to = commit === null ? null : await tip()
      return commit === null || to === null ? null : changes(commit, to)
    },
    checked: once(async () => {
      const [agents, reports, log] = await Promise.all([files.agents(), files.reports(), files.log()])
      const [checkers, answers] = [agents.items.map(({ value }) => value), reports.items.map(({ value }) => value)]
      return { ...checkedIn(session, checkers, answers, log.items), unreadable: [agents, reports, log].flatMap(({ unreadable }) => unreadable) }
    }),
  }
}

/**
 * The commit at which the session's work stands. Where orchestra cut no branch for it, as in a folder without Git before,
 * the work may stand on one that Claude made since, and a branch of its own is gone once it was merged. Where the folder
 * stands on a commit that holds that branch, the work goes on there, as on a branch that Claude named as the project does.
 */
async function tipOfSession($: EngineInterface, workspace: string, { branch, base }: Session): Promise<string | null> {
  if (branch === null) return null
  const own = base !== null ? await commitAt($, workspace, `refs/heads/${branch}`) : null
  const head = await commitAt($, workspace, 'HEAD')
  return own === null || (head !== null && (await isIn($, workspace, own, head))) ? head : own
}

/** What decides whether the session's work still has to be checked. */
export async function readCheckFacts(progress: Progress, work: Work): Promise<CheckFacts & { readonly unreadable: readonly Unreadable[] }> {
  const { session } = progress
  const checked = await progress.checked()
  const last = wholeLooks(checked.looks).at(-1)
  return {
    ...checked,
    session,
    // A stage is as large as a work, so it is checked as the first build of one is.
    isLaterWish: work.sessions.length > 1 && !isNextStage(work, session),
    built: await progress.since(last === undefined ? (session.beganAt ?? null) : last.commit),
  }
}

/** What an end of a session is judged by and told from. Its `session` is the one that ended last where none is open. */
export interface EndFacts extends Progress {
  readonly call: Call
  readonly work: Work
  /** The person's words that the work ends here. */
  readonly endsWork: string | null
  /** Whether the end stands recorded already and this call says again what came of it. */
  readonly isAgain: boolean
  /**
   * What the clearing of the agents' trees left, one sentence each, with the agent's name, `null` where only the log knows
   * of the tree. Only what is said behind the end is given it.
   */
  readonly stays?: readonly { readonly agent: string | null; readonly text: string }[]
}
