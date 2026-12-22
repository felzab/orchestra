// The folders in which orchestra never sets up git, such as the home folder.
import type { EngineInterface } from 'claude-code'
import { refusedPlaceTexts } from '../text/refused-places.ts'
import { askRegistry, homeOf } from './synced.ts'
import { spellPath } from './workspace.ts'

const shellFolders = String.raw`HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders`

/** The three folders a person can move, with the name the registry of Windows has for each and the one of `xdg-user-dir`. */
const movable = [
  { name: 'Desktop', value: 'Desktop', xdg: 'DESKTOP' },
  { name: 'Documents', value: 'Personal', xdg: 'DOCUMENTS' },
  { name: 'Downloads', value: '{374DE290-123F-4565-9164-39C4925E467B}', xdg: 'DOWNLOAD' },
] as const

/** The name of the refused place where the folder is one, or `null`. The path is one that `spellPath` gave. */
export async function refusedPlaceOf($: EngineInterface, path: string): Promise<string | null> {
  const home = await homeOf($)
  if (path === home) return refusedPlaceTexts.home
  // A Mac shows every drive but its first below `/Volumes`.
  if (/^(?:(?:[A-Z]:)?\/|\/Volumes\/[^/]+)$/.test(path)) return refusedPlaceTexts.root
  const { platform } = await $.session.info()
  const inHome = await findIn($, path, (name) => `${home}/${name}`)
  if (inHome !== null || platform === 'macos') return inHome
  return platform === 'windows' ? findInRegistry($, path, home) : findByXdg($, path)
}

/** Which of the three stands at this path, by where each is said to stand. */
async function findIn($: EngineInterface, path: string, placeOf: (name: string) => string): Promise<string | null> {
  // One that is a link to nowhere, or is not written in full, is not this folder.
  const spell = async (place: string): Promise<string | null> =>
    /^(?:[A-Z]:)?\//.test(place) ? spellPath($, place).catch(() => null) : null
  const spelled = await Promise.all(movable.map(({ name }) => spell(placeOf(name))))
  const found = movable.find((_, index) => spelled[index] === path)
  return found === undefined ? null : refusedPlaceTexts.movable(found.name)
}

async function findInRegistry($: EngineInterface, path: string, home: string): Promise<string | null> {
  const isInHome = path.startsWith(`${home}/`)
  const texts = isInHome ? [path, `%USERPROFILE%${path.slice(home.length)}`] : [path]
  const printed = (await askRegistry($, shellFolders, texts)).join('')
  // Four spaces stand on each side of a value's name.
  const found = movable.find(({ value }) => printed.includes(`    ${value}    REG_`))
  return found === undefined ? null : refusedPlaceTexts.movable(found.name)
}

/** On a Linux without `xdg-user-dir` the names in the home folder are all there is. */
async function findByXdg($: EngineInterface, path: string): Promise<string | null> {
  const places = new Map<string, string>()
  for (const { name, xdg } of movable) {
    const answer = await $.process.run(['xdg-user-dir', xdg]).catch((error: unknown) => {
      if (!String(error).includes('failed to start')) throw error
      return null
    })
    if (answer === null) return null
    places.set(name, answer.stdout.replace(/\n$/, ''))
  }
  return findIn($, path, (name) => places.get(name) ?? '')
}
