import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Away, Session } from '../mod/core/records.ts'
import { makeScope } from '../mod/events/session.ts'
import { readAway, tellWhileAway } from '../mod/io/away.ts'
import { data, makeCaller, me, recorded, run, worked } from './caller.ts'

const at = recorded.createdAt
const workPath = `${data}/shop/work.json`

const went = (): Promise<object> => Promise.resolve({ output: 'Sent.' })

/** The work `shop`, held by this conversation or another, with the person away or not. */
async function shopWith(away: Away | null, change: Partial<Session> = {}, holder = me, answer = went) {
  const { files = {} } = worked(holder, change)
  const record = { ...(JSON.parse(files[workPath] ?? '') as object), ...(away === null ? {} : { away }) }
  const engine = makeCaller({ files: { ...files, [workPath]: JSON.stringify(record) } })
  const sent: unknown[] = []
  const call = (given: unknown) => {
    sent.push(given)
    return answer()
  }
  const $ = { ...engine.$, tool: { ...engine.$.tool, call } } as unknown as EngineInterface
  return { ...engine, $, sent, scope: await makeScope($, run) }
}

const isAway: Away = { since: at }

test('being away is read from the record of the work this conversation holds', async () => {
  for (const [folder, away] of [
    [await shopWith(isAway), isAway],
    [await shopWith(null), null],
    [await shopWith(isAway, {}, 'other'), null],
  ] as const) {
    expect(await readAway(folder.$, folder.scope)).toEqual(away)
  }
})

test('each notification goes out once in an absence, and none to a person who is there or has stopped the work', async () => {
  const folder = await shopWith(isAway)
  const tell = async (what: 'waits' | 'week' | 'ended') => tellWhileAway(folder.$, folder.scope, what, `It ${what}.`)
  for (const what of ['waits', 'waits', 'week', 'waits'] as const) await tell(what)
  expect(folder.sent).toEqual([
    { tool: 'PushNotification', message: 'It waits.', status: 'proactive' },
    { tool: 'PushNotification', message: 'It week.', status: 'proactive' },
  ])
  expect(await readAway(folder.$, folder.scope)).toEqual({ ...isAway, told: ['waits', 'week'] })

  // One that did not go out is tried again.
  for (const answer of [
    () => Promise.reject(new Error('PushNotification failed')),
    () => Promise.resolve({ deny: 'Not now.' }),
    // As Claude Code answers without Remote Control, or where it takes the person to be at the keyboard.
    () => Promise.resolve({ result: { pushSent: false }, text: 'Not sent.' }),
  ]) {
    const refused = await shopWith(isAway, {}, me, answer)
    await tellWhileAway(refused.$, refused.scope, 'waits', 'All waits.')
    await tellWhileAway(refused.$, refused.scope, 'waits', 'All waits.')
    expect(refused.sent).toHaveLength(2)
    expect(await readAway(refused.$, refused.scope)).toEqual(isAway)
  }

  for (const silent of [
    await shopWith(null),
    await shopWith(isAway, { stoppedAt: at }),
    // The end leaves the stop in the session it stood in.
    await shopWith(isAway, { stoppedAt: at, end: at }),
  ]) {
    const before = silent.files.get(workPath)
    await tellWhileAway(silent.$, silent.scope, 'ended', 'The session has ended.')
    expect([silent.sent, silent.files.get(workPath)]).toEqual([[], before])
  }
})
