// What goes once an agent's work has landed, and what stays and is named.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Helper } from '../mod/core/records.ts'
import { clearLanded } from '../mod/io/after-landing.ts'
import { endTexts } from '../mod/text/end.ts'
import { agentFiles, cutAt, data, landingOf, makeCaller, me, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const names = { a5: 'S1-BUILD', a6: 'S1-BUILD-2', a7: 'S1-BUILD-3' }
const treeOf = (id: string): string => `/shop/.claude/worktrees/agent-${id}`
const branchOf = (id: string): string => `worktree-agent-${id}`
const recordOf = (name: string): string => `${data}/shop/agents/${name}.json`

/** Three agents of which each took up the work of the one before. The landing of the last brought all of it in. */
function shop() {
  const made = makeCaller(worked(me, cutAt('0a1b2c3')))
  const { files } = made
  const git = makeGit(files)
  const does = (folder: string, ...args: readonly string[]): void => {
    expect([args, git.run(folder, args).exitCode]).toEqual([args, 0])
  }
  const commit = (folder: string, path: string): void => {
    files.set(`${folder}/${path}`, 'text\n')
    does(folder, 'add', '-A')
    does(folder, 'commit', '-m', 'Work')
  }
  does('/shop', 'init', '-b', 'shop-1')
  files.set('/shop/.git/info/exclude', '.claude/\n')
  commit('/shop', 'b.txt')
  const agents = Object.entries(names)
  for (const [place, [id, name]] of agents.entries()) {
    const [before, succeeds = null] = agents[place - 1] ?? []
    does('/shop', 'worktree', 'add', '-b', branchOf(id), treeOf(id), before === undefined ? 'shop-1' : branchOf(before))
    commit(treeOf(id), `${id}.txt`)
    for (const [path, text] of Object.entries(agentFiles(id, name, { state: 'reported', succeeds }))) {
      files.set(path, text)
    }
  }
  does('/shop', 'merge', '--no-ff', '--no-edit', branchOf('a7'))
  const agent = { list: () => Promise.resolve([]) }
  const { $ } = withGit({ ...made, $: { ...made.$, agent } as unknown as EngineInterface }, git)
  return {
    files,
    does,
    clear: async () => {
      const last = JSON.parse(files.get(recordOf(names.a7)) ?? '') as Helper
      return clearLanded($, await landingOf($, { agent: last, sessionTip: git.commitOf('shop-1') ?? '' }))
    },
    /** The ids of the agents whose tree git still lists, and of those whose branch is there. */
    left: () => ({
      trees: Object.keys(names).filter((id) => git.checkouts().some(({ path }) => path === treeOf(id))),
      branches: Object.keys(names).filter((id) => git.commitOf(branchOf(id)) !== null),
    }),
  }
}

test('the tree and the branch go, and so do those of each agent whose work came in with it', async () => {
  const { files, clear, left } = shop()
  // As a removal leaves it that was cut short.
  for (const id of ['a6', 'a7']) files.delete(`${treeOf(id)}/b.txt`)
  expect(await clear()).toEqual([])
  expect(left()).toEqual({ trees: [], branches: [] })
  expect(await clear()).toEqual([])
})

test('what may not go stays and is named, the others go, and the landing stands', async () => {
  const cases = [
    { file: `${treeOf('a7')}/late.txt`, says: ['late.txt', `"discard" for ${names.a7}:`], stay: ['a7'] },
    { file: `${treeOf('a6')}/late.txt`, says: ['late.txt', `"discard" for ${names.a6}:`], stay: ['a6'] },
    // Nobody knows whose work that one took up.
    { file: recordOf(names.a6), says: [recordOf(names.a6), names.a6], stay: ['a5', 'a6'] },
  ]
  for (const { file, says, stay } of cases) {
    const { files, clear, left } = shop()
    files.set(file, '{')
    const cleared = (await clear()).join('\n')
    for (const word of says) expect([file, cleared]).toEqual([file, expect.stringContaining(word)])
    expect([file, left()]).toEqual([file, { trees: stay, branches: stay }])
  }
})

test('a copy the person said to keep stays, that of the agent that landed too, and is named while something of it is left', async () => {
  for (const id of ['a5', 'a7'] as const) {
    const { files, does, clear, left } = shop()
    const record = JSON.parse(files.get(recordOf(names[id])) ?? '') as Helper
    files.set(recordOf(names[id]), JSON.stringify({ ...record, keptAt: '2026-01-02T03:04:05+00:00' }))
    expect([id, await clear()]).toEqual([id, [endTexts.kept(names[id], branchOf(id), treeOf(id))]])
    expect([id, left()]).toEqual([id, { trees: [id], branches: [id] }])
    // Somebody removed the copy by hand, and then the branch.
    does('/shop', 'worktree', 'remove', treeOf(id))
    expect([id, await clear()]).toEqual([id, [endTexts.kept(names[id], branchOf(id), null)]])
    does('/shop', 'branch', '-D', branchOf(id))
    expect([id, await clear()]).toEqual([id, []])
  }
})

test('work of an agent from an earlier session goes too, though that session has a branch of its own', async () => {
  const { files, does, clear, left } = shop()
  does('/shop', 'worktree', 'add', '-b', 'shop-0', '/shop/.claude/worktrees/x', 'HEAD^')
  const [last] = JSON.parse(`[${files.get(`${data}/shop/work.json`) ?? ''}]`) as { sessions: object[] }[]
  const earlier = { ...last?.sessions[0], name: 'shop-0', branch: 'shop-0', end: '2026-01-02T03:04:05+00:00' }
  files.set(`${data}/shop/work.json`, JSON.stringify({ ...last, sessions: [earlier, ...(last?.sessions ?? [])] }))
  for (const id of Object.keys(names)) {
    const path = `${data}/started/${id}.json`
    files.set(path, (files.get(path) ?? '').replace('"session":"shop-1"', '"session":"shop-0"'))
  }
  expect(await clear()).toEqual([])
  expect(left()).toEqual({ trees: [], branches: [] })
})
