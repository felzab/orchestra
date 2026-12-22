// The one list of what an agent may change, as both fences and the verdict on a call are handed it.
import type { AgentInfo, EngineInterface, ToolCheckResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import { answerCheck } from '../mod/events/check.ts'
import { makeScope } from '../mod/events/session.ts'
import { placesOf } from '../mod/io/own-places.ts'
import { agentFiles, data, inProject, makeCaller, me, run, worked } from './caller.ts'

interface Setting {
  readonly platform?: 'linux' | 'windows'
  readonly pad?: string
  readonly links?: Readonly<Record<string, string>>
  /** The folder the session runs in, where it is a worktree of `/shop`. */
  readonly root?: string
  readonly hasTree?: boolean
}

/** An engine in which `a1`, a writer with the order S1-BUILD, runs. On Windows every folder stands on the drive C:. */
async function engineOf({ platform = 'linux', pad, links = {}, root, hasTree = true }: Setting = {}) {
  const drive = platform === 'windows' ? 'C:' : ''
  const workspace = root ?? `${drive}/shop`
  const files = {
    ...worked(me).files,
    [`${data}/held/${await keyOf(workspace)}.json`]: JSON.stringify({ conversation: me, title: null, work: 'shop' }),
    ...agentFiles('a1', 'S1-BUILD'),
    '/tmp/claude/scratchpad/a.txt': '',
    '/shop/.gitignore': '.claude/worktrees/\n',
    '/disk/agent-a1/.git': '',
    ...(hasTree ? { '/shop/.claude/worktrees/agent-a1/.git': '' } : {}),
  }
  const { $, made } = inProject(
    makeCaller({
      files: Object.fromEntries(Object.entries(files).map(([path, text]) => [`${drive}${path}`, text])),
      links,
      env: { HOME: '/home/ada', USERPROFILE: String.raw`C:\home\ada` },
    }),
    `${drive}/shop`,
  )
  if (root !== undefined) made.run('/shop', ['worktree', 'add', '-b', 'till', root])
  const agents = [{ id: 'a1', type: 'orchestra:writer' } as AgentInfo]
  const info = { transcriptPath: '', platform, ...(pad === undefined ? {} : { scratchpadDir: pad }) }
  return {
    ...$,
    agent: { list: () => Promise.resolve(agents) },
    plugin: { root: '/plugins/orchestra' },
    session: { ...$.session, info: () => Promise.resolve(info), root: () => Promise.resolve(workspace) },
  } as unknown as EngineInterface
}

test("a writer's list holds its tree, its scratch folder and the scratchpad, however the folders are reached", async () => {
  const places = (drive = '') => [
    `${drive}/shop/.claude/worktrees/agent-a1`,
    `${drive}/home/ada/.cache/orchestra/shop/shop-1/scratch/S1-BUILD`,
    `${drive}/tmp/claude/scratchpad`,
  ]
  const pad = '/tmp/claude/scratchpad'
  const windows = { platform: 'windows', links: { 'C:/TEMP~1': 'C:/tmp' } } as const
  const links = { '/temp': '/tmp', '/home/ada/.cache': '/disk', '/shop/.claude/worktrees': '/disk' }
  const cases: readonly (readonly [Setting, readonly string[]])[] = [
    [{ pad }, places()],
    [{ ...windows, pad: String.raw`C:\TEMP~1\claude\scratchpad` }, places('C:')],
    [{ pad, root: '/trees/till' }, places()],
    [
      { pad: '/temp/claude/scratchpad', links },
      ['/disk/agent-a1', '/disk/orchestra/shop/shop-1/scratch/S1-BUILD', pad],
    ],
    [{ pad, hasTree: false }, places().slice(1)],
  ]
  for (const [setting, expected] of cases) {
    const $ = await engineOf(setting)
    const found = await placesOf($, await makeScope($, run), 'a1')
    const changes = (await found?.changes()) ?? []
    expect([setting, changes.map(({ path }) => path)]).toEqual([setting, expected])
  }
})

test('where git cannot read the folder the list throws, and a read is allowed all the same, since it needs no list', async () => {
  // A folder of its own, since what the case above found out of `/shop` is kept.
  const whole = await engineOf({ root: '/trees/shut' })
  const refusal = { exitCode: 128, stdout: '', stderr: 'fatal: detected dubious ownership in repository' }
  const $ = { ...whole, process: { run: () => Promise.resolve(refusal) } } as unknown as EngineInterface
  const places = await placesOf($, await makeScope($, run), 'a1')
  await expect(places?.changes()).rejects.toThrow("list the project's worktrees")
  const e = { tool: 'Read', input: { file_path: `${data}/shop/work.json` }, agentId: 'a1' }
  expect(await answerCheck($, e, { ...run, goOn: () => Promise.resolve({ decision: 'ask' }) })).toEqual({
    decision: 'allow',
  })
})

test("an edit in the agent's own tree is not allowed by orchestra: Claude Code's question stands", async () => {
  const beneath: ToolCheckResult = { decision: 'ask' }
  const verdictOn = async (folder: string) =>
    answerCheck(
      await engineOf(),
      { tool: 'Edit', input: { file_path: `${folder}/a.txt` }, agentId: 'a1' },
      { ...run, goOn: () => Promise.resolve(beneath) },
    )
  expect(await verdictOn('/shop/.claude/worktrees/agent-a1')).toBe(beneath)
  expect(await verdictOn('/home/ada/.cache/orchestra/shop/shop-1/scratch/S1-BUILD')).toEqual({ decision: 'allow' })
})
