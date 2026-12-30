// The conversation that holds a work: as it comes back, as another one takes the work, and as it is compacted.
import type { SessionCompactInput, SessionLoadInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/work.ts'
import { takePrompt } from '../mod/events/prompt.ts'
import { beginTurn, keepWork, nameFiles, noteWorking, takeUp } from '../mod/events/session.ts'
import { wasClearedHere } from '../mod/io/store.ts'
import { sessionTexts, workTexts } from '../mod/text/work.ts'
import { checkRecord, data, inProject, lookRecord, makeCaller, me, pageThatWaits, shownIn } from './caller.ts'
import { now } from './engine.ts'

const taken: Partial<Work> = { conversations: [me, 'another'], title: 'the till' }

test('a conversation that comes back gets the tools where it still holds its work, and only there', async () => {
  const offered = async (work: Partial<Work>, kept: string | null) => {
    const { $, state } = makeCaller({ work })
    await takeUp($, kept)
    return state.get('offered') === true
  }
  expect(await offered({}, 'shop')).toBe(true)
  expect(await offered({}, null)).toBe(false)
  expect(await offered(taken, 'shop')).toBe(false)
  // They answer the closing message here, and what they then have pushed is looked through.
  expect(await offered({ endedAt: '2026-01-02T04:00:00.000Z' }, 'shop')).toBe(true)
})

test('a rewind behind `open` keeps the work, and a clear leaves it to be taken up again', async () => {
  const load = async (e: Pick<SessionLoadInput, 'id' | 'messages'>) => {
    const { $, state, writes } = kept()
    await keepWork($, e)
    return [state.get('heldWork'), writes]
  }
  const messages = [{ role: 'user', text: 'Build it.', toolUses: [] }] as const
  expect(await load({ id: me, messages } as unknown as SessionLoadInput)).toEqual(['shop', ['shop']])
  expect(wasClearedHere('shop')).toBe(false)
  expect(await load({ messages: [] })).toEqual(['shop', []])
  expect(wasClearedHere('shop')).toBe(true)
})

/** The engine with a work, which notes each value that is written into the transcript. */
function kept() {
  const engine = makeCaller({ work: {} })
  const writes: unknown[] = []
  const set: typeof engine.$.state.set = (ref, value, options) => {
    if (options?.lasts === 'transcript') writes.push(value)
    return engine.$.state.set(ref, value)
  }
  return { ...engine, $: { ...engine.$, state: { ...engine.$.state, set } }, writes }
}

test('once another conversation has the work, this one says so a single time and stops its agents', async () => {
  // The agent `a4` went out from the conversation that this one is a branch of.
  const checks = [checkRecord(), checkRecord({ agentId: 'a3' }), checkRecord({ agentId: 'a4', startedIn: 'another' })]
  const { $, agents, logged, appended } = makeCaller({ work: { ...taken, checks } })
  agents.push(
    { id: 'a1', type: 'orchestra:check', status: 'running' },
    { id: 'a2', type: 'Explore', status: 'running' },
    { id: 'a3', type: 'orchestra:check', status: 'idle' },
    { id: 'a4', type: 'orchestra:check', status: 'running' },
  )
  await beginTurn($)
  await beginTurn($)
  const said = sessionTexts.wentOn('shop', 'the till', 1)
  expect(shownIn({ logged })).toEqual([said])
  expect(appended).toEqual([{ text: sessionTexts.wentOnForModel(said) }])
  expect(agents.map(({ status }) => status)).toEqual(['killed', 'running', 'idle', 'running'])
})

test('a work whose folder went to another one is told so once, and what they wrote meanwhile waits for the next `open`', async () => {
  const { $, logged, state } = makeCaller({ work: { gaveWayTo: 'till' } })
  const typed = { text: 'Yes, blue.', wait: false, origin: { kind: 'composer' } } as const
  await takePrompt($, typed)
  await takePrompt($, typed)
  expect(shownIn({ logged })).toEqual([sessionTexts.gaveWay('shop', 'till', 0)])
  expect(state.get('saidBefore')).toMatchObject([{ words: 'Yes, blue.' }, { words: 'Yes, blue.' }])
})

test('a turn of the conversation that holds the work says nothing, and writes down which looks are answered', async () => {
  const { $, agents, logged, appended, record } = makeCaller({
    work: { checks: [checkRecord({ looks: [lookRecord({ answeredAt: null })] })] },
    files: { [`${data}/works/shop/reports/a1.1.md`]: 'All is well.\n\nNot opened: none\n' },
  })
  agents.push({ id: 'a1', type: 'orchestra:check', status: 'completed' })
  await beginTurn($)
  expect([logged, appended, record().checks[0]?.looks[0]?.answeredAt]).toEqual([[], [], new Date(now).toISOString()])
})

test('the time of the last call is written at most once a minute, and by nobody but the holder', async () => {
  const minute = (count: number): string => new Date(now - count * 60_000).toISOString()
  for (const [work, isWritten] of [
    [{ workedAt: minute(1) }, true],
    [{ workedAt: minute(0.9) }, false],
    [{ workedAt: minute(9), ...taken }, false],
  ] as const) {
    const { $, record, steps } = makeCaller({ work })
    await noteWorking($)
    expect([record().workedAt === minute(0), steps.length > 0]).toEqual([isWritten, isWritten])
  }
})

test('with the time of the last call the branch is kept on which the work is built', async () => {
  const { $, made, record } = inProject(makeCaller({ now: now + 60_000, work: { stoodOn: 'main' } }))
  made.run('/shop', ['switch', '-c', 'feature/till'])
  await noteWorking($)
  expect(record().branch).toBe('feature/till')
})

test('behind a compaction Claude is told where the words of the work stand, and which page waits for the person', async () => {
  const compact = async (e: Partial<SessionCompactInput>, work: Partial<Work> = {}, files = {}, ended: readonly string[] = []) => {
    const { $, appended, agents } = makeCaller({ work, files })
    agents.push(...ended.map((id) => ({ id, type: 'orchestra:check', status: 'completed' as const })))
    await nameFiles($, { trigger: 'auto', messages: [], ...e })
    return appended.map(({ text }) => text)
  }
  const said = sessionTexts.compacted('shop', '/plugin/skills/start/SKILL.md', `${data}/works/shop/answers.jsonl`)
  expect(await compact({})).toEqual([said])
  expect(await compact({ trigger: 'manual' })).toEqual([said])
  const page = { title: 'The shop', count: 1, at: 'https://claude.ai/artifact/k3f2' }
  expect(await compact({}, {}, pageThatWaits)).toEqual([`${said}\n${workTexts.pageWaits(page)}`])
  // What an agent found is not lost with the words of the conversation, and no agent that never answered is named.
  const checks = [checkRecord({ looks: [lookRecord()] }), checkRecord({ agentId: 'a2', looks: [lookRecord({ answeredAt: null })] })]
  const reports = [`${data}/works/shop/reports/a1.1.md`]
  expect(await compact({}, { checks })).toEqual([`${said}\n${workTexts.wasChecked(reports)}`])
  expect(await compact({}, { checks: [checkRecord({ errand: 'made', looks: [lookRecord()] })] })).toEqual([`${said}\n${workTexts.wasFound(reports)}`])
  expect(await compact({}, { checks, kind: 'question' })).toEqual([`${said}\n${workTexts.wasReviewed(reports)}`])
  // One that answered within the turn that is compacted is named too.
  expect(await compact({}, { checks }, {}, ['a2'])).toEqual([`${said}\n${workTexts.wasChecked([...reports, `${data}/works/shop/reports/a2.1.md`])}`])
  // Behind a wish on the way the points may still wait, and once later commits were checked or built on they do not.
  const before = { wishAt: new Date(now + 60_000).toISOString(), checks: [checkRecord({ looks: [lookRecord({ commit: 'c1' })] })] }
  expect(await compact({}, { ...before, from: 'c1' })).toEqual([`${said}\n${workTexts.wasChecked(reports)}`])
  expect(await compact({}, { ...before, from: 'c2' })).toEqual([said])
  // One that is only prepared, or an agent's own, changes nothing here.
  expect(await compact({ trigger: 'precompute' })).toEqual([])
  expect(await compact({ agentId: 'a1' })).toEqual([])
  expect(await compact({}, taken)).toEqual([])
})
