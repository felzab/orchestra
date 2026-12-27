// The made-up git of the tests throws where it would have to guess, so that no test passes on an answer git never gives.
// The five files `checks/git-*.check.ts` compare each answer it does give with the real one, but for a file that cannot be
// read or replaced.
import { expect, test } from 'claude-code/testing'
import { git } from '../mod/io/git.ts'
import { inProject, makeCaller } from './caller.ts'

test('a call the made-up git does not know, or would have to guess at, throws and is no answer', async () => {
  const { $ } = inProject(makeCaller())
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
  const { $ } = inProject(makeCaller())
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

test('where a file cannot be read or replaced each command ends, and leaves the others, as the real one does on Windows', async () => {
  const { $, made } = inProject(makeCaller({ files: { '/shop/held.txt': 'old' } }))
  const after = async (...args: readonly string[]) => {
    const answers = [await git($, '/shop', args), await git($, '/shop', ['status', '--porcelain'])]
    return answers.map((answer) => (answer === 'missing' ? answer : [answer.exitCode, answer.stdout]))
  }
  await git($, '/shop', ['switch', '-c', 'side'])
  for (const name of ['held', 'new']) await $.fs.write(`/shop/${name}.txt`, 'young')
  await git($, '/shop', ['add', '-A'])
  await git($, '/shop', ['commit', '-m', 'young'])
  await git($, '/shop', ['switch', 'main'])
  const merge = ['merge', '--no-ff', '--no-edit', 'side']

  made.held.add('/shop/held.txt')
  expect(await after(...merge)).toEqual([
    [2, ''],
    [0, '?? new.txt\n'],
  ])
  await $.fs.write('/shop/held.txt', 'mine')
  expect(await after('restore', '--source=HEAD', '--staged', '--worktree', '--', 'held.txt')).toEqual([
    [255, ''],
    [0, ' M held.txt\n?? new.txt\n'],
  ])
  made.held.clear()
  made.unreadable.add('/shop/held.txt')
  expect((await after(...merge))[0]).toEqual([128, ''])
  expect(await after('add', '-A', '--ignore-errors')).toEqual([
    [1, ''],
    [0, ' M held.txt\nA  new.txt\n'],
  ])
})
