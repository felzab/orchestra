// A landing that was cut short: what the next call finds, clears and leaves.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Landing } from '../mod/core/landing.ts'
import type { Helper } from '../mod/core/records.ts'
import { findOpenLanding } from '../mod/io/land-again.ts'
import { workTexts } from '../mod/text/work.ts'
import { agentFiles, data, landingOf, makeCaller, me, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const tree = '/shop/.claude/worktrees/agent-a7'
const branch = 'worktree-agent-a7'
const record = `${data}/shop/agents/S1-BUILD.json`

type Files = Readonly<Record<string, string>>

/** The session's branch checked out in /shop, and the tree of S1-BUILD, which committed `till.txt` unless told not to. */
function shop(hasWork = true) {
  const made = makeCaller(worked(me))
  const { files } = made
  const git = makeGit(files)
  const does = (folder: string, ...args: readonly string[]): string => {
    const { exitCode, stdout } = git.run(folder, args)
    expect([args, exitCode]).toEqual([args, 0])
    return stdout.trim()
  }
  const commit = (folder: string, changes: Files): string => {
    // Git tells the order of two commits by their times.
    git.clock.now += 1000
    for (const [path, text] of Object.entries(changes)) files.set(`${folder}/${path}`, text)
    does(folder, 'add', '-A')
    does(folder, 'commit', '-m', 'Work')
    return does(folder, 'rev-parse', 'HEAD')
  }
  /** A merge of the branch into the session's, as its landing makes it. */
  const merge = (from = branch): string => {
    git.clock.now += 1000
    does('/shop', 'merge', '--no-ff', '--no-edit', from)
    return does('/shop', 'rev-parse', 'HEAD')
  }
  const undo = (landing: string, ...mainline: readonly string[]): string => {
    git.clock.now += 1000
    does('/shop', 'revert', '--no-edit', ...mainline, landing)
    return does('/shop', 'rev-parse', 'HEAD')
  }
  const log = (agent: string, landing: string): void => {
    const path = `${data}/shop/log/0001.jsonl`
    const about = { at: '2026-01-02T03:04:05+00:00', kind: 'landed', session: 'shop-1', conversation: me }
    const line = { ...about, agent, commit: landing, item: 'S1', paths: [], steps: [] }
    files.set(path, `${files.get(path) ?? ''}${JSON.stringify(line)}\n`)
  }
  does('/shop', 'init', '-b', 'shop-1')
  files.set('/shop/.git/info/exclude', '.claude/\n')
  const began = commit('/shop', { 'a.txt': 'a\n', 'own.txt': 'own\n' })
  does('/shop', 'worktree', 'add', '-b', branch, tree)
  if (hasWork) commit(tree, { 'till.txt': 'one\n' })

  const engine = withGit(made, git)
  /** Where the agent's branch stands, as `land` hands it on. */
  const stand = (sessionTip: string) => {
    const tip = git.commitOf(branch)
    return { tip, shared: tip === null ? null : does('/shop', 'merge-base', tip, sessionTip) }
  }
  const find = async (agent: Partial<Helper> = {}, change: Partial<Landing> = {}) => {
    for (const [path, text] of Object.entries(agentFiles('a7', 'S1-BUILD', { state: 'reported', ...agent }))) {
      files.set(path, text)
    }
    const landing = await landingOf(engine.$, {
      agent: JSON.parse(files.get(record) ?? '') as Helper,
      sessionTip: git.commitOf('shop-1') ?? '',
      paths: ['till.txt'],
      ...change,
    })
    return findOpenLanding(engine.$, landing, stand(landing.sessionTip))
  }
  /** Every file but the program's own, the tips, and the branch and git's status of each checkout that stands. */
  const state = () => ({
    files: [...files].filter(([path]) => path.startsWith('/shop/')).sort(),
    tips: [git.commitOf('shop-1'), git.commitOf(branch)],
    status: ['/shop', tree]
      .filter((folder) => [...files.keys()].some((path) => path.startsWith(`${folder}/`)))
      .map((folder) =>
        [
          ['branch', '--show-current'],
          ['status', '--porcelain', '-z'],
        ].map((args) => does(folder, ...args)),
      ),
  })
  return { ...engine, git, does, commit, merge, undo, log, began, stand, find, state }
}
type Shop = ReturnType<typeof shop>

const none = { kind: 'goes', said: [], commit: null }

/** Leaves the merge as a kill in the hook `pre-merge-commit` does: all of it staged, and no `MERGE_HEAD`. */
const stage = ({ does }: Shop, folder: string, from: string, ...paths: readonly string[]): void => {
  does(folder, 'restore', `--source=${from}`, '--staged', '--worktree', '--', ...paths)
}

test('a landing that stands is found by git, and by the log where the branch is gone', async () => {
  const cases: readonly (readonly [string, (made: Shop, landing: string) => void])[] = [
    ['killed right behind the merge', () => undefined],
    [
      'others landed since',
      ({ does, commit, merge }) => {
        does('/shop', 'worktree', 'add', '-b', 'other', '/shop/.claude/worktrees/agent-a8')
        commit('/shop/.claude/worktrees/agent-a8', { 'other.txt': 'other\n' })
        merge('other')
      },
    ],
    [
      'its folder deleted',
      ({ files }) => {
        for (const path of [...files.keys()]) if (path.startsWith(`${tree}/`)) files.delete(path)
      },
    ],
    [
      'its tree and branch gone',
      ({ does, log, began }, landing) => {
        log('S1-BUILD', began)
        log('S1-BUILD', landing)
        log('S2-BUILD', 'another')
        does('/shop', 'worktree', 'remove', tree)
        does('/shop', 'branch', '-D', branch)
      },
    ],
  ]
  for (const [name, begin] of cases) {
    const made = shop()
    const landing = made.merge()
    begin(made, landing)
    const was = made.state()
    expect([name, await made.find()]).toEqual([name, { kind: 'goes', said: [], commit: landing }])
    expect(made.state()).toEqual(was)
  }
})

test("work that a successor's landing brought in has that landing", async () => {
  const { does, commit, merge, find, log, files } = shop()
  const next = '/shop/.claude/worktrees/agent-a8'
  commit('/shop', { 'b.txt': 'b\n' })
  does('/shop', 'worktree', 'add', '-b', 'successor', next)
  does(next, 'merge', '--no-ff', '--no-edit', branch)
  commit(next, { 'more.txt': 'more\n' })
  const landing = merge('successor')
  expect(await find()).toEqual({ kind: 'goes', said: [], commit: landing })

  // That landing took the tree and the branch away too, and its line bears the successor's name.
  log('S1-BUILD-3', landing)
  does('/shop', 'worktree', 'remove', tree)
  does('/shop', 'branch', '-D', branch)
  expect(await find()).toEqual(none)
  const chain = { 'S1-BUILD-2': 'S1-BUILD', 'S1-BUILD-3': 'S1-BUILD-2' }
  for (const [name, succeeds] of Object.entries(chain)) {
    for (const [path, text] of Object.entries(agentFiles('a8', name, { succeeds }))) files.set(path, text)
  }
  expect(await find()).toEqual({ kind: 'goes', said: [], commit: landing })
})

test("a landing that the session's branch does not hold is not taken for one that stands", async () => {
  const { does, began, merge, log, find } = shop()
  const landing = merge()
  log('S1-BUILD', landing)
  does('/shop', 'worktree', 'remove', tree)
  does('/shop', 'branch', '-D', branch)
  does('/shop', 'switch', '-c', 'shop-2', began)
  expect(await find({}, { sessionTip: began })).toEqual({ kind: 'stops', text: expect.stringContaining(landing) })
})

test('a branch that no landing holds whole is not taken for a landed one', async () => {
  const nothingDone = shop(false)
  nothingDone.does('/shop', 'switch', '-c', 'side')
  nothingDone.commit('/shop', { 'side.txt': 'side\n' })
  nothingDone.does('/shop', 'switch', 'shop-1')
  nothingDone.merge('side')
  expect(await nothingDone.find()).toEqual(none)

  const goesOn = shop()
  goesOn.log('S1-BUILD', goesOn.merge())
  goesOn.commit(tree, { 'till.txt': 'two\n' })
  const was = goesOn.state()
  expect(await goesOn.find()).toEqual(none)
  expect(goesOn.state()).toEqual(was)
})

test('a landing that was undone stops the next one and names the undo, whatever was added since', async () => {
  const cases: readonly (readonly [string, (made: Shop, landing: string) => void])[] = [
    ['nothing added', () => undefined],
    [
      'a later landing of it stands',
      ({ commit, merge, log }, landing) => {
        log('S1-BUILD', landing)
        commit(tree, { 'more.txt': 'more\n' })
        merge()
        commit(tree, { 'last.txt': 'last\n' })
      },
    ],
    [
      'one more commit',
      ({ commit }) => {
        commit(tree, { 'more.txt': 'more\n' })
      },
    ],
    // The branch then holds the landing itself, so that git alone does not tell it from the session's own commits.
    [
      "the session's branch merged before the undo",
      ({ log }, landing) => {
        log('S1-BUILD', landing)
      },
    ],
    [
      'its branch gone',
      ({ does, log }, landing) => {
        log('S1-BUILD', landing)
        does('/shop', 'worktree', 'remove', tree)
        does('/shop', 'branch', '-D', branch)
      },
    ],
  ]
  for (const [name, begin] of cases) {
    const made = shop()
    const landing = made.merge()
    if (name.startsWith('the session')) {
      made.does(tree, 'merge', '--no-ff', '--no-edit', 'shop-1')
      made.commit(tree, { 'more.txt': 'more\n' })
    }
    const undo = made.undo(landing, '-m', '1')
    begin(made, landing)
    const was = made.state()
    const found = await made.find()
    expect([name, found]).toEqual([name, { kind: 'stops', text: expect.stringContaining(`undo landing=${undo}`) }])
    expect(found).toMatchObject({ text: expect.stringContaining(landing) })
    // Without a branch neither a merge in it nor the same call leads anywhere.
    const way = name === 'its branch gone' ? '"brief" with after="S1-BUILD"' : 'then make the same call'
    expect(found).toMatchObject({ text: expect.stringContaining(way) })
    expect(made.state()).toEqual(was)
  }
})

test('an undo counts by where the branch and the session stand, however often it was taken back', async () => {
  const back = shop()
  const landing = back.merge()
  back.undo(back.undo(landing, '-m', '1'))
  expect(await back.find()).toEqual({ kind: 'goes', said: [], commit: landing })
  back.commit(tree, { 'more.txt': 'more\n' })
  expect(await back.find()).toEqual(none)

  // The branch took in the undo together with its own undo, so that only the third is news to it.
  const thrice = shop()
  const undo = thrice.undo(thrice.merge(), '-m', '1')
  const second = thrice.undo(undo)
  thrice.does(tree, 'merge', '--no-ff', '--no-edit', 'shop-1')
  thrice.commit(tree, { 'more.txt': 'more\n' })
  thrice.log('S1-BUILD', thrice.does('/shop', 'rev-parse', `${undo}^`))
  thrice.undo(second)
  expect(await thrice.find()).toEqual({ kind: 'stops', text: expect.stringContaining(`undo landing=${undo} `) })

  // Its tree and branch went with the landing, and it was continued behind the undo.
  const anew = shop()
  const first = anew.merge()
  anew.log('S1-BUILD', first)
  anew.does('/shop', 'worktree', 'remove', tree)
  anew.does('/shop', 'branch', '-D', branch)
  anew.undo(first, '-m', '1')
  anew.does('/shop', 'worktree', 'add', '-b', branch, tree)
  anew.commit(tree, { 'till.txt': 'another way\n' })
  expect(await anew.find()).toEqual(none)
})

test('a merge that a kill left behind in the tree is taken back, and the same landing then goes through', async () => {
  const detach = ({ does }: Shop): string => does(tree, 'switch', '--detach', 'shop-1')
  const last = ({ git }: Shop): number => git.run(tree, ['merge', '--no-ff', '--no-edit', branch]).exitCode
  const cases: readonly (readonly [string, (made: Shop) => void])[] = [
    [
      "the session's branch open in it",
      ({ git }) => {
        git.hooks.set('pre-merge-commit', 'no\n')
        expect(git.run(tree, ['merge', '--no-ff', '--no-edit', 'shop-1']).exitCode).toBe(1)
      },
    ],
    [
      "the session's branch staged in it",
      (made) => {
        stage(made, tree, 'shop-1', 'b.txt')
      },
    ],
    ["on the session's commit, before the last merge", detach],
    [
      'the last merge open',
      (made) => {
        detach(made)
        made.git.hooks.set('commit-msg', 'no\n')
        expect(last(made)).toBe(1)
      },
    ],
    [
      'the last merge staged',
      (made) => {
        detach(made)
        stage(made, tree, branch, 'till.txt')
      },
    ],
    [
      'the last merge made',
      (made) => {
        detach(made)
        expect(last(made)).toBe(0)
      },
    ],
  ]
  for (const [name, begin] of cases) {
    const made = shop()
    made.commit('/shop', { 'b.txt': 'b\n' })
    // The last merge is made once the branch holds the session's.
    if (name.includes('last merge')) made.does(tree, 'merge', '--no-ff', '--no-edit', 'shop-1')
    made.files.set('/shop/own.txt', 'unsaved\n')
    const was = made.state()
    begin(made)
    expect(made.state()).not.toEqual(was)
    expect([name, await made.find()]).toEqual([name, none])
    expect([name, made.state()]).toEqual([name, was])
    made.git.hooks.clear()
    made.does(tree, 'merge', '--no-ff', '--no-edit', 'shop-1')
    made.merge()
    expect([made.files.get('/shop/till.txt'), made.files.get('/shop/own.txt')]).toEqual(['one\n', 'unsaved\n'])
  }
})

test('the copy comes back onto its branch where another landing came in since, and what a hook changed there is kept', async () => {
  const made = shop()
  const { does, commit, files, git, find, state } = made
  const was = state().status[1]
  does(tree, 'switch', '--detach', 'shop-1')
  git.hooks.set('commit-msg', 'no\n')
  git.run(tree, ['merge', '--no-ff', '--no-edit', branch])
  files.set(`${tree}/till.txt`, 'one, as the hook wants it\n')
  git.hooks.clear()
  commit('/shop', { 'later.txt': 'later\n' })
  const found = await find()
  const patch = found.kind === 'goes' ? (/kept in (\S+)\.patch/.exec(found.said.join())?.[1] ?? '') : ''
  expect(files.get(`${patch}.patch`)).toBe('till.txt\n')
  expect([state().status[1], files.get(`${tree}/till.txt`)]).toEqual([was, 'one\n'])
})

test("what is no landing's stays: a merge in the checkout, another one in the tree, and the agent's own commit on no branch", async () => {
  const cases: readonly (readonly [string, (made: Shop) => void])[] = [
    [
      "the person merges the agent's branch by hand",
      ({ git }) => {
        expect(git.run('/shop', ['merge', '--no-ff', '--no-edit', branch]).exitCode).toBe(1)
      },
    ],
    [
      'the agent merges another branch',
      ({ git }) => {
        expect(git.run(tree, ['merge', '--no-ff', '--no-edit', 'other']).exitCode).toBe(1)
      },
    ],
    [
      'the agent committed on no branch',
      (made) => {
        made.does(tree, 'switch', '--detach', branch)
        made.commit(tree, { 'alone.txt': 'alone\n' })
      },
    ],
  ]
  for (const [name, begin] of cases) {
    const made = shop()
    made.does('/shop', 'worktree', 'add', '-b', 'other', '/shop/.claude/worktrees/agent-a8')
    made.commit('/shop/.claude/worktrees/agent-a8', { 'other.txt': 'other\n' })
    made.git.hooks.set('pre-merge-commit', 'no\n')
    begin(made)
    const was = made.state()
    expect([name, await made.find()]).toEqual([name, none])
    expect([name, made.state()]).toEqual([name, was])
  }
})

test("what an agent wrote on the session's commit after a kill comes along, or stays where its branch holds the file", async () => {
  const beside = shop()
  const { status } = beside.state()
  beside.does(tree, 'switch', '--detach', 'shop-1')
  beside.files.set(`${tree}/more.txt`, 'more\n')
  expect(await beside.find()).toEqual(none)
  expect(beside.state().status).toEqual([status[0], [status[1]?.[0], '?? more.txt\0']])

  for (const isStaged of [false, true]) {
    const { does, files, find, state } = shop()
    does(tree, 'switch', '--detach', 'shop-1')
    files.set(`${tree}/till.txt`, 'written anew\n')
    if (isStaged) does(tree, 'add', 'till.txt')
    const was = state()
    expect(await find()).toEqual({ kind: 'stops', text: expect.stringContaining('till.txt') })
    expect(state()).toEqual(was)
  }
})

test("what the agent left of a merge of the session's branch stays", async () => {
  const settled = shop()
  settled.commit('/shop', { 'till.txt': 'two\n' })
  expect(settled.git.run(tree, ['merge', '--no-ff', '--no-edit', 'shop-1']).exitCode).toBe(1)
  settled.files.set(`${tree}/till.txt`, 'one and two\n')
  settled.does(tree, 'add', 'till.txt')

  const repaired = shop()
  repaired.commit('/shop', { 'b.txt': 'b\n' })
  repaired.git.hooks.set('commit-msg', 'no\n')
  expect(repaired.git.run(tree, ['merge', '--no-ff', '--no-edit', 'shop-1']).exitCode).toBe(1)
  repaired.files.set(`${tree}/b.txt`, 'b, as the hook wants it\n')

  for (const made of [settled, repaired]) {
    const was = made.state()
    expect(await made.find()).toEqual(none)
    expect(made.state()).toEqual(was)
  }
})

const began = '2026-01-02T05:00:00+01:00'

test('files that a step left are named with the way to clear them, and no others are', async () => {
  const cases: readonly (readonly [string, Partial<Helper>, boolean])[] = [
    ['killed in a step', { stepsBegan: began, lastEventAt: '2026-01-02T03:59:59+00:00' }, true],
    ['no event is known', { stepsBegan: began }, true],
    ['no step ever began', {}, false],
    ['continued since', { stepsBegan: began, lastEventAt: '2026-01-02T04:00:01+00:00' }, false],
  ]
  for (const [name, agent, isStep] of cases) {
    const made = shop()
    made.files.set(`${tree}/a.txt`, 'by a step\n')
    made.files.set(`${tree}/new.txt`, 'by a step\n')
    const was = made.state()
    const found = await made.find(agent)
    if (!isStep) expect([name, found]).toEqual([name, none])
    else {
      for (const word of ['- a.txt\n- new.txt', 'git reset', 'git --literal-pathspecs checkout -- <path>']) {
        expect([name, found]).toEqual([name, { kind: 'stops', text: expect.stringContaining(word) }])
      }
    }
    expect(made.state()).toEqual(was)
    expect(JSON.parse(made.files.get(record) ?? '')).toMatchObject(agent)
  }
})

test('once what a step left is cleared the mark of the steps goes, and the landing goes on', async () => {
  const { find, files } = shop()
  expect(await find({ stepsBegan: began, rounds: 2 })).toEqual(none)
  const kept = JSON.parse(files.get(record) ?? '') as Helper
  expect([kept.stepsBegan, kept.rounds]).toEqual([undefined, 2])
})

test('in a folder that lost its .git nothing is asked of git', async () => {
  const made = shop()
  made.files.delete(`${tree}/.git`)
  const folders: string[] = []
  const run = (argv: readonly string[], init: { readonly cwd?: string }) => {
    folders.push(init.cwd ?? '')
    return made.$.process.run(argv, init)
  }
  const $ = { ...made.$, process: { run } } as unknown as EngineInterface
  const agent = { name: 'S1-BUILD', session: 'shop-1', state: 'reported', report: null, stepsBegan: began } as const
  const landing = await landingOf($, { agent, sessionTip: made.git.commitOf('shop-1') ?? '' })
  expect(await findOpenLanding($, landing, made.stand(landing.sessionTip))).toEqual(none)
  expect([...new Set(folders)]).toEqual(['/shop'])
})

test("a lock of git's stops the landing before anything is brought back, and stays", async () => {
  const made = shop()
  made.commit('/shop', { 'b.txt': 'b\n' })
  made.git.hooks.set('pre-merge-commit', 'no\n')
  made.git.run(tree, ['merge', '--no-ff', '--no-edit', 'shop-1'])
  const lock = '/shop/.git/worktrees/agent-a7/index.lock'
  made.files.set(lock, '')
  expect(await made.find()).toEqual({ kind: 'stops', text: workTexts.gitCutOff(tree, lock, 'agent') })
  expect(made.files.has(lock)).toBe(true)
})
