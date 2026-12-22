// The two merges of a landing: what each leaves in the checkout, in the agent's tree and in its record.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { mergeInTree, mergeLast } from '../mod/io/merge.ts'
import { agentFiles, data, landingOf, makeCaller, withGit } from './caller.ts'
import { makeGit } from './git.ts'

const tree = '/shop/.claude/worktrees/agent-a7'
const branch = 'worktree-agent-a7'
const record = `${data}/shop/agents/S1-BUILD.json`

/** What Claude Code rejects a call with whose time is over. */
const late = 'orchestra: $.process.run(git) aborted: still running after 600000ms'

type Files = Readonly<Record<string, string | null>>

/** The session's branch checked out in /shop and the agent's tree beside it, both at one commit of these files. */
async function project(files: Files) {
  const made = makeCaller({ files: { ...agentFiles('a7', 'S1-BUILD'), '/shop/a.txt': 'a\n' } })
  const git = makeGit(made.files)
  const commit = (folder: string, changes: Files): void => {
    for (const [path, text] of Object.entries(changes)) {
      if (text === null) made.files.delete(`${folder}/${path}`)
      else made.files.set(`${folder}/${path}`, text)
    }
    git.run(folder, ['add', '-A'])
    git.run(folder, ['commit', '-m', 'Work'])
  }
  git.run('/shop', ['init', '-b', 'shop-1'])
  made.files.set('/shop/.git/info/exclude', '.claude/\n')
  commit('/shop', files)
  git.run('/shop', ['worktree', 'add', '-b', branch, tree])
  const engine = withGit(made, git)

  /** Each merge and each step forward that was asked for: its folder, a setting and its options. */
  const merges: (readonly string[])[] = []
  /**
   * What happens once git has ended a merge that makes a commit, or a step forward of the checkout, before the program
   * hears of it. What it throws ends the call.
   */
  const after: { merge: () => void; step: () => void } = { merge: () => undefined, step: () => undefined }
  const run = async (argv: readonly string[], init: { readonly cwd?: string }) => {
    const answer = await engine.$.process.run(argv, init)
    if (argv.includes('merge') && !argv.includes('--abort')) {
      merges.push([init.cwd ?? '', ...argv.slice(argv.indexOf('merge') - 2)])
      if (argv.includes('--ff-only')) after.step()
      else after.merge()
    }
    return answer
  }
  const $ = { ...engine.$, process: { run } } as unknown as EngineInterface
  /** The branch, the tip, what git names as changed, and every file, so that a merge which leaves anything behind differs. */
  const stateOf = (folder: string) => ({
    branch: git.run(folder, ['branch', '--show-current']).stdout,
    tip: git.run(folder, ['rev-parse', 'HEAD']).stdout,
    status: git.run(folder, ['status', '--porcelain', '-z', '-uall', '--no-renames']).stdout,
    files: [...made.files].filter(([path]) => path.startsWith(`${folder}/`)).sort(),
    isOpen: git.run(folder, ['rev-parse', '--verify', '--quiet', 'MERGE_HEAD']).exitCode === 0,
  })
  return { ...engine, $, git, commit, stateOf, merges, after, landing: await landingOf($) }
}

type Project = Awaited<ReturnType<typeof project>>

/** The last merge as `land` asks for it, with the session's last commit as it is now. */
const landLast = ({ $, git, landing }: Project) =>
  mergeLast($, { ...landing, sessionTip: git.commitOf('shop-1') ?? '' })

/** Both merges run in the agent's tree, each with what it brings committed in the folder `from`. */
const both = [
  { merge: ({ $, landing }: Project) => mergeInTree($, landing, null), from: '/shop' },
  { merge: (made: Project) => landLast(made), from: tree },
]

test('the merge in the tree is noted once, and the landing is one commit beside all that the person changed', async () => {
  const names = ['own', 'staged', 'half', 'gone', 'held']
  const made = await project({ 'a.txt': 'a\n', ...Object.fromEntries(names.map((name) => [`${name}.txt`, 'was\n'])) })
  const { $, git, commit, files, merges, landing } = made
  commit('/shop', { 'other.txt': 'other\n' })
  commit(tree, { 'a.txt': 'till\n' })
  const noted = () => (JSON.parse(files.get(record) ?? '') as { landCommits?: string[] }).landCommits
  for (const name of ['staged', 'half']) files.set(`/shop/${name}.txt`, 'staged\n')
  git.run('/shop', ['add', '-A'])
  for (const name of ['own', 'half', 'held', 'new']) files.set(`/shop/${name}.txt`, 'unsaved\n')
  files.delete('/shop/gone.txt')
  // A document that is open in another program.
  git.held.add('/shop/held.txt')
  const status = () => git.run('/shop', ['status', '--porcelain', '-z']).stdout
  const [was, ofPerson] = [status(), [...names, 'new'].map((name) => files.get(`/shop/${name}.txt`))]

  expect(await mergeInTree($, landing, null)).toEqual({ kind: 'goes', said: [] })
  const inTree = git.commitOf(branch) ?? ''
  expect(noted()).toEqual([inTree])
  expect(await mergeInTree($, landing, null)).toEqual({ kind: 'goes', said: [] })
  expect(noted()).toEqual([inTree])

  const before = git.commitOf('shop-1') ?? ''
  expect(await landLast(made)).toEqual({ kind: 'goes', said: [], commit: git.commitOf('shop-1') })
  expect(git.run('/shop', ['log', '-1', '--format=%P %s']).stdout).toBe(
    `${before} ${inTree} Merge branch '${branch}' into shop-1\n`,
  )
  expect(files.get('/shop/a.txt')).toBe('till\n')
  expect([status(), [...names, 'new'].map((name) => files.get(`/shop/${name}.txt`))]).toEqual([was, ofPerson])
  expect(made.stateOf(tree)).toMatchObject({ branch: `${branch}\n`, tip: `${inTree}\n`, status: '' })
  // In the checkout git is given no merge to make, since one that fails there resets files of the person's.
  expect(merges.filter(([folder]) => folder === '/shop').map(([, ...args]) => args.slice(0, -1))).toEqual([
    ['-c', 'merge.autoStash=false', 'merge', '--ff-only', '--no-overwrite-ignore'],
  ])
  // The copy lies deeper than the project, and Windows ends a path at 260 signs without the setting.
  const inCopy = merges.filter(([folder]) => folder === tree)
  expect([...new Set(inCopy.map(([, , setting]) => setting))]).toEqual(['core.longpaths=true'])
  // Everything is in the session's branch by now, so there is no second landing to report.
  expect((await landLast(made)).kind).toBe('stops')
})

test('a conflict is taken back where it arose, with each file named as it is called', async () => {
  const { $, commit, files, stateOf, landing } = await project({
    'a.txt': 'a\n',
    'gone.txt': 'g\n',
    'own.txt': 'own\n',
  })
  commit('/shop', { 'a.txt': 'one\n', 'gone.txt': null, 'über uns.txt': 'one\n' })
  commit(tree, { 'a.txt': 'two\n', 'gone.txt': 'two\n', 'über uns.txt': 'two\n' })
  files.set(`${tree}/own.txt`, 'unsaved\n')
  const before = [stateOf('/shop'), stateOf(tree)]
  const merged = await mergeInTree($, landing, null)
  const named = merged.kind === 'stops' ? merged.text.match(/^- .*$/gm) : null
  expect(named).toEqual(['- a.txt', '- gone.txt', '- über uns.txt'])
  expect([stateOf('/shop'), stateOf(tree)]).toEqual(before)
})

test("what the set-up changed is put back before the merge, by its literal name, and the agent's own commit stays", async () => {
  const names = ['app/[id].tsx', 'über uns.txt', '-x.txt']
  const { $, git, commit, files, landing } = await project({
    ...Object.fromEntries(names.map((path) => [path, 'old\n'])),
    'app/i.tsx': 'old\n',
    'lock.txt': 'old\n',
  })
  commit('/shop', Object.fromEntries(names.map((path) => [path, 'landed\n'])))
  commit(tree, { 'lock.txt': 'by the agent\n' })
  for (const path of [...names, 'app/i.tsx']) files.set(`${tree}/${path}`, 'by the set-up\n')
  // One of them is staged too, which a checkout from the index would leave as it is.
  git.run(tree, ['add', './-x.txt'])
  const left = [...names, 'lock.txt'].map((path) => ({ path, isNew: false, size: 14, mtimeMs: 0 }))

  const setUp = { ...landing, leftBySetUp: { files: left } }
  expect((await mergeInTree($, setUp, null)).kind).toBe('goes')
  expect(names.map((path) => files.get(`${tree}/${path}`))).toEqual(names.map(() => 'landed\n'))
  expect(files.get(`${tree}/lock.txt`)).toBe('by the agent\n')
  // It stands in no list of the set-up's, so nobody may take it back.
  expect(files.get(`${tree}/app/i.tsx`)).toBe('by the set-up\n')

  // With nothing to merge it goes all the same, since the last merge would meet it.
  files.set(`${tree}/-x.txt`, 'by the set-up\n')
  const tip = git.commitOf('shop-1') ?? ''
  expect(await mergeInTree($, { ...setUp, sessionTip: tip }, tip)).toEqual({ kind: 'goes', said: [] })
  expect(files.get(`${tree}/-x.txt`)).toBe('landed\n')
})

test('new files left beside one that is held go, one of another content stays, and the same call then merges', async () => {
  const made = await project({ 'a.txt': 'a\n' })
  const { $, git, commit, files, stateOf, after, landing } = made
  commit('/shop', { 'a.txt': 'b\n', 'new/deep/one.txt': 'one\n', 'new/two.txt': 'two\n' })
  const before = stateOf(tree)
  git.held.add(`${tree}/a.txt`)
  after.merge = () => files.set(`${tree}/new/two.txt`, 'written by somebody else meanwhile\n')
  const merged = await mergeInTree($, landing, null)
  expect(merged).toMatchObject({ kind: 'stops', text: expect.stringContaining("'a.txt'") })
  expect(merged).toMatchObject({ text: expect.stringContaining(`- ${tree}/new/two.txt`) })
  expect(files.get(`${tree}/new/two.txt`)).toBe('written by somebody else meanwhile\n')
  expect(await $.fs.exists(`${tree}/new/deep`)).toBe(false)
  files.delete(`${tree}/new/two.txt`)
  expect(stateOf(tree)).toEqual(before)

  git.held.clear()
  after.merge = () => undefined
  expect((await mergeInTree($, landing, null)).kind).toBe('goes')
})

test("where a held file stops the checkout half way, the landing's files go back and nobody else's do", async () => {
  const names = ['a.txt', 'changed.txt', 'gone.txt', 'met.txt', 'own.txt']
  const made = await project(Object.fromEntries(names.map((name) => [name, 'was\n'])))
  const { git, commit, files, stateOf, after } = made
  const landed = { 'a.txt': 'b\n', 'changed.txt': 'b\n', 'gone.txt': null, 'met.txt': 'b\n', 'new/one.txt': 'one\n' }
  commit(tree, landed)
  files.set('/shop/own.txt', 'unsaved\n')
  const before = [stateOf('/shop'), stateOf(tree)]
  git.held.add('/shop/a.txt')
  const stopped = await landLast(made)
  expect(stopped).toMatchObject({
    kind: 'stops',
    text: expect.stringContaining('Another program holds /shop/a.txt open'),
  })
  expect([stateOf('/shop'), stateOf(tree)]).toEqual(before)

  // Somebody saves one of them in the moment after git wrote it.
  after.step = () => files.set('/shop/met.txt', 'mine\n')
  const met = await landLast(made)
  expect(met.kind === 'stops' ? met.text.match(/^- .*$/gm) : null).toEqual(['- met.txt'])
  expect(files.get('/shop/met.txt')).toBe('mine\n')
  files.set('/shop/met.txt', 'was\n')
  expect([stateOf('/shop'), stateOf(tree)]).toEqual(before)

  // One that git wrote is held by now, so it cannot go back.
  after.step = () => git.held.add('/shop/changed.txt')
  const left = await landLast(made)
  expect(left).toMatchObject({ kind: 'stops', text: expect.stringContaining('checkout -- <path>') })
  expect(left.kind === 'stops' ? left.text.match(/^- .*$/gm) : null).toEqual(['- changed.txt'])

  git.held.clear()
  after.step = () => undefined
  git.run('/shop', ['checkout', '--', 'changed.txt'])
  expect((await landLast(made)).kind).toBe('goes')
  expect([files.get('/shop/a.txt'), files.get('/shop/own.txt')]).toEqual(['b\n', 'unsaved\n'])
})

test('whatever else ends a merge, all is as before it and the result says why', async () => {
  const cases: readonly { readonly says: string; readonly begin: (made: Project) => void }[] = [
    { says: 'the hook says no', begin: ({ git }) => git.hooks.set('pre-merge-commit', 'the hook says no\n') },
    { says: 'Once the check lets it through', begin: ({ git }) => git.hooks.set('commit-msg', '') },
    { says: 'gpg failed', begin: ({ git }) => git.run('/shop', ['config', 'commit.gpgsign', 'true']) },
    {
      // Git refuses its own way back over such a file, so the hook's change is kept elsewhere first.
      says: '/scratch/S1-BUILD/changed-in-merge-',
      begin: ({ git, files, after }) => {
        git.hooks.set('pre-merge-commit', 'reformatted\n')
        after.merge = () => files.set(`${tree}/a.txt`, 'b, reformatted\n')
      },
    },
    {
      says: 'refused by one that stages all',
      begin: ({ git, files, after }) => {
        git.hooks.set('pre-merge-commit', 'refused by one that stages all\n')
        after.merge = () => {
          files.set(`${tree}/a.txt`, 'b, reformatted\n')
          git.run(tree, ['add', 'a.txt'])
        }
      },
    },
    {
      says: 'ten minutes',
      begin: ({ git, after }) => {
        git.hooks.set('commit-msg', 'it is ended before it answers\n')
        after.merge = () => {
          throw new Error(late)
        }
      },
    },
    {
      // Cut off during `pre-merge-commit`: everything is staged, and git has not written MERGE_HEAD yet.
      says: 'ten minutes',
      begin: ({ git, files, after }) => {
        git.hooks.set('pre-merge-commit', 'it is ended before it answers\n')
        after.merge = () => {
          git.run(tree, ['reset', '--merge'])
          files.set(`${tree}/a.txt`, 'b\n')
          files.set(`${tree}/new.txt`, 'new\n')
          git.run(tree, ['add', 'a.txt', 'new.txt'])
          throw new Error(late)
        }
      },
    },
  ]
  for (const { merge, from } of both) {
    for (const { says, begin } of cases) {
      const made = await project({ 'a.txt': 'a\n', 'own.txt': 'own\n' })
      made.commit(from, { 'a.txt': 'b\n', 'new.txt': 'new\n' })
      made.files.set('/shop/own.txt', 'unsaved\n')
      begin(made)
      const before = [made.stateOf('/shop'), made.stateOf(tree)]
      expect(await merge(made)).toMatchObject({ kind: 'stops', text: expect.stringContaining(says) })
      expect([made.stateOf('/shop'), made.stateOf(tree)]).toEqual(before)
    }
  }
})

test('the checkout is not moved over what somebody changed there while the hooks ran', async () => {
  const cases: readonly { readonly says: string; readonly begin: (made: Project) => void }[] = [
    // It holds what the landing brings there too, so only that it stood there before keeps it.
    { says: 'new.txt', begin: ({ files }) => files.set('/shop/new.txt', 'new\n') },
    { says: 'a.txt', begin: ({ files }) => files.set('/shop/a.txt', 'b\n') },
    {
      says: 'new.txt',
      begin: ({ files }) => {
        files.set('/shop/.git/info/exclude', '.claude/\nnew.txt\n')
        files.set('/shop/new.txt', 'mine\n')
      },
    },
    {
      says: 'marked for the next commit (staged). Commit that one first, without naming a file.',
      begin: ({ git, files }) => {
        files.set('/shop/a.txt', 'mine\n')
        git.run('/shop', ['add', 'a.txt'])
        files.set('/shop/a.txt', 'mine, later\n')
      },
    },
    // The landing would go to that branch without a word, since it begins at the same commit.
    { says: '"side"', begin: ({ git }) => git.run('/shop', ['switch', '-c', 'side']) },
    {
      says: 'got another commit',
      begin: ({ commit }) => {
        commit('/shop', { 'later.txt': 'later\n' })
      },
    },
  ]
  for (const { says, begin } of cases) {
    const made = await project({ 'a.txt': 'a\n' })
    made.commit(tree, { 'a.txt': 'b\n', 'new.txt': 'new\n' })
    const inTree = made.stateOf(tree)
    let was: unknown = null
    made.after.merge = () => {
      begin(made)
      was = made.stateOf('/shop')
    }
    const stopped = await landLast(made)
    expect([says, stopped]).toEqual([says, { kind: 'stops', text: expect.stringContaining(says) }])
    expect([says, made.stateOf('/shop'), made.stateOf(tree)]).toEqual([says, was, inTree])
  }
})

test('a fault in the call of a merge stays a fault, once what it had begun is put back', async () => {
  for (const { merge, from } of both) {
    const made = await project({ 'a.txt': 'a\n' })
    made.commit(from, { 'a.txt': 'b\n' })
    made.git.hooks.set('commit-msg', 'it is ended before it answers\n')
    made.after.merge = () => {
      throw new Error('planted')
    }
    const before = [made.stateOf('/shop'), made.stateOf(tree)]
    await expect(merge(made)).rejects.toThrow('planted')
    expect([made.stateOf('/shop'), made.stateOf(tree)]).toEqual(before)
  }
})

test('a new file that the set-up staged stands in the way of neither merge, and a held one in the copy is named', async () => {
  const made = await project({ 'a.txt': 'a\n' })
  const { $, git, commit, files, stateOf, landing } = made
  commit('/shop', { 'other.txt': 'other\n' })
  commit(tree, { 'a.txt': 'b\n', 'new.txt': 'new\n' })
  files.set(`${tree}/packages.txt`, 'by the set-up\n')
  git.run(tree, ['add', 'packages.txt'])
  const left = [{ path: 'packages.txt', isNew: true, size: 14, mtimeMs: 0 }]
  expect((await mergeInTree($, { ...landing, leftBySetUp: { files: left } }, null)).kind).toBe('goes')
  const before = stateOf('/shop')
  // The first is changed by the landing. The second is new, so git should take it away for the merge and only warns.
  for (const name of ['a.txt', 'new.txt']) {
    git.held.add(`${tree}/${name}`)
    const stopped = await landLast(made)
    expect(stopped).toMatchObject({ kind: 'stops', text: expect.stringContaining(`holds ${tree}/${name} open`) })
    expect(stopped).toMatchObject({ text: expect.stringContaining("not in the person's folder") })
    expect(stateOf('/shop')).toEqual(before)
    expect(stateOf(tree)).toMatchObject({ branch: `${branch}\n`, status: '?? packages.txt\0' })
    git.held.clear()
  }

  expect((await landLast(made)).kind).toBe('goes')
  expect(files.get(`${tree}/packages.txt`)).toBe('by the set-up\n')
})

test('a file that the agent took out of Git and keeps ignored in its copy stops no landing', async () => {
  const made = await project({ 'a.txt': 'a\n', 'kept.txt': 'kept\n' })
  const { git, commit, files } = made
  commit(tree, { 'kept.txt': null, '.gitignore': 'kept.txt\n' })
  files.set(`${tree}/kept.txt`, 'kept\n')
  expect(await landLast(made)).toMatchObject({ kind: 'goes', said: [] })
  expect(git.run('/shop', ['ls-files']).stdout).not.toContain('kept.txt')
})

test('a revert the person has settled and not committed stays open, and the result names its two ends', async () => {
  const made = await project({ 'a.txt': 'a\n', 'b.txt': 'b\n' })
  const { git, commit, files, stateOf } = made
  commit('/shop', { 'b.txt': 'one\n' })
  commit('/shop', { 'b.txt': 'two\n' })
  commit(tree, { 'a.txt': 'till\n' })
  git.run(tree, ['merge', '--no-ff', '--no-edit', 'shop-1'])
  git.run('/shop', ['revert', '--no-edit', 'HEAD~1'])
  files.set('/shop/b.txt', 'settled\n')
  git.run('/shop', ['add', 'b.txt'])
  const open = () => git.run('/shop', ['rev-parse', '--verify', 'REVERT_HEAD'])
  const before = [stateOf('/shop'), open()]
  expect(open().exitCode).toBe(0)
  expect(await landLast(made)).toMatchObject({ kind: 'stops', text: expect.stringContaining('git revert --quit') })
  expect([stateOf('/shop'), open()]).toEqual(before)
})

test("a merge the person has open in the checkout is not the landing's and stays open", async () => {
  const made = await project({ 'a.txt': 'a\n', 'b.txt': 'b\n' })
  const { git, commit, stateOf } = made
  git.run('/shop', ['switch', '-c', 'side'])
  commit('/shop', { 'b.txt': 'one\n' })
  git.run('/shop', ['switch', 'shop-1'])
  commit('/shop', { 'b.txt': 'two\n' })
  commit(tree, { 'a.txt': 'till\n' })
  git.run(tree, ['merge', '--no-ff', '--no-edit', 'shop-1'])
  git.run('/shop', ['merge', '--no-ff', '--no-edit', 'side'])
  const before = stateOf('/shop')
  expect(before.isOpen).toBe(true)
  expect((await landLast(made)).kind).toBe('stops')
  expect(stateOf('/shop')).toEqual(before)
})

test('a merge whose commit stands is made, and an old file that another program holds is named', async () => {
  // As where the hook `post-merge` does not end, which git runs behind the commit.
  const cutOff = () => {
    throw new Error(late)
  }
  for (const { merge, from } of both) {
    const made = await project({ 'a.txt': 'a\n', 'old/a.txt': 'a\n' })
    const into = from === tree ? '/shop' : tree
    made.commit(from, { 'old/a.txt': null, 'new.txt': 'new\n' })
    made.git.held.add(`${into}/old/a.txt`)
    Object.assign(made.after, { merge: cutOff, step: cutOff })
    const merged = await merge(made)
    expect(merged).toMatchObject({ kind: 'goes', said: [expect.stringContaining('- old/a.txt')] })
    expect(made.files.get(`${into}/new.txt`)).toBe('new\n')
    expect(made.stateOf(tree).branch).toBe(`${branch}\n`)
  }
})

test("a merge that cannot be taken back stays whole in the agent's copy, and the result says so", async () => {
  for (const { merge, from } of both) {
    const made = await project({ 'a.txt': 'a\n' })
    const { git, commit, files, after, stateOf } = made
    commit(from, { 'a.txt': 'b\n', 'new.txt': 'new\n' })
    git.hooks.set('commit-msg', 'no\n')
    after.merge = () => files.set('/shop/.git/worktrees/agent-a7/index.lock', '')
    const { tip, status } = stateOf('/shop')
    expect(await merge(made)).toMatchObject({ kind: 'stops', text: expect.stringContaining('index.lock') })
    expect([stateOf(tree).isOpen, files.get(`${tree}/new.txt`)]).toEqual([true, 'new\n'])
    expect(stateOf('/shop')).toMatchObject({ tip, status })
  }
})

test('a merge in the tree that cannot be noted is taken back, and the result names the record', async () => {
  const { $, commit, holdFile, stateOf, landing } = await project({ 'a.txt': 'a\n' })
  commit('/shop', { 'b.txt': 'b\n' })
  holdFile(record, 'EBUSY', 1000)
  const before = stateOf(tree)
  expect(await mergeInTree($, landing, null)).toMatchObject({
    kind: 'stops',
    text: expect.stringContaining(record),
  })
  expect(stateOf(tree)).toEqual(before)
})
