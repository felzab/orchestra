// The operation `discard`: what of an agent's work is kept on which branch, and when its tree goes.
import type { EngineInterface, ProcessRunInit } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Helper, Work } from '../mod/core/records.ts'
import type { Answer } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { discardTexts } from '../mod/text/discard.ts'
import { agentFiles, callOf, cutAt, data, held, makeCaller, me, recorded, run, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const name = 'S1-BUILD'
const tree = '/shop/.claude/worktrees/agent-a7'
const branch = 'worktree-agent-a7'
const apart = `${branch}-detached`
const log = `${data}/shop/log/0001.jsonl`
const ledger = `${data}/shop/ledger/0001.jsonl`
const record = `${data}/shop/agents/${name}.json`
const setUp = '/home/ada/.cache/orchestra/shop/shop-1/scratch/agent-a7/set-up.json'
const reason = 'Another way was taken.'

interface Line {
  readonly kind: string
  readonly branches: readonly { readonly branch: string; readonly tip: string }[]
}

/** A folder with git whose agent S1-BUILD has reported, with a tree of its own in which nothing was done yet. */
function shop(session: Partial<Work['sessions'][0]> = {}, change: Partial<Helper> = {}) {
  const made = makeCaller(worked(me, cutAt('0a1b2c3', session)))
  const { files } = made
  const git = makeGit(files)
  const does = (folder: string, ...args: readonly string[]): string => {
    const { exitCode, stdout } = git.run(folder, args)
    expect([args, exitCode]).toEqual([args, 0])
    return stdout.trim()
  }
  const write = (path: string, text = 'new\n'): void => {
    files.set(`${tree}/${path}`, text)
  }
  const commit = (...paths: readonly string[]): string => {
    for (const path of paths) write(path)
    does(tree, 'add', '-A')
    does(tree, 'commit', '-m', "The agent's own")
    return does(tree, 'rev-parse', 'HEAD')
  }
  does('/shop', 'init', '-b', 'main')
  files.set('/shop/.git/info/exclude', '/.claude/worktrees/\n')
  files.set('/shop/b.txt', 'b\n')
  does('/shop', 'add', '-A')
  does('/shop', 'commit', '-m', 'first')
  does('/shop', 'switch', '-c', 'shop-1')
  does('/shop', 'worktree', 'add', '-b', branch, tree)
  for (const [path, text] of Object.entries(agentFiles('a7', name, { state: 'reported', ...change }))) {
    files.set(path, text)
  }
  const listed: { id: string; status: string }[] = []
  const { $ } = withGit(made, git)
  /** What happens right after the commit of the program's own. */
  const after = { commit: () => undefined as unknown }
  /** The files git deletes before it is killed within its removal of the tree. Without one the removal ends. */
  const killed: string[] = []
  const process = {
    run: async (argv: readonly string[], init: ProcessRunInit) => {
      if (argv.includes('remove') && killed.length > 0) {
        for (const path of killed.splice(0)) files.delete(`${tree}/${path}`)
        throw new Error('$.process.run(git) was aborted')
      }
      const answer = await $.process.run([...argv], init)
      if (argv.includes('commit')) after.commit()
      return answer
    },
  }
  const engine = { ...$, process, agent: { list: () => Promise.resolve(listed) } } as unknown as EngineInterface
  const discarded = (): readonly Line[] =>
    (files.get(log) ?? '')
      .split('\n')
      .filter((line) => line.includes('"discarded"'))
      .map((line) => JSON.parse(line) as Line)
  return {
    ...made,
    git,
    does,
    write,
    commit,
    listed,
    after,
    killed,
    discarded,
    call: (agent = name): Promise<Answer> =>
      answerCall(engine, makeRegistry(engine), callOf('discard', 'coordinator', { agent, reason }), run),
    /** The branches the last line names, each with the paths its last commit changed. */
    kept: () =>
      (discarded().at(-1)?.branches ?? []).map(({ branch: one, tip }) => {
        expect([one, git.commitOf(one)]).toEqual([one, tip])
        const paths = does('/shop', 'diff', '--name-only', '--no-renames', '-z', `${tip}^`, tip)
        return [one, does('/shop', 'log', '-1', '--format=%s', tip), paths.split('\0').filter((path) => path !== '')]
      }),
    treeStands: () => git.checkouts().some(({ path }) => path === tree),
  }
}
type Shop = ReturnType<typeof shop>

const unfinished = `Unfinished work of ${name}`
const own = "The agent's own"

test('what an agent left is kept on its branch, which the log names with its last commit, and the tree goes', async () => {
  const cases: readonly (readonly [string, (made: Shop) => unknown, readonly unknown[]])[] = [
    [
      'a changed and a new file',
      ({ write }) => {
        write('b.txt')
        write('Kasse für [alle].ts')
      },
      [[branch, unfinished, ['Kasse für [alle].ts', 'b.txt']]],
    ],
    [
      'a deletion the agent has staged',
      ({ does, files }) => {
        files.delete(`${tree}/b.txt`)
        does(tree, 'add', '-A')
      },
      [[branch, unfinished, ['b.txt']]],
    ],
    ['commits alone', ({ commit }) => commit('a.ts'), [[branch, own, ['a.ts']]]],
    ['nothing', () => undefined, []],
    [
      'work that has landed',
      ({ commit, does }) => {
        commit('a.ts')
        does('/shop', 'merge', '--no-ff', '--no-edit', branch)
      },
      [],
    ],
    [
      'a tree deleted by hand',
      ({ commit, files }) => {
        commit('a.ts')
        for (const path of [...files.keys()]) if (path.startsWith(`${tree}/`)) files.delete(path)
      },
      [[branch, own, ['a.ts']]],
    ],
  ]
  for (const [state, prepare, expected] of cases) {
    const made = shop()
    prepare(made)
    const { text, exitCode } = await made.call()
    expect([state, made.kept()]).toEqual([state, expected])
    expect(made.discarded()).toMatchObject([{ agent: name, reason }])
    expect([state, exitCode, made.treeStands(), made.git.commitOf(branch) !== null]).toEqual([
      state,
      0,
      false,
      expected.length > 0,
    ])
    expect(text).toContain(expected.length > 0 ? branch : discardTexts.noneKept)
  }
})

test("the agent's claims end with its work, and its record holds the last commit", async () => {
  const made = shop()
  made.commit('a.ts')
  const claim = { id: 'L-1', at: recorded.createdAt, event: 'open', kind: 'claim', text: 'a.ts', holder: name }
  made.files.set(ledger, `${JSON.stringify(claim)}\n`)
  await made.call()
  expect(JSON.parse(made.files.get(ledger)?.trim().split('\n').at(-1) ?? '')).toMatchObject({
    id: 'L-1',
    event: 'close',
  })
  expect(JSON.parse(made.files.get(record) ?? '')).toMatchObject({ tip: made.git.commitOf(branch) })
})

test('what the set-up left stands in no commit, though the agent staged it, but for a file the agent changed since', async () => {
  const made = shop()
  made.write('.env', 'KEY=1\n')
  made.write('b.txt', 'by the set-up\n')
  made.write('made.ts', 'changed by the agent\n')
  made.write('own.ts')
  const left = (path: string, size: number, isNew = true) => ({ path, isNew, size, mtimeMs: 0 })
  const files = [left('.env', 6), left('b.txt', 14, false), left('made.ts', 3)]
  made.files.set(setUp, JSON.stringify({ files }))
  made.does(tree, 'add', '-A')
  await made.call()
  expect(made.kept()).toEqual([[branch, unfinished, ['made.ts', 'own.ts']]])
})

test('commits that no record would know get a branch of their own, and the first one stays only for a commit of its own', async () => {
  const cases: readonly (readonly [string, (made: Shop) => unknown, readonly unknown[]])[] = [
    [
      'on no branch, with a file',
      ({ does, write }) => {
        does(tree, 'switch', '--detach', 'HEAD')
        write('a.ts')
      },
      [[apart, unfinished, ['a.ts']]],
    ],
    [
      'on no branch, with a file, and a commit on the first branch',
      ({ commit, does, write }) => {
        commit('first.ts')
        does(tree, 'switch', '--detach', 'shop-1')
        write('a.ts')
      },
      [
        [branch, own, ['first.ts']],
        [apart, unfinished, ['a.ts']],
      ],
    ],
    ['on no branch, with nothing', ({ does }) => does(tree, 'switch', '--detach', 'HEAD'), []],
    [
      "on a branch of the agent's own making",
      ({ commit, does }) => {
        does(tree, 'switch', '-c', 'other')
        commit('a.ts')
      },
      [[apart, own, ['a.ts']]],
    ],
    [
      "on a branch of the agent's own making, at the last commit of the first",
      ({ commit, does }) => {
        commit('a.ts')
        does(tree, 'switch', '-c', 'other')
      },
      [[branch, own, ['a.ts']]],
    ],
    [
      'on the new branch already, after a call that was cut short',
      ({ does, write }) => {
        does(tree, 'switch', '-c', apart)
        write('a.ts')
      },
      [[apart, unfinished, ['a.ts']]],
    ],
  ]
  for (const [state, prepare, expected] of cases) {
    const made = shop()
    prepare(made)
    const other = made.git.commitOf('other')
    await made.call()
    expect([state, made.kept()]).toEqual([state, expected])
    expect([state, made.git.commitOf('other')]).toEqual([state, other])
    const standing = [branch, apart].filter((one) => made.git.commitOf(one) !== null)
    expect([state, standing, made.treeStands()]).toEqual([state, made.kept().map(([one]) => one), false])
  }
})

test('a branch is written down before it is cut, and none is cut where that cannot be done', async () => {
  const made = shop()
  made.does(tree, 'switch', '--detach', 'HEAD')
  made.write('a.ts')
  made.holdFile(record, 'EBUSY', Infinity)
  const { text, exitCode } = await made.call()
  expect([exitCode, text.includes(record), made.git.commitOf(apart), made.discarded()]).toEqual([1, true, null, []])
  made.holdFile(record, 'EBUSY', 0)
  await made.call()
  expect((JSON.parse(made.files.get(record) ?? '') as Helper).created?.at(-1)).toEqual({ kind: 'branch', name: apart })
})

test('where the files cannot all go into a commit nothing is given up, and the answer says why', async () => {
  // The last field: whether the branch for a tree on none was cut before that.
  const cases: readonly (readonly [string, (made: Shop) => unknown, boolean])[] = [
    ['Git said:', ({ does }) => does('/shop', 'config', 'commit.gpgsign', 'true'), true],
    // The commit would hold the name of its last commit in place of its files.
    [`${tree}/till/sub`, ({ files }) => files.set(`${tree}/till/sub/.git/HEAD`, ''), false],
  ]
  for (const [word, prepare, isCut] of cases) {
    const made = shop()
    made.does(tree, 'switch', '--detach', 'HEAD')
    made.write('a.ts')
    prepare(made)
    const { text, exitCode } = await made.call()
    expect(text).toContain(word)
    expect([exitCode, made.discarded(), made.treeStands(), made.files.has(`${tree}/a.ts`)]).toEqual([1, [], true, true])
    expect([word, made.git.commitOf(apart) !== null]).toEqual([word, isCut])
  }
})

test('an agent that runs, or of which that cannot be read, keeps its work', async () => {
  const started = `${data}/started/a7.json`
  const cases: readonly (readonly [string, (made: Shop) => unknown])[] = [
    [`${name} still runs`, ({ listed }) => listed.push({ id: 'a7', status: 'running' })],
    // It waits for a command of its own.
    [`${name} still runs`, ({ listed }) => listed.push({ id: 'a7', status: 'waiting' })],
    [record, ({ files }) => files.set(record, '{')],
    [started, ({ files }) => files.set(started, '{')],
  ]
  for (const [word, prepare] of cases) {
    const made = shop()
    made.write('a.ts')
    prepare(made)
    const { text, exitCode } = await made.call()
    expect(text).toContain(word)
    expect([word, exitCode, made.discarded(), made.treeStands()]).toEqual([word, 1, [], true])
    expect(made.does(tree, 'status', '--porcelain')).toBe('?? a.ts')
  }
})

test('a name no agent has, an agent without a tree and a session that has ended are told so', async () => {
  const cases = [
    [shop(), 'S9-BUILD', discardTexts.noAgent],
    [shop(), `../agents/${name}`, discardTexts.noAgent],
    [shop({}, { tree: null, branch: null }), name, discardTexts.nothing(name)],
    [shop({ end: recorded.createdAt }), name, discardTexts.noSession],
  ] as const
  for (const [made, agent, text] of cases) {
    // The made-up disk follows no "..", so the record lies there by that very name.
    made.files.set(`${data}/shop/agents/../agents/${name}.json`, made.files.get(record) ?? '')
    expect(await made.call(agent)).toEqual({ text, exitCode: 1 })
    expect([made.discarded(), made.treeStands()]).toEqual([[], true])
  }

  // As after a landing, which would otherwise read as given up.
  const gone = shop()
  gone.does('/shop', 'worktree', 'remove', tree)
  gone.does('/shop', 'branch', '-D', branch)
  expect(await gone.call()).toEqual({ text: discardTexts.nothing(name), exitCode: 1 })
  expect(gone.discarded()).toEqual([])
})

test('without its line in the log the tree stays, though the work is committed', async () => {
  const cases: readonly (readonly [string, (made: Shop) => unknown])[] = [
    [
      'another conversation took this folder',
      ({ files, after }) => {
        after.commit = () => files.set(held, JSON.stringify({ conversation: 'another', title: null, work: 'shop' }))
      },
    ],
    [
      log,
      ({ files, holdFile }) => {
        const line = { at: recorded.createdAt, kind: 'opened', session: 'shop-1', conversation: me }
        files.set(log, `${JSON.stringify(line)}\n`)
        holdFile(log, 'EBUSY', Infinity)
      },
    ],
  ]
  for (const [word, prepare] of cases) {
    const made = shop()
    made.write('a.ts')
    prepare(made)
    const { text, exitCode } = await made.call()
    expect(text).toContain(word)
    expect(text).toContain(`${name}'s copy of the project was not removed`)
    expect([exitCode, made.treeStands()]).toEqual([1, true])
    expect(made.does('/shop', 'log', '-1', '--format=%s', branch)).toBe(unfinished)
  }
})

test('after a removal that was cut short the same call ends it, and no commit deletes what git had taken by then', async () => {
  const cases: readonly (readonly [string, (made: Shop) => unknown, readonly unknown[], readonly unknown[]])[] = [
    [
      'a file',
      ({ write }) => {
        write('own.ts')
      },
      [[branch, unfinished, ['own.ts']]],
      [],
    ],
    ['nothing', () => undefined, [], []],
    [
      'a file, and one more came since',
      ({ write }) => {
        write('own.ts')
      },
      [[branch, unfinished, ['own.ts']]],
      ['late.ts'],
    ],
  ]
  for (const [state, prepare, first, late] of cases) {
    const made = shop()
    prepare(made)
    made.killed.push('b.txt')
    expect([state, (await made.call()).exitCode, made.kept()]).toEqual([state, 1, first])
    expect([made.treeStands(), made.files.has(`${tree}/b.txt`)]).toEqual([true, false])
    for (const path of late) made.write(String(path))
    expect([state, (await made.call()).exitCode, made.treeStands()]).toEqual([state, 0, false])
    expect([state, made.kept()]).toEqual([state, late.length === 0 ? first : [[branch, unfinished, late]]])
  }
})

test('git changes nothing in a folder that is no tree of the agent, which is named as standing while its branch is noted', async () => {
  const cases: readonly (readonly [string, (made: Shop) => unknown])[] = [
    [tree, ({ files }) => files.delete(`${tree}/.git`)],
    // A record that somebody changed.
    [
      '/shop',
      ({ files }) => files.set(record, (files.get(record) ?? '').replace(`"tree":"${tree}"`, '"tree":"/shop"')),
    ],
  ]
  for (const [folder, prepare] of cases) {
    const made = shop()
    made.commit('a.ts')
    prepare(made)
    made.files.set(`${folder}/b.txt`, 'new\n')
    const before = made.git.commitOf('shop-1')
    const { text, exitCode } = await made.call()
    expect(made.kept()).toEqual([[branch, own, ['a.ts']]])
    expect([folder, exitCode, made.files.get(`${folder}/b.txt`)]).toEqual([folder, 1, 'new\n'])
    expect([made.git.commitOf('shop-1'), made.does('/shop', 'branch', '--show-current')]).toEqual([before, 'shop-1'])
    expect(text).toContain(discardTexts.treeStays(name, ''))
    expect(text).toContain(branch)
  }

  // Nobody has looked into the folder, so that it held nothing is not known.
  const empty = shop()
  empty.files.delete(`${tree}/.git`)
  const { text } = await empty.call()
  expect(text).toContain(discardTexts.treeStays(name, ''))
  expect(text).not.toContain(discardTexts.noneKept)
})
