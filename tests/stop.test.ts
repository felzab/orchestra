// The person's stop: whom it stops, what starts while it stands, and how it ends.
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/work.ts'
import { beginTurn } from '../mod/events/session.ts'
import { noteCleared } from '../mod/io/store.ts'
import { open } from '../mod/ops/open.ts'
import { refusalWhileStopped, stop } from '../mod/ops/stop.ts'
import { stopTexts } from '../mod/text/stop.ts'
import { workTexts } from '../mod/text/work.ts'
import { inProject, makeCaller, me, recordPath, shownIn } from './caller.ts'
import { standIn } from './engine.ts'

/** A work with a check that runs, one that has answered, and an agent that is none of orchestra's. */
function atWork(work: Partial<Work> = {}) {
  const engine = makeCaller({ work })
  engine.agents.push(
    { id: 'a1', type: 'orchestra:check', status: 'waiting' },
    { id: 'a2', type: 'orchestra:check', status: 'idle' },
    { id: 'a3', type: 'Explore', status: 'running' },
  )
  const statuses = () => engine.agents.map(({ status }) => status)
  return { ...engine, statuses }
}

test('a stop stops the checks that run and no other agent, and nothing new starts until the work goes on', async () => {
  const { $, statuses, record, logged } = inProject(atWork())
  expect(await refusalWhileStopped($)).toBe(null)
  expect(await stop($, false)).toEqual({ isDone: true, text: stopTexts.stopped(1, []) })
  expect([statuses(), record().stoppedAt === null]).toEqual([['killed', 'idle', 'running'], false])
  expect(await refusalWhileStopped($)).toBe(stopTexts.refused('shop'))
  await open($, { work: 'shop' })
  expect([await refusalWhileStopped($), record().stoppedAt, shownIn({ logged })]).toEqual([null, null, [workTexts.goesOnShown]])
})

test('with `finish` the check ends by itself, and the person reads when the account can change', async () => {
  const { $, agents, statuses, record } = atWork()
  expect(await stop($, true)).toEqual({ isDone: true, text: stopTexts.finishing(1) })
  expect([statuses(), record().stoppedAt === null]).toEqual([['waiting', 'idle', 'running'], false])
  agents.splice(0, 1)
  expect(await stop($, true)).toEqual({ isDone: true, text: stopTexts.canChange })
})

test('after `finish` they hear once that the account can change, as a turn begins behind the end of the last agent', async () => {
  const told = async (isFinishing: boolean, change: Partial<Work> = {}) => {
    const { $, agents, appended, files, record } = atWork()
    const notices: string[] = []
    const turn = standIn($, { ui: { notify: (text: string) => Promise.resolve(notices.push(text)) } })
    await stop($, isFinishing)
    await beginTurn(turn)
    const before = notices.length
    files.set(recordPath, JSON.stringify({ ...record(), ...change }))
    agents.splice(0, 1)
    await beginTurn(turn)
    await beginTurn(turn)
    return [before, notices, appended.map(({ text }) => text)]
  }
  expect(await told(true)).toEqual([0, [stopTexts.canChangeNow], [stopTexts.canChangeForModel]])
  expect(await told(false)).toEqual([0, [], []])
  expect(await told(true, { stoppedAt: null })).toEqual([0, [], []])
})

test('an agent that Claude Code did not stop is named with its words, and keeps no other from being stopped', async () => {
  const { $, agents, statuses } = atWork()
  agents.push({ id: 'a4', type: 'orchestra:check', status: 'running' })
  const call = (e: Parameters<typeof $.tool.call>[0]) =>
    (e as unknown as { readonly task_id: string }).task_id === 'a1' ? Promise.reject(new Error('it is gone')) : $.tool.call(e)
  const answer = await stop(standIn($, { tool: { call } }), false)
  expect(answer).toEqual({ isDone: false, text: stopTexts.stopped(1, ['Error: it is gone']) })
  expect(statuses()).toEqual(['waiting', 'idle', 'running', 'killed'])
})

test('beside the conversation that holds the work a stop changes nothing and names it, and after a clear it acts', async () => {
  const theirs = atWork({ conversations: [me, 'another'], title: 'the till' })
  expect(await stop(theirs.$, false)).toEqual({ isDone: false, text: stopTexts.elsewhere('shop', 'the till') })
  expect([theirs.statuses()[0], theirs.record().stoppedAt]).toEqual(['waiting', null])
  // Nobody holds one that gave way, so it is stopped here.
  expect((await stop(atWork({ conversations: ['another'], gaveWayTo: 'till' }).$, false)).isDone).toBe(true)
  noteCleared('shop')
  expect(await stop(theirs.$, false)).toEqual({ isDone: true, text: stopTexts.stopped(1, []) })
  expect(theirs.record().conversations).toEqual(['another', me])
  expect(await stop(makeCaller().$, false)).toEqual({ isDone: false, text: stopTexts.noWork })
  const over = atWork({ conversations: ['another'], endedAt: '2026-01-02T04:00:00.000Z' })
  expect(await stop(over.$, false)).toEqual({ isDone: false, text: stopTexts.noWork })
})

test('where the record cannot be read, an agent starts as without orchestra', async () => {
  const { $ } = makeCaller({ work: { stoppedAt: '2026-01-02T04:00:00.000Z' } })
  const read = () => Promise.reject(new Error('EIO'))
  expect(await refusalWhileStopped(standIn($, { fs: { read } }))).toBe(null)
})
