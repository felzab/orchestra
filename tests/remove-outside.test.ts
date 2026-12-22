// What orchestra left outside its own folders.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Work, WrittenThing } from '../mod/core/records.ts'
import { makeScope } from '../mod/events/session.ts'
import { listOutside, takeOutside } from '../mod/io/remove-outside.ts'
import { agentFiles, cutAt, data, makeCaller, recorded, run, withGit } from './caller.ts'
import type { Engine } from './engine.ts'
import { makeGit, type MadeUpGit } from './git.ts'

const line = '.claude/worktrees/'
const file = '/shop/.git/info/exclude'
const lineThing = `the line ${line} in ${file}`
const treeOf = (id: string): string => `/shop/.claude/worktrees/agent-${id}`

type Files = Readonly<Record<string, string>>

const workOf = (name: string, change: Partial<Work> = {}): Files => ({
  [`${data}/${name}/work.json`]: JSON.stringify({ ...recorded, name, ...change }),
})
const written = (id: string, change: Partial<WrittenThing>): Files => ({
  [`${data}/written/${id}.json`]: JSON.stringify({
    kind: 'excludeLine',
    target: file,
    value: line,
    work: 'shop',
    session: 'shop-1',
    at: recorded.createdAt,
    takenBack: null,
    ...change,
  }),
})

interface Project {
  readonly files?: Files
  /** What is done in it once it has its first commit, before the files are written. */
  readonly made?: (git: (...args: string[]) => void, engine: Engine, made: MadeUpGit) => void
  readonly hasNoGit?: true
}

/** The project `/shop` with a linked worktree in `/trees/feat`, and these files beside it. */
function project({ files = {}, made, hasNoGit }: Project) {
  const engine = makeCaller()
  const git = makeGit(engine.files, engine.links)
  const call = (...args: string[]): void => {
    const { exitCode, stderr } = git.run('/shop', args)
    if (exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${stderr}`)
  }
  call('init', '-b', 'main')
  call('add', '--', 'a.txt')
  call('commit', '-m', 'first')
  call('worktree', 'add', '-b', 'feat', '/trees/feat')
  made?.(call, engine, git)
  for (const [path, text] of Object.entries(files)) engine.files.set(path, text)
  return { ...engine, $: hasNoGit ? engine.$ : withGit(engine, git).$ }
}

const list = async ($: EngineInterface, work: string | null) => listOutside($, await makeScope($, run), work)
const take = async ($: EngineInterface, work: string | null) => takeOutside($, await makeScope($, run), work)

test('the excluded line goes where nothing needs it any more, and otherwise it stays and the reason is said', async () => {
  const noted = { ...workOf('shop'), ...written('one', {}), [file]: `*.log\n${line}\n` }
  const ended = { end: { at: recorded.createdAt, how: 'done' as const } }
  const addTree =
    (path: string, isDeleted = false): Project['made'] =>
    (git, { files }) => {
      git('worktree', 'add', '-b', 'worktree-agent-a9', path)
      if (isDeleted) for (const one of files.keys()) if (one.startsWith(`${path}/`)) files.delete(one)
    }
  // The text of the file, what else stands, and the reason: `null` where the line goes, `undefined` where nothing is said.
  const cases: readonly (readonly [string, string | null, Project, string | null | undefined, (string | null)?])[] = [
    ['one work alone', `# mine\r\n${line}\n*.log`, {}, null],
    ['the line as the last one, without an end', `# mine\r\n${line}`, {}, null],
    ['noted for a work that is gone by now', `${line}\n`, { files: written('one', { work: 'till' }) }, null],
    ['a work of another folder', `${line}\n`, { files: workOf('till', { workspace: '/till' }) }, null],
    ['a live work here', `${line}\n`, { files: workOf('till') }, 'another work uses this repository'],
    ['an ended work here', `${line}\n`, { files: workOf('till', ended) }, 'another work uses this repository'],
    [
      'a work in a linked worktree',
      `${line}\n`,
      { files: workOf('till', { workspace: '/trees/feat' }) },
      'another work uses this repository',
    ],
    ['both works go', `${line}\n`, { files: workOf('till', { workspace: '/trees/feat' }) }, null, null],
    [
      'a work nobody can read',
      `${line}\n`,
      { files: { [`${data}/till/work.json`]: '{' } },
      'the record of another work cannot be read',
    ],
    [
      'a tree of whoever',
      `${line}\n`,
      { made: addTree(treeOf('a9')) },
      'a copy of the project for an agent still stands',
    ],
    ['a tree whose folder was deleted by hand', `${line}\n`, { made: addTree(treeOf('a9'), true) }, null],
    ['a worktree elsewhere', `${line}\n`, { made: addTree('/trees/fix') }, null],
    ['the line changed', `/${line}*\n`, {}, 'no longer reads as orchestra wrote it'],
    ['the line taken out', '*.log\n', {}, undefined],
    ['the file gone', null, {}, undefined],
    ["the person's own line", `${line}\n`, { files: written('one', { takenBack: recorded.createdAt }) }, undefined],
    ['not saved as UTF-8', `# B\uFFFDro\n${line}\n`, {}, 'not saved as UTF-8'],
    ['no git', `${line}\n`, { hasNoGit: true }, 'Git could not be asked'],
  ]
  for (const [name, text, given, reason, work = 'shop'] of cases) {
    const { $, files } = project({ ...given, files: { ...noted, ...given.files } })
    if (text === null) files.delete(file)
    else files.set(file, text)
    const before = new Map(files)
    const stays = (await list($, work)).find(({ thing }) => thing === lineThing)?.stays
    if (typeof reason === 'string') expect(stays).toContain(reason)
    else expect([name, stays]).toEqual([name, reason])
    // Listing changes nothing.
    expect([name, [...files]]).toEqual([name, [...before]])

    const said = await take($, work)
    if (reason === null) {
      expect([name, said.length, files.get(file)]).toEqual([name, 1, text?.replace(/\.claude\/worktrees\/\n?/, '')])
      before.delete(file)
      before.delete(`${data}/written/one.json`)
      for (const [path, old] of before) expect([name, path, files.get(path)]).toEqual([name, path, old])
      // The same call again finds nothing to do, and a line the person writes later is not orchestra's.
      files.set(file, `${line}\n`)
      expect([name, await take($, work), files.get(file)]).toEqual([name, [], `${line}\n`])
    } else {
      expect([name, said, [...files]]).toEqual([name, [], [...before]])
    }
  }
})

test('a line in a file that another program holds stays and is named', async () => {
  const { $, files, holdFile } = project({ files: { ...workOf('shop'), ...written('one', {}), [file]: `${line}\n` } })
  holdFile(file, 'EBUSY', Infinity)
  expect((await take($, 'shop')).join()).toContain(`stays in ${file}`)
  expect(files.get(file)).toBe(`${line}\n`)
})

test('what is the person\u2019s to delete is named, each with its command, and nothing of another work', async () => {
  const discarded = { agent: 'S2-BUILD', branches: [{ branch: 'worktree-agent-a2', tip: '0a1b2c3' }], reason: 'no' }
  const noted = { agentId: 'a3', path: treeOf('a3'), branch: 'worktree-agent-a3', commit: null, isOurs: false }
  const inLog = { at: recorded.createdAt, session: 'shop-1', conversation: 'other' }
  const session = (change: Partial<Work['sessions'][0]>) => recorded.sessions.map((one) => ({ ...one, ...change }))
  const config = '/shop/.claude/orchestra/config.json'
  const { $ } = project({
    made: (git, { links }, made) => {
      for (const id of ['a1', 'a3', 'a4']) git('worktree', 'add', '-b', `worktree-agent-${id}`, treeOf(id))
      // As an agent leaves it that was killed.
      git('worktree', 'lock', treeOf('a3'), '--reason', 'claude agent a3')
      // Out of the tree, out of it in a deeper folder, and to a folder of the tree's own.
      links.set(`${treeOf('a1')}/kept`, '/shop/packages')
      links.set(`${treeOf('a1')}/deep/packages`, '/shop/packages')
      links.set(`${treeOf('a1')}/near`, `${treeOf('a1')}/deep`)
      // A link that git tracks goes with the tree, as a link.
      made.run(treeOf('a1'), ['add', '--', 'kept'])
      git('switch', '-c', 'worktree-agent-a2')
      git('switch', '-c', 'worktree-agent-x')
      git('switch', '-c', 'mine')
      git('switch', '-c', 'till-1')
      git('switch', '-c', 'shop-1')
    },
    files: {
      '/shop/packages/one.js': '',
      '/yard/.git/HEAD': '',
      [`${treeOf('a1')}/deep/two.js`]: '',
      [config]: '{}',
      // The second session is on a branch of the person's, which `open` did not make.
      ...workOf('shop', {
        sessions: [...session(cutAt('0a1b2c3')), ...session({ number: 2, name: 'shop-2', branch: 'mine' })],
      }),
      ...agentFiles('a1', 'S1-BUILD'),
      // Its tree and its branch are gone by now.
      ...agentFiles('a5', 'S5-BUILD'),
      [`${data}/shop/log/0001.jsonl`]: [
        { ...inLog, kind: 'discarded', ...discarded },
        { ...inLog, kind: 'treeMade', ...noted },
      ]
        .map((one) => `${JSON.stringify(one)}\n`)
        .join(''),
      ...workOf('till', { sessions: session(cutAt('0a1b2c3', { name: 'till-1', branch: 'till-1' })) }),
      ...workOf('gone', { workspace: '/moved', sessions: session(cutAt('0a1b2c3')) }),
      ...written('git', { kind: 'git', target: '/shop/.git', value: null }),
      ...written('name', { kind: 'gitConfig', target: '/shop/.git/config', value: 'user.name=Orchestra' }),
      ...written('env', { value: '.env*' }),
      ...written('line', {}),
      ...written('config', { kind: 'projectConfig', target: config, value: {}, work: null }),
      ...written('again', { kind: 'projectConfig', target: config, value: {} }),
      ...written('other', { kind: 'git', target: '/yard/.git', value: null }),
      [`${data}/written/torn.json`]: '{',
      [file]: `${line}\n.env*\n`,
    },
  })
  const tree = (id: string): string => `git -C "/shop" worktree remove "${treeOf(id)}"`
  const branch = (name: string): string => `git -C "/shop" branch -D ${name}`
  const expected: readonly (readonly [string, readonly string[]])[] = [
    ['/shop/.git', ['every Git commit', 'user.name=Orchestra', '.env*']],
    [config, ['own file']],
    [lineThing, ['another work uses this repository']],
    [treeOf('a1'), [`leads to: ${treeOf('a1')}/deep/packages. `, tree('a1')]],
    [treeOf('a3'), [`git -C "/shop" worktree unlock "${treeOf('a3')}"`, tree('a3')]],
    ['the Git branch shop-1', ['switch the folder to another branch', branch('shop-1')]],
    ['the Git branch worktree-agent-a1', [branch('worktree-agent-a1')]],
    ['the Git branch worktree-agent-a2', [branch('worktree-agent-a2')]],
    ['the Git branch worktree-agent-a3', [branch('worktree-agent-a3')]],
    [`${data}/written/torn.json`, ['cannot be read']],
    [
      'published pages, and issues, comments and pull requests on GitHub',
      ['your own accounts at Claude and on GitHub', 'keeps no list'],
    ],
  ]
  const listed = await list($, 'shop')
  expect(listed.map(({ thing }) => thing).sort()).toEqual(expected.map(([thing]) => thing).sort())
  for (const [thing, parts] of expected) {
    const stays = listed.find((one) => one.thing === thing)?.stays
    for (const part of parts) expect(stays).toContain(part)
  }
  expect(listed.find(({ thing }) => thing.endsWith('agent-a2'))?.stays).not.toContain('switch')
  expect(listed.find(({ thing }) => thing === treeOf('a1'))?.stays).not.toContain('unlock')
  // Of a project that is gone nothing is left to be named.
  expect((await list($, 'gone')).map(({ thing }) => thing)).toEqual(expected.slice(-2).map(([thing]) => thing))
})

test('where git cannot be asked, that is said in place of the branches', async () => {
  const files = { ...workOf('shop'), ...agentFiles('a1', 'S1-BUILD') }
  const { $ } = project({ files, hasNoGit: true })
  expect((await list($, 'shop'))[0]).toMatchObject({ thing: '/shop' })
})
