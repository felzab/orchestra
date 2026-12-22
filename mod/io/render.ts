// Takes a picture of a page with a browser of this computer, and leaves nothing of the browser behind.
//
// Each picture has a browser of its own, with a fresh profile in a folder beside the pictures. The browser writes the
// picture into that folder, and only one of the size asked for is moved out of it, so that whatever goes wrong goes with
// the folder.
import type { EngineInterface } from 'claude-code'
import { browserFlags, browserPlaces, type BrowserPlace } from '../core/browser.ts'
import type { Surroundings } from '../core/paths.ts'
import { randomHex } from '../core/time.ts'
import type { Unreadable } from '../core/types.ts'
import { removeFolder } from './remove-folder.ts'
import { inTurn, makeFolder, reach, readHome } from './store.ts'

/** How long a picture may take, in milliseconds. One takes about three seconds. A page whose script never ends has no end. */
const longest = 20_000
/** On Windows a file of the profile stays held for a moment after the browser's end, so its removal is tried again. */
const removal = { tries: 20, pause: 250 }

interface Browser extends BrowserPlace {
  readonly system: Surroundings['system']
}

export type BrowserFound =
  | { readonly kind: 'found'; readonly browser: Browser }
  /** `names` are those of the browsers that were looked for. */
  | { readonly kind: 'missing'; readonly names: readonly string[] }

/** The first browser of `browserPlaces` that this computer has. */
export async function findBrowser($: EngineInterface): Promise<BrowserFound> {
  const { platform } = await $.session.info()
  const system = platform === 'windows' || platform === 'macos' ? platform : 'linux'
  const places = browserPlaces(system, await programFolders($, system))
  for (const { name, path } of places) {
    const standing = await findStanding($, path)
    if (standing !== null) return { kind: 'found', browser: { name, path: standing, system } }
  }
  return { kind: 'missing', names: [...new Set(browserPlaces(system, ['']).map(({ name }) => name))] }
}

async function programFolders($: EngineInterface, system: Surroundings['system']): Promise<readonly string[]> {
  if (system === 'macos') return ['/Applications', `${await readHome($)}/Applications`]
  if (system === 'linux') {
    return ((await $.env.get('PATH')) ?? '').split(':').filter((folder) => folder.startsWith('/'))
  }
  const folders = [
    await $.env.get('ProgramFiles'),
    await $.env.get('ProgramFiles(x86)'),
    await $.env.get('LOCALAPPDATA'),
  ]
  return folders.flatMap((folder) => (folder === undefined ? [] : [folder.replaceAll('\\', '/')]))
}

/** The path where a program stands there, with the newest version in the place of a `*`, or `null`. */
async function findStanding($: EngineInterface, path: string): Promise<string | null> {
  const [folder = '', rest] = path.split('/*')
  const listed = rest === undefined ? null : await reach($, folder, $.fs.list(folder))
  const versions = (listed?.kind === 'found' ? listed.value : [])
    .map(({ name }) => name)
    .filter((name) => /^\d/.test(name))
    .sort((one, other) => other.localeCompare(one, 'en', { numeric: true }))
  for (const each of rest === undefined ? [path] : versions.map((version) => `${folder}/${version}${rest}`)) {
    const stands = await reach($, each, $.fs.exists(each))
    if (stands.kind === 'found' && stands.value) return each
  }
  return null
}

export const isAddress = (view: string): boolean => /^https?:\/\//i.test(view)

/** The address of a local file, each sign escaped that would mean something else in one. */
export const addressOf = (path: string): string =>
  `file://${path.startsWith('/') ? '' : '/'}${encodeURI(path).replace(/[?#]/g, encodeURIComponent)}`

/**
 * What the pictures of a view are called: the name of its file without the ending, for an address the last part of its
 * path, or its host where it has none, in letters, digits and hyphens.
 */
export function nameOf(view: string): string {
  const url = isAddress(view) ? new URL(view) : null
  const last = (url?.pathname ?? view).split(/[\\/]/).findLast((part) => part !== '')
  const name = last?.replace(/\.[A-Za-z][A-Za-z0-9]*$/, '') ?? url?.hostname ?? ''
  return name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'view'
}

interface Size {
  readonly width: number
  readonly height: number
}

/** What a picture is taken of, and where it goes. */
export interface Shot extends Size {
  readonly address: string
  readonly name: string
  readonly folder: string
  readonly scale: 1 | 2
}

type Taken =
  | { readonly kind: 'taken'; readonly path: string; readonly size: Size }
  /** The browser had not ended in time, it left no picture, or it gave one of this other size. */
  | { readonly kind: 'late' | 'none' }
  | { readonly kind: 'misshapen'; readonly size: Size }

/** `stayed` names what could not be deleted of the browser's own folder. */
export type Picture = Taken & { readonly width: number; readonly stayed: readonly Unreadable[] }

/** Takes one picture. It rejects where the browser cannot be started, and also then its folder is gone. */
export async function takePicture($: EngineInterface, browser: Browser, shot: Shot): Promise<Picture> {
  const profile = `${shot.folder}/profile-${randomHex()}`
  await makeFolder($, profile)
  let taken: Taken
  let stayed: readonly Unreadable[]
  try {
    taken = await draw($, browser, shot, profile)
  } finally {
    stayed = await removeProfile($, profile)
  }
  return { ...taken, width: shot.width, stayed }
}

async function draw($: EngineInterface, browser: Browser, shot: Shot, profile: string): Promise<Taken> {
  const file = `${profile}/picture.png`
  const flags = browserFlags(browser.system, profile, shot)
  if (!(await runToEnd($, [browser.path, ...flags, `--screenshot=${file}`, shot.address]))) return { kind: 'late' }
  // The exit code says nothing: a browser can end with 0 and leave no picture.
  const size = await readSize($, file)
  if (size === null) return { kind: 'none' }
  // One too old to know the virtual screen gives 800 by 600 pixels whatever was asked, and no word.
  if (size.width !== shot.width * shot.scale || size.height !== shot.height * shot.scale) {
    return { kind: 'misshapen', size }
  }
  return { kind: 'taken', path: await moveOut($, file, `${shot.folder}/${shot.name}-${String(shot.width)}`), size }
}

/** Runs a program and gives whether it ended in time. In every other case it is ended, with each process it started. */
async function runToEnd($: EngineInterface, argv: readonly string[]): Promise<boolean> {
  const { token } = await $.process.open({ argv })
  const read = async (): Promise<true> => {
    for (;;) if ('exit' in (await $.process.read({ token }))) return true
  }
  let hasEnded = false
  // No `$.clock.sleep`: it would count against the time Claude Code gives the call.
  let note: (isOver: false) => void = () => undefined
  const over = new Promise<false>((resolve) => {
    note = resolve
  })
  const timer = $.clock.after(longest, () => {
    note(false)
  })
  try {
    hasEnded = await Promise.race([read(), over])
    return hasEnded
  } finally {
    timer.cancel()
    if (!hasEnded) await $.process.close({ token })
  }
}

/** The width and height in the head of a PNG (https://www.w3.org/TR/png-3/#11IHDR), or `null` where no whole head is there. */
async function readSize($: EngineInterface, file: string): Promise<Size | null> {
  const read = await reach($, file, $.fs.read(file, { as: 'bytes', length: 24 }))
  if (read.kind !== 'found') return null
  const bytes = Uint8Array.from(atob(read.value.base64), (sign) => sign.charCodeAt(0))
  if (bytes.length < 24) return null
  const head = new DataView(bytes.buffer)
  return { width: head.getUint32(16), height: head.getUint32(20) }
}

/** Moves the picture to the first name that is free, looked up right before, so that no earlier picture is written over. */
function moveOut($: EngineInterface, file: string, base: string): Promise<string> {
  return inTurn(base, async () => {
    for (let number = 1; ; number += 1) {
      const path = number === 1 ? `${base}.png` : `${base}-${String(number)}.png`
      if (await $.fs.exists(path)) continue
      await $.fs.rename(file, path)
      return path
    }
  })
}

async function removeProfile($: EngineInterface, profile: string): Promise<readonly Unreadable[]> {
  for (let left = removal.tries; ; left -= 1) {
    const stayed = await removeFolder($, profile)
    if (stayed.length === 0 || left === 1) return stayed
    await $.clock.sleep(removal.pause)
  }
}
