// The Git commands that `begin`, `open` and `end` give, for each way a folder can stand. What each command does was seen in the
// real git; here it is held that the right one is given.
import { expect, test } from 'claude-code/testing'
import { sayBranch, sayEnding, sayStanding } from '../mod/io/branches.ts'
import type { Work } from '../mod/core/work.ts'
import { data, inProject, makeCaller, workRecord } from './caller.ts'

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

/** What `open` gives in this state. */
async function opening(calls: readonly string[], begins: 'new' | 'again' | 'no' = 'new', given: Parameters<typeof project>[1] = {}) {
  const { $, work } = project(calls, given)
  const text = await sayBranch($, work, begins)
  return { text, commands: commandsIn(text) }
}

test('a new work begins on a branch of its name at the newest state of the main version', async () => {
  expect((await opening([])).commands).toEqual(['git switch --no-track -c shop main', 'git merge main'])
  const fetched = ['git fetch origin', 'git switch --no-track -c shop origin/main', 'git fetch origin', 'git merge origin/main']
  expect((await opening(server)).commands).toEqual(fetched)
  // Commits that nobody pushed are in it.
  expect((await opening([...server, '+till.ts'])).commands).toEqual([
    'git fetch origin',
    'git switch --no-track -c shop main',
    'git merge main',
  ])
  expect((await opening([...server, 'switch -c old'])).commands).toEqual(fetched)
  expect((await opening(['switch --detach main'])).commands).toEqual(['git switch --no-track -c shop', 'git merge main'])
})

test('a branch of somebody else that has the name stays, and the work gets the next one', async () => {
  expect((await opening(['switch -c shop', '+old.ts', 'switch main'])).commands).toContain('git switch --no-track -c shop2 main')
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
  const { $ } = project(state, { files })
  expect((await opening(state, 'new', { files, work: { stoodOn: 'till' } })).commands[0]).toBe('git switch --no-track -c shop main')
  expect(await sayStanding($, '/shop', null)).toBe(null)
  expect(commandsIn(await sayStanding($, '/shop', 'till'))).toEqual(['git switch main', 'git merge till', 'git branch -d till'])
})

test('a new work hears of its own branch that holds more than the main version, and of nothing where all is merged', async () => {
  expect(await sayStanding(project(['switch -c hers', '+hers.ts']).$, '/shop', null)).toContain('"hers", which holds 1 commit')
  expect(await sayStanding(project(['switch -c hers']).$, '/shop', null)).toBe(null)
  expect(await sayStanding(project([]).$, '/shop', 'till')).toBe(null)
})

test('a later wish builds on what is not merged, and begins anew behind what is', async () => {
  const built = ['switch -c shop', '+till.ts']
  expect((await opening([...built, 'switch main'], 'again')).commands).toEqual(['git switch shop', 'git merge main'])
  expect((await opening(built, 'again')).commands).toEqual(['git merge main'])
  expect((await opening([...built, 'switch main', 'merge --no-ff shop'], 'again')).commands[0]).toBe(
    'git switch --no-track -C shop main',
  )
  const pushed = await opening([...server, ...built, 'push -u origin shop'], 'again')
  expect(pushed.commands.slice(0, 2)).toEqual(['gh pr view shop --json state', 'git switch --no-track -C shop origin/main'])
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
    'gh pr view shop --json state',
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

test('a work that is given up is merged nowhere, and the folder goes back to where it stood', async () => {
  const built = project(['switch -c shop', '+till.ts'])
  expect(commandsIn(await sayEnding(built.$, built.work, true))).toEqual(['git switch main'])
  const own = project(['+till.ts'])
  expect(commandsIn(await sayEnding(own.$, own.work, true))).toEqual(['git revert --no-edit <your first commit>^..HEAD'])
})

test('a Git worktree keeps its branch, and where another folder has the main version the person asks for the merge there', async () => {
  const { $, made, files } = project(['worktree add -b side /side'])
  const work = workRecord({ folder: '/side', stoodOn: 'side' })
  expect(commandsIn(await sayBranch($, work, 'new'))).toEqual(['git merge main'])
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
  expect([await sayBranch($, work, 'new'), await sayStanding($, '/shop', null), await sayEnding($, work, false)]).toEqual([null, null, null])
})
