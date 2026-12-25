// The end of an agent names the session's end to the coordinator where it has moved, so that nobody has to ask for it.
import type { AgentReportInput, EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Helper, LogLine } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import { answerReport } from '../mod/events/end.ts'
import { estimateTexts } from '../mod/text/estimate.ts'
import { data, faultsIn, logged, makeCaller, me, recorded, worked } from './caller.ts'

const now = new Date(2026, 0, 2, 12).getTime()
const at = (minutes: number): string => timeAt(now + minutes * 60_000)
const agentId = 'a0000000000000001'
const resetsAt = new Date(2026, 0, 5, 4).toISOString()
const opening = estimateTexts.nameEnd('').slice(0, -1)

const agent = (name: string, given: Partial<Helper>): Helper => ({
  ...{ name, session: 'shop-0', state: 'reported', report: 'a.md', item: 'S9', job: 'build', dispatchedAt: at(-900) },
  ...given,
})
const line = (kind: string, minutes: number, given: object = {}): LogLine => ({
  ...{ at: at(minutes), kind, session: 'shop-0', conversation: me },
  ...given,
})

interface Given {
  readonly said?: number
  readonly percent?: number
  readonly isStopped?: boolean
  readonly log?: string
  readonly items?: readonly string[]
  readonly way?: 'quick' | 'normal'
  /** For how many minutes S2 has been built, `null` where its agent has reported. */
  readonly late?: number | null
}

/**
 * S1-BUILD ends, and S2 is still built for 60 of its 100 minutes. The session before took twice what it had counted, so 120
 * are left. `said` is the end last told.
 */
function shop({ said, percent, isStopped = false, log = '', items, way = 'quick', late = 40 }: Given) {
  const [session] = recorded.sessions
  const sessions = [
    { ...session, name: 'shop-0', end: at(-600) },
    { ...session, number: 2, way, stoppedAt: isStopped ? at(-1) : null },
  ]
  const index = { agentId, workspace: '/shop', work: 'shop', name: 'S1-BUILD', type: 'orchestra:writer', session: 'shop-1', conversation: me, dispatchedAt: at(-50) }
  const helpers = [
    agent('OLD-1', {}),
    agent('OLD-2', { dispatchedAt: at(-800) }),
    agent('S1-BUILD', { session: 'shop-1', item: 'S1', state: 'running', report: null, agentId, isSentBack: true, rounds: 1, dispatchedAt: at(-50) }),
    agent('S2-BUILD', { session: 'shop-1', item: 'S2', ...(late === null ? {} : { state: 'running', report: null }), dispatchedAt: at(-(late ?? 90)) }),
  ]
  const lines = [
    line('usage', -950, { when: 'start', percent: 10, agents: 0, resetsAt }),
    line('counted', -940, { minutes: 100, agents: 1, parts: 9 }),
    ...[['OLD-1', -800], ['OLD-2', -700]].map(([name, end]) => line('reported', Number(end), { agent: name, round: 1 })),
    line('usage', -610, { when: 'end', percent: 90, agents: 2, resetsAt }),
  ]
  const item = (id: string) => ({ id, title: id, paths: [`src/${id}.ts`], requirements: [], premises: [] })
  const engine = makeCaller({
    now,
    files: {
      ...worked(me).files,
      [`${data}/shop/work.json`]: JSON.stringify({ ...recorded, sessions }),
      [`${data}/shop/plan.json`]: JSON.stringify({ format: 1, sessions: [], items: (items ?? (isStopped ? ['S2'] : ['S1', 'S2', 'S3', 'S4'])).map(item) }),
      [`${data}/started/${agentId}.json`]: JSON.stringify(index),
      ...Object.fromEntries(helpers.map((one) => [`${data}/shop/agents/${one.name}.json`, JSON.stringify(one)])),
      [`${data}/shop/log/0001.jsonl`]: `${lines.map((one) => JSON.stringify(one)).join('\n')}\n${log}`,
    },
  })
  if (said !== undefined) engine.state.set('saidEnd', { session: 'shop-1', end: at(said), parts: 3, isLeast: false })
  const usage = () =>
    Promise.resolve({ rateLimits: percent === undefined ? [] : [{ kind: 'seven_day', percentUsed: percent, resetsAt }] })
  const own = { agent: { list: () => Promise.resolve([]) }, session: { ...engine.$.session, usage } }
  const $ = { ...engine.$, ...own } as unknown as EngineInterface
  const e = { agentId, subagentType: 'orchestra:writer', text: 'Done.', provider: { plugin: 'orchestra@inline', tier: 'user' } } as const
  const run = {
    ...{ signal: new AbortController().signal, budget: { remainingMs: 40_000 }, know: () => undefined },
    goOn: ({ text }: AgentReportInput) => Promise.resolve({ text, review: 'off' as const }),
  }
  return { ...engine, end: async (status: AgentReportInput['status'] = 'failed') => (await answerReport($, { ...e, status }, run)).text ?? '' }
}

test("an agent's end names the session's end where it has moved by a quarter, and what the week does not hold", async () => {
  // S3 and S4 are built meanwhile, 100 minutes each and twice that.
  for (const [said, wanted] of [[undefined, true], [220, false], [180, false], [150, true]] as const) {
    const one = shop({ ...(said === undefined ? {} : { said }) })
    const text = await one.end()
    const before = said === undefined ? '' : 'Later than I said (around 14:30), since the plan has grown: '
    expect([said, text.includes(`${opening}${before}This will probably be done today around 15:30`)]).toEqual([said, wanted])
    expect([said, text.includes(opening)]).toEqual([said, wanted])
    // Whose use a share of the week is stands with it wherever one is named.
    for (const words of ['% of your week', 'The share of the week is measured on the whole account']) expect([said, words, text.includes(words)]).toEqual([said, words, wanted])
    expect([said, one.state.get('saidEnd')]).toMatchObject([said, { end: at(wanted ? 210 : said) }])
    // The count is noted either way, and the end only where it is told.
    expect([said, logged(one).filter((kind) => kind === 'counted').length]).toEqual([said, 2])
    expect([said, logged(one).includes('toldEnd')]).toEqual([said, wanted])
  }
  // That the work does not fit is told though the end stands where it stood.
  const full = await shop({ said: 200, percent: 60 }).end()
  expect(full).toContain(`${opening}This will probably not fit into your week: 60 % is used`)
  expect(full).toContain(estimateTexts.askFirst)
})

test('the last end says that nobody is planned any more, and one that leaves agents out names them', async () => {
  // S2 is at work for longer than its job takes, or for 60 more of its 100 minutes, and nobody has read yet.
  const reader = { items: ['S2'], way: 'normal' } as const
  expect(await shop({ ...reader }).end()).toContain('the week used up. Not counted yet: 1 agent that checks the proofs, so it can take longer. The share of the week is measured')
  expect(await shop({ ...reader, late: 130 }).end()).not.toContain(opening)
  // A time that was told and holds no more is taken back once.
  const gone = shop({ ...reader, late: 130, said: 300 })
  expect(await gone.end()).toContain(`${opening}The time I said (around 17:00) no longer holds: 1 agent that checks the proofs still has to finish, and nobody has measured how long that takes. So I cannot give a new one yet. That alone holds nothing up."`)
  expect(gone.state.get('saidEnd')).toMatchObject({ isLeast: true })
  expect(await shop({ items: ['S2'], late: 130 }).end()).toContain('any moment now')
  const last = { items: ['S2'], late: null, said: 300 }
  // Behind one that failed the repair is what is left.
  for (const status of ['completed', 'failed'] as const) expect(await shop(last).end(status)).toContain(`${opening}${estimateTexts.nothingLeft}`)
})

test('an end says nothing of it while the stop stands, and goes on where the records cannot be read', async () => {
  // Nobody is to come here, so the stop holds nothing back that would leave the end untold.
  expect(await shop({ isStopped: true }).end()).not.toContain(opening)
  const one = shop({ log: '{\n' })
  const text = await one.end()
  expect([text.includes(opening), text.includes('S1-BUILD')]).toEqual([false, true])
  expect(faultsIn(one)).toEqual([])
})
