// Whether a service syncs a folder, in which orchestra builds nothing.
import type { EngineInterface } from 'claude-code'
import type { Synced } from '../core/folder.ts'
import type { Scope } from '../core/types.ts'
import { reach } from './store.ts'
import { findAllWorks } from './works.ts'
import { spellPath } from './workspace.ts'

/** Where Windows keeps each folder that a service syncs, below a key that begins with the service's own id and a `!`. */
const syncRoots = String.raw`HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\SyncRootManager`

/** What a service leaves in a folder it syncs. */
const traces: readonly { readonly name: RegExp; readonly service: string }[] = [
  { name: /^\.dropbox\.cache$/, service: 'Dropbox' },
  { name: /^\.stfolder$/, service: 'Syncthing' },
  { name: /^\.(?:shortcut-targets-by-id|tmp\.driveupload|tmp\.drivedownload)$/, service: 'Google Drive' },
  { name: /^\.(?:_sync|sync)_[0-9a-f]+\.db$/i, service: 'Nextcloud or ownCloud' },
]

/** Which service syncs the folder or one above it, or `null` for none. The path is one that `spellPath` gave. */
export async function syncedOf($: EngineInterface, path: string): Promise<Synced | null> {
  const { platform } = await $.session.info()
  const folders = withThoseAbove(path)
  const home = platform === 'macos' ? await homeOf($) : null
  const certain = platform === 'windows' ? await findRegistered($, folders) : home === null ? null : onMac(home, path)
  if (certain !== null) return { isCertain: true, service: certain }
  const service = (await findTrace($, folders)) ?? (home !== null && mayBeInICloud(home, path) ? 'iCloud' : null)
  return service === null ? null : { isCertain: false, service }
}

/**
 * Whether the person has said that orchestra may build in this folder although it may be synced: `open` asks before it
 * writes a work that builds or plans, and asks nothing for any other. A work from before a service left its trace
 * counts as the answer too, though nobody was asked then.
 */
export async function isAnswered($: EngineInterface, { place }: Scope): Promise<boolean> {
  const { items } = await findAllWorks($, place.roots)
  return items.some(({ workspace, kind }) => workspace === place.workspace && (kind === 'build' || kind === 'plan'))
}

/** The person's home folder in the spelling of a folder's path. */
export async function homeOf($: EngineInterface): Promise<string> {
  const { platform } = await $.session.info()
  // Claude Code loads no mod in which the name of a variable is anything but a literal.
  const home = platform === 'windows' ? await $.env.get('USERPROFILE') : await $.env.get('HOME')
  if (home === undefined || home === '') throw new Error('the variable that names the home folder is not set')
  return spellPath($, home)
}

/**
 * What the registry prints of the values below this key that are one of these folders, for each search that found any.
 * The exit code alone says so: `reg.exe` prints a letter outside ASCII in the console's code page or as a question mark,
 * so no path is read from its text. Some services write their folder with a separator at its end, so both forms are
 * asked, all at once.
 */
export async function askRegistry($: EngineInterface, key: string, folders: readonly string[]): Promise<string[]> {
  const texts = folders.flatMap((folder) => {
    const bare = folder.replaceAll('/', '\\').replace(/\\$/, '')
    return [bare, `${bare}\\`]
  })
  const answers = await Promise.all(
    texts.map((text) => $.process.run(['reg', 'query', key, '/s', '/d', '/e', '/f', text])),
  )
  return answers.flatMap(({ exitCode, stdout }) => (exitCode === 0 ? [stdout] : []))
}

async function findRegistered($: EngineInterface, folders: readonly string[]): Promise<string | null> {
  const [printed] = await askRegistry($, syncRoots, folders)
  if (printed === undefined) return null
  return /\\SyncRootManager\\([^\\!\r\n]+)/.exec(printed)?.[1] ?? 'A cloud service'
}

/** The service in whose folder macOS itself holds the path. An account's address can follow its name behind a hyphen. */
function onMac(home: string, path: string): string | null {
  if (path.startsWith(`${home}/Library/Mobile Documents/`)) return 'iCloud Drive'
  const clouds = `${home}/Library/CloudStorage/`
  return path.startsWith(clouds) ? (/^[^/-]+/.exec(path.slice(clouds.length))?.[0] ?? null) : null
}

/** Whether iCloud keeps these two folders is a setting that no program can read reliably. */
const mayBeInICloud = (home: string, path: string): boolean =>
  ['Desktop', 'Documents'].some((name) => `${path}/`.startsWith(`${home}/${name}/`))

async function findTrace($: EngineInterface, folders: readonly string[]): Promise<string | null> {
  const listed = await Promise.all(folders.map((folder) => reach($, folder, $.fs.list(folder))))
  // One above that nobody may list is passed over.
  const names = listed.flatMap((answer) => (answer.kind === 'found' ? answer.value.map(({ name }) => name) : []))
  const found = names.flatMap((one) => traces.filter(({ name }) => name.test(one)))
  return found[0]?.service ?? null
}

/** The folder and each above it, the nearest first, up to `/` or a drive's root. */
function withThoseAbove(path: string): readonly string[] {
  const names = path.replace(/\/$/, '').split('/')
  const upTo = names.map((_, index) => names.slice(0, names.length - index).join('/'))
  return upTo.map((folder) => (folder.includes('/') ? folder : `${folder}/`))
}
