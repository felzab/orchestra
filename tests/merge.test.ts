// How the checkout follows to a newer commit of its base: what that leaves of the person's own changes, and what is put
// back where it stops.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { bringIn } from '../mod/io/merge.ts'
import { makeCaller, withGit } from './caller.ts'
import { makeGit } from './git.ts'

/** Another checkout, in which the newer commits are made. */
const other = '/newer'

/** What Claude Code rejects a call with whose time is over. */
const late = 'orchestra: $.process.run(git) aborted: still running after 600000ms'

type Files = Readonly<Record<string, string | null>>

/** The branch main checked out in /shop with these files in its one commit, and beside it the newer one with `newer`. */
function project(first: Files, newer: Files) {
  const made = makeCaller({ files: { '/shop/a.txt': 'a\n' } })
  const git = makeGit(made.files)
  const { files } = made
  const commit = (folder: string, changes: Files): void => {
    for (const [path, text] of Object.entries(changes)) {
      if (text === null) files.delete(`${folder}/${path}`)
      else files.set(`${folder}/${path}`, text)
    }
    git.run(folder, ['add', '-A'])
    git.run(folder, ['commit', '-m', 'Work'])
  }
  git.run('/shop', ['init', '-b', 'main'])
  commit('/shop', first)
  git.run('/shop', ['worktree', 'add', '-b', 'newer', other])
  commit(other, newer)
  const engine = withGit(made, git)
  /** Each step forward that was asked for, with a setting and its options. */
  const steps: (readonly string[])[] = []
  /** What happens once git has ended the step, before the program hears of it. What it throws ends the call. */
  const after: { step: () => void } = { step: () => undefined }
  /** What git answers a look at what is changed with, where a test says so. */
  const status: { answer: object | null } = { answer: null }
  const run = async (argv: readonly string[], init: { readonly cwd?: string }) => {
    if (argv.includes('status') && status.answer !== null) return status.answer
    const answer = await engine.$.process.run(argv, init)
    if (argv.includes('merge')) {
      steps.push(argv.slice(argv.indexOf('merge') - 2))
      after.step()
    }
    return answer
  }
  const $ = { ...engine.$, process: { run } } as unknown as EngineInterface
  const commits = { tip: git.commitOf('main') ?? '', commit: git.commitOf('newer') ?? '' }
  return {
    ...{ files, git, commit, after, status, steps, commits },
    bringIn: () => bringIn($, { folder: '/shop', branch: 'main', ...commits }),
    /** The branch, the tip, what git names as changed, and every file, so that a step which leaves anything behind differs. */
    state: () => ({
      branch: git.run('/shop', ['branch', '--show-current']).stdout,
      tip: git.run('/shop', ['rev-parse', 'HEAD']).stdout,
      status: git.run('/shop', ['status', '--porcelain', '-z', '-uall', '--no-renames']).stdout,
      files: [...files].filter(([path]) => path.startsWith('/shop/')).sort(),
      isOpen: git.run('/shop', ['rev-parse', '--verify', '--quiet', 'MERGE_HEAD']).exitCode === 0,
    }),
  }
}

type Project = ReturnType<typeof project>

test('the checkout follows beside all that the person changed, without a merge that git would have to make', async () => {
  const names = ['own', 'staged', 'half', 'gone', 'held']
  const made = project({ 'a.txt': 'a\n', ...Object.fromEntries(names.map((name) => [`${name}.txt`, 'was\n'])) }, { 'a.txt': 'till\n' })
  const { files, git, steps, commits } = made
  for (const name of ['staged', 'half']) files.set(`/shop/${name}.txt`, 'staged\n')
  git.run('/shop', ['add', '-A'])
  for (const name of ['own', 'half', 'held', 'new']) files.set(`/shop/${name}.txt`, 'unsaved\n')
  files.delete('/shop/gone.txt')
  // A document that is open in another program.
  git.held.add('/shop/held.txt')
  const ofPerson = () => [made.state().status, ...[...names, 'new'].map((name) => files.get(`/shop/${name}.txt`))]
  const was = ofPerson()

  expect(await made.bringIn()).toEqual({ kind: 'goes', said: [] })
  expect([git.commitOf('main'), files.get('/shop/a.txt')]).toEqual([commits.commit, 'till\n'])
  expect(ofPerson()).toEqual(was)
  // A merge that makes a commit resets files of the person's where it fails.
  expect(steps).toEqual([['-c', 'merge.autoStash=false', 'merge', '--ff-only', '--no-overwrite-ignore', commits.commit]])
})

test("where a held file stops the checkout half way, git's files go back and nobody else's do", async () => {
  const names = ['a.txt', 'changed.txt', 'gone.txt', 'met.txt', 'own.txt']
  const made = project(Object.fromEntries(names.map((name) => [name, 'was\n'])), {
    ...{ 'a.txt': 'b\n', 'changed.txt': 'b\n', 'gone.txt': null, 'met.txt': 'b\n', 'new/one.txt': 'one\n' },
  })
  const { git, files, after, state } = made
  const listed = (stopped: Awaited<ReturnType<Project['bringIn']>>) => (stopped.kind === 'stops' ? stopped.text.match(/^- .*$/gm) : null)
  files.set('/shop/own.txt', 'unsaved\n')
  const before = state()
  git.held.add('/shop/a.txt')
  expect(await made.bringIn()).toMatchObject({ kind: 'stops', text: expect.stringContaining('Another program holds /shop/a.txt open') })
  expect(state()).toEqual(before)

  // Somebody saves one of them in the moment after git wrote it.
  after.step = () => files.set('/shop/met.txt', 'mine\n')
  expect(listed(await made.bringIn())).toEqual(['- met.txt'])
  expect(files.get('/shop/met.txt')).toBe('mine\n')
  files.set('/shop/met.txt', 'was\n')
  expect(state()).toEqual(before)

  // The same of a new one, which git would meet at the next try.
  after.step = () => files.set('/shop/new/one.txt', 'written by somebody else meanwhile\n')
  expect(listed(await made.bringIn())).toEqual(['- /shop/new/one.txt'])
  expect(files.get('/shop/new/one.txt')).toBe('written by somebody else meanwhile\n')
  files.delete('/shop/new/one.txt')
  expect(state()).toEqual(before)

  // One that git wrote is held by now, so it cannot go back.
  after.step = () => git.held.add('/shop/changed.txt')
  const left = await made.bringIn()
  expect(left).toMatchObject({ kind: 'stops', text: expect.stringContaining('checkout -- <path>') })
  expect(listed(left)).toEqual(['- changed.txt'])

  git.held.clear()
  after.step = () => undefined
  git.run('/shop', ['checkout', '--', 'changed.txt'])
  expect((await made.bringIn()).kind).toBe('goes')
  expect([files.get('/shop/a.txt'), files.get('/shop/own.txt')]).toEqual(['b\n', 'unsaved\n'])
})

test('where git does not say whole what is changed, that is never taken for nothing', async () => {
  const refused = { exitCode: 128, stdout: '', stderr: 'fatal: index file corrupt\n' }
  const cut = { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: true }
  for (const [answer, words] of [
    [refused, 'index file corrupt'],
    [cut, 'cannot list them all'],
  ] as const) {
    // Before the step the checkout stays.
    const made = project({ 'a.txt': 'was\n', 'b.txt': 'was\n' }, { 'a.txt': 'new\n', 'b.txt': null })
    const before = made.state()
    made.status.answer = answer
    expect(await made.bringIn()).toMatchObject({ kind: 'stops', text: expect.stringContaining(words) })
    expect([made.steps, made.state()]).toEqual([[], before])
    // Behind a step that stopped half way nobody says that all is put back.
    made.status.answer = null
    made.git.held.add('/shop/a.txt')
    made.after.step = () => (made.status.answer = answer)
    await expect(made.bringIn()).rejects.toThrow(words)
    // Behind one that went through each file is named that was to go and stands there.
    made.git.held.clear()
    made.status.answer = null
    made.after.step = () => {
      made.files.set('/shop/b.txt', 'was\n')
      made.status.answer = answer
    }
    expect(await made.bringIn()).toMatchObject({ kind: 'goes', said: [expect.stringContaining('- b.txt')] })
  }
})

test('the checkout is not moved over what the person has there, and the answer says why', async () => {
  const cases: readonly (readonly [string, (made: Project) => unknown])[] = [
    // It holds what comes there too, so only that it stood there before keeps it.
    ['new.txt', ({ files }) => files.set('/shop/new.txt', 'new\n')],
    ['a.txt', ({ files }) => files.set('/shop/a.txt', 'b\n')],
    [
      'new.txt',
      ({ files }) => {
        files.set('/shop/.git/info/exclude', 'new.txt\n')
        files.set('/shop/new.txt', 'mine\n')
      },
    ],
    [
      'marked for the next commit (staged). Commit that one first, without naming a file.',
      ({ git, files }) => {
        files.set('/shop/a.txt', 'mine\n')
        git.run('/shop', ['add', 'a.txt'])
        files.set('/shop/a.txt', 'mine, later\n')
      },
    ],
    // That branch would move without a word, since it begins at the same commit.
    ['"side"', ({ git }) => git.run('/shop', ['switch', '-c', 'side'])],
    ['got another commit', ({ commit }) => { commit('/shop', { 'later.txt': 'later\n' }) }],
    [
      'git revert --quit',
      (made) => {
        const { git, commit, files, commits } = made
        commit('/shop', { 'b.txt': 'one\n' })
        commit('/shop', { 'b.txt': 'two\n' })
        git.run('/shop', ['revert', '--no-edit', 'HEAD~1'])
        files.set('/shop/b.txt', 'settled\n')
        git.run('/shop', ['add', 'b.txt'])
        commits.tip = git.commitOf('main') ?? ''
      },
    ],
    [
      'Git stopped with these words:',
      (made) => {
        const { git, commit, commits } = made
        git.run('/shop', ['switch', '-c', 'side'])
        commit('/shop', { 'b.txt': 'one\n' })
        git.run('/shop', ['switch', 'main'])
        commit('/shop', { 'b.txt': 'two\n' })
        commits.tip = git.commitOf('main') ?? ''
        git.run('/shop', ['merge', '--no-ff', '--no-edit', 'side'])
      },
    ],
  ]
  for (const [says, begin] of cases) {
    const made = project({ 'a.txt': 'a\n', 'b.txt': 'b\n' }, { 'a.txt': 'b\n', 'new.txt': 'new\n' })
    begin(made)
    const open = () => made.git.run('/shop', ['rev-parse', '--verify', 'REVERT_HEAD']).exitCode
    const before = [made.state(), open()]
    expect([says, await made.bringIn()]).toEqual([says, { kind: 'stops', text: expect.stringContaining(says) }])
    expect([says, made.state(), open()]).toEqual([says, ...before])
  }
})

test('a fault in the call stays a fault, once what git had begun is put back', async () => {
  const made = project({ 'a.txt': 'a\n', 'b.txt': 'b\n' }, { 'a.txt': 'b\n', 'b.txt': 'c\n', 'new.txt': 'new\n' })
  made.git.held.add('/shop/b.txt')
  made.after.step = () => {
    throw new Error('planted')
  }
  const before = made.state()
  await expect(made.bringIn()).rejects.toThrow('planted')
  expect(made.state()).toEqual(before)
})

test('a step whose commit stands is made, and an old file that another program holds is named', async () => {
  const made = project({ 'a.txt': 'a\n', 'old/a.txt': 'a\n' }, { 'old/a.txt': null, 'new.txt': 'new\n' })
  made.git.held.add('/shop/old/a.txt')
  // As where the hook `post-merge` does not end, which git runs behind the commit.
  made.after.step = () => {
    throw new Error(late)
  }
  expect(await made.bringIn()).toMatchObject({ kind: 'goes', said: [expect.stringContaining('- old/a.txt')] })
  expect(made.files.get('/shop/new.txt')).toBe('new\n')
})
