// Which names a work may have.
import { nameTexts } from '../text/names.ts'
import { ownFolders } from './files.ts'

/** What is there already. */
export interface Taken {
  /** The works in the data root. */
  readonly works: readonly string[]
  /** The folders there that hold files but no `work.json`, such as an old programme's. */
  readonly others: readonly string[]
  /** The project's branches, none outside git. */
  readonly branches: readonly string[]
}

/**
 * Why a new work cannot have this name, or `null` where it can. Upper and lower case count as one here, since on
 * Windows and on a Mac a folder `Shop`, and a branch `Shop-3`, stand in the way of `shop`.
 */
export function refuseName(name: string, taken: Taken): string | null {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+){0,2}$/.test(name)) return nameTexts.form(name)
  if (ownFolders.includes(name)) return nameTexts.own(name)
  if (taken.works.some((work) => work.toLowerCase() === name)) return nameTexts.work(name)
  const other = taken.others.find((folder) => folder.toLowerCase() === name)
  if (other !== undefined) return nameTexts.other(other)
  const session = new RegExp(`^${name}-\\d+$`, 'i')
  const branch = taken.branches.find((one) => session.test(one))
  return branch === undefined ? null : nameTexts.branch(branch)
}
