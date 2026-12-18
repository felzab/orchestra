import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import { findWorkspace, listBranches, spellPath } from '../mod/io/workspace.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { callOf, makeCaller, run } from './caller.ts'
import { makeEngine } from './engine.ts'

interface Computer {
  readonly platform: 'windows' | 'macos' | 'wsl' | 'linux'
  readonly files: readonly string[]
  /** Where a path leads that is not spelled as its folder was made, or `null` for a link that leads nowhere. */
  readonly leads?: Readonly<Record<string, string | null>>
  /** What git prints for its first word, or the error that stops it. Without any the folder lies outside git. */
  readonly git?: Readonly<Record<string, string>> | Error
  /** What git says where it refuses to read the folder. */
  readonly refusal?: string
}

/** Adds links and git to the made-up `$`, and fails for a network location as Claude Code does. */
function on(computer: Computer): EngineInterface {
  const { $ } = makeEngine({
    files: Object.fromEntries(computer.files.map((file) => [file, ''])),
    platform: computer.platform,
  })
  const stat = (path: string) => {
    if (computer.platform === 'windows' && /^[\\/]{2}/.test(path))
      return Promise.reject(new Error(`$.fs.stat: ${path} refused: a network location is not reached from here`))
    const lead = computer.leads?.[path]
    if (lead === null) return Promise.resolve({ kind: 'other', size: 0, mtimeMs: 0, isLink: true })
    if (lead !== undefined) return Promise.resolve({ kind: 'dir', size: 0, mtimeMs: 0, isLink: false, realPath: lead })
    return $.fs.stat(path)
  }
  const run = ([, question = '', ...rest]: readonly string[]) => {
    if (computer.git instanceof Error) return Promise.reject(computer.git)
    const all = computer.git?.[question]
    // Of the branches only those that were asked for.
    const lines = all?.split(/(?<=\n)/).filter((line) => rest.some((asked) => line.startsWith(`${asked}/`)))
    const stdout = question === 'for-each-ref' ? lines?.join('') : all
    const isWhole = question === 'rev-parse' ? stdout?.trimEnd().includes('\n') : stdout !== undefined
    const outside = 'fatal: not a git repository (or any of the parent directories): .git\n'
    const stderr =
      stdout === undefined ? (computer.refusal ?? outside) : 'fatal: this operation must be run in a work tree\n'
    return Promise.resolve({ exitCode: isWhole ? 0 : 128, stdout: stdout ?? '', stderr: isWhole ? '' : stderr })
  }
  // In WSL a Windows drive lists a folder in whatever case it is asked for.
  const list = (path: string) => {
    const folders = computer.files.map((file) => file.slice(0, path.length))
    const made = folders.find((folder) => folder.toLowerCase() === path.toLowerCase())
    return $.fs.list(computer.platform === 'wsl' ? (made ?? path) : path)
  }
  return {
    ...$,
    fs: { ...$.fs, stat, list },
    process: { run },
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

test('dots in what does not exist yet are read, and never lead to a second spelling', async () => {
  const linux = on({ platform: 'linux', files: ['/home/me/shop/a.txt'] })
  for (const spelling of ['new/./b.txt', 'new/a/../b.txt', 'new/../new//b.txt'])
    expect(await spellPath(linux, `/home/me/shop/${spelling}`)).toBe('/home/me/shop/new/b.txt')
  expect(await spellPath(linux, '/home/me/shop/new/..')).toBe('/home/me/shop')
  expect(await spellPath(linux, '/home/me/shop/new/../../other/b.txt')).toBe('/home/me/other/b.txt')
  expect(await spellPath(linux, '/home/me/shop/new/../../../../../b.txt')).toBe('/b.txt')
  expect(await spellPath(on(windows), 'C:\\Shop\\Site\\new\\..\\..\\..\\..\\b.txt')).toBe('C:/b.txt')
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

/** The seconds of the clock that a call takes to end, or `null` where it has not after three minutes. */
async function secondsOf($: EngineInterface, call: Promise<unknown>): Promise<number | null> {
  const start = await $.clock.now()
  const ends: number[] = []
  const note = async () => {
    ends.push(await $.clock.now())
  }
  void call.then(note, note)
  for (let second = 0; second < 180; second += 1) {
    // A digest is waited for, since an operation waits for one too, which a chain of promises alone never lets through.
    for (let turn = 0; turn < 20; turn += 1) await keyOf('/shop')
    if (ends.length > 0) break
    await $.clock.sleep(1000)
  }
  const [end = null] = ends
  return end === null ? null : (end - start) / 1000
}

const never = () => new Promise<never>(() => undefined)

test('folders that never list what they hold cost 20 seconds together, and each name stays as it was resolved', async () => {
  const top = '/home/me/shop'
  const computer = on({ platform: 'linux', files: [`${top}/a.txt`], git: { 'rev-parse': `.git\n${top}\n` } })
  const $ = { ...computer, fs: { ...computer.fs, list: never } }
  const found = findWorkspace($, top)
  expect(await secondsOf($, found)).toBe(20)
  expect((await found).path).toBe(top)
})

test('a folder that does not even say what it is ends the call after 20 seconds with its name', async () => {
  const computer = on({ platform: 'linux', files: ['/home/me/shop/a.txt'] })
  const $ = { ...computer, fs: { ...computer.fs, stat: never } }
  const spelled = spellPath($, '/home/me/shop')
  expect(await secondsOf($, spelled)).toBe(20)
  await expect(spelled).rejects.toThrow('/home/me/shop')
})

test('begin ends where no folder ever lists what it holds', async () => {
  const engine = makeCaller()
  const $ = { ...engine.$, fs: { ...engine.$.fs, list: never } }
  const ended = answerCall($, makeRegistry($), callOf('begin', 'person'), run)
  expect(await secondsOf($, ended)).not.toBeNull()
  expect((await ended).exitCode).toBe(1)
})

const checkout = { path: 'C:/Shop/Site', isInGit: true, gitRefusal: null, isOnNetwork: false }

test("a folder further down in a checkout gives the checkout's top", async () => {
  const $ = on({ ...windows, git: { 'rev-parse': '../.git\nC:/Shop\n' } })
  expect(await findWorkspace($, 'C:\\Shop\\Site')).toEqual({ ...checkout, path: 'C:/Shop' })
})

test('a bare repository is in git, and its path is the folder', async () => {
  const $ = on({ ...windows, git: { 'rev-parse': '.\n' } })
  expect(await findWorkspace($, 'C:\\Shop\\Site')).toEqual(checkout)
})

test('outside git, and without git, the workspace is the folder', async () => {
  const outside = { ...checkout, isInGit: false }
  expect(await findWorkspace(on(windows), 'C:\\Shop\\Site')).toEqual(outside)
  const git = new Error('$.process.run(git) failed to start: ENOENT')
  expect(await findWorkspace(on({ ...windows, git }), 'C:\\Shop\\Site')).toEqual(outside)
})

const refusals = [
  "fatal: detected dubious ownership in repository at 'C:/Shop'\nTo add an exception for this directory, call:",
  'fatal: bad config line 1 in file .git/config',
  'fatal: not a git repository: C:/Shop/Site/../gone/.git/worktrees/x',
]
for (const refusal of refusals) {
  test(`what git refuses does not pass for a folder outside git: ${refusal.slice(7, 40)}`, async () => {
    const $ = on({ ...windows, refusal: `${refusal}\n` })
    expect(await findWorkspace($, 'C:\\Shop\\Site')).toEqual({ ...checkout, gitRefusal: refusal })
    expect(await listBranches($, 'C:/Shop')).toEqual({ branches: [], gitRefusal: refusal })
  })
}

test('outside git there are no branches, and git refuses nothing', async () => {
  expect(await listBranches(on(windows), 'C:/Shop')).toEqual({ branches: [], gitRefusal: null })
})

test('git is asked for its words untranslated', async () => {
  const asked: unknown[] = []
  const $ = on(windows)
  const run = (argv: readonly string[], given: unknown) => {
    asked.push(given)
    return $.process.run(argv)
  }
  await findWorkspace({ ...$, process: { run } } as unknown as EngineInterface, 'C:\\Shop\\Site')
  expect(asked).toEqual([{ cwd: 'C:/Shop/Site', env: { LC_ALL: 'C' } }])
})

test('a git that does not come back is thrown, and not taken for a folder outside git', async () => {
  const git = new Error('$.process.run(git) aborted: still running after 30000ms')
  await expect(findWorkspace(on({ ...windows, git }), 'C:\\Shop\\Site')).rejects.toThrow('still running')
})

test('a network location is told by its spelling and by where a drive letter leads', async () => {
  const leads = { 'W:/shop': '\\\\server\\share\\shop' }
  const $ = on({ platform: 'windows', files: [], leads, git: { 'rev-parse': '.git\nC:/Shop\n' } })
  const found = { path: '//server/share/shop', isInGit: false, gitRefusal: null, isOnNetwork: true }
  expect(await findWorkspace($, '\\\\server\\share\\shop')).toEqual(found)
  expect(await findWorkspace($, 'W:\\shop')).toEqual(found)
})

test('on Linux a doubled first separator is no network location', async () => {
  const $ = on({ platform: 'linux', files: [], leads: { '//shop': '/shop' } })
  expect(await findWorkspace($, '//shop')).toEqual({ ...checkout, path: '/shop', isInGit: false })
})

test('the branches are those here and those of a remote, each once', async () => {
  const refs = ['heads/main', 'heads/side/way', 'remotes/origin/HEAD', 'remotes/origin/main', 'remotes/origin/far/1']
  const git = { 'for-each-ref': refs.map((ref) => `refs/${ref}\n`).join('') }
  const branches = ['main', 'side/way', 'HEAD', 'far/1']
  expect(await listBranches(on({ ...windows, git }), 'C:/Shop')).toEqual({ branches, gitRefusal: null })
})
