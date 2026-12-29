// Where a work can be built, and what has to be settled there first.
import { expect, test } from 'claude-code/testing'
import { judgeFolder, wordGitSetUp } from '../mod/io/folder.ts'
import { folderTexts } from '../mod/text/folder.ts'
import { data, inProject, makeCaller, workRecord } from './caller.ts'
import { type Given, standIn } from './engine.ts'

type Answer = readonly [exitCode: number, printed: string]

/** The folder `root`, on whose computer each program answers as `answers` says of its whole command. Any other finds nothing. */
function folder(root: string, given: Given = {}, answers: (command: string) => Answer | undefined = () => undefined) {
  const engine = makeCaller({ root, ...given, files: { [`${root}/a.txt`]: 'a', ...given.files } })
  const run = (argv: readonly string[]) => {
    const [exitCode, text] = answers(argv.join(' ')) ?? [128, 'fatal: not a git repository (or any of the parent directories): .git']
    return Promise.resolve({ exitCode, stdout: exitCode === 0 ? text : '', stderr: exitCode === 0 ? '' : text })
  }
  return standIn(engine.$, { process: { run } })
}

const { places } = folderTexts

test('nothing is built in the home folder, a whole drive, or Desktop, Documents and Downloads, wherever these were moved', async () => {
  const windows = { platform: 'windows', env: { USERPROFILE: 'C:/Users/ada' }, files: { 'C:/Users/ada/a.txt': '' } } as const
  const moved = (command: string): Answer | undefined =>
    command.includes('User Shell Folders') && command.endsWith(' D:\\papers') ? [0, '    Personal    REG_EXPAND_SZ    D:\\papers'] : undefined
  const cases: [string, string, Given, typeof moved?][] = [
    ['/home/ada', places.home, {}],
    ['/home/ada/Desktop', places.movable('Desktop'), {}],
    ['/home/ada/Schreibtisch', places.movable('Desktop'), {}, (command) => (command === 'xdg-user-dir DESKTOP' ? [0, '/home/ada/Schreibtisch\n'] : undefined)],
    ['/Volumes/stick', places.root, { platform: 'macos' }],
    ['D:/', places.root, windows],
    ['D:/papers', places.movable('Documents'), windows, moved],
  ]
  for (const [root, place, given, answers] of cases) {
    const $ = folder(root, given, answers)
    expect([root, await judgeFolder($, root)]).toEqual([root, { kind: 'refused', why: folderTexts.refusedPlace(place) }])
  }
  // The opened folder lies further down, in a repository whose top is the home folder.
  const $ = folder('/home/ada/notes')
  expect(await judgeFolder($, '/home/ada')).toEqual({ kind: 'refused', why: folderTexts.insideRefused(places.home, '/home/ada') })
  expect((await judgeFolder($, '/home/ada/notes')).kind).toBe('needsGit')
})

test('a synced folder is offered a copy at a free place, and a mere trace of a service only until the person says no', async () => {
  const work = (kind: 'build' | 'question') => ({
    [`${data}/works/shop/work.json`]: JSON.stringify(workRecord({ folder: '/sync/shop', kind })),
  })
  const trace = { '/sync/.stfolder/x': '', '/home/ada/Projects/shop/a.txt': '' }
  const $ = folder('/sync/shop', { files: trace })
  const stand = await judgeFolder($, '/sync/shop')
  expect(stand.kind).toBe('unsettled')
  for (const part of ['may be in Syncthing', '/home/ada/Projects/shop-2', 'notSynced']) expect(JSON.stringify(stand)).toContain(part)
  expect((await judgeFolder($, '/sync/shop', true)).kind).toBe('needsGit')
  // They said it before the last work that was built here.
  expect((await judgeFolder(folder('/sync/shop', { files: { ...trace, ...work('build') } }), '/sync/shop')).kind).toBe('needsGit')
  expect((await judgeFolder(folder('/sync/shop', { files: { ...trace, ...work('question') } }), '/sync/shop')).kind).toBe('unsettled')

  const mac = { platform: 'macos' } as const
  const windows = { platform: 'windows', env: { USERPROFILE: 'C:/Users/ada' }, files: { 'C:/Users/ada/a.txt': '' } } as const
  const root = 'C:/Users/ada/OneDrive/shop'
  for (const [service, at, given, answers] of [
    ['iCloud Drive', '/home/ada/Library/Mobile Documents/com~apple~CloudDocs/shop', mac],
    ['Dropbox', '/home/ada/Library/CloudStorage/Dropbox-Home/shop', mac],
    [
      'OneDrive',
      root,
      windows,
      (command: string): Answer | undefined =>
        command.endsWith(' C:\\Users\\ada\\OneDrive') ? [0, 'HKEY_LOCAL_MACHINE\\X\\SyncRootManager\\OneDrive!S-1!Personal'] : undefined,
    ],
  ] as const) {
    const certain = await judgeFolder(folder(at, given, answers), at, true)
    expect([service, certain.kind]).toEqual([service, 'unsettled'])
    expect(JSON.stringify(certain)).toContain(`${service} syncs this folder.`)
  }
  const desk = '/home/ada/Desktop/shop'
  expect(JSON.stringify(await judgeFolder(folder(desk, mac), desk))).toContain('may be in iCloud')
  expect((await judgeFolder(folder(desk, mac), desk, true)).kind).toBe('needsGit')
})

test('a missing Git, one that refuses and a damaged one are told apart from a folder that has none yet', async () => {
  for (const [platform, how] of [
    ['windows', 'winget install'],
    ['macos', 'xcode-select --install'],
    ['wsl', 'package program'],
  ] as const) {
    const env = { HOME: '/home/ada', USERPROFILE: '/home/ada' }
    const { $ } = makeCaller({ platform, env, files: { '/home/ada/a.txt': '' } })
    const run = ([program = '']: readonly string[]) =>
      program === 'git' ? Promise.reject(new Error('$.process.run(git) failed to start: ENOENT')) : Promise.resolve({ exitCode: 1, stdout: '' })
    const stand = await judgeFolder(standIn($, { process: { run } }), '/shop')
    expect([platform, stand.kind, JSON.stringify(stand).includes(how)]).toEqual([platform, 'unsettled', true])
  }
  const damaged = await judgeFolder(folder('/shop', { files: { '/shop/.git/HEAD': '' } }), '/shop')
  expect([damaged.kind, JSON.stringify(damaged).includes('/shop/.git')]).toEqual(['refused', true])
  const words = "fatal: detected dubious ownership in repository at '/shop'"
  const foreign = await judgeFolder(folder('/shop', {}, () => [128, words]), '/shop')
  expect(foreign).toEqual({ kind: 'refused', why: folderTexts.unreadable(words, null) })
  const { $, made } = inProject(makeCaller())
  expect(await judgeFolder($, '/shop')).toEqual({ kind: 'ready' })
  made.run('/shop', ['update-ref', '-d', 'refs/heads/main', made.commitOf('main') ?? ''])
  expect(await judgeFolder($, '/shop')).toEqual({ kind: 'needsGit' })
})

test('the yes to Git names the size and the time of a large folder, its inner projects, and none of a small one', async () => {
  const sized = (size: number, count: number) => {
    const { $ } = makeCaller({ files: { '/shop/inner/.git/HEAD': '', '/shop/inner/b.txt': '' } })
    const { list } = $.fs
    const film = { name: '', kind: 'file', size, mtimeMs: 0, isLink: false }
    const films = Array.from({ length: count }, (_, index) => ({ ...film, name: `film-${String(index)}` }))
    return standIn($, { fs: { list: async (path: string) => [...(await list(path)), ...(path === '/shop' ? films : [])] } })
  }
  const small = await wordGitSetUp(sized(5, 1), '/shop')
  expect([small.includes('I also set up Git here'), small.includes('minute'), small.includes('"/shop/inner"')]).toEqual([true, false, true])
  expect(await wordGitSetUp(sized(90_000_000, 25), '/shop')).toContain('about 2 minutes and about 2.3 GB')
  // What GitHub takes no more stays out of the commit, and so out of the time.
  expect(await wordGitSetUp(sized(900_000_000, 25), '/shop')).toBe(small)
  expect(await wordGitSetUp(sized(90_000_000, 90), '/shop')).toContain('too much for Git')
})
