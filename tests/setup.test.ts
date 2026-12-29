// The questions of the set-up: which are asked, when, and what is kept where a dialog is closed.
import { expect, test } from 'claude-code/testing'
import { publishTool } from '../mod/core/names.ts'
import type { Week } from '../mod/io/usage.ts'
import { giveQuestions, goOnWithSetUp, offerSetUp } from '../mod/ops/setup.ts'
import { setUpTexts } from '../mod/text/setup.ts'
import { data, makeCaller } from './caller.ts'
import { standIn } from './engine.ts'

const mine = `${data}/my-settings.json`
const read: Week = { kind: 'read', percent: 12.5, resetsAt: null }

function person(isStart: boolean, files: Readonly<Record<string, string>> = {}, tools: readonly string[] = [publishTool]) {
  const engine = makeCaller({ files })
  if (isStart) engine.state.set('saidBefore', [])
  const list = () => Promise.resolve(tools.map((name) => ({ name })))
  return { ...engine, $: standIn(engine.$, { tool: { list } }) }
}

interface Question {
  readonly header: string
  readonly question: string
  readonly options: readonly { readonly label: string }[]
}
const questionsIn = (text: string): readonly Question[] =>
  JSON.parse(text.split('\n').find((line) => line.startsWith('[{')) ?? '[]') as readonly Question[]
const headersIn = (text: string): readonly string[] => questionsIn(text).map(({ header }) => header)

test('it is due at a typed start whose person never saw the questions, and not in a script or without a start', async () => {
  expect(await offerSetUp(person(true).$)).toBe(setUpTexts.due)
  expect(await offerSetUp(person(false).$)).toBe(null)
  expect(await offerSetUp(person(true, { [mine]: '{}' }).$)).toBe(null)
  const scripted = person(true)
  scripted.state.set('isScripted', true)
  expect(await offerSetUp(scripted.$)).toBe(null)
})

test('the first start asks all four questions in one dialog and is not due again, also where that is closed', async () => {
  const { $, files } = person(true)
  const { text } = await giveQuestions($, read)
  expect(headersIn(text)).toEqual(['Week', 'Checking', 'Reports', 'Pages'])
  expect(questionsIn(text)[0]?.question.startsWith(setUpTexts.opening)).toBe(true)
  expect([text.includes('12.5 %'), text.includes(setUpTexts.isFirst), text.includes(setUpTexts.ifClosed)]).toEqual([true, false, true])
  expect(files.get(mine)).toBe('{}\n')
  expect(await offerSetUp($)).toBe(null)
  expect(headersIn((await goOnWithSetUp($, read)).join('\n'))).toEqual([])
})

test('the typed set-up asks six in two dialogs, with the values in force marked and named at the end', async () => {
  const { $ } = person(true, { [mine]: '{"usageStopPercent":98,"publishPages":"ask"}' })
  const { text } = await giveQuestions($, read)
  expect(headersIn(text)).toEqual(['Week', 'Reset', 'Checking', 'Model'])
  expect(questionsIn(text)[0]?.options.at(-1)?.label).toBe('98 % (current setting)')
  expect([questionsIn(text)[0]?.question.startsWith('The weekly stop'), text.includes(setUpTexts.isFirst)]).toEqual([true, true])
  const second = (await goOnWithSetUp($, read)).join('\n')
  expect(headersIn(second)).toEqual(['Reports', 'Pages'])
  expect(questionsIn(second)[1]?.options.map(({ label }) => label)).toContain('Ask me each time (current setting)')
  expect(second).toContain('no new work begins once 98 % of your weekly limit is used')
  expect(headersIn((await goOnWithSetUp($, read)).join('\n'))).toEqual([])
})

test('what says nothing here is not asked: the week without a weekly limit, and pages without the tool for them', async () => {
  const { $ } = person(false, {}, [])
  const { text } = await giveQuestions($, { kind: 'noWeeklyWindow' })
  expect(headersIn(text)).toEqual(['Checking', 'Model', 'Reports'])
  expect([text.includes(setUpTexts.noLimit), text.includes('weekly limit is used')]).toEqual([true, false])
  const early = person(true)
  expect(await giveQuestions(early.$, { kind: 'notReadYet' })).toEqual({ isDone: true, text: setUpTexts.onceMore })
  expect(early.files.has(mine)).toBe(false)
})
