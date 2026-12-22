// What is found in a project's folder before anything is made there, and what `begin` says of it.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Caller } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { lookAtFolder } from '../mod/io/folder-look.ts'
import { folderSection } from '../mod/ops/folder-section.ts'
import { folderTexts } from '../mod/text/folder.ts'
import { workTexts } from '../mod/text/work.ts'
import { faultsIn, inProject, makeCaller, recorded, run, shownIn } from './caller.ts'
import type { Given } from './engine.ts'

const look = async ($: EngineInterface) => lookAtFolder($, await makeScope($, run))
/** The same for a session that runs in this folder. */
const lookIn = ($: EngineInterface, folder: string) =>
  look({ ...$, session: { ...$.session, root: () => Promise.resolve(folder) } })
const linesIn = async ($: EngineInterface, caller: Caller = 'coordinator') => {
  const scope = await makeScope($, run)
  return folderSection($).lines({ ...scope, input: {}, caller, agentId: null, origin: null, isTyped: false, notes: [] })
}

const outside = 'fatal: not a git repository (or any of the parent directories): .git'

/** A folder without git, with each folder that is listed. `list` stands in for Claude Code's own. */
function outsideGit(given: Given, list?: (path: string) => unknown) {
  const engine = makeCaller(given)
  const listed: string[] = []
  const $ = {
    ...engine.$,
    process: { run: () => Promise.resolve({ exitCode: 128, stdout: '', stderr: outside }) },
    fs: {
      ...engine.$.fs,
      list: (path: string) => {
        listed.push(path)
        return list === undefined ? engine.$.fs.list(path) : list(path)
      },
    },
  } as unknown as EngineInterface
  return { ...engine, $, listed }
}

test('with git the look names what is not committed, each file by its name on the disk, and walks through nothing', async () => {
  const project = inProject(makeCaller({ files: { '/shop/old.txt': 'the same text\n', '/shop/deep/b.txt': '' } }))
  const listed: string[] = []
  const list = (path: string) => {
    listed.push(path)
    return project.$.fs.list(path)
  }
  // The person has set `status.showUntrackedFiles` to `no`, over which an option goes.
  const start = async (argv: readonly string[], init: object) => {
    const answer = await project.$.process.run(argv, init)
    const isPlain = argv.includes('status') && !argv.some((arg) => arg.startsWith('-u'))
    return isPlain ? { ...answer, stdout: answer.stdout.replace(/\?\? [^\0]*\0/g, '') } : answer
  }
  const $ = {
    ...project.$,
    fs: { ...project.$.fs, list },
    process: { run: start },
  } as unknown as EngineInterface
  expect(await look($)).toEqual({ git: 'yes', notes: [], cutAt: null, refusal: null })

  await $.fs.write('/shop/new.txt', 'the same text\n')
  await $.fs.remove('/shop/old.txt')
  project.made.run('/shop', ['add', '-A'])
  await $.fs.write('/shop/a.txt', 'changed\n')
  await $.fs.write('/shop/Für Ada.txt', '')
  const paths = ['a.txt', 'new.txt', 'Für Ada.txt']
  expect((await look($)).notes).toEqual([{ kind: 'uncommitted', paths }])
  expect(listed.filter((path) => path.startsWith('/shop/'))).toEqual([])
})

test('without git the look names each repository further down, past a folder nobody may list', async () => {
  const files = {
    '/shop/one/two/.git/HEAD': '',
    '/shop/one/two/three/.git/HEAD': '',
    '/shop/one/tree/.git': 'gitdir: /main/.git/worktrees/tree\n',
    '/shop/shut/a.txt': '',
  }
  const { $ } = makeCaller({ files })
  const list = (path: string) => (path === '/shop/shut' ? Promise.reject(new Error('EACCES')) : $.fs.list(path))
  expect(await look(outsideGit({ files }, list).$)).toEqual({
    git: 'no',
    notes: [
      { kind: 'innerRepository', path: '/shop/one/two' },
      { kind: 'innerRepository', path: '/shop/one/tree' },
    ],
    cutAt: null,
    refusal: null,
  })
})

test('in a folder that the repository around it ignores the look names that one and says no', async () => {
  const site = '/shop/out/site'
  const { $ } = inProject(makeCaller({ files: { '/shop/.gitignore': 'out/\n', [`${site}/a.txt`]: '' } }))
  expect(await lookIn($, site)).toEqual({
    git: 'no',
    notes: [{ kind: 'ignoredByOuter', outer: '/shop' }],
    cutAt: null,
    refusal: null,
  })
})

test('in a place where Git is never set up the look names it and walks through nothing', async () => {
  const { $, listed } = outsideGit({ files: { '/home/ada/shop/.git/HEAD': '' } })
  const notes = [{ kind: 'refusedPlace', name: 'your home folder' }]
  expect(await lookIn($, '/home/ada')).toEqual({ git: 'no', notes, cutAt: null, refusal: null })
  expect(listed).not.toContain('/home/ada/shop')
})

test('a folder that may be synced is noted with the way out until the person has answered, and one that is, always', async () => {
  const synced = '/home/ada/Library/CloudStorage/Dropbox/shop'
  const files = { '/shop/.stfolder/a': '', [`${synced}/a.txt`]: '', '/home/ada/Projects/shop/a.txt': '' }
  const wayOut = { kind: 'synced', copyTo: '/home/ada/Projects/shop-2' }
  // `open` asks before a work that builds, and not before one that only reads.
  for (const [folder, kind, notes] of [
    ['/shop', 'research', [{ ...wayOut, isCertain: false, service: 'Syncthing' }]],
    ['/shop', 'build', []],
    [synced, 'build', [{ ...wayOut, isCertain: true, service: 'Dropbox' }]],
  ] as const) {
    const work = { '/data/orchestra/shop/work.json': JSON.stringify({ ...recorded, kind, workspace: folder }) }
    const env = { HOME: '/home/ada', XDG_DATA_HOME: '/data' }
    const { $ } = outsideGit({ platform: 'macos', env, files: { ...files, ...work } })
    expect([folder, (await lookIn($, folder)).notes]).toEqual([folder, notes])
  }
})

test('the walk stops at 7.5 GB and after 15 seconds, and begin says that not all was looked at', async () => {
  const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
  /** Eight folders, one in the other, each with a file of this size, and each listed in this many milliseconds. */
  const deep = (size: number, wait: number) => {
    const { $, listed } = outsideGit({}, async (path) => {
      await $.clock.sleep(path.startsWith('/shop/') ? wait : 0)
      const name = names[path.split('/').length - 2]
      const file = { name: 'big.zip', kind: 'file', size }
      return name === undefined ? [file] : [file, { name, kind: 'dir', size: 0 }]
    })
    return { $, count: () => listed.filter((path) => path.startsWith('/shop/')).length }
  }
  const small = deep(100, 1)
  expect(await linesIn(small.$)).toEqual([folderTexts.found, folderTexts.git('no')])
  expect(small.count()).toBe(8)
  for (const [folder, count, size] of [
    [deep(2_000_000_000, 1), 3, '8 GB'],
    [deep(1_250_000, 6000), 3, '5 MB'],
  ] as const) {
    const lines = await linesIn(folder.$)
    expect([folder.count(), lines.length]).toEqual([count, 3])
    expect(lines[2]).toContain(`at least ${size}.`)
  }
})

test('where git is missing begin names what installs it on this system, and starts nothing itself', async () => {
  for (const [platform, words] of [
    ['windows', 'yes: winget install --id Git.Git -e --source winget'],
    ['macos', 'yes: xcode-select --install'],
    ['wsl', 'package program of their own system.'],
  ] as const) {
    const { $ } = makeCaller({ platform, env: { HOME: '/home/ada', USERPROFILE: '/home/ada' } })
    const started = new Set<string>()
    // The registry is asked where the person's own folders stand and what is synced, and finds nothing.
    const start = (argv: readonly string[]) => {
      started.add(argv[0] ?? '')
      return argv[0] === 'reg' ? Promise.resolve({ exitCode: 1, stdout: '', stderr: '' }) : $.process.run(argv)
    }
    const lines = await linesIn({ ...$, process: { run: start } } as unknown as EngineInterface)
    expect(lines.slice(0, -1)).toEqual([folderTexts.found, folderTexts.git('missing')])
    expect(lines.at(-1)).toEndWith(words)
    expect([...started].filter((program) => !['git', 'reg', 'xdg-user-dir'].includes(program))).toEqual([])
  }
})

test("over a `.git` that is half made begin gives git's words and says where it stands", async () => {
  const { $ } = outsideGit({ files: { '/.git/HEAD': '', '/shop/.git/HEAD': '' } })
  expect(await linesIn($)).toEqual([
    folderTexts.found,
    folderTexts.git('unreadable'),
    workTexts.gitRefusal(outside),
    folderTexts.damaged('/shop/.git'),
  ])
})

test('a look that breaks leaves the rest of the part standing in begin, with one fault, and stops open', async () => {
  for (const broken of [
    () => Promise.reject(new Error('it broke')),
    // Longer than one call gives back.
    () => Promise.resolve({ exitCode: 0, stdout: '?? a', stderr: 'it broke', isStdoutTruncated: true }),
  ]) {
    const project = inProject(makeCaller())
    const start = (argv: readonly string[], init: object) =>
      argv.includes('status') ? broken() : project.$.process.run(argv, init)
    const $ = { ...project.$, process: { run: start } } as unknown as EngineInterface
    const lines = await linesIn($, 'person')
    expect(lines.slice(0, 2)).toEqual([folderTexts.found, folderTexts.git('yes')])
    expect(lines).toHaveLength(3)
    expect(faultsIn(project)).toHaveLength(1)
    // Whoever typed the call reads the fault in its answer, and not once more beside it.
    expect(shownIn(project)).toEqual([])
    await expect(look($)).rejects.toThrow('it broke')
  }
})
