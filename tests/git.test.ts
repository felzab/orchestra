// The tools the tests share: the made-up git as the program calls it, links and removal in the made-up files, and the
// records of a session and an agent that have a branch. checks/git.check.ts compares the made-up git with the real one.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { recordFile } from '../mod/io/agents.ts'
import { asHelper, asWork } from '../mod/core/records.ts'
import { git } from '../mod/io/git.ts'
import { historyOf } from '../mod/io/history.ts'
import { readJson } from '../mod/io/store.ts'
import { listBranches } from '../mod/io/workspace.ts'
import { agentFiles, cutAt, data, makeCaller, me, withGit, worked } from './caller.ts'
import { makeEngine } from './engine.ts'
import { makeGit } from './git.ts'

/** The folder `/shop` with git, one commit on `main` and the branch `shop-1` checked out. */
function shopWithGit() {
  const engine = makeCaller()
  const made = makeGit(engine.files)
  for (const args of [
    ['init', '-b', 'main'],
    ['add', '-A'],
    ['commit', '-m', 'first'],
    ['switch', '-c', 'shop-1'],
  ]) {
    expect([args, made.run('/shop', args).exitCode]).toEqual([args, 0])
  }
  return { ...withGit(engine, made), made }
}

/** The exit code and the status of the folder after one call. */
async function after($: EngineInterface, folder: string, args: readonly string[]) {
  const answer = await git($, folder, args)
  const status = await git($, folder, ['status', '--porcelain'])
  return [answer === 'missing' ? answer : answer.exitCode, status === 'missing' ? status : status.stdout]
}

test('the program finds the made-up git: its branches, and a worktree with its main checkout', async () => {
  const { $, made } = shopWithGit()
  expect(await listBranches($, '/shop')).toEqual({ branches: ['main', 'shop-1'], gitRefusal: null })
  const commit = made.commitOf('main')
  expect(await historyOf($, '/shop')).toEqual({ git: 'yes', mainCheckout: null, branch: 'shop-1', commit })
  expect(await after($, '/shop', ['worktree', 'add', '-b', 'till', '/trees/till'])).toEqual([0, ''])
  expect(await historyOf($, '/trees/till')).toEqual({ git: 'yes', mainCheckout: '/shop', branch: 'till', commit })
  expect(await historyOf($, '/elsewhere')).toEqual({ git: 'no', outer: null, hasRepository: false })
})

test('a file the program writes is one git sees, and a merge brings it over', async () => {
  const { $, files } = shopWithGit()
  await git($, '/shop', ['worktree', 'add', '-b', 'till', '/trees/till'])
  await $.fs.write('/trees/till/src/till.ts', 'one\n')
  expect(await after($, '/trees/till', ['add', '-A'])).toEqual([0, 'A  src/till.ts\n'])
  expect(await after($, '/trees/till', ['-c', 'core.hooksPath=/hooks', 'commit', '-m', 'Till'])).toEqual([0, ''])
  expect(await after($, '/shop', ['merge', '--no-ff', '--no-edit', 'till'])).toEqual([0, ''])
  expect(files.get('/shop/src/till.ts')).toBe('one\n')
})

test('the paths of an add come from standard input, and a file nobody can read fails it or is passed over', async () => {
  const { $, made } = shopWithGit()
  for (const name of ['mine.txt', 'my.key', 'open.txt']) await $.fs.write(`/shop/${name}`, `${name}\n`)
  made.unreadable.add('/shop/open.txt')
  const from = ['--pathspec-from-file=-', '--pathspec-file-nul']
  const add = async (...options: readonly string[]) => {
    const answer = await git($, '/shop', ['add', '-A', ...options, ...from], {
      stdin: ':/\0:(exclude,top,literal)my.key\0',
    })
    const status = await git($, '/shop', ['status', '--porcelain'])
    return [answer === 'missing' ? answer : answer.exitCode, status === 'missing' ? status : status.stdout]
  }
  // As the real one does, seen on Windows with a file this account may not read.
  expect(await add()).toEqual([128, '?? mine.txt\n?? my.key\n?? open.txt\n'])
  expect(await add('--ignore-errors')).toEqual([1, 'A  mine.txt\n?? my.key\n?? open.txt\n'])
  made.unreadable.clear()
  expect(await add()).toEqual([0, 'A  mine.txt\nA  open.txt\n?? my.key\n'])
})

test('a file another program holds stays, and each command leaves what git leaves beside it', async () => {
  const { $, made } = shopWithGit()
  const text = (name: string): Promise<string> => $.fs.read(`/shop/${name}`).catch(() => 'gone')
  const files = () => Promise.all(['a.txt', 'gone.txt', 'held.txt', 'new.txt'].map(text))
  for (const name of ['a', 'gone', 'held']) await $.fs.write(`/shop/${name}.txt`, 'old')
  const commit = async (message: string) => {
    await git($, '/shop', ['add', '-A'])
    await git($, '/shop', ['commit', '-m', message])
  }
  await commit('old')
  await git($, '/shop', ['switch', '-c', 'side'])
  for (const name of ['a', 'held', 'new']) await $.fs.write(`/shop/${name}.txt`, 'young')
  await $.fs.remove('/shop/gone.txt')
  await commit('young')
  await git($, '/shop', ['switch', 'shop-1'])
  made.held.add('/shop/held.txt')
  const merge = ['merge', '--no-ff', '--no-edit', 'side']

  // As the real one does, seen on Windows with a file that is open for reading alone.
  expect(await after($, '/shop', merge)).toEqual([2, '?? new.txt\n'])
  expect(await files()).toEqual(['old', 'old', 'old', 'young'])
  await $.fs.remove('/shop/new.txt')
  expect(await after($, '/shop', ['switch', 'side'])).toEqual([0, ' M held.txt\n'])
  expect(await files()).toEqual(['young', 'gone', 'old', 'young'])
  made.held.clear()
  await git($, '/shop', ['checkout', '--', 'held.txt'])
  await git($, '/shop', ['switch', 'shop-1'])
  expect(await after($, '/shop', merge)).toEqual([0, ''])

  made.held.add('/shop/held.txt')
  const undone = await after($, '/shop', ['revert', '--no-edit', '-m', '1', 'HEAD'])
  expect(undone).toEqual([128, ' M a.txt\n D new.txt\n?? gone.txt\n'])
  expect(await git($, '/shop', ['revert', '--abort'])).toMatchObject({ exitCode: 128 })
  await $.fs.write('/shop/held.txt', 'mine')
  const back = ['restore', '--source=HEAD', '--staged', '--worktree', '--', 'a.txt', 'held.txt', 'new.txt']
  expect(await after($, '/shop', back)).toEqual([255, ' M held.txt\n?? gone.txt\n'])

  // One that cannot be read either stops a merge before anything is written, wherever it lies.
  made.held.clear()
  made.unreadable.add('/shop/held.txt')
  await git($, '/shop', ['switch', '-c', 'later', 'side'])
  await $.fs.write('/shop/b.txt', 'b')
  await git($, '/shop', ['add', 'b.txt'])
  await git($, '/shop', ['commit', '-m', 'b'])
  await git($, '/shop', ['switch', 'shop-1'])
  expect(await after($, '/shop', ['merge', '--no-ff', '--no-edit', 'later'])).toEqual([
    128,
    ' M held.txt\n?? gone.txt\n',
  ])
})

test('a call the made-up git does not know, or would have to guess at, throws and is no answer', async () => {
  const { $ } = shopWithGit()
  await $.fs.write('/shop/sub/a.txt', 'one\n')
  for (const [args, said, folder = '/shop'] of [
    [['stash'], 'does not know'],
    [['merge', '--squash', 'main'], 'does not know'],
    [['log', '-1', '--format=%an'], 'does not know'],
    [['status', '--porcelain', '--', 'a.txt'], 'does not know'],
    [['commit', '--allow-empty', '-m', 'one', '--', 'a.txt'], 'does not know'],
    [['commit', '--allow-empty', '-m', 'one', '-m', 'two'], 'does not know'],
    [['branch', '-D', 'main', 'till'], 'does not know'],
    [['checkout', '--', 'app/[id].txt'], '--literal-pathspecs'],
    [['restore', 'a.txt'], '--staged --worktree'],
    [['ls-files'], 'from the top', '/shop/sub'],
    [['rev-parse', '--git-path', 'MERGE_HEAD'], '--verify --quiet'],
    [['status', '--porcelain'], 'missing', '/shop/nowhere'],
    [['checkout', 'main'], 'behind "--"'],
    [['init'], 'by "-b"'],
    [['init', '-b', 'main'], 'holds one repository', '/shop/till'],
  ] as const) {
    expect([args, await git($, folder, args).catch(String)]).toEqual([args, expect.stringContaining(said)])
  }
})

test('where git would show a renamed file, or a name in quotes, a call that does not say how it reads them throws', async () => {
  const { $ } = shopWithGit()
  const lists = [
    ['status', '--porcelain'],
    ['diff', '--name-only', 'HEAD'],
    ['diff', '--numstat', 'HEAD'],
  ]
  await $.fs.write('/shop/b.txt', `${await $.fs.read('/shop/a.txt')}and more\n`)
  await $.fs.remove('/shop/a.txt')
  await git($, '/shop', ['add', '-A'])
  for (const args of lists) {
    expect([args, await git($, '/shop', args).catch(String)]).toEqual([args, expect.stringContaining('--no-renames')])
    expect(await git($, '/shop', [...args, '--no-renames'])).toMatchObject({ exitCode: 0 })
  }
  await git($, '/shop', ['commit', '-m', 'renamed'])

  await $.fs.write('/shop/ä.txt', 'one\n')
  await git($, '/shop', ['add', '-A'])
  for (const args of [...lists, ['ls-files']]) {
    expect([args, await git($, '/shop', args).catch(String)]).toEqual([args, expect.stringContaining('with "-z"')])
    expect(await git($, '/shop', [...args, '-z'])).toMatchObject({ stdout: expect.stringContaining('ä.txt\0') })
  }
  await git($, '/shop', ['commit', '-m', 'one'])
  // The status alone quotes a space too.
  await $.fs.write('/shop/a b.txt', 'one\n')
  await expect(git($, '/shop', ['status', '--porcelain'])).rejects.toThrow('with "-z"')
})

test('a link is listed as a link, read where it leads, and removed alone', async () => {
  const { $, files, links } = makeEngine({
    files: { '/real/a.txt': 'a' },
    links: { '/tree/link': '/real', '/tree/gone': null },
  })
  const listed = await $.fs.list('/tree')
  expect(listed.map(({ name, kind, isLink }) => [name, kind, isLink])).toEqual([
    ['link', 'other', true],
    ['gone', 'other', true],
  ])
  expect(await $.fs.read('/tree/link/a.txt')).toBe('a')
  expect(await $.fs.stat('/tree/link', { resolve: true })).toMatchObject({
    kind: 'dir',
    isLink: true,
    realPath: '/real',
  })
  expect(await $.fs.exists('/tree/gone')).toBe(false)
  await $.fs.remove('/tree/link')
  await $.fs.remove('/tree/gone')
  expect([links.size, files.get('/real/a.txt')]).toEqual([0, 'a'])
})

test('a folder is removed once it is empty, and not before', async () => {
  const { $ } = makeEngine({ files: { '/tree/src/till.ts': '' } })
  await expect($.fs.remove('/tree/src')).rejects.toThrow('ENOTEMPTY')
  await $.fs.remove('/tree/src/till.ts')
  expect(await $.fs.list('/tree/src')).toEqual([])
  await expect($.fs.remove('/tree')).rejects.toThrow('ENOTEMPTY')
  await $.fs.remove('/tree/src')
  await $.fs.remove('/tree')
  expect(await $.fs.exists('/tree')).toBe(false)
  await expect($.fs.remove('/tree')).rejects.toThrow('ENOENT')
})

test('the records of a session and an agent with a branch are read as the program reads its own', async () => {
  const given = { files: { ...worked(me, cutAt('0a1b2c3')).files, ...agentFiles('a7', 'S1-BUILD') } }
  const { $ } = makeCaller(given)
  const work = await readJson($, `${data}/shop/work.json`, asWork)
  const agent = await readJson($, recordFile(`${data}/shop`, 'S1-BUILD'), asHelper)
  expect(work).toMatchObject({ kind: 'found', value: { sessions: [{ isBranchOurs: true, beganAt: '0a1b2c3' }] } })
  expect(agent).toMatchObject({ kind: 'found', value: { branch: 'worktree-agent-a7', state: 'running' } })
})
