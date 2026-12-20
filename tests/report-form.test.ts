import { expect, test } from 'claude-code/testing'
import { reportFile, reportPage, workFile, workFolder } from '../mod/core/paths.ts'
import type { GivenReport, Work } from '../mod/core/records.ts'
import type { Scope } from '../mod/core/types.ts'
import { findUnreadable } from '../mod/io/health.ts'
import { makeEngine } from './engine.ts'

const roots = { data: '/data/orchestra', cache: '/cache/orchestra', passedOver: [] }
const shop = workFolder(roots, 'shop')

const scope: Scope = {
  place: { conversation: 'this-conversation', workspace: '/home/me/shop', workspaceKey: '0123456789abcdef', roots },
  signal: new AbortController().signal,
  patience: { msLeft: 0 },
  whatBars: () => Promise.resolve(null),
}

const work: Work = {
  format: 1,
  name: 'shop',
  kind: 'build',
  workspace: '/home/me/shop',
  remote: null,
  capabilities: { git: null, remote: null, publish: null, browser: null, gh: null },
  pluginVersion: '1.0.0',
  createdAt: '2026-01-02T03:04:05+00:00',
  confirmed: null,
  sentOn: null,
  end: null,
  sessions: [],
}

/** A writer's report with something in every field. */
const report: GivenReport = {
  name: 'S7-BUILD',
  round: 2,
  at: '2026-01-02T05:06:07+00:00',
  status: 'done-with-concerns',
  summary: 'The cart keeps its items across a reload.',
  done: [{ what: 'Stored the cart in the session', evidence: 'pnpm test cart exited 0' }],
  requirements: [
    { id: 'REQ-3', verdict: 'met', evidence: 'tests/cart.test.ts passes', reason: null },
    { id: 'REQ-4', verdict: 'met-in-part', evidence: 'a guest keeps it', reason: 'A signed-in buyer waits on REQ-9' },
  ],
  findings: [
    {
      title: 'The total rounds each line before it adds',
      class: 'minor',
      silent: true,
      origin: 'earlier',
      place: { path: 'src/cart.ts', symbol: 'totalOf' },
      harm: 'A total can be off by a cent',
      likelihood: 'One basket in a hundred',
      checklist: 'money is summed in cents',
      repair: 'Sum in cents and round once',
      proof: 'node -e "totalOf([0.105, 0.105])" prints 0.22',
    },
  ],
  questions: ['Should an empty cart be kept at all?'],
  notVerified: ['The cart on a phone'],
  wrongInBrief: ['The brief names src/basket.ts, which is src/cart.ts'],
  besides: ['The checkout page loads a font twice'],
  notTested: ['A reload during a payment'],
  riskiestLine: 'src/cart.ts :: restore',
}

/** What Health names of a work in this folder whose reports stand as given. */
async function namedWith(reports: Readonly<Record<string, string>>): Promise<readonly string[]> {
  const files = { [workFile(shop)]: JSON.stringify(work), ...reports }
  const unreadable = await findUnreadable(makeEngine({ files }).$, scope)
  return unreadable.map(({ path }) => path)
}

test('Health names a damaged report, and passes over a sound one and the page beside it', async () => {
  const sound = reportFile(shop, report.name, report.round)
  const page = reportPage(shop, report.name, report.round)
  expect(await namedWith({ [sound]: JSON.stringify(report), [page]: '# S7-BUILD\n' })).toEqual([])
  const lacking: Partial<GivenReport> = { ...report, wrongInBrief: undefined }
  const damaged = reportFile(shop, 'S7-FIX', 1)
  expect(await namedWith({ [sound]: JSON.stringify(report), [damaged]: JSON.stringify(lacking) })).toEqual([damaged])
})
