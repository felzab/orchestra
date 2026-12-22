// A tree for an agent although orchestra's own handler of its making broke.
import type { EngineInterface, VcsIsolateInput, VcsIsolateResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { isolatePastFault } from '../mod/events/isolate-fault.ts'
import { logged, makeCaller, me, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const event = { name: 'agent-a7', from: '/shop', for: 'agent', agentId: 'a7', base: 'head' } as const
const path = '/shop/.claude/worktrees/agent-a7'
const branch = 'worktree-agent-a7'
const given = { path, vcs: 'git', branch }

interface Case {
  readonly e?: Partial<VcsIsolateInput>
  /** What lies beneath: its answer, or a failure of Claude Code's own. */
  readonly beneath?: VcsIsolateResult | Error
  readonly isHeld?: boolean
  readonly change?: (engine: ReturnType<typeof makeCaller>) => EngineInterface
}

/** The session's branch is `shop-1`, and `main` is checked out. */
async function pastFault({ e = {}, beneath = given, isHeld = true, change }: Case) {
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
  let calls = 0
  const goOn = () => {
    calls += 1
    return beneath instanceof Error ? Promise.reject(beneath) : Promise.resolve(beneath)
  }
  const next = Object.assign(goOn, { called: false })
  const made = await isolatePastFault(change?.(within) ?? within.$, { ...event, ...e }, next)
  return { ...engine, made, calls, git }
}

test("the agent starts in Claude Code's tree where the base is the session's", async () => {
  const { made, calls } = await pastFault({})
  expect([made === given, calls]).toEqual([true, 1])
})

test("it starts on the session's branch where Claude Code's base is another or it refuses, and nothing is noted", async () => {
  const refusal = { deny: 'Cannot create agent worktree: not in a git repository' }
  for (const one of [{ e: { base: 'fresh' } }, { e: { from: '/linked' } }, { beneath: refusal }] as const) {
    const engine = await pastFault(one)
    const commit = engine.git.commitOf('shop-1')
    expect(engine.made).toEqual({ path, vcs: 'orchestra', branch, revision: commit ?? '' })
    expect([engine.files.get(`${path}/a.txt`), logged(engine)]).toEqual(['two', []])
  }
})

test("the tree orchestra had made before it broke is the agent's", async () => {
  const engine = await pastFault({
    e: { base: 'fresh' },
    change: ({ files, $ }) => {
      files.set(`${path}/.git`, 'gitdir: x\n')
      return $
    },
  })
  expect([engine.made?.path, engine.files.has(`${path}/a.txt`)]).toEqual([path, false])
})

test("no tree is made past a fault where it is Claude Code's affair or nothing works, and that throws nothing", async () => {
  const broken = () => Promise.reject(new Error('planted'))
  for (const [name, one] of Object.entries({
    plain: { isHeld: false },
    session: { e: { for: 'session', agentId: undefined } },
    beneath: { beneath: new Error('disk full') },
    git: {
      e: { base: 'fresh' },
      change: ({ $ }: ReturnType<typeof makeCaller>) =>
        ({ ...$, process: { run: broken } }) as unknown as EngineInterface,
    },
    state: {
      change: ({ $ }: ReturnType<typeof makeCaller>) =>
        ({ ...$, state: { get: broken } }) as unknown as EngineInterface,
    },
  } satisfies Record<string, Case>)) {
    const { made, files } = await pastFault(one)
    expect([name, made, files.has(`${path}/.git`)]).toEqual([name, null, false])
  }
})
