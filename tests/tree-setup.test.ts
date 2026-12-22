// What the set-up of a tree left there, and what changed in the tree beyond it.
import type { EngineInterface, ProcessSpawnRequest } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { LeftBySetUp } from '../mod/core/records.ts'
import { makeScope } from '../mod/events/session.ts'
import { mayRun } from '../mod/io/command-approval.ts'
import { changedBeyondSetUp, keepSetUp, leftBySetUp, setUpNote, setUpTree } from '../mod/io/tree-setup.ts'
import { agentFiles, data, faultsIn, held, makeCaller, me, run, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const command = 'pnpm install'
const main = '/Läden & mehr'
const tree = { agentId: 'a7', path: `${main}/.claude/worktrees/agent-a7`, branch: 'worktree-agent-a7', commit: null }
const project = { '/shop/.claude/orchestra/config.json': JSON.stringify({ 'tree.setup': command }) }
const folderIn = (session: string): string => `/home/ada/.cache/orchestra/shop/${session}/scratch/agent-a7`
const folder = folderIn('shop-1')
const nothing: LeftBySetUp = { files: [] }
const ended = (exitCode: number | null, tail = '') => ({ kind: 'ran', exitCode, seconds: 1, tail }) as const

/** A live session, and a fresh tree of the agent `a7` in a project whose path holds a space and an umlaut. */
async function treeOf(given: Readonly<Record<string, string>> = {}, answers: readonly string[] = []) {
  const caller = makeCaller({ files: { ...worked(me).files, ...given }, answers })
  const git = makeGit(caller.files)
  for (const name of ['kept.ts', 'lost.ts', 'staged.ts']) caller.files.set(`${main}/${name}`, 'old\n')
  caller.files.set(`${main}/.gitignore`, 'node_modules/\ndist/\n')
  for (const args of [
    ['init', '-b', 'main'],
    ['add', '-A'],
    ['commit', '-m', 'first'],
    ['worktree', 'add', '-b', tree.branch, tree.path],
  ]) {
    git.run(main, args)
  }
  const { $ } = withGit(caller, git)
  const scope = await makeScope($, run)
  const write = (path: string, text: string) => $.fs.write(`${tree.path}/${path}`, text)
  return {
    ...caller,
    $,
    scope,
    git,
    write,
    keep: (ran: Parameters<typeof keepSetUp>[3]) => keepSetUp($, scope, { tree, folder, command }, ran),
    left: () => leftBySetUp($, scope, 'a7'),
    beyond: () => changedBeyondSetUp($, scope, tree),
  }
}

test('a project without a command sets up nothing and leaves no file', async () => {
  const { $, scope, files } = await treeOf()
  expect(await setUpTree($, scope, tree)).toEqual({ kind: 'none' })
  expect([...files.keys()].filter((path) => path.startsWith(folder))).toEqual([])
})

test('a command the person has not said yes to does not run, asks nobody, and is named in the folder of the session the agent belongs to', async () => {
  const earlier = agentFiles('a7', 'S1-BUILD')
  const index = Object.entries(earlier).find(([path]) => path.includes('/started/')) ?? ['', '']
  for (const [session, files] of [
    // While the tree of a new agent is made, no entry names it.
    ['shop-1', project],
    ['shop-0', { ...project, [index[0]]: index[1].replace('"session":"shop-1"', '"session":"shop-0"') }],
  ] as const) {
    const one = await treeOf(files)
    // The list of a tree that stood there before says nothing of the one made anew.
    const before = { files: [{ path: 'made.ts', isNew: true, size: 1, mtimeMs: 2 }] }
    one.files.set(`${folderIn(session)}/set-up.json`, JSON.stringify(before))
    expect(await one.left()).toEqual(before)
    expect(await setUpTree(one.$, one.scope, tree)).toEqual({ kind: 'notRun', command, why: 'unasked' })
    expect(one.files.get(`${folderIn(session)}/set-up.txt`)).toContain(
      `${command}\nWhat became of it: it did not run, since the person has not said yes to it.`,
    )
    expect([one.asked, await one.left()]).toEqual([[], nothing])
  }
})

test('an allowed command runs in the tree, and is stopped once its ten minutes are over', async () => {
  const one = await treeOf(project, ['Run it'])
  expect(await mayRun(one.$, one.scope, command)).toBe('allowed')
  const started: ProcessSpawnRequest[] = []
  let hasEnded = false
  let begin: () => void = () => undefined
  const hasBegun = new Promise<void>((resolve) => {
    begin = resolve
  })
  const spawn = (request: ProcessSpawnRequest) => {
    started.push(request)
    begin()
    // The one that prints what the stopped command had printed.
    if (hasEnded) return { next: () => Promise.resolve({ done: true, value: { code: 0, signal: null } }) }
    let end: () => void = () => undefined
    const over = new Promise((resolve) => {
      end = () => {
        hasEnded = true
        resolve({ done: true, value: undefined })
      }
    })
    const stop = () => {
      end()
      return over
    }
    return { next: () => over, return: stop }
  }
  const settings = { read: () => Promise.resolve(undefined) }
  const $ = { ...one.$, process: { ...one.$.process, spawn }, settings } as unknown as EngineInterface
  const running = setUpTree($, one.scope, tree)
  await hasBegun
  await $.clock.sleep(10 * 60_000 - 1)
  expect(hasEnded).toBe(false)
  await $.clock.sleep(1)
  expect(await running).toEqual({ kind: 'ran', command, exitCode: null })
  expect(started[0]?.argv.at(-1)).toBe(command)
  expect(started.map(({ cwd }) => cwd)).toEqual([tree.path, tree.path])
})

test('where nothing can tell which session is live, no set-up is passed over in silence', async () => {
  for (const path of [held, `${data}/shop/work.json`]) {
    const one = await treeOf(project)
    one.state.set('heldWork', 'shop')
    one.files.set(path, '{')
    await expect(setUpTree(one.$, one.scope, tree)).rejects.toThrow('read the work this conversation holds')
    expect(await one.left()).toEqual(nothing)
  }
})

test('the agent reads the command, how it ended and the last lines it printed, however it ended', async () => {
  const head = `The command that sets up this copy of the project: ${command}\nWhat became of it: `
  for (const [ran, text] of [
    [ended(0, 'one\r\ntwo'), 'it ended with exit code 0.\n\nIts last lines:\none\ntwo\n'],
    [ended(1), 'it ended with exit code 1.\n'],
    [ended(null, 'half'), 'it was stopped after ten minutes, before it was done.\n\nIts last lines:\nhalf\n'],
  ] as const) {
    const one = await treeOf()
    await one.write('made.ts', 'made\n')
    await one.keep(ran)
    expect(one.files.get(`${folder}/set-up.txt`)).toBe(head + text)
    // What a failed one left is no work of the agent's either.
    expect([(await one.left()).files.map(({ path }) => path), await one.beyond()]).toEqual([['made.ts'], []])
    expect(faultsIn(one)).toEqual([])
  }
})

test('each file the set-up left stands in the list as new or changed with its size and time, and a link and a deleted one with 0', async () => {
  const one = await treeOf()
  const at = await one.$.clock.now()
  await one.write('dist/ignored.js', 'ignored\n')
  await one.write('kept.ts', 'changed\n')
  await one.write('ein Ordner/grün.ts', 'new\n')
  await one.write('staged.ts', 'staged\n')
  await one.write('added.ts', 'added\n')
  one.git.run(tree.path, ['add', 'staged.ts', 'added.ts'])
  await one.$.fs.remove(`${tree.path}/lost.ts`)
  // Git ignores a folder of this name and no link. It sees the link as a file, which the made-up one needs told.
  one.files.set(`${main}/node_modules/till.js`, 'installed\n')
  one.links.set(`${tree.path}/node_modules`, `${main}/node_modules`)
  one.files.set(`${tree.path}/node_modules`, '')
  // A repository in the tree: a look at its folder would miss what the agent changes in it.
  one.files.set(`${tree.path}/vendor/.git/HEAD`, 'ref: refs/heads/main\n')
  await one.keep(ended(0))
  const { files } = await one.left()
  expect([...files].sort((a, b) => (a.path < b.path ? -1 : 1))).toEqual([
    { path: 'added.ts', isNew: true, size: 6, mtimeMs: at },
    { path: 'ein Ordner/grün.ts', isNew: true, size: 4, mtimeMs: at },
    { path: 'kept.ts', isNew: false, size: 8, mtimeMs: at },
    { path: 'lost.ts', isNew: false, size: 0, mtimeMs: 0 },
    { path: 'node_modules', isNew: true, size: 0, mtimeMs: 0 },
    { path: 'staged.ts', isNew: false, size: 7, mtimeMs: at },
  ])
  // An install in the main checkout changes what the link leads to.
  await one.$.clock.sleep(1000)
  await one.$.fs.write(`${main}/node_modules/more.js`, 'more\n')
  expect(await one.beyond()).toEqual(['vendor/'])
})

test('what the agent changed is named beside what the set-up left, one of its own files among it once the agent touched that', async () => {
  const one = await treeOf()
  const { $, write } = one
  const at = await $.clock.now()
  await write('kept.ts', 'by the set-up\n')
  await write('made.ts', 'made\n')
  await one.keep(ended(0))
  await $.clock.sleep(1000)
  await write('mine.ts', 'mine\n')
  await $.fs.remove(`${tree.path}/lost.ts`)
  expect(await one.beyond()).toEqual(['lost.ts', 'mine.ts'])
  for (const [what, touch] of [
    [
      'another size at the same time, as a copy that keeps it leaves one',
      async () => {
        await write('kept.ts', 'by the set-up, and more\n')
        one.changedAt.set(`${tree.path}/kept.ts`, at)
      },
    ],
    ['the same size at another time', () => write('kept.ts', 'by the agent.\n')],
    ['deleted', () => $.fs.remove(`${tree.path}/kept.ts`)],
    ['deleted and made anew', () => write('kept.ts', 'by the set-up\n')],
  ] as const) {
    await touch()
    expect([what, await one.beyond()]).toEqual([what, ['kept.ts', 'lost.ts', 'mine.ts']])
  }
})

test("without a list, or with one that is damaged, every change counts as the agent's", async () => {
  const one = await treeOf()
  await one.write('made.ts', 'made\n')
  expect([await one.left(), await one.beyond()]).toEqual([nothing, ['made.ts']])
  await one.keep(ended(0))
  expect(await one.beyond()).toEqual([])
  one.files.set(`${folder}/set-up.json`, '{"files":[{"path":"made.ts"')
  expect([await one.left(), await one.beyond()]).toEqual([nothing, ['made.ts']])
})

test('a tree that git cannot read is never one without a change, and its set-up keeps no list', async () => {
  const calls: unknown[][] = []
  const answering = (one: Awaited<ReturnType<typeof treeOf>>, answer: () => Promise<unknown>) => {
    const run = (...given: unknown[]) => {
      calls.push(given)
      return answer()
    }
    return { ...one.$, process: { run } } as unknown as EngineInterface
  }
  const said = (exitCode: number, stdout: string, stderr = '') => Promise.resolve({ exitCode, stdout, stderr })
  for (const [answer, words] of [
    [() => said(128, '', 'fatal: bad index\n'), 'fatal: bad index'],
    [() => Promise.reject(new Error('$.process.run(git) failed to start: ENOENT')), 'Git could not be started'],
    // Cut off at the most Claude Code keeps of an output.
    [() => said(0, '?? one.ts\0?? tw'), 'Git names more changed files there than orchestra can read'],
  ] as const) {
    const one = await treeOf()
    const $ = answering(one, answer)
    await expect(changedBeyondSetUp($, one.scope, tree)).rejects.toThrow(words)
    const kept = keepSetUp($, one.scope, { tree, folder, command }, ended(0))
    await expect(kept).rejects.toThrow("keep what the set-up of an agent's tree printed and left")
    expect([one.files.has(`${folder}/set-up.txt`), await one.left()]).toEqual([true, nothing])
  }
  // Without the setting Git on Windows passes over a folder whose path is too long, and ends with 0 all the same.
  expect(calls[0]?.[0]).toContain('core.longpaths=true')
  expect(calls[0]?.[1]).toMatchObject({ timeoutMs: 10 * 60_000 })
  // Nor does one keep a list whose file another program holds, which is a fault too.
  const shut = await treeOf()
  shut.holdFile(`${folder}/set-up.json`, 'EPERM', Infinity)
  await expect(shut.keep(ended(0))).rejects.toThrow("keep what the set-up of an agent's tree printed and left")
  // Without its own `.git` the checkout around it would answer, which may well hold no change.
  const one = await treeOf()
  await one.$.fs.remove(`${tree.path}/.git`)
  await expect(one.beyond()).rejects.toThrow(`${tree.path} is no longer a copy of the project that Git knows`)
})

test('the reply names the agent, the command and how it ended, once, and says nothing of a set-up that went well', async () => {
  const one = await treeOf()
  const note = (agentId = 'a7') => setUpNote(one.$, one.scope, agentId)
  // An agent without a tree is asked about too.
  expect(await note('a9')).toBe(null)
  for (const [ran, words] of [
    [ended(1), 'it ended with exit code 1'],
    [ended(null), 'it was stopped after ten minutes, before it was done'],
    [{ kind: 'notRun', why: 'unasked' }, 'it did not run, since the person has not said yes to it'],
    [
      { kind: 'notRun', why: 'refused' },
      'it did not run, since the person said no to it; the next conversation, or a changed command, asks again',
    ],
  ] as const) {
    await one.keep(ran)
    expect(await note()).toBe(
      `The agent's copy of the project was not set up as it should be by the command "${command}": ${words}. ` +
        `The agent has started all the same, and ${folder}/set-up.txt holds what is known of it.`,
    )
    expect(await note()).toBe(null)
  }
  // Its spawn names it once the tree stands.
  await one.keep(ended(1))
  for (const [path, text] of Object.entries(agentFiles('a7', 'S1-BUILD'))) one.files.set(path, text)
  expect(await note()).toStartWith("The agent S1-BUILD's copy of the project was not set up")
  await one.keep(ended(0))
  expect(await note()).toBe(null)
})
