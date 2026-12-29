import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/records.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { startViewTexts } from '../mod/text/start-view.ts'
import { workTexts } from '../mod/text/work.ts'
import { at, callOf, data, held, inProject, logged, makeCaller, me, run, sessionRecord, shownIn, worked, workRecord } from './caller.ts'

const shop = `${data}/shop`
const fresh = { work: 'shop', kind: 'research', request: ['Which till fits us?'] }

/** The work has ended in this conversation, with what the person said on the level for it. */
function ended(thoroughness: string): Readonly<Record<string, string>> {
  const work = workRecord({ sessions: [sessionRecord({ end: at })], end: { at, how: 'done' } })
  const ruling = {
    number: 1,
    at,
    session: 'shop-1',
    question: null,
    options: [],
    recommended: null,
    answer: 'Keep it quick.',
    reach: 'work',
    source: 'chat',
    withdraws: null,
    sets: { thoroughness },
  }
  return {
    [`${shop}/work.json`]: JSON.stringify(work),
    [`${shop}/rulings.jsonl`]: `${JSON.stringify(ruling)}\n`,
  }
}

test('a new level for the open session is written with its reason and said, and the same one is not', async () => {
  for (const [way, isNew] of [['thorough', true], ['simple', false]] as const) {
    const plugin = { '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}' }
    const engine = inProject(makeCaller({ files: { ...plugin, ...worked(me, { way: 'simple' }).files } }))
    const { $ } = engine
    const input = { work: 'shop', request: ['Check it well.'], way, wayReason: 'You asked for it.' }
    const { exitCode, text } = await answerCall($, makeRegistry($), callOf('open', 'coordinator', input), run)
    const session = (JSON.parse(engine.files.get(`${shop}/work.json`) ?? 'null') as Work).sessions.at(-1)
    expect([way, exitCode, session?.way, session?.wayReason]).toEqual([way, 0, way, isNew ? 'You asked for it.' : null])
    expect([way, text.includes(workTexts.levelNow(way))]).toEqual([way, isNew])
  }
})

test('as a new work begins the person is shown how they leave, and how they are asked less only where the mode asks', async () => {
  const shows = async (input: JsonObject, files: Readonly<Record<string, string>>, mode = 'auto') => {
    const engine = inProject(makeCaller({ files: { '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}', ...files } }))
    engine.state.set('mode', mode)
    expect((await answerCall(engine.$, makeRegistry(engine.$), callOf('open', 'coordinator', input), run)).exitCode).toBe(0)
    return shownIn(engine)
  }
  const leaving = 'Before you leave, press "I\'m leaving" above the message box or type /orchestra:away.'
  for (const [mode, isAsked] of [['default', true], ['acceptEdits', true], ['auto', false], ['bypassPermissions', false]] as const) {
    const shown = await shows(fresh, {}, mode)
    expect([mode, shown.length, shown[0]?.startsWith(leaving), shown[0]?.includes('"Auto"')]).toEqual([mode, 1, true, isAsked])
  }

  const wish = { work: 'shop', request: ['And the tills of tomorrow?'] }
  const over = (change: object, session: object = {}) => ({
    [held]: JSON.stringify({ conversation: me, title: null, work: 'shop' }),
    [`${shop}/work.json`]: JSON.stringify(workRecord({ sessions: [sessionRecord({ end: at, ...session })], end: { at, how: 'done' }, ...change })),
  })
  for (const [name, input, files] of [
    ['a wish in the open session', wish, worked(me).files ?? {}],
    ['a wish behind the end', wish, over({})],
    ['the next stage', wish, over({}, { nextStage: 'The tills of tomorrow.' })],
    ['a new work while they are away', { ...fresh, work: 'till' }, over({ away: { since: at } })],
  ] as const) {
    expect([name, await shows(input, files, 'default')]).toEqual([name, []])
  }
})

test('a start names the level the person set, and nothing where the choice is left to Claude', async () => {
  for (const [stored, isNamed] of [['simple', true], ['thorough', true], ['auto', false]] as const) {
    const settings = { [`${data}/my-settings.json`]: JSON.stringify({ thoroughness: stored }) }
    for (const [files, input] of [[{}, { new: true }], [{}, {}], [worked(me, { way: 'simple' }).files, {}]] as const) {
      const engine = inProject(makeCaller({ files: { ...settings, ...files } }))
      const { text } = await answerCall(engine.$, makeRegistry(engine.$), callOf('begin', 'coordinator', input), run)
      expect([stored, input, text.includes(startViewTexts.levelSet(stored))]).toEqual([stored, input, isNamed])
    }
  }
})

test('a session opened without a level gets the one the person set, for this work before all of theirs', async () => {
  const cases: readonly (readonly [string, JsonObject, Readonly<Record<string, string>>, string])[] = [
    ['auto', fresh, {}, 'simple'],
    ['thorough', fresh, {}, 'thorough'],
    ['simple', fresh, {}, 'simple'],
    ['simple', { ...fresh, way: 'thorough' }, {}, 'thorough'],
    // What the record holds of a work that nobody checks, since only words or a look change.
    ['auto', { ...fresh, way: 'simple', unchecked: true }, {}, 'quick'],
    ['simple', { ...fresh, unchecked: true }, {}, 'quick'],
    // Whoever set the level has a small change checked at it too.
    ['thorough', { ...fresh, way: 'simple', unchecked: true }, {}, 'thorough'],
    ['auto', { ...fresh, way: 'thorough', unchecked: true }, {}, 'thorough'],
    ['thorough', { work: 'shop', request: ['And the tills of tomorrow?'] }, ended('simple'), 'simple'],
  ]
  for (const [stored, input, files, way] of cases) {
    const settings = { [`${data}/my-settings.json`]: JSON.stringify({ thoroughness: stored }) }
    const plugin = { '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}' }
    const engine = inProject(makeCaller({ files: { ...plugin, ...settings, ...files } }))
    const { $ } = engine
    const { exitCode } = await answerCall($, makeRegistry($), callOf('open', 'person', input), run)
    expect([stored, input, exitCode]).toEqual([stored, input, 0])
    const { sessions } = JSON.parse(engine.files.get(`${shop}/work.json`) ?? 'null') as Work
    expect([stored, input, sessions.at(-1)?.way]).toEqual([stored, input, way])
    const line = [...engine.files].find(([path]) => path.startsWith(`${shop}/log/`))?.[1] ?? ''
    expect([logged(engine), line.includes(`"way":"${way}"`)]).toEqual([['opened'], true])
    expect(engine.files.get(held)).toContain(me)
  }
})
