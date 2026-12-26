// Takes a picture of a page with a browser of this computer, and leaves nothing of the browser behind.
//
// Each picture has a browser of its own, with a fresh profile in a folder beside the pictures. The browser writes the
// picture into that folder, and only one of the size asked for is moved out of it, so that whatever goes wrong goes with
// the folder.
import type { EngineInterface } from 'claude-code'
import { browserFlags, browserPlaces, type BrowserPlace, probePage, type Scheme, schemeIn } from '../core/browser.ts'
import type { Surroundings } from '../core/paths.ts'
import { randomHex } from '../core/time.ts'
import type { Found } from '../core/types.ts'
import { removeFolder } from './remove-folder.ts'
import { inTurn, makeFolder, reach, readHome } from './store.ts'

/** How long a picture may take, in milliseconds. One takes about three seconds. A page whose script never ends has no end. */
const longest = 20_000
/**
 * On Windows a file stays held for a moment after the browser's end, or while a virus scanner reads it. So what is done to
 * one is tried so often, with this pause in milliseconds.
 */
const held = { tries: 20, pause: 250 }
/** When the profile is deleted at the latest, in milliseconds: behind the longest run and all its tries. */
const latest = 30_000

export interface Browser extends BrowserPlace {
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
 * path, or its host where it has none, in letters, digits and hyphens, and no more than 80 of them.
 */
export function nameOf(view: string): string {
  const url = isAddress(view) ? new URL(view) : null
  const last = (url?.pathname ?? view).split(/[\\/]/).findLast((part) => part !== '')
  const plain = last === undefined || url === null ? last : decoded(last)
  const name = plain?.replace(/\.[A-Za-z][A-Za-z0-9]*$/, '') ?? url?.hostname ?? ''
  return name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 80) || 'view'
}

/** A part of an address as a person writes it, or as it stands where it is no whole escape, as a lone `%`. */
function decoded(part: string): string {
  try {
    return decodeURIComponent(part)
  } catch {
    return part
  }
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
  /** The look the page is asked for, or `undefined` for that of this computer. */
  readonly scheme: Scheme | undefined
}

type Taken =
  | { readonly kind: 'taken'; readonly path: string; readonly size: Size }
  /** The browser had not ended in time, it left no picture, or it gave one of this other size. */
  | { readonly kind: 'late' | 'none' }
  | { readonly kind: 'misshapen'; readonly size: Size }
  /** A call of Claude Code's failed on the way, as where the browser cannot be started. */
  | { readonly kind: 'broke'; readonly reason: string }

/** The browser's own folder, and why it could not be deleted whole, or `null` where it is gone. */
export interface Profile {
  readonly profile: string
  readonly stayed: string | null
}

export type Picture = Taken & Profile & { readonly width: number }

/** Takes one picture. What goes wrong with it is its own answer, so that the pictures beside it are not lost. */
export async function takePicture($: EngineInterface, browser: Browser, shot: Shot): Promise<Picture> {
  const { result, ...own } = await inProfile($, shot.folder, (profile) =>
    draw($, browser, shot, profile).catch(
      (error: unknown): Taken => ({ kind: 'broke', reason: error instanceof Error ? error.message : String(error) }),
    ),
  )
  return { ...result, ...own, width: shot.width }
}

/**
 * The looks this process has seen a browser give, by the look and the browser's path, each with the profile of that run. A
 * no is not kept, since a run can also fail by itself. Its limit: a browser that is replaced at the same path and no longer
 * knows the flag is noticed by the next process alone.
 */
const shown = new Map<string, string>()

/**
 * Whether the browser gives a page the look it is asked for. One that does not know the flag draws the page in this
 * computer's own look without a word, and the picture would bear a wrong name. Asking takes a run of the browser's own. One
 * that had not ended in time says nothing of the look, so `isLate` tells it from a no.
 */
export async function showsScheme(
  $: EngineInterface,
  browser: Browser,
  folder: string,
  scheme: Scheme,
): Promise<Profile & { readonly isShown: boolean; readonly isLate: boolean }> {
  const look = `${scheme} ${browser.path}`
  const seenWith = shown.get(look)
  // What stayed of that profile was told then.
  if (seenWith !== undefined) return { profile: seenWith, stayed: null, isShown: true, isLate: false }
  const { result, ...own } = await inProfile($, folder, (profile) => {
    const flags = browserFlags(browser.system, profile, { width: 320, height: 320, scale: 1, scheme })
    return runToEnd($, [browser.path, ...flags, '--dump-dom', probePage]).catch(() => '')
  })
  const isShown = schemeIn(result ?? '') === scheme
  if (isShown) shown.set(look, own.profile)
  return { ...own, isShown, isLate: result === null }
}

/** Runs something with a fresh profile, and deletes that behind it. */
async function inProfile<T>(
  $: EngineInterface,
  folder: string,
  use: (profile: string) => Promise<T>,
): Promise<Profile & { readonly result: T }> {
  const profile = `${folder}/profile-${randomHex()}`
  // Where the person breaks the call off, the removal below is cut short, and one that a timer started is not.
  const later = $.clock.after(latest, () => {
    void removeProfile($, profile).catch(() => undefined)
  })
  await makeFolder($, profile)
  const result = await use(profile)
  const stayed = await removeProfile($, profile)
  if (stayed === null) later.cancel()
  return { result, profile, stayed }
}

async function draw($: EngineInterface, browser: Browser, shot: Shot, profile: string): Promise<Taken> {
  const file = `${profile}/picture.png`
  const flags = browserFlags(browser.system, profile, shot)
  // Without the time of its own, which runs faster than the clock, a page is drawn before it has fetched its content.
  const argv = [browser.path, ...flags, '--virtual-time-budget=5000', `--screenshot=${file}`, shot.address]
  if ((await runToEnd($, argv)) === null) return { kind: 'late' }
  // The exit code says nothing: a browser can end with 0 and leave no picture.
  const read = await untilFree($, () => readSize($, file), isFree)
  if (read.kind === 'unreadable') return { kind: 'broke', reason: read.file.reason }
  if (read.kind === 'missing') return { kind: 'none' }
  const size = read.value
  // One too old to know the virtual screen gives 800 by 600 pixels whatever was asked, and no word.
  if (size.width !== shot.width * shot.scale || size.height !== shot.height * shot.scale) {
    return { kind: 'misshapen', size }
  }
  const look = shot.scheme === undefined ? '' : `-${shot.scheme}`
  const base = `${shot.folder}/${shot.name}-${String(shot.width)}${look}`
  const moved = await untilFree($, () => moveOut($, file, base), isFree)
  if (moved.kind === 'found') return { kind: 'taken', path: moved.value, size }
  return moved.kind === 'missing' ? { kind: 'none' } : { kind: 'broke', reason: moved.file.reason }
}

const isFree = ({ kind }: Found<unknown>): boolean => kind !== 'unreadable'

/** Does it again while another program holds the file, and gives what the last try came to. */
async function untilFree<T>($: EngineInterface, run: () => Promise<T>, isDone: (value: T) => boolean): Promise<T> {
  for (let left = held.tries; ; left -= 1) {
    const value = await run()
    if (isDone(value) || left === 1) return value
    await $.clock.sleep(held.pause)
  }
}

/**
 * Runs a program and gives what it printed, or `null` where it had not ended in time. In every other case it is ended, with
 * each process it started.
 */
async function runToEnd($: EngineInterface, argv: readonly string[]): Promise<string | null> {
  const { token } = await $.process.open({ argv })
  const read = async (): Promise<string> => {
    for (let printed = ''; ;) {
      const piece = await $.process.read({ token })
      if ('exit' in piece) return printed
      if (piece.stream === 'stdout' && 'text' in piece) printed += piece.text
    }
  }
  let printed: string | null = null
  // No `$.clock.sleep`: it would count against the time Claude Code gives the call.
  let note: (over: null) => void = () => undefined
  const over = new Promise<null>((resolve) => {
    note = resolve
  })
  const timer = $.clock.after(longest, () => {
    note(null)
  })
  try {
    printed = await Promise.race([read(), over])
    return printed
  } finally {
    timer.cancel()
    if (printed === null) await $.process.close({ token })
  }
}

/** The width and height in the head of a PNG (https://www.w3.org/TR/png-3/#11IHDR). Without a whole head none is there. */
async function readSize($: EngineInterface, file: string): Promise<Found<Size>> {
  const read = await reach($, file, $.fs.read(file, { as: 'bytes', length: 24 }))
  if (read.kind !== 'found') return read
  const bytes = Uint8Array.from(atob(read.value.base64), (sign) => sign.charCodeAt(0))
  if (bytes.length < 24) return { kind: 'missing' }
  const head = new DataView(bytes.buffer)
  return { kind: 'found', value: { width: head.getUint32(16), height: head.getUint32(20) } }
}

/** Moves the picture to the first name that is free, looked up right before, so that no earlier picture is written over. */
function moveOut($: EngineInterface, file: string, base: string): Promise<Found<string>> {
  return inTurn(base, async () => {
    for (let number = 1; ; number += 1) {
      const path = number === 1 ? `${base}.png` : `${base}-${String(number)}.png`
      if (await $.fs.exists(path)) continue
      const moved = await reach($, file, $.fs.rename(file, path))
      return moved.kind === 'found' ? { kind: 'found', value: path } : moved
    }
  })
}

/** Deletes the browser's own folder, and gives why something of it stayed, or `null`. */
async function removeProfile($: EngineInterface, profile: string): Promise<string | null> {
  const stayed = await untilFree(
    $,
    () => removeFolder($, profile),
    ({ length }) => length === 0,
  )
  return stayed[0]?.reason ?? null
}
