// A landing that meets the person's uncommitted changes.
import type { EngineInterface } from 'claude-code'
import type { LandingCheck } from '../core/types.ts'
import { git } from '../io/git.ts'
import { landingCarriedTexts } from '../text/landing-carried.ts'

/**
 * Names each file of the landing in which the person has a change of their own. An ignored file at a path the landing
 * adds counts as one, since git merges over it without a word.
 */
export function carriedCheck($: EngineInterface): LandingCheck {
  return {
    name: 'carried changes',
    isPassable: false,
    ask: async ({ scope, paths, stepPaths }) => {
      const folder = scope.place.workspace
      const landed = [...new Set([...paths, ...stepPaths])]
      const changed = new Set<string>()
      const ignored = new Set<string>()
      for (const { code, path } of await listOwn($, folder)) {
        const names = code === '!!' ? ignored : changed
        const isFolder = path.endsWith('/')
        const inside = isFolder ? path : `${path}/`
        for (const one of landed) {
          if (path.startsWith(`${one}/`)) names.add(path)
          else if (`${one}/`.startsWith(inside)) {
            // A folder stands for all that lies in it, so the disk says whether this file is there.
            if (!isFolder) names.add(path)
            else if (await $.fs.exists(`${folder}/${one}`)) names.add(one)
          }
        }
      }
      if (changed.size + ignored.size === 0) return null
      return landingCarriedTexts.carried([...changed], [...ignored])
    },
  }
}

/**
 * What stands uncommitted in the checkout, a moved file under both its names, and what git ignores there: a folder that
 * is ignored itself as one entry that ends with `/`, and every other file by its own path.
 */
async function listOwn(
  $: EngineInterface,
  folder: string,
): Promise<readonly { readonly code: string; readonly path: string }[]> {
  const args = ['status', '--porcelain', '-z', '-uall', '--no-renames', '--ignored=matching']
  const answer = await git($, folder, args)
  if (answer === 'missing' || answer.exitCode !== 0) throw new Error('git status failed')
  const entries = answer.stdout.split('\0').filter((entry) => entry !== '')
  return entries.map((entry) => ({ code: entry.slice(0, 2), path: entry.slice(3) }))
}
