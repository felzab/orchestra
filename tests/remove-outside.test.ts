// What orchestra left outside its own folders.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Work, WrittenThing } from '../mod/core/records.ts'
import { makeScope } from '../mod/events/session.ts'
import { listOutside, takeOutside } from '../mod/io/remove-outside.ts'
import { removeTexts } from '../mod/text/remove.ts'
import { agentFiles, cutAt, data, makeCaller, recorded, run, withGit } from './caller.ts'
import type { Engine, Given } from './engine.ts'
import { makeGit, type MadeUpGit } from './git.ts'

const line = '.claude/worktrees/'
const file = '/shop/.git/info/exclude'
const lineThing = `one line that orchestra wrote into Git's list of files to ignore: ${line} in ${file}`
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

interface Project extends Pick<Given, 'platform' | 'env'> {
  readonly files?: Files
  /** What is done in it once it has its first commit, before the files are written. */
  readonly made?: (git: (...args: string[]) => void, engine: Engine, made: MadeUpGit) => void
  readonly hasNoGit?: true
}

/** The project `/shop` with a linked worktree in `/trees/feat`, and these files beside it. */
function project({ files = {}, made, hasNoGit, ...computer }: Project) {
  const engine = makeCaller(computer)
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
/** `things` is what the question said would go. */
const take = async ($: EngineInterface, work: string | null, things = [lineThing]) =>
  takeOutside($, await makeScope($, run), work, things)

/** As somebody does in a file manager, so that git goes on naming the worktree. */
const deleteFolder = (files: Engine['files'], path: string): void => {
  for (const one of files.keys()) if (one.startsWith(`${path}/`)) files.delete(one)
}

test('the excluded line goes where nothing needs it any more, and otherwise it stays and the reason is said', async () => {
  const noted = { ...workOf('shop'), ...written('one', {}), [file]: `*.log\n${line}\n` }
  const ended = { end: { at: recorded.createdAt, how: 'done' as const } }
  const addTree =
    (path: string, isDeleted = false): Project['made'] =>
    (git, { files }) => {
      git('worktree', 'add', '-b', 'worktree-agent-a9', path)
      if (isDeleted) deleteFolder(files, path)
    }
  // The text of the file, what else stands, and the reason: `null` where the line goes, `undefined` where nothing is said.
  const cases: readonly (readonly [string, string | null, Project, string | null | undefined, (string | null)?])[] = [
    ['one work alone', `# mine\r\n${line}\n*.log`, {}, null],
    ['the line as the last one, without an end', `# mine\r\n${line}`, {}, null],
    ['noted for a work that is gone by now', `${line}\n`, { files: written('one', { work: 'till' }) }, null],
    ['a work of another folder', `${line}\n`, { files: workOf('till', { workspace: '/till' }) }, null],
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
      'a copy of the project, which Git calls a worktree, still stands',
    ],
    [
      'a tree in a linked worktree',
      `${line}\n`,
      { made: addTree('/trees/feat/.claude/worktrees/agent-a9') },
      'a copy of the project, which Git calls a worktree, still stands',
    ],
    ['a tree whose folder was deleted by hand', `${line}\n`, { made: addTree(treeOf('a9'), true) }, null],
    [
      'a folder that a removal left',
      `${line}\n`,
      { files: { [`${treeOf('a9')}/held.txt`]: '' } },
      'a copy of the project, which Git calls a worktree, still stands',
    ],
    ['the line changed', `/${line}*\n`, {}, 'no longer reads as orchestra wrote it'],
    ['the line taken out', '*.log\n', {}, undefined],
    ['the file gone', null, {}, undefined],
    ["the person's own line", `${line}\n`, { files: written('one', { takenBack: recorded.createdAt }) }, undefined],
    ['not saved as UTF-8', `# B\uFFFDro\n${line}\n`, {}, 'not saved as UTF-8'],
    ['no git', `${line}\n`, { hasNoGit: true }, 'orchestra could not find out'],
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

    // Nor does an answer to a question that said the line stays.
    expect([name, await take($, work, [file]), [...files]]).toEqual([name, [], [...before]])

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
      // What came up while the question stood open is told in the reply.
      const told = stays === undefined ? [] : [`${lineThing}: ${String(stays)}`]
      expect([name, said, [...files]]).toEqual([name, told, [...before]])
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
  const noted = { agentId: 'a3', path: treeOf('a3'), branch: 'worktree-agent-a3', commit: null, isOurs: false }
  const inLog = { at: recorded.createdAt, session: 'shop-1', conversation: 'other' }
  const session = (change: Partial<Work['sessions'][0]>) => recorded.sessions.map((one) => ({ ...one, ...change }))
  const config = '/shop/.claude/orchestra/config.json'
  const { $: whole } = project({
    // A link is in the way there alone.
    platform: 'windows',
    env: { USERPROFILE: '/home/ada' },
    made: (git, { files, links }, made) => {
      for (const id of ['a1', 'a3', 'a4', 'a8', 'a9', 'b1']) {
        git('worktree', 'add', '-b', `worktree-agent-${id}`, treeOf(id))
      }
      // On no branch: one with a commit of its own, and one whose commit a branch holds.
      for (const id of ['a6', 'a7']) git('worktree', 'add', '--detach', treeOf(id))
      // The person's own, on the branch of an agent whose tree is gone.
      git('worktree', 'add', '-b', 'worktree-agent-b2', '/stick/mine')
      files.set(`${treeOf('a6')}/new.js`, '')
      for (const args of [
        ['add', '--', 'new.js'],
        ['commit', '-m', 'alone'],
      ]) {
        made.run(treeOf('a6'), args)
      }
      // Made before the project was moved here.
      git('worktree', 'add', '-b', 'worktree-agent-c2', '/old/.claude/worktrees/agent-c2')
      deleteFolder(files, '/old')
      // As an agent leaves it that was killed, and as somebody does it by hand.
      for (const id of ['a3', 'a9']) git('worktree', 'lock', treeOf(id), '--reason', `claude agent ${id}`)
      git('worktree', 'lock', treeOf('a6'))
      for (const path of [treeOf('a7'), '/stick/mine']) git('worktree', 'lock', path, '--reason', 'on a stick')
      for (const path of [treeOf('a8'), treeOf('a9'), '/stick/mine']) deleteFolder(files, path)
      // Out of the tree, out of it in a deeper folder, to nobody knows where, and to a folder of the tree's own.
      links.set(`${treeOf('a1')}/lost`, null)
      links.set(`${treeOf('a1')}/kept`, '/shop/packages')
      links.set(`${treeOf('a1')}/deep/packages`, '/shop/packages')
      links.set(`${treeOf('a1')}/near`, `${treeOf('a1')}/deep`)
      // A link that git tracks goes with the tree, as a link.
      made.run(treeOf('a1'), ['add', '--', 'kept'])
      git('config', 'user.name', 'Orchestra')
      git('config', 'user.email', 'ada@shop.example')
      // An earlier version kept there what an agent had left on no branch, whose own is gone.
      git('switch', '-c', 'worktree-agent-a2-detached')
      git('switch', '-c', 'worktree-agent-x')
      git('switch', '-c', 'mine')
      git('switch', '-c', 'till-1')
      git('switch', '-c', 'shop-1')
    },
    files: {
      '/shop/packages/one.js': '',
      '/yard/.git/HEAD': '',
      '/shop/.git/config': '',
      [`${treeOf('a1')}/deep/two.js`]: '',
      [`${treeOf('b1')}/shut/three.js`]: '',
      [config]: '{}',
      // The second session is on a branch of the person's, which `open` did not make.
      ...workOf('shop', {
        sessions: [...session(cutAt('0a1b2c3')), ...session({ number: 2, name: 'shop-2', branch: 'mine' })],
      }),
      ...agentFiles('a1', 'S1-BUILD'),
      ...agentFiles('a2', 'S2-BUILD'),
      // Its tree and its branch are gone by now.
      ...agentFiles('a5', 'S5-BUILD'),
      ...agentFiles('a6', 'S6-BUILD'),
      ...agentFiles('a7', 'S7-BUILD'),
      ...agentFiles('a8', 'S8-BUILD'),
      ...agentFiles('a9', 'S9-BUILD'),
      ...agentFiles('b1', 'S10-BUILD'),
      ...agentFiles('b2', 'S11-BUILD'),
      ...agentFiles('c2', 'S12-BUILD'),
      [`${treeOf('c2')}/.git`]: 'gitdir: /old/.git/worktrees/agent-c2\n',
      [`${data}/shop/log/0001.jsonl`]: [
        { ...inLog, kind: 'opened' },
        { ...inLog, kind: 'treeMade', ...noted },
      ]
        .map((one) => `${JSON.stringify(one)}\n`)
        .join('{\n'),
      ...workOf('till', { sessions: session(cutAt('0a1b2c3', { name: 'till-1', branch: 'till-1' })) }),
      ...workOf('gone', { workspace: '/moved', sessions: session(cutAt('0a1b2c3')) }),
      ...workOf('lost', { workspace: '/moved', sessions: session(cutAt('0a1b2c3', { branch: 'lost-1' })) }),
      ...workOf('notes', { workspace: '/notes' }),
      [`${data}/notes/agents/S1-READ.json`]: JSON.stringify({
        name: 'S1-READ',
        session: 'notes-1',
        state: 'reported',
        report: null,
        agentId: 'c1',
      }),
      ...written('git', { kind: 'git', target: '/shop/.git', value: null }),
      ...written('name', { kind: 'gitConfig', target: '/shop/.git/config', value: 'user.name=Orchestra' }),
      ...written('mail', { kind: 'gitConfig', target: '/shop/.git/config', value: 'user.email=orchestra@localhost' }),
      ...written('env', { value: '.env*' }),
      ...written('line', {}),
      ...written('other', { kind: 'git', target: '/yard/.git', value: null }),
      [`${data}/written/torn.json`]: '{',
      [file]: `${line}\n.env*\n`,
    },
  })
  const shut = new Error('EACCES: permission denied, scandir failed: EACCES')
  const seen = (path: string) => (path === `${treeOf('b1')}/shut` ? Promise.reject(shut) : whole.fs.list(path))
  const $ = { ...whole, fs: { ...whole.fs, list: seen } } as EngineInterface
  const tree = (id: string): string => `\`git -c core.longpaths=true -C "/shop" worktree remove "${treeOf(id)}"\``
  const branch = (name: string): string =>
    `for good whatever of that work is on no other branch: \`git -C "/shop" branch -D ${name}\``
  const unlock = (id: string): string => `\`git -C "/shop" worktree unlock "${treeOf(id)}"\``
  // This one alone: `git worktree prune` would forget the person's own on the stick too.
  const gone = (path: string): string =>
    `gone for good, tell Git so first: \`git -C "/shop" worktree remove "${path}"\`. `
  const copyAbove = 'Delete the copy of the project named above first. '
  const expected: readonly (readonly [string, readonly string[]])[] = [
    [
      '/shop/.git',
      [
        'deletes all those commits. Its Git commits bear the name Orchestra, and new ones',
        'in Git: `git -C "/shop" config user.name "<your name>"`',
      ],
    ],
    [config, ["this project's settings for orchestra"]],
    [lineThing, ['another work uses this repository']],
    [treeOf('a1'), [`The links: ${treeOf('a1')}/lost, ${treeOf('a1')}/deep/packages. `, tree('a1')]],
    [
      treeOf('a3'),
      [`conversation is still open, leave the copy alone. Otherwise unlock it first: ${unlock('a3')}`, tree('a3')],
    ],
    [
      treeOf('a6'),
      [`git -C "${treeOf('a6')}" branch worktree-agent-a6-detached`, `gave no reason. `, unlock('a6'), tree('a6')],
    ],
    [treeOf('a7'), ['Somebody locked it, for this reason: on a stick. ', unlock('a7'), tree('a7')]],
    // Its branch has no line of its own, whose command would delete what the copy alone leads to.
    [
      treeOf('c2'),
      [`\`git -C "/shop" worktree repair "${treeOf('c2')}"\`. `, 'the copy and its Git branch worktree-agent-c2.'],
    ],
    [treeOf('b1'), [`The folder ${treeOf('b1')}/shut in it could not be looked through`, 'No command']],
    [
      'the Git branch shop-1',
      [
        "Your project's folder /shop is on this branch now. ",
        'to another branch first: `git -C "/shop" switch main`. ',
        branch('shop-1'),
      ],
    ],
    ['the Git branch worktree-agent-a1', [copyAbove, branch('worktree-agent-a1')]],
    ['the Git branch worktree-agent-a2-detached', ['Git commits. If you want to keep that work', `To delete the branch, and ${branch('worktree-agent-a2-detached')}`]],
    ['the Git branch worktree-agent-a3', [copyAbove, branch('worktree-agent-a3')]],
    ['the Git branch worktree-agent-a8', [gone(treeOf('a8')), branch('worktree-agent-a8')]],
    ['the Git branch worktree-agent-a9', [unlock('a9'), gone(treeOf('a9')), branch('worktree-agent-a9')]],
    ['the Git branch worktree-agent-b1', [copyAbove, branch('worktree-agent-b1')]],
    ['the Git branch worktree-agent-b2', ['for this reason: on a stick. ', gone('/stick/mine')]],
    [`what orchestra noted in ${data}/shop/log/0001.jsonl`, ['cannot be read whole']],
    [`what orchestra noted in ${data}/written/torn.json`, ['cannot be read whole']],
    [
      'published pages, and what is on GitHub',
      ['your own accounts at Claude and on GitHub', 'keeps no list'],
    ],
  ]
  const listed = await list($, 'shop')
  expect(listed.map(({ thing }) => thing).sort()).toEqual(expected.map(([thing]) => thing).sort())
  const said = (thing: string) => listed.find((one) => one.thing === thing)?.stays
  for (const [thing, parts] of expected) for (const part of parts) expect(said(thing)).toContain(part)
  // The person reads each command on a line of its own, which can be copied whole.
  const shown = removeTexts.staying(listed.map(({ thing, stays }) => ({ thing, stays: stays ?? '' }))) ?? ''
  const commands = listed.flatMap(({ stays }) => (stays ?? '').match(/(?<=`)git [^`]+/g) ?? [])
  expect(commands.length).toBeGreaterThan(20)
  expect([shown.includes('`git '), shown.split('\n').filter((row) => row.startsWith('  git ')).map((row) => row.trim())]).toEqual([false, commands])
  expect(said(treeOf('a1'))).not.toContain('unlock')
  for (const id of ['a1', 'a7']) expect(said(treeOf(id))).not.toContain('on no branch')
  expect(said(treeOf('b1'))).not.toContain('git -c')
  // Two works of one project have one file of settings.
  expect((await list($, null)).filter(({ thing }) => thing === config)).toHaveLength(1)
  // Nobody can tell a project that is gone from one that was moved, and of one without git there is nothing to say.
  const always = expected.slice(-2).map(([thing]) => thing)
  expect((await list($, 'gone')).map(({ thing }) => thing)).toEqual(['/moved', ...always])
  // Its works stand in one line, with the branches that nobody could name afterwards.
  const [moved, ...more] = (await list($, null)).filter(({ thing }) => thing === '/moved')
  expect(more).toEqual([])
  expect(moved?.stays).toContain('wherever it is: shop-1, lost-1.')
  expect((await list($, 'notes')).map(({ thing }) => thing)).toEqual(always)
})

test('the name orchestra wrote into the repository it set up is said while new commits bear it', async () => {
  const target = '/shop/.git/config'
  const files = {
    ...workOf('shop'),
    [target]: '',
    ...written('git', { kind: 'git', target: '/shop/.git', value: null }),
    ...written('ends', { kind: 'gitConfig', target, value: 'core.autocrlf=false' }),
    ...written('mail', { kind: 'gitConfig', target, value: 'user.email=orchestra@localhost' }),
    ...written('name', { kind: 'gitConfig', target, value: 'user.name=Orchestra' }),
  }
  const both = 'the name Orchestra and the mail address orchestra@localhost'
  const cases = [
    ['Orchestra', 'orchestra@localhost', both],
    ['Ada', 'orchestra@localhost', 'the mail address orchestra@localhost'],
    ['Ada', 'ada@shop.example', null],
  ] as const
  for (const [name, mail, said] of cases) {
    const { $ } = project({
      files,
      made: (git) => {
        git('config', 'user.name', name)
        git('config', 'user.email', mail)
      },
    })
    const [first, ...others] = (await list($, 'shop')).slice(0, -1)
    expect([first?.thing, others]).toEqual(['/shop/.git', []])
    if (said === null) expect(first?.stays).not.toContain('Its Git commits bear')
    else expect(first?.stays).toContain(`Its Git commits bear ${said}, and new ones`)
  }
})

test('of a work whose linked worktree is gone, all is named that its agents left in the main checkout', async () => {
  const made = { kind: 'treeMade', agentId: 'a1', path: treeOf('a1'), branch: 'worktree-agent-a1', commit: null }
  const inLog = { at: recorded.createdAt, session: 'shop-1', conversation: 'other', isOurs: true, ...made }
  for (const noted of [
    agentFiles('a1', 'S1-BUILD'),
    { [`${data}/shop/log/0001.jsonl`]: `${JSON.stringify(inLog)}\n` },
  ]) {
    const { $ } = project({
      made: (git) => {
        git('worktree', 'add', '-b', 'worktree-agent-a1', treeOf('a1'))
      },
      files: { ...workOf('shop', { workspace: '/trees/gone' }), ...noted, ...written('one', {}), [file]: `${line}\n` },
    })
    const listed = await list($, 'shop')
    const things = [lineThing, treeOf('a1'), 'the Git branch worktree-agent-a1']
    expect(listed.slice(0, -1).map(({ thing }) => thing)).toEqual(things)
    expect(listed.at(-2)?.stays).toContain('git -C "/shop" branch')
  }
})

test('where git cannot be asked, that is said in place of the branches', async () => {
  const files = { ...workOf('shop'), ...agentFiles('a1', 'S1-BUILD') }
  const { $ } = project({ files, hasNoGit: true })
  expect((await list($, 'shop'))[0]).toMatchObject({ thing: '/shop' })
})
