// The Git commands that `begin`, `open` and `end` give, for each way a folder can stand. What each command does was seen in the
// real git; here it is held that the right one is given.
import { expect, test } from 'claude-code/testing'
import { placeWork, sayEnding, sayOlder, sayReturn, sayStanding, seeBranch } from '../mod/io/branches.ts'
import type { Work } from '../mod/core/work.ts'
import { checkRecord, data, inProject, lookRecord, makeCaller, workRecord } from './caller.ts'
import { standIn } from './engine.ts'

const other = (name: string, change: Partial<Work> = {}) => ({
  [`${data}/works/${name}/work.json`]: JSON.stringify(workRecord({ name, endedAt: '2026-01-02T04:00:00.000Z', ...change })),
})

/** The project on `main`, behind these calls of git. `+<file>` in a call writes the file and commits it. */
function project(calls: readonly string[], { files = {}, work = {} }: { files?: Record<string, string>; work?: Partial<Work> } = {}) {
  const engine = inProject(makeCaller({ files, work: { stoodOn: 'main', ...work } }))
  const { made } = engine
  for (const call of calls) {
    if (call.startsWith('+')) {
      engine.files.set(`/shop/${call.slice(1)}`, call)
      made.run('/shop', ['add', '-A'])
    }
    const { exitCode, stderr } = made.run('/shop', call.startsWith('+') ? ['commit', '-m', call] : call.split(' '))
    if (exitCode !== 0) throw new Error(`${call}: ${stderr}`)
  }
  return { ...engine, work: workRecord({ stoodOn: 'main', ...work }) }
}
const server = ['remote add origin https://example.org/shop.git', 'push -u origin main', 'remote set-head origin main']

/** The commands in a text. Every switch spares the files that Git ignores, so that option is taken out, and one without it is marked. */
const commandsIn = (text: string | null): readonly string[] =>
  [...(text ?? '').matchAll(/`((?:git|gh) [^`]+)`/g)].map(([, command = '']) =>
    command.replace(/^git switch(?! --no-overwrite-ignore)/, 'unsafe git switch').replace(' --no-overwrite-ignore', ''),
  )

/** What `open` gives in this state, and `from` as the name by which `made` finds it. */
async function opening(calls: readonly string[], begins: 'new' | 'again' | 'no' = 'new', given: Parameters<typeof project>[1] = {}) {
  const { $, work, made } = project(calls, given)
  const { from, said } = await placeWork($, work, begins)
  const isAt = (name: string): boolean => from !== null && from === made.commitOf(name)
  return { text: said, commands: commandsIn(said), isAt, from }
}
/** The server is one commit ahead of what stands here, and nobody has fetched that. */
const ahead = [
  ...server,
  '+theirs.ts',
  'push origin main',
  'switch --detach HEAD~1',
  'branch -D main',
  'switch -c main',
  'update-ref -d refs/remotes/origin/main refs/remotes/origin/main',
]

test('a new work begins on a branch of its name at the newest state of the main version', async () => {
  expect((await opening([])).commands).toEqual(['git switch --no-track -c shop main', 'git merge main'])
  const fetched = ['git switch --no-track -c shop origin/main', 'git fetch origin', 'git merge origin/main']
  expect((await opening(server)).commands).toEqual(fetched)
  // The only remote counts by any other name too.
  const upstream = server.map((call) => call.replace('origin', 'upstream'))
  expect((await opening(upstream)).commands).toEqual(fetched.map((command) => command.replace('origin', 'upstream')))
  // Commits that nobody pushed are in it.
  expect((await opening([...server, '+till.ts'])).commands).toEqual(['git switch --no-track -c shop main', 'git merge main'])
  expect((await opening([...server, 'switch -c old'])).commands).toEqual(fetched)
  expect((await opening(['switch --detach main'])).commands).toEqual(['git switch --no-track -c shop', 'git merge main'])
})

test('a work begins at the commit at which its branch does, with what the server has by then', async () => {
  expect((await opening([])).isAt('main')).toBe(true)
  const { commands, isAt } = await opening(ahead)
  expect([commands[0], isAt('main'), isAt('origin/main')]).toEqual(['git switch --no-track -c shop origin/main', false, true])
  expect((await opening(['switch -c hers', '+hers.ts'])).isAt('hers')).toBe(true)
  // The branch of the last work, which the new one begins without.
  const till = { files: other('till'), work: { stoodOn: 'till' } }
  expect((await opening(['switch -c till', '+till.ts'], 'new', till)).isAt('main')).toBe(true)
  expect((await opening(['switch -c till', '+till.ts', 'switch --detach till'], 'new', till)).isAt('till')).toBe(true)
  const built = ['switch -c shop', '+till.ts', 'switch main']
  expect((await opening(built, 'again')).isAt('shop')).toBe(true)
  expect((await opening([...built, 'merge --no-ff shop'], 'again')).isAt('main')).toBe(true)
  expect((await opening(built, 'no')).from).toBe(null)
})

test('a server that does not answer keeps no work from its beginning, and nobody is asked to sign in', async () => {
  const { $, work, made } = project(server)
  const asked: unknown[] = []
  const run: typeof $.process.run = (argv, init) => {
    if (!argv.includes('fetch')) return $.process.run(argv, init)
    asked.push(init?.env)
    return Promise.reject(new Error('$.process.run(git) aborted: still running after 60000ms'))
  }
  expect((await placeWork(standIn($, { process: { run } }), work, 'new')).from).toBe(made.commitOf('main'))
  expect(asked).toEqual([expect.objectContaining({ GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', GCM_INTERACTIVE: 'never' })])
})

test('where a work began with commits that are not merged, whoever checks it first hears where those begin', async () => {
  const named = async (calls: readonly string[], checks: Work['checks'] = []) => {
    const { $, work, made } = project(calls)
    const { from } = await placeWork($, work, 'new')
    const said = await sayOlder($, workRecord({ ...work, from, checks }))
    return said?.includes(`read all since commit ${made.commitOf('main') ?? ''}.`) ?? false
  }
  expect(await named(['switch -c hers', '+hers.ts', '+more.ts'])).toBe(true)
  expect(await named(['switch -c hers', '+hers.ts', 'switch --detach hers'])).toBe(true)
  expect(await named([])).toBe(false)
  expect(await named(['switch -c hers'])).toBe(false)
  // One who has looked at all of it was told, and somebody who was cut off has not looked.
  const failed = checkRecord({ looks: [lookRecord({ answeredAt: null, status: 'failed' })] })
  expect(await named(['switch -c hers', '+hers.ts'], [failed])).toBe(true)
  expect(await named(['switch -c hers', '+hers.ts'], [checkRecord({ looks: [lookRecord()] })])).toBe(false)
  // A review that came before the building was of something else.
  expect(await named(['switch -c hers', '+hers.ts'], [checkRecord({ share: '', looks: [lookRecord()] })])).toBe(true)
})

test('without a server and a usual name the branch on which the work began is the main version', async () => {
  const trunk = ['switch -c trunk', 'branch -D main']
  const built = [...trunk, 'switch -c shop', '+till.ts']
  const given = { work: { stoodOn: 'trunk' } }
  expect((await opening(built, 'no', given)).commands).toEqual(['git merge trunk'])
  const { $, work } = project(built, given)
  expect(commandsIn(await sayEnding($, work, false))[0]).toBe('git switch trunk')
  expect(await sayStanding($, '/shop', work)).toContain('not merged into "trunk"')
  // A new work that finds the folder on that branch begins where the last one did.
  const files = other('till', { stoodOn: 'trunk' })
  const next = await opening([...trunk, 'switch -c till', '+till.ts'], 'new', { files, work: { stoodOn: 'till' } })
  expect(next.commands[0]).toBe('git switch --no-track -c shop trunk')
})

test('a branch that GitHub merged as one commit is merged only where that pull request held its last commit', async () => {
  const { $, work, made } = project([...server, 'switch -c shop', '+till.ts', 'push -u origin shop'])
  const tip = made.commitOf('shop') ?? ''
  const asked: (readonly string[])[] = []
  const answered = (pull: object | null) => {
    const run: typeof $.process.run = (argv, init) => {
      if (argv[0] !== 'gh') return $.process.run(argv, init)
      asked.push(argv)
      if (pull === null) return Promise.reject(new Error('$.process.run(gh) failed to start: ENOENT'))
      return Promise.resolve({ exitCode: 0, stdout: JSON.stringify(pull), stderr: '', isStdoutTruncated: false, isStderrTruncated: false })
    }
    return standIn($, { process: { run } })
  }
  const oid = (one: string) => ({ oid: one })
  for (const [pull, isIn] of [
    [{ state: 'MERGED', baseRefName: 'main', headRefOid: tip, commits: [oid(tip)] }, true],
    // GitHub has brought the branch up to date before it merged.
    [{ state: 'MERGED', baseRefName: 'main', headRefOid: 'later', commits: [oid(tip), oid('later')] }, true],
    [{ state: 'MERGED', baseRefName: 'main', headRefOid: 'earlier', commits: [oid('earlier')] }, false],
    [{ state: 'MERGED', baseRefName: 'layout', headRefOid: tip, commits: [oid(tip)] }, false],
    [{ state: 'OPEN', baseRefName: 'main', headRefOid: tip, commits: [oid(tip)] }, false],
    [null, false],
  ] as const) {
    const engine = answered(pull)
    const { from, said } = await placeWork(engine, work, 'again')
    expect([pull, commandsIn(said)[0], from]).toEqual([
      pull,
      isIn ? 'git switch --no-track -C shop origin/main' : 'git fetch origin',
      made.commitOf(isIn ? 'origin/main' : 'shop'),
    ])
    const standing = await sayStanding(engine, '/shop', work)
    const goes = ['git switch main', 'git pull --ff-only origin main', 'git branch -D shop', 'git ls-remote origin refs/heads/shop']
    if (isIn) expect(commandsIn(standing)).toEqual([...goes, 'git push origin --delete shop'])
    else expect([pull, standing]).toEqual([pull, expect.stringContaining('not merged')])
  }
  // It is asked too once Git has forgotten that the server had the branch, and not of one that is in already or without a server.
  const asksGh = async (calls: readonly string[]) => {
    asked.splice(0)
    const one = project(calls)
    const run: typeof $.process.run = (argv, init) => (asked.push(argv), one.$.process.run(argv, init))
    await placeWork(standIn(one.$, { process: { run } }), one.work, 'again')
    return asked.some(([program]) => program === 'gh')
  }
  const local = ['switch -c shop', '+till.ts']
  expect([await asksGh([...server, ...local]), await asksGh([...server, 'switch -c shop']), await asksGh(local)]).toEqual([true, false, false])
})

test("on a branch of the person's own a work begins with what it holds, and goes back into it", async () => {
  const { text, commands } = await opening(['switch -c hers', '+hers.ts'], 'new', { work: { stoodOn: 'hers' } })
  expect(commands).toEqual(['git switch --no-track -c shop', 'git merge hers'])
  expect(text).toContain('goes back into "hers"')
  const built = project(['switch -c hers', '+hers.ts', 'switch -c shop', '+till.ts'], { work: { stoodOn: 'hers' } })
  expect(commandsIn(await sayEnding(built.$, built.work, false)).slice(0, 3)).toEqual([
    'git switch hers',
    'git merge shop',
    'git branch -d shop',
  ])
})

test("the branch of an earlier work is none of the person's own", async () => {
  const files = other('till')
  const state = ['switch -c till', '+till.ts']
  const { $, made } = project(state, { files })
  expect((await opening(state, 'new', { files, work: { stoodOn: 'till' } })).commands[0]).toBe('git switch --no-track -c shop main')
  expect(await sayStanding($, '/shop', null)).toBe(null)
  const merges = ['git switch main', 'git merge till', 'git branch -d till', 'git switch --detach till']
  expect(commandsIn(await sayStanding($, '/shop', workRecord({ name: 'till' })))).toEqual(merges)
  // A folder that stands on the main version is no other one that has it.
  made.run('/shop', ['switch', 'main'])
  expect(commandsIn(await sayStanding($, '/shop', workRecord({ name: 'till' })))).toEqual(merges)
})

test('a new work hears of its own branch that holds more than the main version, and of nothing where all is merged', async () => {
  expect(await sayStanding(project(['switch -c hers', '+hers.ts']).$, '/shop', null)).toContain('"hers", which holds 1 commit')
  expect(await sayStanding(project(['switch -c hers']).$, '/shop', null)).toBe(null)
  expect(await sayStanding(project([]).$, '/shop', workRecord({ name: 'till' }))).toBe(null)
})

test('a pull request brings a work into the main version, or into the branch of theirs on which it began', async () => {
  const answering = (calls: readonly string[], branch: string, baseRefName: string, change: Partial<Work> = {}) => {
    const { $, work, made } = project(calls, { work: change })
    const pull = { state: 'MERGED', baseRefName, headRefOid: made.commitOf(branch), commits: [] }
    const answer = { exitCode: 0, stdout: JSON.stringify(pull), stderr: '', isStdoutTruncated: false, isStderrTruncated: false }
    const run: typeof $.process.run = (argv, init) => (argv[0] === 'gh' ? Promise.resolve(answer) : $.process.run(argv, init))
    return { engine: standIn($, { process: { run } }), work }
  }
  const onHers = [...server, 'switch -c hers', '+hers.ts', 'switch -c shop', '+till.ts', 'switch hers', '+squashed.ts']
  const hers = answering(onHers, 'shop', 'hers', { stoodOn: 'hers' })
  expect((await placeWork(hers.engine, hers.work, 'again')).said).toContain('goes back into "hers"')
  expect(await sayReturn(hers.engine, hers.work)).toBe(null)
  expect(await sayStanding(hers.engine, '/shop', hers.work)).toContain('This folder stands on the Git branch "hers"')
  // A name that the project gives its branches.
  const named = answering([...server, 'switch -c feature/till', '+till.ts'], 'feature/till', 'main', { branch: 'feature/till' })
  expect(commandsIn(await sayStanding(named.engine, '/shop', named.work))).toEqual(['git switch main', 'git pull --ff-only origin main'])
})

test("a work that began on a branch of the person's own is merged into that one, also once theirs has gone on", async () => {
  const given = { work: { stoodOn: 'hers' } }
  const standing = async (calls: readonly string[]) => {
    const { $, work } = project(calls, given)
    return sayStanding($, '/shop', work)
  }
  const built = ['switch -c hers', '+hers.ts', 'switch -c shop', '+till.ts']
  const wentOn = [...built, 'switch hers', '+more.ts']
  const merges = ['git switch hers', 'git merge shop', 'git branch -d shop', 'git switch --detach shop']
  expect(commandsIn(await standing(built))).toEqual(merges)
  expect(commandsIn(await standing(wentOn))).toEqual(merges)
  expect(commandsIn(await standing(['switch --detach main', '+hers.ts', 'worktree add -b hers /side HEAD', 'switch -c shop', '+till.ts']))).toEqual(['git switch --detach shop'])
  // Merged there, it is in no main version yet, and nobody is to merge it again.
  const merged = await standing([...wentOn, 'merge --no-ff shop'])
  expect([commandsIn(merged), merged?.includes('This folder stands on the Git branch "hers"')]).toEqual([['git switch main'], true])
  const ending = project([...wentOn, 'switch shop'], given)
  expect(commandsIn(await sayEnding(ending.$, ending.work, false)).slice(0, 2)).toEqual(['git switch hers', 'git merge shop'])
  // A wish can find the folder on a branch of theirs, while the work itself began at the main version.
  const ofMain = ['switch -c shop', '+till.ts', 'switch main', 'switch -c hers', '+hers.ts']
  expect(commandsIn(await standing(ofMain))[0]).toBe('git switch main')
})

test('the merged branch of the last work goes, and no branch that others may need', async () => {
  const said = async (calls: readonly string[], change: Partial<Work> = {}) =>
    sayStanding(project(calls).$, '/shop', workRecord({ stoodOn: 'main', ...change }))
  const built = ['switch -c shop', '+till.ts']
  const merged = ['switch main', 'merge --no-ff shop']
  expect(commandsIn(await said([...built, ...merged]))).toEqual(['git branch -D shop'])
  // As long as the merge is not pushed, the server has the work on that branch alone.
  const pushed = [...server, ...built, 'push -u origin shop', ...merged]
  expect(commandsIn(await said(pushed))).toEqual(['git branch -D shop'])
  expect(commandsIn(await said([...pushed, 'push origin main']))).toContain('git push origin --delete shop')
  // At GitHub the first branch of an empty repository becomes its main version.
  expect(await said([...built, 'remote add origin https://example.org/shop.git', 'push -u origin shop', 'remote set-head origin shop', 'switch main'])).toBe(null)
  // One that the work went over to may have been there before it.
  expect(await said(['switch -c develop', '+till.ts', 'switch main', 'merge --no-ff develop'], { branch: 'develop' })).toBe(null)
  // The branch of the person's own is named beside it.
  const both = await said([...built, ...merged, 'switch -c hers', '+hers.ts'])
  expect(commandsIn(both)[0]).toBe('git branch -D shop')
  expect(both).toContain('"hers", which holds 1 commit')
})

test('a later wish builds on what is not merged, and begins anew behind what is', async () => {
  const built = ['switch -c shop', '+till.ts']
  expect((await opening([...built, 'switch main'], 'again')).commands).toEqual(['git switch shop', 'git merge main'])
  expect((await opening(built, 'again')).commands).toEqual(['git merge main'])
  expect((await opening([...built, 'switch main', 'merge --no-ff shop'], 'again')).commands[0]).toBe(
    'git switch --no-track -C shop main',
  )
})

test('a work that goes on goes back to its branch, and gets one where it was cut off before that', async () => {
  const built = ['switch -c shop', '+till.ts']
  expect((await opening([...built, 'switch main'], 'no')).commands[0]).toBe('git switch shop')
  expect((await opening(built, 'no')).commands).toEqual(['git merge main'])
  expect((await opening([], 'no')).commands[0]).toBe('git switch --no-track -c shop main')
  // A name that the project gives its branches.
  expect((await opening(['switch -c feature/till', '+till.ts'], 'no')).commands).toEqual(['git merge main'])
})

test('the end brings the branch in and takes it away, or leaves that to a pull request', async () => {
  const built = ['switch -c shop', '+till.ts']
  const local = project(built)
  expect(commandsIn(await sayEnding(local.$, local.work, false)).slice(0, 3)).toEqual([
    'git switch main',
    'git merge shop',
    'git branch -d shop',
  ])
  const pushed = project([...server, ...built, 'push -u origin shop'])
  const commands = commandsIn(await sayEnding(pushed.$, pushed.work, false))
  expect(commands).toContain('git push origin --delete shop')
  expect(commands.slice(-5)).toEqual([
    'git rev-parse shop',
    'git switch main',
    'git pull --ff-only origin main',
    'git branch -D shop',
    'git push origin --delete shop',
  ])
  const merged = project([...built, 'switch main', 'merge --no-ff shop'])
  expect(await sayEnding(merged.$, merged.work, false)).toBe(null)
  merged.made.run('/shop', ['switch', 'shop'])
  expect(await sayEnding(merged.$, merged.work, false)).toBe(null)
})

test('a work named its own way is found again on that branch, and a folder that left it is brought back', async () => {
  const given = { work: { branch: 'feature/till' } }
  const built = ['switch -c feature/till', '+till.ts', 'switch main']
  expect((await opening(built, 'no', given)).commands[0]).toBe('git switch feature/till')
  expect((await opening(built, 'again', given)).commands[0]).toBe('git switch feature/till')
  const away = project(built, given)
  expect(await sayStanding(away.$, '/shop', away.work)).toContain('"feature/till" of the last work is not merged')
  // Once it is merged, the next wish begins on a branch of the work's name, as long as nobody else has that one.
  const anew = await opening([...built, 'merge --no-ff feature/till', 'switch -c shop', 'switch main'], 'again', given)
  expect(anew.commands[0]).toBe('git switch --no-track -c shop main')

  const said = async (calls: readonly string[], work: Partial<Work> = {}) => {
    const engine = project(calls, { work })
    return commandsIn(await sayReturn(engine.$, engine.work))
  }
  const own = ['switch -c shop', '+till.ts']
  expect(await said([...own, 'switch main'])).toEqual(['git switch shop', 'git cherry-pick'])
  expect(await said(built, given.work)).toEqual(['git switch feature/till', 'git cherry-pick'])
  expect(await said(own)).toEqual([])
  expect(await said([...own, 'switch -c more', '+more.ts'])).toEqual([])
  expect(await said([...own, 'switch main', 'merge --no-ff shop'])).toEqual([])
  expect(await said([...own, 'switch main', 'merge --no-ff shop', 'switch --detach HEAD~1', 'switch -c hers'])).toEqual([])
  expect(await said([...own, 'switch main'], { kind: 'question' })).toEqual([])
})

test('the branch on which a work is built is kept, but never one that the folder was led to elsewhere', async () => {
  const seen = async (calls: readonly string[], work: Partial<Work> = {}) => {
    const engine = project(calls, { work })
    return seeBranch(engine.$, engine.work)
  }
  expect(await seen(['switch -c feature/till', '+till.ts'])).toBe('feature/till')
  expect(await seen(['switch -c shop', '+till.ts'])).toBe(null)
  expect(await seen(['switch -c shop', '+till.ts', 'switch main', 'switch -c hers'])).toBe(null)
  expect(await seen(['switch -c shop', '+till.ts', 'switch -c more'])).toBe('more')
  expect(await seen([])).toBe(null)
  expect(await seen(['switch -c old', 'switch main'], { stoodOn: 'old', branch: 'gone' })).toBe('gone')
  expect(await seen(['switch --detach main'], { branch: 'gone' })).toBe('gone')
})

test('what the person ends by their words is put back where they give it up, and brought in where it is good enough', async () => {
  const built = project(['switch -c shop', '+till.ts'])
  const both = ['git switch main', 'git switch main', 'git merge shop', 'git branch -d shop']
  expect(commandsIn(await sayEnding(built.$, built.work, true)).slice(0, 4)).toEqual(both)
  built.made.run('/shop', ['switch', 'main'])
  expect(commandsIn(await sayEnding(built.$, built.work, true)).slice(0, 4)).toEqual(both)
  // A finished work lies on the branch, and only the wish behind it is given up.
  const givenUp = (from: string | null) => sayEnding(built.$, { ...built.work, from }, true)
  expect(await givenUp(built.made.commitOf('main'))).not.toContain('What it held before')
  built.made.run('/shop', ['switch', 'shop'])
  const finished = built.made.commitOf('shop')
  built.files.set('/shop/more.ts', 'one')
  built.made.run('/shop', ['add', '-A'])
  built.made.run('/shop', ['commit', '-m', 'more'])
  expect(await givenUp(finished)).toContain(`ends at commit ${finished ?? ''} `)
  const own = project(['+till.ts'])
  expect(commandsIn(await sayEnding(own.$, own.work, true))).toEqual(['git revert --no-edit <your first commit>^..HEAD'])
})

test('a Git worktree keeps its branch, and where another folder has the main version the person asks for the merge there', async () => {
  const { $, made, files } = project(['worktree add -b side /side'])
  const work = workRecord({ folder: '/side', stoodOn: 'side' })
  expect(commandsIn((await placeWork($, work, 'new')).said)).toEqual(['git merge main'])
  files.set('/side/till.ts', 'one')
  made.run('/side', ['add', '-A'])
  made.run('/side', ['commit', '-m', 'till'])
  const elsewhere = await sayEnding($, work, false)
  expect([commandsIn(elsewhere), elsewhere?.includes('/shop'), elsewhere?.includes('"Merge the Git branch side."')]).toEqual([[], true, true])
  made.run('/shop', ['switch', '-c', 'else'])
  expect(commandsIn(await sayEnding($, work, false)).slice(0, 3)).toEqual(['git switch main', 'git merge side', 'git switch side'])
  expect(await sayStanding($, '/side', null)).toBe(null)
})

test('without a commit there is no branch to name', async () => {
  const { $, work } = { ...makeCaller({ work: {} }), work: workRecord() }
  expect([await placeWork($, work, 'new'), await sayStanding($, '/shop', null), await sayEnding($, work, false)]).toEqual([
    { from: null, branch: null, said: null },
    null,
    null,
  ])
})
