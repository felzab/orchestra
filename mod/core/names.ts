// Which names a work and its sessions may have.
import { nameTexts } from '../text/names.ts'
import { ownFolders } from './files.ts'
import type { Plan, Session, Work } from './records.ts'

/** A folder in the data root, and whether it holds a work or other files, such as an old programme's. */
export interface NamedFolder {
  readonly name: string
  readonly value: 'work' | 'other'
}

/** Why no work can have this name, whatever there is already, or `null`. Asked before the name becomes a path. */
export function refuseName(name: string): string | null {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+){0,2}$/.test(name)) return nameTexts.form
  return ownFolders.includes(name) ? nameTexts.own(name) : null
}

/**
 * Why a new work cannot have this name beside the folders of that name, or `null` where it can. Upper and lower case count
 * as one here, since on Windows and on a Mac a folder `Shop` stands in the way of `shop`.
 */
export function refuseTaken(name: string, [folder]: readonly NamedFolder[]): string | null {
  if (folder === undefined) return null
  return folder.value === 'work' ? nameTexts.work(name) : nameTexts.other(folder.name)
}

/** Whether a session of this work may have the name. `work` has the form of a name. */
export const isSessionName = (work: string, session: string): boolean =>
  new RegExp(`^${work}-(?:plan|[1-9]\\d*)$`).test(session)

/**
 * Whether this session of the work only plans. The name alone does not say it: a plan session the person has
 * build after all keeps its name, and the kind of its work becomes `build`.
 */
export const isPlanning = ({ name, kind }: Pick<Work, 'name' | 'kind'>, session: string): boolean =>
  kind === 'plan' && session === `${name}-plan`

/**
 * Whether a session of the work only planned, which the kind no longer says once the first of the others began. One that
 * built after all has a branch.
 */
export const onlyPlanned = (work: Pick<Work, 'name'>, { name, branch }: Pick<Session, 'name' | 'branch'>): boolean =>
  isPlanning({ ...work, kind: 'plan' }, name) && branch === null

/**
 * Whether a plan session prepared this session, and not a wish that came later: only what it prepared has a specification.
 * At `quick` nobody read what it planned, so that counts as prepared by none.
 */
export const isPrepared = (work: Pick<Work, 'name' | 'sessions'>, plan: Pick<Plan, 'sessions'>, session: string): boolean =>
  work.sessions.some((one) => onlyPlanned(work, one) && one.way !== 'quick') &&
  plan.sessions.some(({ name, specification }) => name === session && specification !== null)
