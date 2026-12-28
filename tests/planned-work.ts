// A work that an earlier orchestra built by a written plan, as orchestra 0.5 wrote its files: the first of its two parts had
// landed, an agent was at work on the second, and a further session was planned. What nobody reads any more stands here as it
// was written, so that a file of that time is still read without a fault.
import { data } from './caller.ts'

const line = (...values: readonly object[]): string => values.map((value) => `${JSON.stringify(value)}\n`).join('')
const file = (value: object): string => `${JSON.stringify(value, null, 2)}\n`

/** The files of its folder. Its conversation is that of the tests, and its agent's tree lies where the index names it. */
export const plannedWork: Readonly<Record<string, string>> = {
  [`${data}/shop/request.md`]: '1. A till that adds up tea.\n',
  [`${data}/shop/work.json`]: file({
    format: 1,
    name: 'shop',
    kind: 'build',
    workspace: '/shop',
    remote: null,
    pluginVersion: '1.0.0',
    createdAt: '2026-01-02T04:04:05+01:00',
    confirmed: '2026-01-02T04:04:05+01:00',
    end: null,
    sessions: [
      { number: 1, name: 'shop-1', branch: 'shop-1', base: 'main', conversations: [{ id: 'this-conversation', title: null, since: '2026-01-02T04:04:05+01:00' }], start: '2026-01-02T04:04:05+01:00', end: null, way: 'thorough', wayReason: 'It goes by a plan.', stoppedAt: null, isBranchOurs: true, beganAt: 'a0eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', carried: [] },
    ],
  }),
  [`${data}/shop/log/0001.jsonl`]: line(
    { at: '2026-01-02T04:04:05+01:00', kind: 'opened', session: 'shop-1', conversation: 'this-conversation', way: 'simple' },
    { at: '2026-01-02T04:04:05+01:00', kind: 'configured', session: 'shop-1', conversation: 'this-conversation', way: 'thorough', wayReason: 'It goes by a plan.' },
    { at: '2026-01-02T04:04:05+01:00', kind: 'landed', session: 'shop-1', conversation: 'this-conversation', agent: null, commit: 'a1eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', item: 'S1', paths: ['till.ts'], steps: [] },
    { at: '2026-01-02T04:04:05+01:00', kind: 'counted', session: 'shop-1', conversation: 'this-conversation', minutes: 0, agents: 8, parts: 1 },
  ),
  [`${data}/shop/plan.json`]: file({
    format: 1,
    sessions: [
      { number: 1, name: 'shop-1', state: 'running', specification: null, preconditions: [] },
      { number: 2, name: 'shop-2', state: 'planned', specification: null, preconditions: [], builds: 'The drawer.', buys: 'It opens.', costs: 'A day.' },
    ],
    requirements: [
      { id: 'REQ-1', statement: 'It adds up tea.', source: 'sentence 1', proof: 'a test of the sum', kind: 'test', session: 'shop-1' },
      { id: 'REQ-2', statement: 'It prints.', source: 'derived: the till', proof: 'a test of the print', kind: 'test', session: 'shop-1' },
    ],
    items: [
      { id: 'S1', title: 'The sum', paths: ['till.ts'], premises: [], tier: false, face: false, flows: [], requirements: ['REQ-1'], landed: 'a1eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' },
      { id: 'S2', title: 'The print', paths: ['print.ts'], premises: [], tier: false, face: false, flows: [], after: ['S1'], requirements: ['REQ-2'] },
    ],
  }),
  [`${data}/shop/briefs/S2-BUILD.md`]: 'Agent: S2-BUILD\nJob: build\nItem: S2 · The print\nBase: shop-1 at a1eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee\n',
  [`${data}/shop/agents/S2-BUILD.json`]: file({ name: 'S2-BUILD', session: 'shop-1', state: 'stopped', report: null, type: 'orchestra:writer', job: 'build', item: 'S2', rounds: 1, dispatchedAt: '2026-01-02T04:04:05+01:00', isSentBack: false, agentId: 'a-S2-BUILD', model: 'opus', tree: '/shop/.claude/worktrees/agent-a-S2-BUILD', branch: 'worktree-agent-a-S2-BUILD', lastEventAt: '2026-01-02T04:04:05+01:00', created: [{ kind: 'tree', path: '/shop/.claude/worktrees/agent-a-S2-BUILD' }] }),
  [`${data}/started/a-S2-BUILD.json`]: file({ work: 'shop', name: 'S2-BUILD', session: 'shop-1', conversation: 'this-conversation', type: 'orchestra:writer' }),
  [`${data}/shop/ledger/0001.jsonl`]: line({ kind: 'step', text: 'Pay the invoice', holder: 'person', id: 'L-1', at: '2026-01-02T04:04:05+01:00', event: 'open' }),
  [`${data}/shop/rulings.jsonl`]: line({ question: 'With tax?', options: [], recommended: null, source: 'chat', withdraws: null, sets: null, note: null, replaces: null, answer: 'Yes.', reach: 'work', number: 1, at: '2026-01-02T04:04:05+01:00', session: 'shop-1' }),
}
