import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { findWorkspace, listBranches, spellPath } from '../mod/io/workspace.ts'
import { makeEngine } from './engine.ts'

interface Computer {
  readonly platform: 'windows' | 'macos' | 'wsl' | 'linux'
  readonly files: readonly string[]
  /** Where a path leads that is not spelled as its folder was made, or `null` for a link that leads nowhere. */
  readonly leads?: Readonly<Record<string, string | null>>
  /** What git prints for its first word, or the error that stops it. */
  readonly git?: Readonly<Record<string, string>> | Error
}

/** Adds to the made-up `$` the system, links and git, and fails for a network location as Claude Code does. */
function on(computer: Computer): EngineInterface {
  const { $ } = makeEngine({ files: Object.fromEntries(computer.files.map((file) => [file, ''])) })
  const stat = (path: string) => {
    if (computer.platform === 'windows' && /^[\\/]{2}/.test(path))
      return Promise.reject(new Error(`$.fs.stat: ${path} refused: a network location is not reached from here`))
    const lead = computer.leads?.[path]
    if (lead === null) return Promise.resolve({ kind: 'other', size: 0, mtimeMs: 0, isLink: true })
    if (lead !== undefined) return Promise.resolve({ kind: 'dir', size: 0, mtimeMs: 0, isLink: false, realPath: lead })
    return $.fs.stat(path)
  }
  const run = ([, question = '', , where = '']: readonly string[]) => {
    if (computer.git instanceof Error) return Promise.reject(computer.git)
    const stdout = computer.git?.[where] ?? computer.git?.[question] ?? ''
    return Promise.resolve({ exitCode: stdout === '' ? 128 : 0, stdout, stderr: '' })
  }
  return {
    ...$,
    fs: { ...$.fs, stat },
    process: { run },
    session: { ...$.session, info: () => Promise.resolve({ platform: computer.platform }) },
  } as unknown as EngineInterface
}

const windows = {
  platform: 'windows',
  files: ['C:/Shop/Site/a.txt'],
  leads: {
    'C:/Shop/Site': 'C:\\Shop\\Site',
    'c:/Shop/Site': 'C:\\Shop\\Site',
    'c:/shop/SITE': 'C:\\Shop\\Site',
    'R:/Site': 'C:\\Shop\\Site',
    'c:/': 'C:\\',
  },
} as const

const windowsSpellings = [
  'C:/Shop/Site',
  'C:\\Shop\\Site',
  'c:\\shop\\SITE',
  '\\\\?\\C:\\Shop\\Site',
  '//?/C:/Shop/Site',
  '\\\\.\\C:\\Shop\\Site',
  '/c/Shop/Site',
  '/cygdrive/C/Shop/Site',
  'R:\\Site',
]
for (const spelling of windowsSpellings) {
  test(`on Windows ${spelling} is C:/Shop/Site`, async () => {
    expect(await spellPath(on(windows), spelling)).toBe('C:/Shop/Site')
  })
}

test('on Windows /c alone is the drive and not the folder the drive stands in', async () => {
  expect(await spellPath(on(windows), '/c')).toBe('C:/')
})

test('on Linux /c/... is a folder like any other', async () => {
  expect(await spellPath(on({ platform: 'linux', files: ['/c/shop/a.txt'] }), '/c/shop')).toBe('/c/shop')
})

test('a Windows drive seen from WSL is spelled as its folders list it', async () => {
  const leads = { '/mnt/c/SHOP/site': '/mnt/c/SHOP/site' }
  const wsl = on({ platform: 'wsl', files: ['/mnt/c/Shop/Site/a.txt'], leads })
  expect(await spellPath(wsl, '/mnt/c/SHOP/site')).toBe('/mnt/c/Shop/Site')
})

test('two folders that differ in case alone stay two', async () => {
  const linux = on({ platform: 'linux', files: ['/home/me/Shop/a.txt', '/home/me/shop/a.txt'] })
  expect(await spellPath(linux, '/home/me/Shop')).toBe('/home/me/Shop')
  expect(await spellPath(linux, '/home/me/shop')).toBe('/home/me/shop')
})

test('what does not exist yet is spelled by the last folder that does', async () => {
  const linux = on({ platform: 'linux', files: ['/home/me/shop/a.txt'], leads: { '/link': '/home/me/shop' } })
  expect(await spellPath(linux, '/link/New/b.txt')).toBe('/home/me/shop/New/b.txt')
  expect(await spellPath(linux, '/home/me/shop/a.txt/below')).toBe('/home/me/shop/a.txt/below')
})

test('a link that leads nowhere is thrown', async () => {
  const linux = on({ platform: 'linux', files: [], leads: { '/link': null } })
  await expect(spellPath(linux, '/link')).rejects.toThrow('/link leads nowhere')
})

test('a relative path in a folder that was deleted meanwhile is thrown', async () => {
  await expect(spellPath(on({ platform: 'linux', files: [] }), 'shop/new')).rejects.toThrow('ENOENT')
})

test('a drive that is not there is thrown', async () => {
  await expect(spellPath(on(windows), 'Q:\\Shop')).rejects.toThrow('ENOENT')
})

test("a folder further down in a checkout gives the checkout's top", async () => {
  const $ = on({ ...windows, git: { 'rev-parse': '../.git\nC:/Shop\n' } })
  expect(await findWorkspace($, 'C:\\Shop\\Site')).toEqual({ path: 'C:/Shop', isInGit: true, isOnNetwork: false })
})

test('a bare repository is in git, and its path is the folder', async () => {
  const $ = on({ ...windows, git: { 'rev-parse': '.\n' } })
  expect(await findWorkspace($, 'C:\\Shop\\Site')).toEqual({ path: 'C:/Shop/Site', isInGit: true, isOnNetwork: false })
})

test('outside git, and without git, the workspace is the folder', async () => {
  const outside = { path: 'C:/Shop/Site', isInGit: false, isOnNetwork: false }
  expect(await findWorkspace(on(windows), 'C:\\Shop\\Site')).toEqual(outside)
  const git = new Error('$.process.run(git) failed to start: ENOENT')
  expect(await findWorkspace(on({ ...windows, git }), 'C:\\Shop\\Site')).toEqual(outside)
})

test('a git that does not come back is thrown, and not taken for a folder outside git', async () => {
  const git = new Error('$.process.run(git) aborted: still running after 30000ms')
  await expect(findWorkspace(on({ ...windows, git }), 'C:\\Shop\\Site')).rejects.toThrow('still running')
})

test('a network location is told by its spelling and by where a drive letter leads', async () => {
  const leads = { 'W:/shop': '\\\\server\\share\\shop' }
  const $ = on({ platform: 'windows', files: [], leads, git: { 'rev-parse': '.git\nC:/Shop\n' } })
  const found = { path: '//server/share/shop', isInGit: false, isOnNetwork: true }
  expect(await findWorkspace($, '\\\\server\\share\\shop')).toEqual(found)
  expect(await findWorkspace($, 'W:\\shop')).toEqual(found)
})

test('on Linux a doubled first separator is no network location', async () => {
  const $ = on({ platform: 'linux', files: [], leads: { '//shop': '/shop' } })
  expect(await findWorkspace($, '//shop')).toEqual({ path: '/shop', isInGit: false, isOnNetwork: false })
})

test('the branches are those here and those of a remote, each once', async () => {
  const git = { 'refs/heads': 'main\nshop-3\n', 'refs/remotes': 'HEAD\nmain\nfar-1\n' }
  expect(await listBranches(on({ ...windows, git }), 'C:/Shop')).toEqual(['main', 'shop-3', 'HEAD', 'far-1'])
})
