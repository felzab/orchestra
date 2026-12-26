// The operation `discard`: what of an agent's work is kept on which branch, when its tree goes, and that one is kept.
import type { EngineInterface, ProcessRunInit } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { briefFile } from '../mod/core/paths.ts'
import { asLedgerLine, type Helper, type LedgerLine, openEntries, type Work } from '../mod/core/records.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { timeAt } from '../mod/core/time.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { coveredTexts } from '../mod/text/covered.ts'
import { discardTexts } from '../mod/text/discard.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { workTexts } from '../mod/text/work.ts'
import { agentFiles, callOf, cutAt, data, held, makeCaller, me, recorded, run, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const name = 'S1-BUILD'
const tree = '/shop/.claude/worktrees/agent-a7'
const branch = 'worktree-agent-a7'
const apart = `${branch}-detached`
const log = `${data}/shop/log/0001.jsonl`
const ledger = `${data}/shop/ledger/0001.jsonl`
const record = `${data}/shop/agents/${name}.json`
const oldRecord = `${data}/old/agents/${name}.json`
const setUp = '/home/ada/.cache/orchestra/shop/shop-1/scratch/agent-a7/set-up.json'
const reason = 'Another way was taken.'

interface Line {
  readonly kind: string
  readonly branches: readonly { readonly branch: string; readonly tip: string }[]
}

/** A folder with git whose agent S1-BUILD has reported, with a tree of its own in which nothing was done yet. */
function shop(session: Partial<Work['sessions'][0]> = {}, change: Partial<Helper> = {}) {
  const made = makeCaller(worked(me, cutAt('0a1b2c3', { way: 'simple', ...session })))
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
  /** The words of git's command that it refuses. */
  const refusing = new Set<string>()
  /** How often git was asked. */
  const asks = { count: 0 }
  const process = {
    run: async (argv: readonly string[], init: ProcessRunInit) => {
      asks.count += 1
      if (argv.includes('remove') && killed.length > 0) {
        for (const path of killed.splice(0)) files.delete(`${tree}/${path}`)
        throw new Error('$.process.run(git) was aborted')
      }
      if (argv.some((word) => refusing.has(word))) return { exitCode: 128, stdout: '', stderr: 'fatal: planted' }
      const answer = await $.process.run([...argv], init)
      if (argv.includes('commit')) after.commit()
      return answer
    },
  }
  const engine = { ...$, process, agent: { list: () => Promise.resolve(listed) } } as unknown as EngineInterface
  const discarded = (path = log): readonly Line[] =>
    (files.get(path) ?? '')
      .split('\n')
      .filter((line) => line.includes('"discarded"'))
      .map((line) => JSON.parse(line) as Line)
  return {
    ...made,
    engine,
    git,
    does,
    write,
    commit,
    listed,
    after,
    killed,
    refusing,
    asks,
    discarded,
    call: (agent = name, input: JsonObject = { reason }): Promise<Answer> =>
      answerCall(engine, makeRegistry(engine), callOf('discard', 'coordinator', { agent, ...input }), run),
    /** Gives the agent to another work of this folder that has ended, unless `change` says otherwise. */
    moveToOld: (change: Partial<Work> = {}): void => {
      const [session] = recorded.sessions
      const { createdAt } = recorded
      const sessions = [{ ...session, name: 'old-1', end: createdAt }]
      const old = { ...recorded, name: 'old', end: { at: createdAt, how: 'done' }, sessions, ...change }
      files.set(`${data}/old/work.json`, JSON.stringify(old))
      for (const [path, text] of Object.entries(agentFiles('a7', name, { state: 'reported', session: 'old-1' }))) {
        files.delete(path)
        files.set(path.replace(`${data}/shop/`, `${data}/old/`), text.replace('"work":"shop"', '"work":"old"'))
      }
    },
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
    [
      'a file that a hook of the project refuses',
      ({ git, write }) => {
        write('a.ts')
        git.hooks.set('pre-commit', 'not clean')
      },
      [[branch, unfinished, ['a.ts']]],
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
    expect(text).toContain(expected.length > 0 ? branch : discardTexts.noneKept(name))
  }
})

test("the agent's claims end with its work, and once the person keeps its tree", async () => {
  const claim = { id: 'L-1', at: recorded.createdAt, event: 'open', kind: 'claim', text: 'a.ts', holder: name }
  for (const [how, input] of [
    ['discarded', { reason }],
    ['kept', { keep: true }],
  ] as const) {
    const made = shop()
    made.commit('a.ts')
    made.files.set(ledger, `${JSON.stringify(claim)}\n`)
    await made.call(name, input)
    const last = JSON.parse(made.files.get(ledger)?.trim().split('\n').at(-1) ?? '') as object
    expect(last).toMatchObject({ id: 'L-1', event: 'close', how })
  }
})

test('a finding closed by a commit that is given up opens again, and of an ended work it goes on the list of the project', async () => {
  const at = recorded.createdAt
  for (const [work, isSquashed] of [['shop', false], ['old', false], ['shop', true]] as const) {
    const made = shop()
    // The first of the two has landed.
    const landed = made.commit('a.ts')
    made.does('/shop', 'merge', '--no-ff', '--no-edit', branch)
    if (isSquashed) {
      // The session's branch was merged into main as one commit, on which the next session began.
      const about = { at, session: 'shop-1', conversation: me, kind: 'landed', agent: name, item: null, paths: [], steps: [] }
      made.files.set(log, `${JSON.stringify({ ...about, commit: made.does('/shop', 'rev-parse', 'HEAD') })}\n`)
      made.does('/shop', 'switch', 'main')
      made.files.set('/shop/a.ts', 'new\n')
      made.does('/shop', 'add', '-A')
      made.does('/shop', 'commit', '-m', 'The first session')
      made.does('/shop', 'switch', '-c', 'shop-2')
      const record = `${data}/shop/work.json`
      made.files.set(record, (made.files.get(record) ?? '').replace('"branch":"shop-1"', '"branch":"shop-2"'))
    }
    const lost = made.commit('b.ts')
    if (work === 'old') made.moveToOld()
    const lines = [['L-1', landed], ['L-2', lost]].flatMap(([id = '', evidence = '']) => [
      { id, at, event: 'open', kind: 'finding', text: `Finding ${id}.`, holder: 'coordinator', class: 'minor' },
      { id, at, event: 'close', how: 'fixed', evidence },
    ])
    // What was proposed to save in a plan is over with the work.
    const saving = { id: 'L-3', at, event: 'open', kind: 'finding', text: 'Drop S3.', holder: 'coordinator', class: 'optional', from: 'shop-1-SAVINGS-READ-PLAN 1 F1' }
    const path = `${data}/${work}/ledger/0001.jsonl`
    made.files.set(path, [saving, ...lines].map((line) => `${JSON.stringify(line)}\n`).join(''))
    // The tree stays until the finding is open, nothing says before that the work is given up, and the same call goes on.
    made.holdFile(path, 'EPERM', 1000)
    const input: JsonObject = work === 'old' ? { reason, work } : { reason }
    expect([(await made.call(name, input)).exitCode, made.treeStands()]).toEqual([1, true])
    expect(made.discarded(`${data}/${work}/log/0001.jsonl`)).toEqual([])
    made.holdFile(path, 'EPERM', 0)
    expect([(await made.call(name, input)).exitCode, made.treeStands()]).toEqual([0, false])
    const added = (made.files.get(path) ?? '').trim().split('\n').slice(5)
    const text = `${workTexts.openAgain('L-2')}Finding L-2.`
    expect(added.map((line) => JSON.parse(line) as object)).toMatchObject([{ id: 'L-4', event: 'open', text }])
    const list = [...made.files].filter(([one]) => one.includes('/waiting/')).map(([, entry]) => JSON.parse(entry) as object)
    expect(list).toMatchObject(work === 'old' ? [{ id: 'L-4', work, text }] : [])
  }
})

test('to give up work asks git no more often where more has landed, of which it may not know every commit', async () => {
  const counts: number[] = []
  for (const isLanded of [false, true]) {
    const made = shop()
    const commits = ['1', '2', '3'].map((text) => {
      made.files.set('/shop/b.txt', text)
      made.does('/shop', 'add', '-A')
      made.does('/shop', 'commit', '-m', 'A landing')
      return made.does('/shop', 'rev-parse', 'HEAD')
    })
    made.commit('a.ts')
    const about = { at: recorded.createdAt, session: 'shop-1', conversation: me, kind: 'landed', agent: 'S2-BUILD', item: null, paths: [], steps: [] }
    const lines = [...commits, 'f'.repeat(40)].map((commit) => `${JSON.stringify({ ...about, commit })}\n`)
    if (isLanded) made.files.set(log, lines.join(''))
    expect((await made.call()).exitCode).toBe(0)
    counts.push(made.asks.count)
  }
  expect(counts[1]).toBe(counts[0])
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

test('what an agent leaves on no branch once it was woken again stands beside what was kept before', async () => {
  const made = shop()
  const { does, write } = made
  for (const path of ['a.ts', 'b.ts', 'c.ts']) {
    if (!made.treeStands()) does('/shop', 'worktree', 'add', '-b', branch, tree)
    does(tree, 'switch', '--detach', 'shop-1')
    write(path)
    expect([path, (await made.call()).exitCode, made.treeStands()]).toEqual([path, 0, false])
  }
  expect(made.kept()).toEqual([[apart, unfinished, ['a.ts']], [`${apart}-2`, unfinished, ['b.ts']], [`${apart}-3`, unfinished, ['c.ts']]])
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

test('a name no agent has, an agent without a tree and a conversation that holds no work are told so', async () => {
  const free = shop()
  free.files.delete(held)
  const cases = [
    [shop(), 'S9-BUILD', discardTexts.noAgent],
    [shop(), `../agents/${name}`, discardTexts.noAgent],
    [shop({}, { tree: null, branch: null }), name, discardTexts.nothing(name)],
    [free, name, discardTexts.noSession],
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
  expect(text).not.toContain(discardTexts.noneKept(name))
})

test('a tree the person keeps stays as it is, and the time stands in the record of its agent', async () => {
  const cases: readonly (readonly [string, JsonObject, (made: Shop) => unknown])[] = [
    [record, { keep: true }, () => undefined],
    [oldRecord, { keep: true, work: 'old' }, ({ moveToOld }) => { moveToOld(); }],
  ]
  const keptAt = timeAt(Date.parse(recorded.createdAt))
  for (const [path, input, prepare] of cases) {
    const made = shop()
    const tip = made.commit('a.ts')
    made.write('b.ts')
    prepare(made)
    const before = JSON.parse(made.files.get(path) ?? '') as object
    expect(await made.call(name, input)).toEqual({ text: discardTexts.stays(name), exitCode: 0 })
    expect(JSON.parse(made.files.get(path) ?? '')).toEqual({ ...before, keptAt })
    expect([made.treeStands(), made.git.commitOf(branch), made.discarded()]).toEqual([true, tip, []])
    expect(made.does(tree, 'status', '--porcelain')).toBe('?? b.ts')
  }

  const unwritten = shop()
  unwritten.holdFile(record, 'EPERM', Infinity)
  expect((await unwritten.call(name, { keep: true })).exitCode).toBe(1)

  // What it does next would else never be asked about.
  const atWork = shop()
  atWork.listed.push({ id: 'a7', status: 'running' })
  expect(await atWork.call(name, { keep: true })).toEqual({ text: discardTexts.runs(name), exitCode: 1 })
  expect(atWork.files.get(record)).not.toContain('keptAt')

  // Once the copy is gone a branch alone is kept, and with none nothing is left that could stay.
  for (const [left, answer] of [
    [branch, { text: discardTexts.stays(name), exitCode: 0 }],
    [apart, { text: discardTexts.stays(name), exitCode: 0 }],
    [null, { text: discardTexts.nothingKept(name), exitCode: 1 }],
  ] as const) {
    const made = shop()
    if (left === apart) made.does(tree, 'switch', '-c', apart)
    made.does('/shop', 'worktree', 'remove', tree)
    if (left !== branch) made.does('/shop', 'branch', '-D', branch)
    expect([left, await made.call(name, { keep: true })]).toEqual([left, answer])
    expect([left, made.files.get(record)?.includes('keptAt')]).toEqual([left, left !== null])
  }

  const misfits: readonly JsonObject[] = [{}, { keep: false }, { keep: true, reason }]
  for (const input of misfits) {
    const made = shop()
    expect((await made.call(name, input)).text).toContain(discardTexts.reasonOrKeep)
    expect(made.treeStands()).toBe(true)
  }
})

test("a kept copy is locked against Claude Code's own clean-up, beside a lock of the person's, and goes once it is given up", async () => {
  const kept = 'you told orchestra to keep it'
  const cases: readonly (readonly [string | null, string])[] = [
    [null, kept],
    [kept, kept],
    ['my notes', 'my notes'],
    ['claude agent agent-a7 (pid 19520)', kept],
  ]
  for (const [before, after] of cases) {
    const made = shop()
    if (before !== null) made.does('/shop', 'worktree', 'lock', '--reason', before, tree)
    expect([before, await made.call(name, { keep: true })]).toEqual([before, { text: discardTexts.stays(name), exitCode: 0 }])
    const [, lock] = /^locked (.*)$/m.exec(made.does('/shop', 'worktree', 'list', '--porcelain')) ?? []
    expect([before, lock]).toEqual([before, after])
    expect([before, (await made.call()).exitCode, made.treeStands()]).toEqual([before, ...(after === kept ? [0, false] : [1, true])])
  }

  const refused = shop()
  refused.refusing.add('lock')
  const { text, exitCode } = await refused.call(name, { keep: true })
  expect([text, exitCode]).toEqual([`${discardTexts.stays(name)}\n\n${discardTexts.notLocked('fatal: planted')}`, 0])
  expect(refused.files.get(record)).toContain('keptAt')
})

test('once the session has ended its conversation can still give up what an agent left, or keep it', async () => {
  const made = shop({ end: recorded.createdAt })
  made.write('a.ts')
  expect(await made.call(name, { keep: true })).toEqual({ text: discardTexts.stays(name), exitCode: 0 })
  expect(made.treeStands()).toBe(true)
  const { text, exitCode } = await made.call(name, { reason: `Not with ghp_${'a1B2'.repeat(9)}.` })
  expect([exitCode, made.treeStands(), made.kept()]).toEqual([0, false, [[branch, unfinished, ['a.ts']]]])
  expect(text).toContain(secretStrings.notKept)
  expect(text).toContain(discardTexts.kept([{ branch, tip: made.git.commitOf(branch) ?? '' }], true))
  expect(made.discarded()).toMatchObject([{ agent: name, session: 'shop-1', conversation: me, reason: `Not with ${secretStrings.removed}.` }])
})

test('the work of an agent of an ended work is given up in the log of that work', async () => {
  const made = shop()
  const tip = made.commit('a.ts')
  made.moveToOld()
  const { text, exitCode } = await made.call(name, { reason, work: 'old' })
  expect([exitCode, made.treeStands(), made.git.commitOf(branch)]).toEqual([0, false, tip])
  expect(text).toContain(discardTexts.kept([{ branch, tip }], true))
  expect(made.discarded()).toEqual([])
  expect(made.discarded(`${data}/old/log/0001.jsonl`)).toMatchObject([
    { agent: name, session: 'old-1', conversation: me, branches: [{ branch, tip }], reason },
  ])

  const cases: readonly (readonly [string, Partial<Work>])[] = [
    ['old', { end: null }],
    ['old', { workspace: '/till' }],
    ['none', {}],
    ['shop/../old', {}],
  ]
  for (const [work, change] of cases) {
    const other = shop()
    other.commit('a.ts')
    other.moveToOld(change)
    // The made-up disk follows no "..", so the record lies there by that very name.
    other.files.set(`${data}/shop/../old/work.json`, other.files.get(`${data}/old/work.json`) ?? '')
    expect(await other.call(name, { reason, work })).toEqual({ text: discardTexts.notEnded(work), exitCode: 1 })
    expect(other.treeStands()).toBe(true)
  }
})

// An order nobody has started on

const shopFolder = `${data}/shop`
const entry = (id: string, fields: JsonObject): string =>
  `${JSON.stringify({ id, at: recorded.createdAt, event: 'open', holder: 'coordinator', ...fields })}\n`

/** The folder of `shop`, whose plan has two items on one path, and nobody ran there but the agent S1-BUILD where it `hasRun`. */
function ordered(hasRun = false, session: Partial<Work['sessions'][0]> = {}) {
  const made = shop(session)
  const items = ['S1', 'S2'].map((id) => ({ id, title: 'The till', paths: ['src/a.ts'], requirements: [], premises: [] }))
  made.files.set(`${shopFolder}/plan.json`, JSON.stringify({ format: 1, sessions: [], items }))
  if (hasRun) made.files.set(briefFile(shopFolder, name), `Agent: ${name}\nJob: build\nItem: S1 \u00B7 The till\n`)
  else made.files.delete(record)
  const engine = { ...made.engine, plugin: { root: '/plugin' } } as unknown as EngineInterface
  const act = (operation: string, input: JsonObject): Promise<Answer> =>
    answerCall(engine, makeRegistry(engine), callOf(operation, 'coordinator', input), run)
  return {
    ...made,
    brief: (item: string, more: JsonObject = {}) => act('brief', { item, job: 'build', ...more }),
    endStage: () => act('review', { stage: 'whole', end: true }),
    takeBack: (agent = name) => act('discard', { agent, reason: 'The item\nwas changed.' }),
    order: (agent = name) => made.files.get(briefFile(shopFolder, agent)),
    open: () => {
      const lines = (made.files.get(ledger) ?? '').split('\n').filter((line) => line !== '')
      const read = lines.map((line) => asLedgerLine(JSON.parse(line) as JsonObject))
      return openEntries(read.flatMap((one): LedgerLine[] => (one.kind === 'fits' ? [one.value] : [])))
    },
  }
}

test('an order that was never sent is taken back with its start that waits, its path is free, and its name is given no more', async () => {
  const made = ordered()
  expect((await made.brief('S1')).exitCode).toBe(0)
  expect((await made.brief('S2')).exitCode).toBe(1)
  const waits = { kind: 'dispatch', text: 'Send it out.', trigger: 'slot' }
  made.files.set(ledger, entry('L-1', { ...waits, agent: name }) + entry('L-2', { ...waits, agent: 'S3-BUILD' }))
  const before = made.order()
  expect(await made.takeBack()).toEqual({ text: discardTexts.takenBack(name), exitCode: 0 })
  const line = discardTexts.takenBackAt(timeAt(Date.UTC(2026, 0, 2, 3, 4, 5)), JSON.stringify('The item\nwas changed.'))
  expect(made.order()).toBe(`${line}\n\n${before ?? ''}`)
  expect(made.open().map(({ agent }) => agent)).toEqual(['S3-BUILD'])
  // It is no order any more, so there is nothing left to take back.
  const files = [...made.files].filter(([path]) => !path.includes('/log/'))
  expect(await made.takeBack()).toEqual({ text: discardTexts.noAgent, exitCode: 1 })
  expect([...made.files].filter(([path]) => !path.includes('/log/'))).toEqual(files)
  expect((await made.brief('S2')).exitCode).toBe(0)
  const token = `ghp_${'a1B2'.repeat(9)}`
  const masked = await made.call('S2-BUILD', { reason: `Not with ${token}.` })
  expect(masked).toEqual({ text: [discardTexts.takenBack('S2-BUILD'), secretStrings.notKept].join('\n\n'), exitCode: 0 })
  for (const text of made.files.values()) expect(text).not.toContain(token)
  // The same order written again is one of its own, under the next name.
  expect((await made.brief('S1')).exitCode).toBe(0)
  expect([made.order(), made.order(`${name}-2`)?.startsWith(`Agent: ${name}-2\n`)]).toEqual([`${line}\n\n${before ?? ''}`, true])
})

test('an order that took up the work of another agent gives its questions back, once, and that work can be taken up again', async () => {
  const made = ordered(true)
  const asks = { kind: 'question', agent: name }
  made.files.set(ledger, entry('L-1', { ...asks, text: 'Is tea sold?' }) + entry('L-2', { ...asks, text: 'Which till?' }))
  const next = `${name}-2`
  expect((await made.brief('S1', { after: name })).exitCode).toBe(0)
  expect(made.open()).toEqual([])
  // The first call is cut off right before it changes the order's file.
  made.holdFile(briefFile(shopFolder, next), 'EPERM', 1000)
  expect((await made.takeBack(next)).exitCode).toBe(1)
  made.holdFile(briefFile(shopFolder, next), 'EPERM', 0)
  const text = [discardTexts.takenBack(next), discardTexts.askedAgain(name, 2)].join('\n\n')
  expect(await made.takeBack(next)).toEqual({ text, exitCode: 0 })
  expect(made.open()).toMatchObject([
    { ...asks, text: 'Is tea sold?', holder: 'coordinator' },
    { ...asks, text: 'Which till?', holder: 'coordinator' },
  ])
  expect((await made.brief('S1', { after: name })).exitCode).toBe(0)
  expect(made.order(`${name}-3`)).toContain('Is tea sold?')
})

test("an order that takes a reader's work up is taken back, and the stage it read for closes without it", async () => {
  const stage = { stage: 'whole', number: 1, item: 'S1', commit: null, base: null, tree: null, readers: [name] } as const
  const made = ordered(true, { way: 'simple', stages: [stage] })
  const next = `${name}-2`
  const header = `Agent: ${next}\nJob: review-code\nItem: S1 \u00B7 The till\nSucceeds: ${name}\nStage: whole-1\n`
  made.files.set(briefFile(shopFolder, next), header)
  expect((await made.endStage()).exitCode).toBe(1)
  expect(await made.takeBack(next)).toEqual({ text: discardTexts.takenBack(next), exitCode: 0 })
  expect((await made.endStage()).exitCode).toBe(0)
})

test('what waits for a report that will not come is named as the order is taken back', async () => {
  const made = ordered()
  await made.brief('S1')
  const waits = { kind: 'action', text: 'Tell the bakery.' }
  const others = entry('L-2', { ...waits, trigger: `reported:${name}-2` }) + entry('L-3', waits)
  made.files.set(ledger, entry('L-1', { ...waits, trigger: `reported:${name}` }) + others)
  const text = [discardTexts.takenBack(name), discardTexts.waitsForIt(['L-1'], name)].join('\n\n')
  expect(await made.takeBack()).toEqual({ text, exitCode: 0 })
  expect(made.open().map(({ id }) => id)).toEqual(['L-1', 'L-2', 'L-3'])
})

test('an order stays whose agent has started, that a stage or the person holds, or that is of another work', async () => {
  const question = { kind: 'question', holder: 'person', text: coveredTexts.asks('S1', 'The till', 2), options: ['A', 'B'] }
  const cases: readonly (readonly [string, string, (made: ReturnType<typeof ordered>) => unknown, JsonObject?])[] = [
    [
      'its agent is about to start',
      discardTexts.nothing(name),
      ({ files }) => files.set(record, agentFiles('a7', name, { agentId: null, tree: null, branch: null, state: 'dispatched' })[record] ?? ''),
    ],
    [
      'it reads for a stage',
      discardTexts.reads(name, 'whole'),
      ({ files }) => files.set(briefFile(shopFolder, name), `Agent: ${name}\nJob: review-intent\nItem: S1 \u00B7 The till\nStage: whole-1\n`),
    ],
    ['the person is asked', discardTexts.asksPerson(name, 'S1'), ({ files }) => files.set(ledger, entry('L-1', question))],
    [
      'another conversation holds the work',
      'another conversation',
      ({ files }) => files.set(held, JSON.stringify({ conversation: 'another', title: null, work: 'shop' })),
    ],
    [
      'the work this conversation held has ended',
      discardTexts.noAgent,
      ({ files }) => {
        const path = `${shopFolder}/work.json`
        const work = JSON.parse(files.get(path) ?? '') as Work
        const sessions = work.sessions.map((one) => ({ ...one, end: recorded.createdAt }))
        files.set(path, JSON.stringify({ ...work, sessions, end: { at: recorded.createdAt, how: 'done' } }))
      },
    ],
    [
      'its work has ended',
      discardTexts.noAgent,
      ({ files, moveToOld, order }) => {
        moveToOld()
        files.delete(oldRecord)
        files.set(briefFile(`${data}/old`, name), order() ?? '')
      },
      { work: 'old' },
    ],
  ]
  for (const [why, said, prepare, more = {}] of cases) {
    const made = ordered()
    await made.brief('S1')
    prepare(made)
    const orders = () => [...made.files].filter(([path]) => /\/(?:briefs|ledger)\//.test(path))
    const before = orders()
    const { text, exitCode } = await made.call(name, { reason, ...more })
    expect([why, exitCode, orders()]).toEqual([why, 1, before])
    expect(text).toContain(said)
  }
})
