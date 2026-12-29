// Whether a work can be built in a folder, and what has to be settled there first.
import type { EngineInterface } from 'claude-code'
import { folderTexts, tooLargeFrom, type Walked } from '../text/folder.ts'
import { commitAt, git } from './git.ts'
import { largestFile } from './git-setup.ts'
import { realPath } from './scope.ts'
import { readHome, readWorks } from './store.ts'

export type FolderStand =
  /** Git has a commit here. */
  | { readonly kind: 'ready' }
  /** Git is there and the folder has no repository, or one without a commit: `setUpGit` makes it after the person's yes. */
  | { readonly kind: 'needsGit' }
  /** The person has to settle something first, as in a synced folder or without Git on the computer. `why` holds the question and the steps. */
  | { readonly kind: 'unsettled'; readonly why: string }
  /** Nothing is ever built here, as in the home folder. `why` says so and what to do. */
  | { readonly kind: 'refused'; readonly why: string }

/**
 * Asked by `begin`, which says it, and by `open`, before it writes a work that builds. `folder` is what `findFolder` gives.
 * `isNotSynced` is true once the person has said that no service syncs the folder.
 */
export async function judgeFolder($: EngineInterface, folder: string, isNotSynced = false): Promise<FolderStand> {
  const place = await refusedPlaceOf($, folder)
  if (place !== null) {
    const isOpened = (await realPath($, await $.session.root())) === folder
    return { kind: 'refused', why: isOpened ? folderTexts.refusedPlace(place) : folderTexts.insideRefused(place, folder) }
  }
  const synced = await syncedBy($, folder)
  if (synced !== null && (synced.isCertain || !(isNotSynced || (await hasBuiltIn($, folder))))) {
    const { service, isCertain } = synced
    const copyTo = await findPlaceForCopy($, folder)
    return { kind: 'unsettled', why: folderTexts.synced(service, isCertain, copyTo, await walk($, folder, Infinity)) }
  }
  return judgeGit($, folder)
}

/** The words with which `begin` has Claude ask for the yes to Git, where `judgeFolder` says `needsGit`. */
export async function wordGitSetUp($: EngineInterface, folder: string): Promise<string> {
  return folderTexts.needsGit(await walk($, folder, largestFile), await $.fs.exists(`${folder}/.git`))
}

async function judgeGit($: EngineInterface, folder: string): Promise<FolderStand> {
  const top = await git($, folder, ['rev-parse', '--show-toplevel'])
  if (top.kind === 'missing') {
    const { platform } = await $.session.info()
    return { kind: 'unsettled', why: folderTexts.install[platform === 'windows' || platform === 'macos' ? platform : 'linux'] }
  }
  if (top.kind === 'refused') {
    // Without the bracket it speaks of a worktree whose main checkout is gone, and that is no folder outside Git.
    const isOutside = top.words.includes('repository (or any')
    // Over a `.git` that is half made git says the same as where there is none.
    const damaged = isOutside ? await findGitAbove($, folder) : null
    if (isOutside && damaged === null) return { kind: 'needsGit' }
    return { kind: 'refused', why: folderTexts.unreadable(top.words, damaged) }
  }
  // Only what the repository around it ignores is a folder below the top.
  if (top.printed.trim() !== folder) return { kind: 'needsGit' }
  if ((await commitAt($, folder, 'HEAD')) !== null) return { kind: 'ready' }
  // Over a damaged file of the branch the question above finds nothing, as where there is no commit yet. This one fails.
  const branch = await git($, folder, ['branch', '--show-current'])
  return branch.kind === 'refused' ? { kind: 'refused', why: folderTexts.unreadable(branch.words, null) } : { kind: 'needsGit' }
}

/** The path of the nearest `.git` in the folder or in one above it, or `null` where none stands. */
async function findGitAbove($: EngineInterface, folder: string): Promise<string | null> {
  for (const above of withThoseAbove(folder)) {
    const path = below(above, '.git')
    if (await $.fs.exists(path)) return path
  }
  return null
}

/** The folder and each above it, the nearest first, up to `/` or a drive's root. */
function withThoseAbove(path: string): readonly string[] {
  const names = path.replace(/\/$/, '').split('/')
  const upTo = names.map((_, index) => names.slice(0, names.length - index).join('/'))
  return upTo.map((folder) => (folder.includes('/') ? folder : `${folder}/`))
}

/** A root ends with its separator already. */
const below = (folder: string, name: string): string => `${folder.replace(/\/$/, '')}/${name}`

/** The person's home folder in the spelling of `folder`. */
async function findHome($: EngineInterface): Promise<string> {
  const home = await readHome($)
  return (await realPath($, home)) ?? home
}

// The places where nothing is built

/** The three folders a person can move, with the name the registry of Windows has for each and the one of `xdg-user-dir`. */
const movable = [
  { name: 'Desktop', value: 'Desktop', xdg: 'DESKTOP' },
  { name: 'Documents', value: 'Personal', xdg: 'DOCUMENTS' },
  { name: 'Downloads', value: '{374DE290-123F-4565-9164-39C4925E467B}', xdg: 'DOWNLOAD' },
] as const

/** What the folder is where it is one of these places, or `null`. */
async function refusedPlaceOf($: EngineInterface, folder: string): Promise<string | null> {
  const { places } = folderTexts
  const home = await findHome($)
  if (folder === home) return places.home
  // A Mac shows every drive but its first below `/Volumes`.
  if (/^(?:(?:[A-Z]:)?\/|\/Volumes\/[^/]+)$/.test(folder)) return places.root
  const { platform } = await $.session.info()
  const isHere = async (path: string): Promise<boolean> => (await realPath($, path)) === folder
  for (const { name, xdg } of movable) {
    if (await isHere(`${home}/${name}`)) return places.movable(name)
    if (platform === 'windows' || platform === 'macos') continue
    // On a Linux without this program the names in the home folder are all there is.
    const named = await $.process.run(['xdg-user-dir', xdg]).catch(() => null)
    if (named !== null && (await isHere(named.stdout.replace(/\n$/, '')))) return places.movable(name)
  }
  if (platform !== 'windows') return null
  const texts = folder.startsWith(`${home}/`) ? [folder, `%USERPROFILE%${folder.slice(home.length)}`] : [folder]
  const printed = (await askRegistry($, shellFolders, texts)).join('')
  // Four spaces stand on each side of a value's name.
  const found = movable.find(({ value }) => printed.includes(`    ${value}    REG_`))
  return found === undefined ? null : places.movable(found.name)
}

const shellFolders = String.raw`HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders`
/** Where Windows keeps each folder that a service syncs, below a key that begins with the service's own id and a `!`. */
const syncRoots = String.raw`HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\SyncRootManager`

/**
 * What the registry prints of the values below this key that are one of these folders, for each search that found any.
 * The exit code alone says so: `reg.exe` prints a letter outside ASCII in the console's code page or as a question mark,
 * so no path is read from its text. Some services write their folder with a separator at its end, so both forms are
 * asked, all at once.
 */
async function askRegistry($: EngineInterface, key: string, folders: readonly string[]): Promise<readonly string[]> {
  const texts = folders.flatMap((folder) => {
    const bare = folder.replaceAll('/', '\\').replace(/\\$/, '')
    return [bare, `${bare}\\`]
  })
  const answers = await Promise.all(texts.map((text) => $.process.run(['reg', 'query', key, '/s', '/d', '/e', '/f', text])))
  return answers.flatMap(({ exitCode, stdout }) => (exitCode === 0 ? [stdout] : []))
}

// The services that sync a folder

interface Synced {
  readonly service: string
  /** Whether the system itself says so, or there is only a trace. */
  readonly isCertain: boolean
}

/** What a service leaves in a folder it syncs. */
const traces: readonly { readonly name: RegExp; readonly service: string }[] = [
  { name: /^\.dropbox\.cache$/, service: 'Dropbox' },
  { name: /^\.stfolder$/, service: 'Syncthing' },
  { name: /^\.(?:shortcut-targets-by-id|tmp\.driveupload|tmp\.drivedownload)$/, service: 'Google Drive' },
  { name: /^\.(?:_sync|sync)_[0-9a-f]+\.db$/i, service: 'Nextcloud or ownCloud' },
]

/** Which service syncs the folder or one above it, or `null` for none. */
async function syncedBy($: EngineInterface, folder: string): Promise<Synced | null> {
  const { platform } = await $.session.info()
  const folders = withThoseAbove(folder)
  if (platform === 'windows') {
    const [printed] = await askRegistry($, syncRoots, folders)
    const service = /\\SyncRootManager\\([^\\!\r\n]+)/.exec(printed ?? '')?.[1] ?? 'A cloud service'
    if (printed !== undefined) return { service, isCertain: true }
  }
  const home = platform === 'macos' ? await findHome($) : null
  const cloud = home === null ? null : cloudOnMac(home, folder)
  if (cloud !== null) return { service: cloud, isCertain: true }
  // One above that nobody may list is passed over.
  const names = (await Promise.all(folders.map((one) => $.fs.list(one).catch(() => [])))).flat().map(({ name }) => name)
  const trace = traces.find(({ name }) => names.some((one) => name.test(one)))
  if (trace !== undefined) return { service: trace.service, isCertain: false }
  // Whether iCloud keeps these two folders is a setting that no program can read reliably.
  const mayBeInICloud = home !== null && ['Desktop', 'Documents'].some((name) => folder.startsWith(`${home}/${name}/`))
  return mayBeInICloud ? { service: 'iCloud', isCertain: false } : null
}

/** The service in whose folder macOS itself holds the path. An account's address can follow its name behind a hyphen. */
function cloudOnMac(home: string, folder: string): string | null {
  if (folder.startsWith(`${home}/Library/Mobile Documents/`)) return 'iCloud Drive'
  const clouds = `${home}/Library/CloudStorage/`
  return folder.startsWith(clouds) ? (/^[^/-]+/.exec(folder.slice(clouds.length))?.[0] ?? null) : null
}

/** Whether a work was built in the folder, for which the person has said that no service syncs it. */
async function hasBuiltIn($: EngineInterface, folder: string): Promise<boolean> {
  return (await readWorks($)).works.some((work) => work.folder === folder && work.kind === 'build')
}

/** Where a synced folder is copied to: a free name in the person's folder `Projects`, or `null` for a drive's root. */
async function findPlaceForCopy($: EngineInterface, folder: string): Promise<string | null> {
  const name = folder.slice(folder.lastIndexOf('/') + 1)
  if (name === '') return null
  const projects = `${await findHome($)}/Projects`
  let place = `${projects}/${name}`
  for (let number = 2; await $.fs.exists(place); number += 1) place = `${projects}/${name}-${String(number)}`
  return place
}

// What a folder holds

/** `begin` has 40 seconds, and a walk through some hundred thousand small files takes most of them. In milliseconds. */
const longestWalk = 15_000
/** How many folders the walk lists side by side. */
const atOnce = 128

/**
 * Goes through the folder, the nearest folders first, and into no Git project further down. A file of more than `largest` bytes
 * does not count.
 */
async function walk($: EngineInterface, top: string, largest: number): Promise<Walked> {
  const end = (await $.clock.now()) + longestWalk
  const inner: string[] = []
  const waiting = [top]
  let bytes = 0
  while (waiting.length > 0 && bytes < tooLargeFrom && (await $.clock.now()) < end) {
    // One that nobody may list, or that is gone by now, is passed over.
    const list = async (folder: string) => ({ folder, entries: await $.fs.list(folder).catch(() => []) })
    for (const { folder, entries } of await Promise.all(waiting.splice(0, atOnce).map(list))) {
      if (folder !== top && entries.some(({ name }) => name === '.git')) {
        inner.push(folder)
        continue
      }
      for (const { name, kind, size } of entries) {
        if (size <= largest) bytes += size
        // A link is no folder here, so the walk stays inside.
        if (kind === 'dir' && name !== '.git') waiting.push(below(folder, name))
      }
    }
  }
  return { bytes, inner, isCut: waiting.length > 0 }
}
