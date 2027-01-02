// What `/orchestra:status` says of a folder, in the order the person reads it.
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/work.ts'
import { readOpenQuestions, wordWaiting } from '../mod/io/away.ts'
import { status } from '../mod/ops/status.ts'
import { awayTexts } from '../mod/text/away.ts'
import { statusTexts } from '../mod/text/status.ts'
import { checkRecord, data, lookRecord, me, pageThatWaits, withWorks, workRecord } from './caller.ts'

const at = '2026-01-02T04:00:00.000Z'

function folder(works: readonly Partial<Work>[], files?: Readonly<Record<string, string>>) {
  const engine = withWorks(works, files)
  const say = async (): Promise<readonly string[]> => (await status(engine.$)).text.split('\n')
  return { ...engine, say }
}

test('it says how the work stands, what the person has to do and what comes next, and changes no file', async () => {
  const { say, steps } = folder([{}])
  expect(await say()).toEqual([
    statusTexts.isOpen('shop'),
    statusTexts.nobodyYet,
    '',
    statusTexts.needs,
    statusTexts.nothing,
    '',
    statusTexts.next,
    statusTexts.goesOn,
  ])
  expect(steps).toEqual([])
})

test('a stop stands among what the person has to do, and an agent at work among what comes next', async () => {
  const stopped = await folder([{ stoppedAt: at }]).say()
  expect([stopped.includes(`1. ${statusTexts.isStopped}`), stopped.at(-1)]).toEqual([true, statusTexts.onceDone])
  const looks = [lookRecord({ answeredAt: null, status: null })]
  const { agents, say } = folder([{ checks: [checkRecord({ looks })] }])
  agents.push({ id: 'a1', type: 'orchestra:check', status: 'running' })
  expect((await say()).at(-1)).toBe(statusTexts.checking(1, false))
  const both = folder([{ stoppedAt: at, checks: [checkRecord({ looks })] }])
  both.agents.push({ id: 'a1', type: 'orchestra:check', status: 'running' })
  expect((await both.say()).at(-1)).toBe(statusTexts.checking(1, true))
})

test('who checked the work is said with what changed since, and a check that found nobody as none', async () => {
  const { made, files, say } = folder([])
  const checked = (commit: string | null) =>
    workRecord({ checks: [checkRecord({ looks: [lookRecord({ askedAt: at, commit, answeredAt: at })] })] })
  const path = `${data}/works/shop/work.json`
  files.set(path, JSON.stringify(checked(made.commitOf('main'))))
  expect(await say()).toContain(statusTexts.checked(1, at, 0, 0))
  files.set('/shop/till.ts', 'one\n'.repeat(4))
  made.run('/shop', ['add', '-A'])
  made.run('/shop', ['commit', '-m', 'till'])
  expect(await say()).toContain(statusTexts.checked(1, at, 4, 1))
  files.set(path, JSON.stringify(checked('gone')))
  expect(await say()).toContain(statusTexts.checked(1, at, null, null))
  expect(await folder([{ level: 'unchecked' }]).say()).toContain(statusTexts.isUnchecked)
  expect((await folder([{ kind: 'question' }]).say())[1]).toBe('')
})

test('a work of another conversation is told with where it goes on, and where none is open the last one that ended', async () => {
  const theirs = await folder([{ conversations: [me, 'another'], title: 'the till' }]).say()
  expect(theirs.at(-1)).toBe(statusTexts.elsewhere('the till'))
  expect(await folder([]).say()).toEqual([statusTexts.noWork])
  const ended = { endedAt: at, nextStage: 'The letters.' }
  const lines = [statusTexts.ended('shop', at), statusTexts.nextStage('shop', 'The letters.')]
  expect(await folder([ended]).say()).toEqual(lines)
  expect(await folder([{}, { name: 'till', conversations: ['another'] }]).say()).toContain(statusTexts.others(['till']))
})

test('what is wrong with orchestra stands last: a damaged record, a setting that does not count and its faults', async () => {
  const fault = { at, conversation: me, work: null, report: { signature: 'f00d' } }
  const till = `${data}/works/till/work.json`
  const said = await folder([{}], {
    [till]: '{',
    [`${data}/my-settings.json`]: '{"thoroughness":"much"}',
    [`${data}/faults.jsonl`]: [fault, { ...fault, conversation: 'another' }].map((one) => `${JSON.stringify(one)}\n`).join(''),
  }).say()
  const wrong = said.slice(said.indexOf(statusTexts.wrong) + 1)
  expect(wrong.length).toBe(3)
  for (const part of [till, 'thoroughness', statusTexts.fault(1, at, 'f00d')]) {
    expect(wrong.some((line) => line.includes(part))).toBe(true)
  }
})

test('what waits is named one by one, and somebody who is away reads what `/orchestra:back` would say, also behind the end', async () => {
  const asked = { at, by: 'dialog', key: 'k', question: 'Which colour?', words: null }
  const answers = { [`${data}/works/shop/answers.jsonl`]: `${JSON.stringify(asked)}\n` }
  const said = await folder([{}], { ...answers, ...pageThatWaits }).say()
  expect(said).toContain(`1. ${statusTexts.page(1, 'https://claude.ai/artifact/k3f2')}`)
  expect(said).toContain(`2. ${statusTexts.question('Which colour?')}`)
  for (const change of [{ endedAt: null }, { endedAt: at }]) {
    const { $, state, say } = folder([{ ...change, awaySince: at }], answers)
    state.set('heldWork', 'shop')
    const [words = ''] = await wordWaiting($, { ...workRecord(change), awaySince: at }, await readOpenQuestions($, workRecord(change)))
    const said = await say()
    expect([words === '', said.join('\n').includes(`1. ${words}`), said[change.endedAt === null ? 2 : 1]]).toEqual([
      false,
      true,
      awayTexts.stillAway(at),
    ])
  }
})
