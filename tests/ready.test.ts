import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Job } from '../mod/core/jobs.ts'
import { acceptedOf, idleItems, isDoneUnlanded, readyItems } from '../mod/core/ready.ts'
import type { Helper, LogLine, Plan, PlannedItem, Work } from '../mod/core/records.ts'
import { makeScope } from '../mod/events/session.ts'
import { findOrdered } from '../mod/io/agents.ts'
import { unlandedAgents } from '../mod/io/unlanded-agents.ts'
import { briefTexts } from '../mod/text/brief.ts'
import { headTexts } from '../mod/text/simple.ts'
import { agentFiles, inProject, makeCaller, me, run, worked } from './caller.ts'
import { makeEngine } from './engine.ts'

const item = (id: string, given: Partial<PlannedItem> = {}): PlannedItem => ({
  ...{ id, title: id, paths: [`src/${id}.ts`], requirements: [], premises: [] },
  ...given,
})
const helper = (name: string, given: Partial<Helper> = {}): Helper => ({
  ...{ name, session: 'shop-1', state: 'running', report: null },
  ...given,
})

const none = { helpers: [], log: [] }

test('an item is ready once what it waits for is over, while no agent has it and its paths are free', () => {
  const plan: Plan = {
    format: 1,
    sessions: [],
    items: [
      item('S1', { landed: '0a1b2c3' }),
      item('S2', { dropped: 'Nobody needs it.' }),
      item('S3', { after: ['S1', 'S2'] }),
      item('S4', { after: ['S1', 'S3'] }),
      item('S5', { after: ['S99'] }),
      item('S6'),
      item('S7'),
      item('S9', { paths: ['./docs/'] }),
      item('S10', { paths: ['doc', 'src/S1'] }),
      item('S11', { stage: 'whole', paths: [] }),
    ],
  }
  const helpers = [helper('S6-BUILD', { item: 'S6' }), helper('S7-BUILD', { item: 'S7', state: 'reported' })]
  const ready = (claimed: readonly string[]) => readyItems(plan, helpers, claimed, none, () => false).map(({ id }) => id)
  expect(ready([])).toEqual(['S3', 'S9', 'S10'])
  expect(ready(['docs/state.md', 'src/S3.ts'])).toEqual(['S10'])
  expect(readyItems({ format: 1, sessions: [] }, [], [], none, () => false)).toEqual([])
})

test('an item can begin once the drafts it stands behind were approved, which land nowhere', () => {
  const requirement = { id: 'REQ-1', statement: 'Two looks.', source: 'sentence 1', proof: 'no command decides taste', kind: 'reading' } as const
  const look = { at: '2026-01-02T03:04:05+01:00', kind: 'look', what: 'ruling 1', result: 'Fits', commit: null, landing: null } as const
  const readyWith = (paths: readonly string[], ...evidence: readonly (typeof look)[]) => {
    const items = [item('S1', { paths, requirements: ['REQ-1'] }), item('S2', { after: ['S1'] })]
    const plan: Plan = { format: 1, sessions: [], requirements: [{ ...requirement, evidence }], items }
    const isDone = (one: PlannedItem): boolean => isDoneUnlanded(one, plan, { begun: [], isToLand: true, rulings: undefined })
    return readyItems(plan, [helper('S1-BUILD', { item: 'S1' })], [], none, isDone).map(({ id }) => id)
  }
  const drafts = ['/data/shop/design/look']
  expect([readyWith(drafts), readyWith(drafts, look), readyWith(['src/look.ts'], look)]).toEqual([[], ['S2'], []])
})

test('an item is idle once its study is accepted, but for one with a requirement to build, and a study takes no landing away', () => {
  const plan: Plan = { format: 1, sessions: [], items: [item('S1'), item('S2'), item('S3', { requirements: ['REQ-1'] })] }
  const at = '2026-01-02T03:04:05+01:00'
  const judged = (agent: string, verdict: 'accepted' | 'sent-back'): LogLine => ({
    ...{ at, kind: 'judged', session: 'shop-1', conversation: me, agent, round: 1, verdict, reason: null },
  })
  const study = (id: string) => helper(`${id}-RESEARCH`, { item: id, type: 'orchestra:runner', job: 'research' })
  const writer = helper('S3-BUILD', { item: 'S3', type: 'orchestra:writer', job: 'build' })
  const helpers = [study('S1'), study('S2'), study('S3')]
  const log = [judged('S1-RESEARCH', 'accepted'), judged('S2-RESEARCH', 'sent-back'), judged('S3-RESEARCH', 'accepted')]
  expect([...idleItems(plan, { work: { kind: 'plan', sessions: [] }, helpers, log })]).toEqual(['S1'])
  // The study was judged after the writer.
  const built = { helpers: [...helpers, writer], log: [judged('S3-BUILD', 'accepted'), ...log] }
  expect(acceptedOf('S3', built)?.agent).toBe(writer)
})

test('an item of the plan is idle once a review has cut its files as a part, also in the work that repairs what it found', () => {
  const cut = item('S4', { stage: 'slice', paths: ['src/S2.ts'] })
  const plan: Plan = { format: 1, sessions: [], items: [item('S1'), item('S2'), item('S3'), cut] }
  const idleIn = (kind: Work['kind']) => [...idleItems(plan, { work: { kind, sessions: [] }, helpers: [], log: [] })]
  expect([idleIn('review'), idleIn('build')]).toEqual([['S2'], ['S2', 'S4']])
})

test('an agent keeps its item until its work has landed or was given up, and one that left nothing keeps none', async () => {
  const { files = {} } = worked(me)
  const agents = {
    // Its landing was taken back, which removed its branch.
    UNDONE: { state: 'reported' },
    DIED: {},
    STARTS: { state: 'dispatched', agentId: null },
    RUNS: {},
    LEFT: { state: 'stopped' },
  } as const
  const records = Object.entries(agents).map(([name, change]) => agentFiles(name, name, change))
  const folder = inProject(makeCaller({ files: Object.assign({}, files, ...records) as Record<string, string> }))
  const tree = '/shop/.claude/worktrees/agent-LEFT'
  folder.made.run('/shop', ['worktree', 'add', '-b', 'worktree-agent-LEFT', tree, 'main'])
  folder.files.set(`${tree}/a.ts`, '')
  for (const args of [['add', 'a.ts'], ['commit', '-m', 'a.ts']]) expect(folder.made.run(tree, args).exitCode).toBe(0)
  const list = () => Promise.resolve([{ id: 'RUNS', type: 'orchestra:writer', status: 'running' }])
  const $ = { ...folder.$, agent: { list } } as unknown as EngineInterface
  const { items } = await unlandedAgents($, await makeScope($, run), 'shop')
  expect(items.map(({ name }) => name).sort()).toEqual(['LEFT', 'RUNS', 'STARTS'])
})

test('the agents whose order holds an id are named from their held start until their work landed or was given up', async () => {
  const folder = '/data/orchestra/shop'
  const at = '2026-01-02T03:04:05+01:00'
  const lineOf = (kind: string, agent: string, given: object = {}): string =>
    JSON.stringify({ at, kind, session: 'shop-1', conversation: 'me', agent, ...given })
  const landed = { commit: '0a1b2c3', item: null, paths: [], steps: [] }
  const reported = { state: 'reported', report: 'a.md' } as const
  const agents: readonly (readonly [string, Partial<Helper> | null, string, string?, Job?])[] = [
    ['WORKS', {}, 'REQ-1'],
    ['OTHER', {}, 'REQ-12'],
    ['WAITS', reported, 'REQ-2'],
    ['LANDED', reported, 'REQ-1'],
    // It landed and was sent on to a second round, whose report has not landed.
    ['AGAIN', reported, 'REQ-1'],
    // Its second round ended without a report.
    ['UNSAID', { state: 'ended', report: 'a.md' }, 'REQ-1'],
    ['GIVEN-UP', reported, 'REQ-1'],
    // A message continues it.
    ['STOPPED', { state: 'stopped' }, 'REQ-1'],
    ['READS', {}, 'REQ-1', undefined, 'review-code'],
    ['HAS-READ', reported, 'REQ-1', undefined, 'review-code'],
    ['TAKEN-UP', reported, 'REQ-1'],
    ['NEXT', {}, 'REQ-12', 'TAKEN-UP'],
    ['HANDS-OVER', reported, 'REQ-1'],
    ['HELD', null, 'REQ-1', 'HANDS-OVER'],
    ['NOT-SENT', null, 'REQ-1'],
  ]
  const files = agents.flatMap(([name, given, id, succeeds, job = 'build']) => [
    [
      `${folder}/briefs/${name}.md`,
      [
        [
          headTexts.agent(name),
          headTexts.job(job),
          ...(succeeds === undefined ? [] : [headTexts.succeeds(succeeds)]),
        ].join('\n'),
        `## ${briefTexts.requirements}`,
        `- ${briefTexts.requirement(id, 'It holds.', 'ruling 1', 'a test')}\n`,
      ].join('\n\n'),
    ],
    ...(given === null ? [] : [[`${folder}/agents/${name}.json`, JSON.stringify(helper(name, given))]]),
  ])
  const log = [
    ...['WAITS', 'LANDED', 'AGAIN', 'UNSAID', 'GIVEN-UP', 'TAKEN-UP'].map((name) => lineOf('reported', name)),
    lineOf('landed', 'LANDED', landed),
    lineOf('landed', 'AGAIN', landed),
    lineOf('landed', 'UNSAID', landed),
    lineOf('discarded', 'GIVEN-UP', { branches: [], reason: 'No.' }),
    lineOf('reported', 'AGAIN'),
    lineOf('ended', 'UNSAID', { round: 2, state: 'ended' }),
  ]
  const written = Object.fromEntries(files) as Record<string, string>
  // Two whose order held no requirement, as a study's, and one whose requirement went to another item since.
  for (const [name, given, ids] of [
    ['STUDIES', {}, []],
    ['STUDIED', reported, []],
    ['BUILT', reported, ['REQ-20']],
  ] as const) {
    const header = [headTexts.agent(name), headTexts.job('build'), headTexts.item('S8', 'A part')].join('\n')
    const lines = ids.map((id) => `- ${briefTexts.requirement(id, 'It holds.', 'ruling 1', 'a test')}\n`)
    written[`${folder}/briefs/${name}.md`] = [header, `## ${briefTexts.requirements}`, ...lines].join('\n\n')
    written[`${folder}/agents/${name}.json`] = JSON.stringify(helper(name, given))
  }
  const entry = { id: 'L-1', at, event: 'open', kind: 'dispatch', text: 'It waits.', holder: 'coordinator' }
  const { $ } = makeEngine({
    files: {
      ...written,
      [`${folder}/log/0001.jsonl`]: `${log.join('\n')}\n`,
      [`${folder}/ledger/0001.jsonl`]: `${JSON.stringify({ ...entry, agent: 'HELD' })}\n`,
    },
  })
  expect(await findOrdered($, folder, ['REQ-1', 'REQ-2'])).toEqual([
    ...['AGAIN', 'HANDS-OVER', 'HELD', 'READS', 'STOPPED', 'UNSAID', 'WAITS', 'WORKS'],
  ])
  expect(await findOrdered($, folder, ['REQ-9'], ['S9'])).toEqual([])
  // By its item alone, an agent whose order holds no requirement is meant while it is under way.
  expect(await findOrdered($, folder, [], ['S8'])).toEqual(['BUILT', 'STUDIES'])
})
