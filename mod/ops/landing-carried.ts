// A landing that meets the person's uncommitted changes.
import type { EngineInterface } from 'claude-code'
import type { LandingCheck, LandingFacts } from '../core/types.ts'
import { git } from '../io/git.ts'
import { landingCarriedTexts } from '../text/landing-carried.ts'
import { tellBroken } from './landing-checks.ts'

/** The most `$.process.run` takes, as the last merge has it, so that a slow disk ends no question a merge would outlast. */
const longest = 600_000

/**
 * Names each file of the landing in which the person has a change of their own, an ignored file among them. Where that
 * cannot be known the landing stops too: git merges over an ignored file without a word, and no undo brings it back.
 */
export function carriedCheck($: EngineInterface): LandingCheck {
  const name = 'carried changes'
  return {
    name,
    isPassable: false,
    ask: async (facts) => {
      try {
        return await findCarried($, facts)
      } catch (error) {
        if (facts.scope.signal.aborted) throw error
        await tellBroken($, facts, name, error)
        return landingCarriedTexts.unknown
      }
    },
  }
}

async function findCarried(
  $: EngineInterface,
  { scope, paths, stepPaths }: Pick<LandingFacts, 'scope' | 'paths' | 'stepPaths'>,
): Promise<string | null> {
  const folder = scope.place.workspace
  const changed = new Set<string>()
  const unsaved = new Set<string>()
  const entries = await listOwn($, folder)
  for (const { code, path } of entries) {
    const names = code === '??' || code === '!!' ? unsaved : changed
    const isFolder = path.endsWith('/')
    // Two names that differ in case alone are one file on Windows and on macOS.
    const own = path.toLowerCase()
    for (const one of [...paths, ...stepPaths]) {
      const landed = one.toLowerCase()
      if (own.startsWith(`${landed}/`)) names.add(path)
      else if (`${landed}/`.startsWith(isFolder ? own : `${own}/`)) {
        const met = isFolder ? await findInside($, folder, path, one) : path
        if (met !== null) names.add(met)
      }
    }
  }
  if (changed.size + unsaved.size === 0) return null
  // What is staged there is not what stands on the disk.
  const halfStaged = entries.filter(({ code, path }) => /^[MTA][MTD]/.test(code) && changed.has(path))
  return landingCarriedTexts.carried(
    [...changed],
    [...unsaved],
    halfStaged.map(({ path }) => path),
  )
}

/**
 * What stands uncommitted in the checkout, a moved file under both its names, and what git ignores there. A new folder
 * and an ignored one are one entry each, which ends with `/`: file by file they can pass what a call gives back.
 */
async function listOwn(
  $: EngineInterface,
  folder: string,
): Promise<readonly { readonly code: string; readonly path: string }[]> {
  const args = ['status', '--porcelain', '-z', '-unormal', '--no-renames', '--ignored=matching']
  const answer = await git($, folder, args, { timeoutMs: longest })
  if (answer === 'missing' || answer.exitCode !== 0 || answer.isCut) throw new Error('git status gave no whole answer')
  const entries = answer.stdout.split('\0').filter((entry) => entry !== '')
  return entries.map((entry) => ({ code: entry.slice(0, 2), path: entry.slice(3) }))
}

/** What stands within `within`, a folder of the person's, where the landing has `one`: that file, or one in its way. */
async function findInside($: EngineInterface, folder: string, within: string, one: string): Promise<string | null> {
  const names = one.split('/')
  // `within` ends with `/`. It counts itself, since git gives a link to a folder on Windows (a junction) as a folder.
  for (let count = within.split('/').length - 1; count < names.length; count += 1) {
    const above = names.slice(0, count).join('/')
    if (!(await $.fs.exists(`${folder}/${above}`))) return null
    const { kind, isLink } = await $.fs.stat(`${folder}/${above}`)
    if (kind !== 'dir' || isLink) return above
  }
  return (await $.fs.exists(`${folder}/${one}`)) ? one : null
}
