// Which tree belongs to which agent.
import { expect, test } from 'claude-code/testing'
import type { Helper } from '../mod/core/records.ts'
import { makeScope } from '../mod/events/session.ts'
import { noteTip, noteTree, treeOf } from '../mod/io/tree-record.ts'
import { agentFiles, data, makeCaller, me, run, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const folder = `${data}/shop`
const path = '/shop/.claude/worktrees/agent-a7'
const branch = 'worktree-agent-a7'
const asked = { agentId: 'a7', root: '/shop', folder }

/** The project with git, in which the writer S1-BUILD has its tree. */
async function project(change: Partial<Helper> = {}) {
  const engine = makeCaller({ files: { ...worked(me).files, ...agentFiles('a7', 'S1-BUILD', change) } })
  const git = makeGit(engine.files)
  git.run('/shop', ['init', '-b', 'main'])
  git.run('/shop', ['add', '--', 'a.txt'])
  git.run('/shop', ['commit', '-m', 'one'])
  git.run('/shop', ['worktree', 'add', '-b', branch, path])
  const { $ } = withGit(engine, git)
  const recordNow = () => JSON.parse(engine.files.get(`${folder}/agents/S1-BUILD.json`) ?? '') as Helper
  return { ...engine, $, git, scope: await makeScope($, run), recordNow }
}

test("an agent's tree lies under the main checkout, and its folder and its branch bear the agent's id", async () => {
  const { $ } = makeCaller(worked(me))
  const tree = await treeOf($, await makeScope($, run), asked)
  expect(tree).toEqual({ agentId: 'a7', path, branch, commit: null })
})

test('the log names a tree with who made it and the commit it began at, and the last line of an id counts', async () => {
  const { $, git, scope, files } = await project()
  const at = git.commitOf('main')
  await noteTree($, scope, { agentId: 'a7', path, branch, commit: null })
  expect(await treeOf($, scope, asked)).toEqual({ agentId: 'a7', path, branch, commit: at, isOurs: false })
  // One of orchestra's is noted before it is made, so git has no answer there.
  await noteTree($, scope, { agentId: 'a7', path: '/trees/later', branch, commit: null, isOurs: true })
  await noteTree($, scope, { agentId: 'a8', path: '/trees/other', branch: 'other', commit: '0a1b2c3' })
  const later = { agentId: 'a7', path: '/trees/later', branch, commit: null, isOurs: true }
  expect(await treeOf($, scope, asked)).toEqual(later)
  // A line that is damaged is passed over, and the others still count.
  const [log = ''] = [...files.keys()].filter((file) => file.startsWith(`${folder}/log/`))
  files.set(log, `${files.get(log) ?? ''}{"kind":"treeMade","agentId":"a7"\n`)
  expect(await treeOf($, scope, asked)).toEqual(later)
})

test("the record's tip is the last commit of the agent's branch, wherever its tree stands", async () => {
  const { $, git, scope, files, recordNow } = await project()
  for (const text of ['1', '2']) {
    files.set(`${path}/a.txt`, text)
    git.run(path, ['commit', '-am', text])
  }
  const tip = git.commitOf(branch)
  git.run(path, ['switch', '--detach', 'main'])
  await noteTip($, scope, { work: 'shop', name: 'S1-BUILD' })
  expect([recordNow().tip, tip === git.commitOf('main')]).toEqual([tip, false])
})

test('without a branch to ask, or without git, a tip noted before stays', async () => {
  for (const [change, hasGit] of [
    [{ branch: null, tree: null, tip: 'beef' }, true],
    [{ branch: 'gone', tip: 'beef' }, true],
    [{ tip: 'beef' }, false],
  ] as const) {
    const one = await project(change)
    const $ = hasGit ? one.$ : { ...one.$, process: makeCaller().$.process }
    await noteTip($, one.scope, { work: 'shop', name: 'S1-BUILD' })
    expect(one.recordNow().tip).toBe('beef')
  }
})
