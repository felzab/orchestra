// Whether sessions work on the one branch of the folder.
import type { EngineInterface } from 'claude-code'
import { writtenFolder } from '../core/paths.ts'
import { asWrittenThing } from '../core/records.ts'
import type { Roots, Scope } from '../core/types.ts'
import { readEntries } from './store.ts'

/**
 * Whether orchestra set this folder's git up: its sessions then cut no branch of their own, also where the folder has a
 * remote by now. The entry in `written/` says so, which is made before `git init`. One that cannot be read counts as none,
 * so a session gets a branch and nothing is lost.
 */
export async function isHomeBranch($: EngineInterface, { place }: Scope): Promise<boolean> {
  return (await setUpBefore($, place.roots)).some(({ repository }) => repository === `${place.workspace}/.git`)
}

/** Each repository orchestra set up, as its open entry in `written/` says, with the file of that entry. */
export async function setUpBefore(
  $: EngineInterface,
  roots: Roots,
): Promise<readonly { readonly file: string; readonly repository: string }[]> {
  const folder = writtenFolder(roots)
  const { items } = await readEntries($, folder, asWrittenThing)
  return items
    .filter(({ value }) => value.kind === 'git' && value.takenBack === null)
    .map(({ id, value }) => ({ file: `${folder}/${id}.json`, repository: value.target }))
}
