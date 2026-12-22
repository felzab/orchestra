// Whether sessions work on the one branch of the folder.
import type { EngineInterface } from 'claude-code'
import { writtenFolder } from '../core/paths.ts'
import { asWrittenThing } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { readEntries } from './store.ts'

/**
 * Whether orchestra set this folder's git up: its sessions then cut no branch of their own, also where the folder has a
 * remote by now. The entry in `written/` says so, which is made before `git init`. One that cannot be read counts as none,
 * so a session gets a branch and nothing is lost.
 */
export async function isHomeBranch($: EngineInterface, { place }: Scope): Promise<boolean> {
  const { items } = await readEntries($, writtenFolder(place.roots), asWrittenThing)
  return items.some(
    ({ value: { kind, target, takenBack } }) =>
      kind === 'git' && target === `${place.workspace}/.git` && takenBack === null,
  )
}
