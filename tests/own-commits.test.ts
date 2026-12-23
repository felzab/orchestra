// The commits an agent makes in its own tree without a question, and every other command, which keeps Claude Code's.
import type { AgentInfo, EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import { answerCheck } from '../mod/events/check.ts'
import { agentFiles, data, faultsIn, held, makeCaller, me, run, worked } from './caller.ts'

const tree = (id: string): string => `/shop/.claude/worktrees/agent-${id}`
const scratch = '/home/ada/.cache/orchestra/shop/shop-1/scratch'

/**
 * `a3` took up the work of `a2`, and `a2` that of `a1`. `a4` follows one whose record cannot be read, and `a5` one that got
 * no tree. `a6` was let out without an order and has a tree, and `a7` has an order and no tree.
 */
const files = {
  ...agentFiles('a1', 'S1-BUILD'),
  ...agentFiles('a2', 'S1-BUILD-2', { succeeds: 'S1-BUILD' }),
  ...agentFiles('a3', 'S1-BUILD-3', { succeeds: 'S1-BUILD-2' }),
  ...agentFiles('a4', 'S2-BUILD', { succeeds: 'S2-LOST' }),
  [`${data}/shop/agents/S2-LOST.json`]: '{',
  ...agentFiles('a5', 'S3-BUILD', { succeeds: 'S3-PLAIN' }),
  ...agentFiles('a8', 'S3-PLAIN', { tree: null, branch: null }),
  ...agentFiles('a7', 'S4-EXERCISE', { tree: null, branch: null }),
  ...Object.fromEntries(['a1', 'a2', 'a3', 'a4', 'a5', 'a6'].map((id) => [`${tree(id)}/.git`, ''])),
  [`${tree('a1')}/src/a.ts`]: '',
  [`${scratch}/S1-BUILD/message.txt`]: '',
  [`${scratch}/S2-BUILD/message.txt`]: '',
}

interface Setting {
  readonly agentId?: string
  readonly tool?: 'Bash' | 'PowerShell'
  readonly cwd?: string
  readonly platform?: 'linux' | 'windows'
  readonly leavesSandbox?: boolean
  /** The conversation the folder's file names. */
  readonly holder?: string
}

/** The verdict on an agent's command over Claude Code's own question. On Windows every folder stands on the drive C:. */
async function decide(command: string, setting: Setting = {}): Promise<string> {
  const { agentId = 'a1', tool = 'Bash', platform = 'linux', leavesSandbox, holder = me } = setting
  const drive = platform === 'windows' ? 'C:' : ''
  const cwd = setting.cwd ?? (agentId === 'a7' ? '/shop' : tree(agentId))
  const { [held]: holding = '', ...work } = worked(holder).files ?? {}
  const heldFile = `${data}/held/${await keyOf(`${drive}/shop`)}.json`
  const given = Object.entries({ ...work, [heldFile]: holding, ...files })
  const engine = makeCaller({
    files: Object.fromEntries(given.map(([path, text]) => [`${drive}${path}`, text])),
    links: {
      '/short': tree('a1'),
      [`${scratch}/S1-BUILD/link`]: '/shop',
      [`${scratch}/S1-BUILD/gone`]: null,
      near: `${scratch}/S1-BUILD`,
    },
    env: { HOME: '/home/ada', USERPROFILE: String.raw`C:\home\ada` },
    platform,
    cwd,
  })
  engine.state.set('heldWork', 'shop')
  const agents = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7'].map((id) => ({ id, type: 'orchestra:writer' }) as AgentInfo)
  const $ = {
    ...engine.$,
    agent: { list: () => Promise.resolve(agents) },
    plugin: { root: `${drive}/plugins/orchestra` },
    session: { ...engine.$.session, root: () => Promise.resolve(`${drive}/shop`) },
  } as unknown as EngineInterface
  const input = { command, ...(leavesSandbox === undefined ? {} : { dangerouslyDisableSandbox: leavesSandbox }) }
  const { decision } = await answerCheck(
    $,
    { tool, input, agentId },
    {
      ...run,
      goOn: () => Promise.resolve({ decision: 'ask' }),
    },
  )
  expect([command, faultsIn(engine)]).toEqual([command, []])
  return decision
}

type Case = readonly [command: string, setting?: Setting]

async function holds(decision: 'allow' | 'ask', cases: readonly Case[]): Promise<void> {
  for (const [command, setting] of cases) {
    expect([command, setting, await decide(command, setting)]).toEqual([command, setting, decision])
  }
}

const both = 'git add a.ts && git commit -m "x"'

test('an agent adds and commits in its own tree without a question', async () => {
  await holds('allow', [
    ['git add a.ts b.ts'],
    ['git add .'],
    ['git add -A'],
    ['git add -u src'],
    ['git add -- a.ts'],
    ['git commit -m "x" -- a.ts'],
    ['git commit -m "x"'],
    ['git commit -a -m "x" -m "- one; two && three > four\nfive"'],
    ['git commit \\\n  -m "x"'],
    ["git commit -m 'the $(date) and the `start` page'"],
    ['git commit -m "Fix the reader" -m "- It returns {ok: true}, for $5"'],
    ['git add src/{a,b}.ts'],
    [`git commit -F ${scratch}/S1-BUILD/message.txt`],
    [both],
    ['git commit -m "x" && git add a.ts'],
    [both, { agentId: 'a6' }],
    [both, { holder: 'other' }],
    [both, { cwd: `${tree('a1')}/src` }],
    [both, { cwd: '/short' }],
    [both, { platform: 'windows', cwd: String.raw`C:\shop\.claude\worktrees\agent-a1` }],
    [
      `git commit -F C:${scratch}/S1-BUILD/message.txt`,
      { platform: 'windows', cwd: String.raw`C:\shop\.claude\worktrees\agent-a1` },
    ],
  ])
})

test('every other command of an agent keeps its question', async () => {
  await holds('ask', [
    // More than one of each, or joined otherwise.
    ['git add . && rm x'],
    ['git add . ; git commit -m x'],
    ['git add .\ngit commit -m x'],
    ['git add a && git add b'],
    ['(git add a)'],
    ['for f in a b; do git add a; done'],
    ['cd /shop && git commit -m x'],
    // The shell runs something within it, or writes a file.
    ['git commit -m "$(cat x)"'],
    ['git add <(git commit -m x)'],
    ['git commit -m x > a'],
    ['git commit -m x 2>&1'],
    ['git commit -F - <<E\nx\nE'],
    // An option that is not listed, by itself.
    ['git commit --no-verify -m x'],
    ['git commit --no-veri -m x'],
    ['git commit -nm x'],
    ['git commit -am x'],
    ['git commit --amend'],
    ['git add -f a'],
    ['git add "$FLAG" a'],
    ['git commit -m x$IFS--no-verify'],
    ["# It's done\ngit commit -m x$IFS--no-verify -m 'y'"],
    [String.raw`git commit -m x $'\x2d-no-verify'`],
    ['git add {--force,a}'],
    ['git commit -m {x,--no-verify}'],
    ['git commit -m --no-ver{ify,x}'],
    [String.raw`git commit -m a\ #$IFS--no-verify`],
    // Not `git` with its subcommand straight behind it.
    ['git -C /other commit -m x'],
    ['git -c core.hooksPath=/x commit -m x'],
    ['GIT_DIR=/x git commit -m x'],
    ['X=1 && git add a'],
    ['/usr/bin/git add a'],
    ['# git add a'],
    // A message from elsewhere than its scratch folder.
    // Written relative, it is read from the agent's folder, and looked up from Claude Code's own.
    ['git commit -F near/message.txt'],
    ['git commit -F'],
    [`git commit -F ${tree('a1')}/src/a.ts`],
    [`git commit -F ${scratch}/S1-BUILD/../S2-BUILD/message.txt`],
    [`git commit -F ${scratch}/S1-BUILD/link/a.txt`],
    [`git commit -F ${scratch}/S1-BUILD/gone`],
    [`git commit -F "${scratch}/S1-BUILD/$NAME"`],
    // It cannot be taken apart.
    ['git commit -m "x'],
    ['git add a )'],
    // Another shell, outside the person's sandbox, or outside its own tree.
    [both, { tool: 'PowerShell' }],
    [both, { leavesSandbox: true }],
    [both, { agentId: 'a7' }],
    [both, { cwd: '/shop' }],
    [both, { cwd: tree('a2') }],
  ])
})

test('a successor makes the merges of its order without a question, and no other', async () => {
  const branch = (id: string): string => `worktree-agent-${id}`
  await holds('allow', [
    [`git merge ${branch('a2')}`, { agentId: 'a3' }],
    [`git merge ${branch('a1')}`, { agentId: 'a3' }],
    ['git merge --abort', { agentId: 'a3' }],
    // What cannot be read of the agent before it keeps no commit back.
    [both, { agentId: 'a4' }],
  ])
  await holds('ask', [
    ['git merge main', { agentId: 'a3' }],
    [`git merge ${branch('a3')}`, { agentId: 'a2' }],
    [`git merge --no-verify ${branch('a2')}`, { agentId: 'a3' }],
    [`git merge ${branch('a2')} ${branch('a1')}`, { agentId: 'a3' }],
    [`git merge ${branch('a2')} && git add a`, { agentId: 'a3' }],
    [`git merge ${branch('a2')}`, { agentId: 'a3', cwd: '/shop' }],
    ['git merge', { agentId: 'a3' }],
    ['git merge --abort'],
    ['git merge --abort', { agentId: 'a4' }],
    ['git merge --abort', { agentId: 'a5' }],
  ])
})
