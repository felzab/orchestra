// Which service syncs a folder, and whether the person has answered for it.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { isAnswered, syncedOf } from '../mod/io/synced.ts'
import { data, makeCaller, recorded, run } from './caller.ts'
import { type Given, makeEngine } from './engine.ts'

interface Computer extends Pick<Given, 'platform'> {
  /** Files that stand there. */
  readonly files?: readonly string[]
  /** The folder a service has registered with Windows, as it wrote it. */
  readonly root?: string
  /** A folder that may not be listed. */
  readonly barred?: string
}

/** Answers as `reg.exe` does, which prints a letter outside ASCII as a question mark. No other program is there. */
function on({ platform = 'linux', files = [], root, barred }: Computer): EngineInterface {
  const { $ } = makeEngine({
    platform,
    env: { HOME: '/home/ada' },
    files: Object.fromEntries(['/home/ada/a.txt', ...files].map((path) => [path, ''])),
  })
  const run = ([program = '', ...args]: readonly string[]) => {
    if (program !== 'reg' || platform !== 'windows') return Promise.reject(new Error(`${program} was started`))
    if (args.at(-1)?.toLowerCase() !== root?.toLowerCase()) return Promise.resolve({ exitCode: 1, stdout: '\r\n' })
    const key = 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Explorer\\SyncRootManager\\OneDrive!S-1-5-21!Personal!1'
    const value = `    S-1-5-21    REG_SZ    ${root?.replace(/[^ -~]/g, '?') ?? ''}`
    return Promise.resolve({ exitCode: 0, stdout: `\r\n${key}\\UserSyncRoots\r\n${value}\r\n` })
  }
  const list = (path: string) =>
    path === barred ? Promise.reject(new Error(`$.fs.list(${path}) failed: EACCES`)) : $.fs.list(path)
  return { ...$, fs: { ...$.fs, list }, process: { run } } as unknown as EngineInterface
}

test('what the system says of a folder or one above it is certain, and iCloud on a Mac is a doubt', async () => {
  const certain = (service: string) => ({ isCertain: true, service })
  const windows = { platform: 'windows' } as const
  const mac = { platform: 'macos' } as const
  const clouds = '/home/ada/Library/CloudStorage'
  const cases: readonly (readonly [Computer, string, { isCertain: boolean; service: string } | null])[] = [
    [{ ...windows, root: 'C:\\Jürgens Ablage' }, 'C:/Jürgens Ablage', certain('OneDrive')],
    [{ ...windows, root: 'C:\\Jürgens Ablage\\' }, 'C:/Jürgens Ablage/shop/a', certain('OneDrive')],
    [{ ...windows, root: 'G:\\' }, 'G:/shop', certain('OneDrive')],
    [{ ...windows, root: 'G:' }, 'G:/', certain('OneDrive')],
    [windows, 'C:/shop', null],
    // The system's word goes before a trace.
    [{ ...windows, root: 'C:\\Ablage', files: ['C:/Ablage/.stfolder/a'] }, 'C:/Ablage', certain('OneDrive')],
    [mac, `${clouds}/OneDrive-Personal/a`, certain('OneDrive')],
    [mac, `${clouds}/Dropbox`, certain('Dropbox')],
    [mac, '/home/ada/Library/Mobile Documents/com~apple~CloudDocs/a', certain('iCloud Drive')],
    [mac, '/home/ada/Documents/a', { isCertain: false, service: 'iCloud' }],
    [mac, '/home/ada/Desktop', { isCertain: false, service: 'iCloud' }],
    [mac, '/home/ada/Documents2', null],
    [{ platform: 'linux' }, '/home/ada/Documents/a', null],
  ]
  for (const [computer, path, synced] of cases) {
    expect([computer, path, await syncedOf(on(computer), path)]).toEqual([computer, path, synced])
  }
})

test('the whole name of a trace, in the folder or above one nobody may list, is a doubt with its service', async () => {
  for (const [trace, service] of [
    ['shop/a/.dropbox.cache/x', 'Dropbox'],
    ['.stfolder/x', 'Syncthing'],
    ['shop/a/.tmp.driveupload/x', 'Google Drive'],
    ['.sync_0a1b2c3d.db', 'Nextcloud or ownCloud'],
    ['._sync_0a1b2c3d.db', 'Nextcloud or ownCloud'],
    ['.sync_notes.db', null],
    ['.sync_0a1b.db-wal', null],
    ['x.stfolder', null],
    ['.stfolder.bak', null],
  ] as const) {
    const $ = on({ files: ['/disk/shop/a/b.txt', `/disk/${trace}`], barred: '/disk/shop' })
    const synced = service === null ? null : { isCertain: false, service }
    expect([trace, await syncedOf($, '/disk/shop/a')]).toEqual([trace, synced])
  }
})

test('the person has answered for a folder where a work that builds or plans names it, ended or not', async () => {
  const end = { at: recorded.createdAt, how: 'done' } as const
  for (const [work, answer] of [
    [{ kind: 'build' }, true],
    [{ kind: 'plan', end }, true],
    [{ kind: 'research' }, false],
    [{ kind: 'question' }, false],
    [{ kind: 'review' }, false],
    [{ kind: 'build', workspace: '/till' }, false],
    [null, false],
  ] as const) {
    const text = work === null ? '{' : JSON.stringify({ ...recorded, ...work })
    const { $ } = makeCaller({ files: { [`${data}/shop/work.json`]: text } })
    expect([work, await isAnswered($, await makeScope($, run))]).toEqual([work, answer])
  }
})
