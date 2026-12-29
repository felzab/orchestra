// Which tree belongs to which agent.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/io/scope.ts'
import { noteTree, treeOf } from '../mod/io/tree-record.ts'
import { agentFiles, data, makeCaller, me, run, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const folder = `${data}/shop`
const path = '/shop/.claude/worktrees/agent-a7'
const branch = 'worktree-agent-a7'
const asked = { agentId: 'a7', root: '/shop', folder }

/** The project with git, in which the agent CHECK has its tree. */
async function project() {
  const engine = makeCaller({ files: { ...worked(me).files, ...agentFiles('a7', 'CHECK') } })
  const git = makeGit(engine.files)
  git.run('/shop', ['init', '-b', 'main'])
  git.run('/shop', ['add', '--', 'a.txt'])
  git.run('/shop', ['commit', '-m', 'one'])
  git.run('/shop', ['worktree', 'add', '-b', branch, path])
  const { $ } = withGit(engine, git)
  return { $, git, scope: await makeScope($, run) }
}

test('the log names a tree with who made it and the commit it began at, and the last line of an id counts', async () => {
  const { $, git, scope } = await project()
  const at = git.commitOf('main')
  await noteTree($, scope, { agentId: 'a7', path, branch, commit: null })
  expect(await treeOf($, asked)).toEqual({ agentId: 'a7', path, branch, commit: at, isOurs: false })
  // One of orchestra's is noted before it is made, so git has no answer there.
  await noteTree($, scope, { agentId: 'a7', path: '/trees/later', branch, commit: null, isOurs: true })
  await noteTree($, scope, { agentId: 'a8', path: '/trees/other', branch: 'other', commit: '0a1b2c3' })
  expect(await treeOf($, asked)).toEqual({
    agentId: 'a7',
    path: '/trees/later',
    branch,
    commit: null,
    isOurs: true,
  })
})
