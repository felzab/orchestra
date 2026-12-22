import { expect, test } from 'claude-code/testing'
import { readyItems } from '../mod/core/ready.ts'
import type { Helper, Plan, PlannedItem } from '../mod/core/records.ts'
import { findOrdered } from '../mod/io/agents.ts'
import { briefTexts } from '../mod/text/brief.ts'
import { makeEngine } from './engine.ts'

const item = (id: string, given: Partial<PlannedItem> = {}): PlannedItem => ({
  ...{ id, title: id, paths: [`src/${id}.ts`], requirements: [], premises: [] },
  ...given,
})
const helper = (name: string, given: Partial<Helper> = {}): Helper => ({
  ...{ name, session: 'shop-1', state: 'running', report: null },
  ...given,
})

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
      item('S8'),
      item('S9', { paths: ['./docs/'] }),
      item('S10', { paths: ['doc', 'src/S1'] }),
    ],
  }
  const helpers = [
    helper('S6-BUILD', { item: 'S6', state: 'dispatched' }),
    helper('S7-BUILD', { item: 'S7', state: 'reported', branch: 'worktree-agent-a7' }),
    // A reader leaves nothing to land.
    helper('S8-READ-PLAN', { item: 'S8', state: 'reported' }),
  ]
  const ready = (claimed: readonly string[]) => readyItems(plan, helpers, claimed).map(({ id }) => id)
  expect(ready([])).toEqual(['S3', 'S8', 'S9', 'S10'])
  expect(ready(['docs/state.md', 'src/S3.ts'])).toEqual(['S8', 'S10'])
  expect(readyItems({ format: 1, sessions: [] }, [], [])).toEqual([])
})

test('the agents whose order holds an id are named while they work or their report waits to land', async () => {
  const folder = '/data/orchestra/shop'
  const at = '2026-01-02T03:04:05+01:00'
  const lineOf = (kind: string, agent: string, given: object = {}): string =>
    JSON.stringify({ at, kind, session: 'shop-1', conversation: 'me', agent, ...given })
  const landed = { commit: '0a1b2c3', item: null, paths: [], steps: [] }
  const reported = { state: 'reported', report: 'a.md' } as const
  const agents: readonly (readonly [string, Partial<Helper> | null, string, string?])[] = [
    ['WORKS', {}, 'REQ-1'],
    ['OTHER', {}, 'REQ-12'],
    ['WAITS', reported, 'REQ-2'],
    ['LANDED', reported, 'REQ-1'],
    // It landed and was sent on to a second round, whose report has not landed.
    ['AGAIN', reported, 'REQ-1'],
    ['GIVEN-UP', reported, 'REQ-1'],
    ['FAILED', { state: 'failed' }, 'REQ-1'],
    ['TAKEN-UP', reported, 'REQ-1'],
    ['NEXT', {}, 'REQ-12', 'TAKEN-UP'],
    ['NOT-SENT', null, 'REQ-1'],
  ]
  const files = agents.flatMap(([name, given, id, succeeds]) => [
    [
      `${folder}/briefs/${name}.md`,
      [
        [
          briefTexts.agent(name),
          briefTexts.job('build'),
          ...(succeeds === undefined ? [] : [briefTexts.succeeds(succeeds)]),
        ].join('\n'),
        `## ${briefTexts.requirements}`,
        `- ${briefTexts.requirement(id, 'It holds.', 'ruling 1', 'a test')}\n`,
      ].join('\n\n'),
    ],
    ...(given === null ? [] : [[`${folder}/agents/${name}.json`, JSON.stringify(helper(name, given))]]),
  ])
  const log = [
    ...['WAITS', 'LANDED', 'AGAIN', 'GIVEN-UP', 'TAKEN-UP'].map((name) => lineOf('reported', name)),
    lineOf('landed', 'LANDED', landed),
    lineOf('landed', 'AGAIN', landed),
    lineOf('discarded', 'GIVEN-UP', { branches: [], reason: 'No.' }),
    lineOf('reported', 'AGAIN'),
  ]
  const written = Object.fromEntries(files) as Record<string, string>
  const { $ } = makeEngine({ files: { ...written, [`${folder}/log/0001.jsonl`]: `${log.join('\n')}\n` } })
  expect(await findOrdered($, folder, ['REQ-1', 'REQ-2'])).toEqual(['AGAIN', 'WAITS', 'WORKS'])
  expect(await findOrdered($, folder, ['REQ-9'])).toEqual([])
})
