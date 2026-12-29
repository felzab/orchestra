// The button above the message box, as Claude Code draws it on each surface.
import type { On, RenderSurface } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'
import type { Work } from '../mod/core/work.ts'
import { awayTexts } from '../mod/text/away.ts'
import { answerFrom, faultsIn, makeCaller, shownIn, started, workRecord } from './caller.ts'
import { loadLimit } from './engine.ts'

const at = workRecord().beganAt
const { button } = awayTexts

async function sit($: Engine, on: On, work?: Partial<Work>) {
  const engine = makeCaller(work === undefined ? {} : { work })
  answerFrom(engine, on)
  const { appended: rows } = mock.session(on)
  on('session.surfaces', () => ({ value: [] }))
  await $.session.start(started)
  const mount = (surface: RenderSurface = 'desktop', change: { readonly isWorking?: boolean; readonly hasSurvey?: boolean } = {}) => {
    const scroll = { offset: 0, bodyRows: 10 }
    const props = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll, view: {}, ...change }
    return $.ui.mount({ plugin: 'orchestra', surface, component: 'AbovePrompt', props })
  }
  const labels = async (...given: Parameters<typeof mount>) => (await (await mount(...given)).findAll({ type: 'Button' })).map(({ text }) => text)
  return { ...engine, mount, labels, rows }
}

for (const [what, work, label] of [
  ['an open work', {}, button.leave],
  ['a person who is away', { awaySince: at }, button.back],
  ['a person who is away behind the end of the work', { awaySince: at, endedAt: at }, button.back],
  ['a work that has ended', { endedAt: at }, null],
  ['the work of another conversation', { conversations: ['another'] }, null],
  ['a plain chat', undefined, null],
] as const satisfies readonly (readonly [string, Partial<Work> | undefined, string | null])[]) {
  test(`with ${what} the button reads ${String(label)}`, { timeoutMs: loadLimit }, async ($, on) => {
    const folder = await sit($, on, work)
    for (const surface of ['terminal', 'desktop', 'vscode'] as const) {
      expect([surface, await folder.labels(surface)]).toEqual([surface, label === null ? [] : [label]])
    }
    expect(await folder.labels('desktop', { hasSurvey: true })).toEqual([])
    expect(faultsIn(folder)).toEqual([])
  })
}

test('a press while a turn runs leaves and comes back, and shows each paragraph of the answer as a line', { timeoutMs: loadLimit }, async ($, on) => {
  const folder = await sit($, on, {})
  await (await folder.mount('desktop', { isWorking: true })).press({ key: 'leave' })
  expect([folder.record().awaySince !== null, shownIn(folder).slice(0, 3)]).toEqual([true, [awayTexts.goesOn, awayTexts.held, awayTexts.endsBy]])
  await (await folder.mount('desktop', { isWorking: true })).press({ key: 'back' })
  expect([folder.record().awaySince, shownIn(folder).at(-1)]).toEqual([null, awayTexts.back])
  // Claude reads of each within the turn that runs. Where none runs a prompt would begin one.
  expect(folder.rows().length).toBe(2)
  expect(faultsIn(folder)).toEqual([])
})
