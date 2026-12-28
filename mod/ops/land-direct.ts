// Records a change that the coordinator made and committed itself, and runs the project's steps on it. It makes no commit.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'
import { changedPaths } from '../io/changed-count.ts'
import { settingsPath } from '../io/config.ts'
import { ask } from '../io/git.ts'
import { undosBehind, undosOf } from '../io/revert.ts'
import { type Landed, type TakenBack } from './undo-parts.ts'

/** A commit made on the session's branch itself since the session began. */
export interface Made {
  readonly id: string
  readonly at: string
  readonly subject: string
}

/**
 * The commits made on the session's branch itself since the session began, the newest first. `undoing` holds each commit
 * there that takes back one of the log's, also one made without `undo`, and `unrecorded` each that no line of the log
 * holds, but those and one that saved the project's settings alone.
 */
export async function readMade(
  $: EngineInterface,
  scope: Scope,
  {
    beganAt,
    branch,
    landings,
    undos,
  }: {
    readonly beganAt: string
    readonly branch: string
    readonly landings: readonly Landed[]
    readonly undos: readonly TakenBack[]
  },
): Promise<{
  readonly made: readonly Made[]
  readonly undoing: ReadonlySet<string>
  readonly unrecorded: readonly Made[]
}> {
  const { workspace } = scope.place
  const tip = `refs/heads/${branch}`
  const made = await listMade($, workspace, `${beganAt}..${tip}`)
  const held = [...landings.map(({ commit }) => commit), ...undos.map(({ revert }) => revert)]
  const undoing = undosOf(await undosBehind($, workspace, beganAt, tip), held)
  const settings = settingsPath(scope, 'project').slice(workspace.length + 1)
  const unrecorded: Made[] = []
  for (const one of made.filter(({ id }) => !held.includes(id) && !undoing.has(id))) {
    const paths = await changedPaths($, workspace, `${one.id}^`, one.id)
    if (paths.some((path) => path !== settings)) unrecorded.push(one)
  }
  return { made, undoing, unrecorded }
}

/** The commits of this range that were made on the branch itself, the newest first: no merge, and none a merge brought. */
async function listMade($: EngineInterface, folder: string, range: string): Promise<readonly Made[]> {
  const form = '--format=%H %cI %s'
  const listed = await ask($, folder, ['log', '-z', '--first-parent', '--no-merges', form, range], 'throws')
  return listed
    .split('\0')
    .filter((entry) => entry !== '')
    .map((entry) => {
      const [id = '', at = '', ...subject] = entry.split(' ')
      return { id, at, subject: subject.join(' ') }
    })
}
