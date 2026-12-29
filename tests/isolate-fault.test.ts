// A tree for an agent although orchestra's own handler of its making broke.
import type { EngineInterface, VcsIsolateInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { isolatePastFault } from '../mod/events/isolate-fault.ts'
import { logged, makeCaller, me, withGit, worked } from './caller.ts'
import { standIn } from './engine.ts'
import { makeGit } from './git.ts'

const event = { name: 'agent-a7', from: '/shop', for: 'agent', agentId: 'a7', base: 'fresh' } as const
const path = '/shop/.claude/worktrees/agent-a7'
const branch = 'worktree-agent-a7'

interface Case {
  readonly e?: Partial<VcsIsolateInput>
  readonly isHeld?: boolean
  readonly change?: (engine: ReturnType<typeof makeCaller>) => EngineInterface
}

const broken = () => Promise.reject(new Error('planted'))

/** The session's branch is `shop-1`, and `main` is checked out. */
async function pastFault({ e = {}, isHeld = true, change }: Case) {
  const engine = makeCaller(worked(me, { branch: 'shop-1' }))
  if (isHeld) engine.state.set('heldWork', 'shop')
  const git = makeGit(engine.files)
  git.run('/shop', ['init', '-b', 'main'])
  git.run('/shop', ['add', '--', 'a.txt'])
  git.run('/shop', ['commit', '-m', 'one'])
  git.run('/shop', ['worktree', 'add', '-b', 'shop-1', '/linked'])
  engine.files.set('/linked/a.txt', 'two')
  git.run('/linked', ['commit', '-am', 'two'])
  const within = withGit(engine, git)
  const made = await isolatePastFault(change?.(within) ?? within.$, { ...event, ...e })
  return { ...engine, made, git }
}

test("the agent starts in a tree at the tip of the session's branch, and nothing is noted", async () => {
  const engine = await pastFault({})
  const commit = engine.git.commitOf('shop-1')
  expect(engine.made).toEqual({ path, vcs: 'orchestra', branch, revision: commit ?? '' })
  expect([engine.files.get(`${path}/a.txt`), logged(engine)]).toEqual(['two', []])
})

test("the tree orchestra had made before it broke is the agent's", async () => {
  const engine = await pastFault({
    change: ({ files, $ }) => {
      files.set(`${path}/.git`, 'gitdir: x\n')
      return $
    },
  })
  expect([engine.made?.path, engine.files.has(`${path}/a.txt`)]).toEqual([path, false])
})

test("where git refuses the tree the agent does not start, so that it never works in one of Claude Code's at another commit", async () => {
  for (const [says, change] of [
    ['already exists', ({ files, $ }) => (files.set(`${path}/mine.txt`, 'x'), $)],
    ['planted', ({ $ }) => standIn($, { process: { run: broken } })],
  ] as readonly (readonly [string, NonNullable<Case['change']>])[]) {
    const { made, files } = await pastFault({ change })
    expect([made, files.has(`${path}/.git`)]).toEqual([{ deny: expect.stringContaining(says) }, false])
  }
})

test("no tree is made past a fault where it is Claude Code's affair or nothing works, and that throws nothing", async () => {
  for (const [name, one] of Object.entries({
    plain: { isHeld: false },
    session: { e: { for: 'session', agentId: undefined } },
    state: {
      change: ({ $ }: ReturnType<typeof makeCaller>) => standIn($, { state: { get: broken } }),
    },
  } satisfies Record<string, Case>)) {
    const { made, files } = await pastFault(one)
    expect([name, made, files.has(`${path}/.git`)]).toEqual([name, null, false])
  }
})
