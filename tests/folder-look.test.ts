// What is found in a project's folder before anything is made there, and what `begin` says of it.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { WrittenThing } from '../mod/core/records.ts'
import type { Caller } from '../mod/core/types.ts'
import { lookAtFolder } from '../mod/io/folder-look.ts'
import { makeScope } from '../mod/io/scope.ts'
import { folderSection } from '../mod/ops/folder-section.ts'
import { folderTexts } from '../mod/text/folder.ts'
import { openWorkspaceTexts } from '../mod/text/open-workspace.ts'
import { workTexts } from '../mod/text/work.ts'
import { at, faultsIn, inProject, makeCaller, run, shownIn, withGit, workRecord } from './caller.ts'
import { type Given, standIn } from './engine.ts'
import { makeGit } from './git.ts'

const look = async ($: EngineInterface) =>
  lookAtFolder($, await makeScope($, run), (error) => {
    throw error
  })
/** The same for a session that runs in this folder. */
const lookIn = ($: EngineInterface, folder: string) =>
  look(standIn($, { session: { root: () => Promise.resolve(folder) } }))
const linesIn = async ($: EngineInterface, caller: Caller = 'coordinator') => {
  const scope = await makeScope($, run)
  return folderSection($).lines({ ...scope, input: {}, caller, agentId: null, origin: null, isTyped: false, notes: [] })
}
/** What a look holds of a folder with git, or of one where Git is never set up. */
const plain = { hasRepository: false, notes: [], size: null, cutAt: null, refusal: null }

const outside = 'fatal: not a git repository (or any of the parent directories): .git'

/** A folder without git, with each folder that is listed. `list` stands in for Claude Code's own. */
function outsideGit(given: Given, list?: (path: string) => unknown) {
  const engine = makeCaller(given)
  const listed: string[] = []
  const $ = standIn(engine.$, {
    process: { run: () => Promise.resolve({ exitCode: 128, stdout: '', stderr: outside }) },
    fs: {
      list: (path: string) => {
        listed.push(path)
        return list === undefined ? engine.$.fs.list(path) : list(path)
      },
    },
  })
  return { ...engine, $, listed }
}

test('with git begin says in a sentence what is not committed, each file by its name on the disk, and the look walks through nothing', async () => {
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
  const $ = standIn(project.$, {
    fs: { list },
    process: { run: start },
  })
  expect(await look($)).toEqual({ ...plain, git: 'yes' })
  // Where nothing was found, nothing is said of what to do about it.
  expect(await linesIn($)).toEqual([folderTexts.git('yes')])

  await $.fs.write('/shop/new.txt', 'the same text\n')
  await $.fs.remove('/shop/old.txt')
  project.made.run('/shop', ['add', '-A'])
  await $.fs.write('/shop/a.txt', 'changed\n')
  await $.fs.write('/shop/Für Ada.txt', '')
  const paths = ['a.txt', 'new.txt', 'old.txt', 'Für Ada.txt']
  expect((await look($)).notes).toEqual([{ kind: 'uncommitted', paths }])
  const [found, git, said] = await linesIn($)
  expect([found, git]).toEqual([folderTexts.found, folderTexts.git('yes')])
  expect(said).toContain('no Git commit yet: "a.txt", "new.txt", "old.txt", "Für Ada.txt". "Shall I build this?" says')
  expect(said).toContain('Before you change one of them, commit that file alone by its path')
  expect(listed.filter((path) => path.startsWith('/shop/'))).toEqual([])
})

test('beside a file that was renamed begin names every other one, whatever letters the old name begins with', async () => {
  const { $, made } = inProject(makeCaller({ files: { '/shop/README.md': 'the shop\n', '/shop/prices.md': 'one\n' } }))
  await $.fs.write('/shop/guide.md', 'the shop\n')
  await $.fs.remove('/shop/README.md')
  made.run('/shop', ['add', '-A'])
  await $.fs.write('/shop/prices.md', 'two\n')
  expect((await look($)).notes).toEqual([{ kind: 'uncommitted', paths: ['README.md', 'guide.md', 'prices.md'] }])
})

test('of many files in no commit begin names the first five and how many more git status shows', async () => {
  const { $, files } = inProject(makeCaller())
  const add = (count: number): void => {
    for (let one = 1; one <= count; one += 1) files.set(`/shop/${String(one).padStart(4, '0')}.txt`, '')
  }
  const five = '"0001.txt", "0002.txt", "0003.txt", "0004.txt", "0005.txt"'
  for (const [count, says] of [
    [5, five],
    [6, `${five} and 1 more, which \`git status\` shows`],
    [60, `${five} and 55 more, which \`git status\` shows`],
  ] as const) {
    add(count)
    const said = (await linesIn($)).at(-1) ?? ''
    expect([count, said]).toEqual([count, expect.stringContaining(`no Git commit yet: ${says}. "Shall I build this?" says`)])
  }
})

test('a project further down is no uncommitted file for what is changed in it, and is one once it moved to another commit', async () => {
  const { $, files, made } = inProject(makeCaller())
  files.set('/shop/parts/inner/.git', 'gitdir: elsewhere')
  for (const [state, notes] of [
    ['changed', []],
    ['moved', [{ kind: 'uncommitted', paths: ['parts/inner'] }]],
  ] as const) {
    made.submodules.set('/shop/parts/inner', state)
    expect([state, (await look($)).notes]).toEqual([state, notes])
  }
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
  const without = outsideGit({ files }, list).$
  expect((await linesIn(without)).at(-1)).toContain('projects of their own: "/shop/one/two", "/shop/one/tree". "Shall I')
  expect(await look(without)).toEqual({
    ...plain,
    git: 'no',
    notes: [{ kind: 'innerRepository', paths: ['/shop/one/two', '/shop/one/tree'] }],
    // Without what a project of its own holds, since Git leaves it out.
    size: 0,
  })
})

test('in a folder that the repository around it ignores the look names that one and says no', async () => {
  const site = '/shop/out/site'
  const { $ } = inProject(makeCaller({ files: { '/shop/.gitignore': 'out/\n', [`${site}/a.txt`]: '' } }))
  expect(await lookIn($, site)).toEqual({
    ...plain,
    git: 'no',
    notes: [{ kind: 'ignoredByOuter', outer: '/shop' }],
    size: 0,
  })
})

test('in a place where Git is never set up the look names it and walks through nothing', async () => {
  const { $, listed } = outsideGit({ files: { '/home/ada/shop/.git/HEAD': '' } })
  const notes = [{ kind: 'refusedPlace', name: 'your home folder', repository: null }]
  expect(await lookIn($, '/home/ada')).toEqual({ ...plain, git: 'no', notes })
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
    const work = { '/data/orchestra/shop/work.json': JSON.stringify(workRecord({ kind, workspace: folder })) }
    const env = { HOME: '/home/ada', XDG_DATA_HOME: '/data' }
    const { $ } = outsideGit({ platform: 'macos', env, files: { ...files, ...work } })
    expect([folder, (await lookIn($, folder)).notes]).toEqual([folder, notes])
  }
})

test('begin says how a folder without a commit gets Git, and offers none where nothing is built', async () => {
  const synced = '/home/ada/Library/CloudStorage/Dropbox/shop'
  const setUp: WrittenThing = {
    kind: 'git',
    target: '/shop/.git',
    value: null,
    work: 'shop',
    at,
    takenBack: null,
  }
  const entry = { '/data/orchestra/written/one.json': JSON.stringify(setUp) }
  const text = 'x'.repeat(2_300_000)
  const inSynced = { [`${synced}/a.txt`]: text }
  const offer = 'I set up a version history here with your yes. It is made with Git'
  for (const [name, folder, given, says, isOffered] of [
    ['no repository', '/shop', {}, 'in a hidden folder named `.git` here', true],
    ["the person's own", '/shop', { begun: true }, folderTexts.firstCommit, false],
    ['one orchestra began', '/shop', { begun: true, files: entry }, folderTexts.begun, false],
    ['one that may be synced', '/shop', { files: { '/shop/.stfolder/a': '' } }, '> Your folder may be in Syncthing.', true],
    ['a synced one', synced, { files: inSynced }, 'holds everything in it (about 3 MB; files', false],
    // The figure leaves out what the project further down holds, and the copy takes it along.
    [
      'a synced one with a project in it',
      synced,
      { files: { ...inSynced, [`${synced}/b/.git/HEAD`]: '' } },
      'holds everything in it (files',
      false,
    ],
    ['the home folder', '/home/ada', {}, '> I do not set up Git for your home folder.', false],
  ] as readonly [string, string, { begun?: true; files?: Record<string, string> }, string, boolean][]) {
    const env = { HOME: '/home/ada', XDG_DATA_HOME: '/data' }
    const files = { '/shop/a.txt': text, '/home/ada/a.txt': '', ...given.files }
    const engine = makeCaller({ platform: 'macos', env, files })
    const git = makeGit(engine.files)
    if (given.begun) git.run('/shop', ['init', '-b', 'main'])
    const { $ } = withGit(engine, git)
    const there = standIn($, { session: { root: () => Promise.resolve(folder) } })
    const said = (await linesIn(there)).join('\n')
    expect([name, said]).toEqual([name, expect.stringContaining(says)])
    expect([name, said.includes(offer)]).toEqual([name, isOffered])
    // What to do after the person's answer comes with its question, and with no other folder.
    expect([name, said.includes('> Then I stop here; nothing in your folder')]).toEqual([name, isOffered])
    expect([name, said.includes('`robocopy "<from>"')]).toEqual([name, said.includes('copy it to `')])
  }
})

test('begin says where the question whether to build puts what the person has to know of the folder', async () => {
  const said = (await linesIn(outsideGit({ files: { '/shop/a.txt': '' } }).$)).join('\n')
  const inOrder = [
    'What "Shall I build this?" is to hold stands there whole, above its five lines',
    '"Shall I build this?" holds this word for word',
    '> So that I can bring back an earlier state of your files, I set up a version history here with your yes.',
    'The option for a no says this:\n> I set nothing up and stop.',
    'A wish that needs no other question still needs this yes.',
    'After a no the reply is this:\n> Then I stop here',
  ].map((words) => said.indexOf(words))
  expect(inOrder).not.toContain(-1)
  expect(inOrder).toEqual([...inOrder].sort((one, other) => one - other))
})

/** Eight folders, one in the other, each with a file of this size, and each listed in this many milliseconds. */
function deep(size: number, wait: number) {
  const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
  const { $, listed } = outsideGit({}, async (path) => {
    await $.clock.sleep(path.startsWith('/shop/') ? wait : 0)
    const name = names[path.split('/').length - 2]
    const file = { name: 'big.zip', kind: 'file', size }
    return name === undefined ? [file] : [file, { name, kind: 'dir', size: 0 }]
  })
  return { $, count: () => listed.filter((path) => path.startsWith('/shop/')).length }
}

test('the walk stops at 7.5 GB and after 15 seconds, and begin says that not all was looked at', async () => {
  for (const [folder, count, size] of [
    [deep(100, 1), 8, null],
    [deep(2_000_000_000, 1), 3, '8 GB'],
    [deep(1_250_000, 6000), 3, '5 MB'],
  ] as const) {
    const lines = await linesIn(folder.$)
    expect([folder.count(), lines.length]).toEqual([count, size === null ? 3 : 4])
    if (size !== null) expect(lines[3]).toContain(`which holds at least ${size}.`)
  }
})

test('begin says how long and how much space Git takes from 1.1 GB on, and from 7.5 GB on offers a subfolder alone', async () => {
  // Nine files in all, and one folder in the other, so the walk goes to the end below 7.5 GB.
  for (const [size, wait, figure, isLarge, isOffered] of [
    [120_000_000, 1, 'I set up a version history here', false, true],
    [125_000_000, 1, 'takes about 1 minute and about 1.2 GB of space', true, true],
    [800_000_000, 1, 'takes about 7 minutes and about 7.2 GB of space', true, true],
    [600_000_000, 6000, 'takes at least 2 minutes and at least 2.4 GB of space', true, true],
    [900_000_000, 1, 'This folder holds about 8.1 GB, which is too much', false, false],
  ] as const) {
    const said = (await linesIn(deep(size, wait).$)).join('\n')
    expect([size, said]).toEqual([size, expect.stringContaining(figure)])
    expect([size, said.includes('Setting Git up here takes')]).toEqual([size, isLarge])
    expect([size, said.includes('I set up a version history here with your yes')]).toEqual([size, isOffered])
  }
})

test('where a folder has two peculiarities at once begin gives no two orders that exclude each other', async () => {
  const synced = '/home/ada/Library/CloudStorage/Dropbox/shop'
  const documents = '/home/ada/Documents'
  const files = { '/home/ada/shop/a.txt': '', [`${synced}/a.txt`]: '', [`${documents}/a.txt`]: '' }
  const given = { platform: 'macos', env: { HOME: '/home/ada' }, files } as const
  const without = makeCaller(given).$
  /** A folder of 9 GB, in which a file of this name stands too. */
  const large = (folder: string, name: string) => {
    const big = { name: 'big.zip', kind: 'file', size: 9_000_000_000 }
    const list = (path: string) => Promise.resolve(path === folder ? [big, { name, kind: 'file', size: 0 }] : [])
    return outsideGit(given, list).$
  }
  const install = folderTexts.install.macos
  const copy = '(recommended)'
  for (const [name, $, folder, says, never] of [
    ['home folder, git missing', without, '/home/ada', '> I do not set up Git for your home folder.', install],
    ['synced, git missing', without, synced, 'Shall I copy it to', install],
    ['synced and too large', large(synced, 'a.txt'), synced, 'This folder holds about 9 GB, which is too much', copy],
    ['maybe synced and too large', large('/shop', '.stfolder'), '/shop', 'about 9 GB, which is too much', copy],
    [
      'refused and maybe synced',
      outsideGit(given).$,
      documents,
      '> I do not set up Git for your whole Documents folder.',
      'iCloud may sync this folder',
    ],
    [
      'in a repository of the home folder',
      inProject(makeCaller(given), '/home/ada').$,
      '/home/ada/shop',
      openWorkspaceTexts.insideRefused('your home folder', '/home/ada/.git'),
      'Open the folder you mean',
    ],
  ] as const) {
    const there = standIn($, { session: { root: () => Promise.resolve(folder) } })
    const said = (await linesIn(there)).join('\n')
    expect([name, said.includes(says), said.includes(never)]).toEqual([name, true, false])
  }
})

test('where git is missing begin names what installs it on this system, and starts nothing itself', async () => {
  for (const [platform, words] of [
    ['windows', 'after it run this command:\nwinget install --id Git.Git -e --source winget\nThen end'],
    ['macos', 'after it run this command:\nxcode-select --install\nThen end'],
    ['wsl', 'lacks. The person installs it with the package program of their own system.\nThen end'],
  ] as const) {
    const { $ } = makeCaller({ platform, env: { HOME: '/home/ada', USERPROFILE: '/home/ada' } })
    const started = new Set<string>()
    // The registry is asked where the person's own folders stand and what is synced, and finds nothing.
    const start = (argv: readonly string[]) => {
      started.add(argv[0] ?? '')
      return argv[0] === 'reg' ? Promise.resolve({ exitCode: 1, stdout: '', stderr: '' }) : $.process.run(argv)
    }
    const lines = await linesIn(standIn($, { process: { run: start } }))
    expect(lines.slice(0, -1)).toEqual([folderTexts.found, folderTexts.git('missing')])
    expect(lines.at(-1)).toContain(words)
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

test('a look that breaks leaves the rest of the part standing in begin, with one fault', async () => {
  for (const broken of [
    () => Promise.reject(new Error('it broke')),
    // Longer than one call gives back.
    () => Promise.resolve({ exitCode: 0, stdout: '?? a', stderr: 'it broke', isStdoutTruncated: true }),
  ]) {
    const project = inProject(makeCaller())
    const start = (argv: readonly string[], init: object) =>
      argv.includes('status') ? broken() : project.$.process.run(argv, init)
    const $ = standIn(project.$, { process: { run: start } })
    const lines = await linesIn($, 'person')
    expect(lines.slice(0, 2)).toEqual([folderTexts.found, folderTexts.git('yes')])
    expect(lines).toHaveLength(3)
    expect(faultsIn(project)).toHaveLength(1)
    // Whoever typed the call reads the fault in its answer, and not once more beside it.
    expect(shownIn(project)).toEqual([])
  }
})
