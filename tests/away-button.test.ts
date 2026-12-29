// The button above the message box, by which a person leaves and comes back.
import type { AgentInfo, On, PromptSubmitInput, RenderSurface } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'
import type { Away, Session, Work } from '../mod/core/records.ts'
import { awayTexts } from '../mod/text/away.ts'
import { dueTexts, opening } from '../mod/text/due.ts'
import { answerFrom, at, data, faultsIn, logged, makeCaller, me, sessionRecord, shownIn, started, worked, workRecord } from './caller.ts'
import { loadLimit, standIn } from './engine.ts'

const path = `${data}/shop/work.json`
const ended: Partial<Work> = { end: { at, how: 'done' }, sessions: [sessionRecord({ end: at })] }

interface Setting {
  readonly away?: Away
  readonly session?: Partial<Session>
  readonly work?: Partial<Work>
  readonly holder?: string
  readonly files?: Readonly<Record<string, string>>
  readonly agents?: readonly Partial<AgentInfo>[]
}

/** The mod in a conversation that has begun beside the work `shop`, which it holds unless the case says otherwise. */
async function open($: Engine, on: On, { away, session, work = {}, holder = me, files = {}, agents = [] }: Setting = {}) {
  const record = workRecord({ sessions: [sessionRecord(session)], ...work, ...(away === undefined ? {} : { away }) })
  const engine = makeCaller({ files: { ...worked(holder).files, [path]: JSON.stringify(record), ...files } })
  answerFrom({ $: standIn(engine.$, { agent: { list: () => Promise.resolve(agents) } }) }, on, ['prompt.submit'])
  const { appended } = mock.session(on)
  const submitted: PromptSubmitInput[] = []
  on('prompt.submit', (_$, e) => (submitted.push(e), { text: e.text }))
  on('session.surfaces', () => ({ value: [] }))
  await $.session.start(started)
  const band = (surface: RenderSurface = 'desktop', change: { readonly isWorking?: boolean; readonly hasSurvey?: boolean } = {}) => {
    const props = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 10 }, view: {}, ...change }
    return $.ui.mount({ plugin: 'orchestra', surface, component: 'AbovePrompt', props })
  }
  return {
    ...engine,
    submitted,
    band,
    /** What stands on the buttons. */
    labels: async (...given: Parameters<typeof band>) => (await (await band(...given)).findAll({ type: 'Button' })).map(({ text }) => text),
    record: () => JSON.parse(engine.files.get(path) ?? '{}') as Work,
    toModel: () => appended().map(({ message }) => JSON.stringify(message.content)),
  }
}

for (const [what, setting, label] of [
  ['an open work', {}, awayTexts.button.away],
  ['an open work whose session has ended', { session: { end: at } }, awayTexts.button.away],
  ['a person who is away', { away: { since: at } }, awayTexts.button.back],
  ['a person who is away behind the end of the work', { away: { since: at }, work: ended }, awayTexts.button.back],
  ['a work that has ended', { work: ended }, null],
  ['the work of another conversation', { holder: 'other' }, null],
] as const satisfies readonly (readonly [string, Setting, string | null])[]) {
  test(`with ${what} the button reads ${String(label)}`, { timeoutMs: loadLimit }, async ($, on) => {
    const folder = await open($, on, setting)
    for (const surface of ['terminal', 'desktop', 'vscode'] as const) {
      expect([surface, await folder.labels(surface)]).toEqual([surface, label === null ? [] : [label]])
    }
    expect(await folder.labels('desktop', { hasSurvey: true })).toEqual([])
    expect(faultsIn(folder)).toEqual([])
  })
}

test('a press acts while a turn runs, leaves what the commands leave, and shows the same answer', { timeoutMs: loadLimit }, async ($, on) => {
  const folder = await open($, on)
  const type = async (command: string) => {
    const presentation = { isFullscreen: false, columns: 80 }
    const { text = '' } = await $.command.run({ command: `orchestra:${command}`, args: '', origin: { kind: 'composer' }, presentation })
    return { text, away: folder.record().away }
  }
  // Each absence but the first is answered without the word on the phone.
  await type('away')
  await type('back')
  const byCommand = [await type('away'), await type('back')]
  const lines = logged(folder).length
  const sent = folder.submitted.length

  const press = async (key: 'away' | 'back') => {
    const before = shownIn(folder).length
    await (await folder.band('desktop', { isWorking: true })).press({ key })
    return { text: shownIn(folder).slice(before).join('\n\n'), away: folder.record().away }
  }
  expect([await press('away'), await press('back')]).toEqual(byCommand)
  expect(logged(folder).slice(lines)).toEqual(['away', 'away'])
  // Claude reads of it in the turn that runs, whose end names what is due.
  expect(folder.toModel().slice(-2)).toEqual([expect.stringContaining(awayTexts.hasLeft), expect.stringContaining(awayTexts.isBack)])
  expect([folder.submitted.length, faultsIn(folder)]).toEqual([sent, []])
})

test('where no turn runs a press lets the work go on, and as they are back what waited is asked', { timeoutMs: loadLimit }, async ($, on) => {
  const waiting = { id: 'L-1', at, event: 'open', kind: 'question', text: 'Which day?', holder: 'person' }
  const folder = await open($, on, { files: { [`${data}/shop/ledger/0001.jsonl`]: `${JSON.stringify(waiting)}\n` } })
  const press = async (key: 'away' | 'back') => {
    await (await folder.band()).press({ key })
    return folder.submitted.splice(0).map(({ text }) => text)
  }
  expect(await press('away')).toEqual([`${opening} ${dueTexts.opening} ${dueTexts.alone}`])
  expect(await press('back')).toEqual([`${opening} ${dueTexts.opening} ${dueTexts.unasked(1)}`])
  // Left once more, the work goes on once more.
  expect(await press('away')).toEqual([`${opening} ${dueTexts.opening} ${dueTexts.alone}`])
  expect(faultsIn(folder)).toEqual([])
})

test('a press behind the stop of the person starts nothing', { timeoutMs: loadLimit }, async ($, on) => {
  const folder = await open($, on, { session: { stoppedAt: at } })
  await (await folder.band()).press({ key: 'away' })
  expect([folder.record().away?.since === undefined, folder.submitted, shownIn(folder)[0]]).toEqual([false, [], awayTexts.goesOnStopped])
})
