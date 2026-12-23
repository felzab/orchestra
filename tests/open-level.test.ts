import { expect, test } from 'claude-code/testing'
import type { Plan, Work } from '../mod/core/records.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { callOf, data, held, inProject, logged, makeCaller, me, recorded, run } from './caller.ts'

const shop = `${data}/shop`
const fresh = { work: 'shop', kind: 'research', request: ['Which till fits us?'] }

/** A session of the work ended, and the next one planned, with what the person said on the level for this work. */
function planned(thoroughness: string): Readonly<Record<string, string>> {
  const sessions = recorded.sessions.map((session) => ({ ...session, end: recorded.createdAt }))
  const next = { number: 2, name: 'shop-2', state: 'planned', specification: null, preconditions: [] } as const
  const plan: Plan = { format: 1, sessions: [next] }
  const ruling = {
    number: 1,
    at: recorded.createdAt,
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
    [`${shop}/work.json`]: JSON.stringify({ ...recorded, sessions }),
    [`${shop}/plan.json`]: JSON.stringify(plan),
    [`${shop}/rulings.jsonl`]: `${JSON.stringify(ruling)}\n`,
  }
}

test('a session opened without a level gets the one the person set, a word for this work first, and else thorough', async () => {
  const cases: readonly (readonly [string | null, JsonObject, Readonly<Record<string, string>>, string])[] = [
    [null, fresh, {}, 'thorough'],
    ['auto', fresh, {}, 'thorough'],
    ['quick', fresh, {}, 'quick'],
    ['normal', fresh, {}, 'normal'],
    ['thorough', fresh, {}, 'thorough'],
    ['quick', { ...fresh, way: 'normal' }, {}, 'normal'],
    ['normal', { work: 'shop', session: 'shop-2' }, planned('quick'), 'quick'],
  ]
  for (const [stored, input, files, way] of cases) {
    const settings: Readonly<Record<string, string>> =
      stored === null ? {} : { [`${data}/my-settings.json`]: JSON.stringify({ thoroughness: stored }) }
    const plugin = { '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}' }
    const engine = inProject(makeCaller({ files: { ...plugin, ...settings, ...files } }))
    const $ = Object.assign(engine.$, { plugin: { name: 'orchestra', root: '/plugin' } })
    const { exitCode } = await answerCall($, makeRegistry($), callOf('open', 'person', input), run)
    expect([stored, input, exitCode]).toEqual([stored, input, 0])
    const { sessions } = JSON.parse(engine.files.get(`${shop}/work.json`) ?? 'null') as Work
    expect([stored, input, sessions.at(-1)?.way]).toEqual([stored, input, way])
    const line = [...engine.files].find(([path]) => path.startsWith(`${shop}/log/`))?.[1] ?? ''
    expect([logged(engine), line.includes(`"way":"${way}"`)]).toEqual([['opened'], true])
    expect(engine.files.get(held)).toContain(me)
  }
})
