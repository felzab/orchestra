// Which tree belongs to which agent.
import { expect, test } from 'claude-code/testing'
import { noteTree, treeOf } from '../mod/io/tree-record.ts'
import { makeScope } from '../mod/events/session.ts'
import { data, makeCaller, me, run, worked } from './caller.ts'

test("an agent's tree lies under the main checkout, and its folder and its branch bear the agent's id", async () => {
  const { $ } = makeCaller(worked(me))
  const tree = await treeOf($, await makeScope($, run), { agentId: 'a7', root: '/shop', folder: `${data}/shop` })
  expect(tree).toEqual({
    agentId: 'a7',
    path: '/shop/.claude/worktrees/agent-a7',
    branch: 'worktree-agent-a7',
    commit: null,
  })
})

test('nothing is noted of a tree yet', async () => {
  const engine = makeCaller(worked(me))
  const before = [...engine.files]
  const tree = { agentId: 'a7', path: '/trees/one', branch: 'till', commit: null }
  await noteTree(engine.$, await makeScope(engine.$, run), tree)
  expect([...engine.files]).toEqual(before)
})
