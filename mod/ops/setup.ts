// The set-up: which questions its dialogs ask, and what is said after them.
//
// The call that gives out the questions makes the person's file, since in a terminal a dialog closed with Escape ends the turn
// and no later call would. By that file the next start knows that the questions were seen. For the same reason the answers of a
// first dialog are saved before the second is given out.
import type { EngineInterface } from 'claude-code'
import { publishTool } from '../core/names.ts'
import type { Answer } from '../core/types.ts'
import { readTier } from '../io/plan-tier.ts'
import { findFolder } from '../io/scope.ts'
import { changeSettings, readGiven, readSettings } from '../io/settings.ts'
import type { Week } from '../io/usage.ts'
import { setUpTexts as texts, type PersonSetting } from '../text/setup.ts'

/** How many questions the ask tool takes in one dialog. */
const inOneDialog = 4

/** In the order of their questions: first how the work goes, then the rest. */
const asked: readonly PersonSetting[] = [
  'usageStopPercent',
  'continueAfterReset',
  'thoroughness',
  'agentModel',
  'faultReports',
  'publishPages',
]
/** What a person who came with a work cannot judge yet. */
const notInStart: readonly PersonSetting[] = ['continueAfterReset', 'agentModel']

/** What `begin` says first where the person was never asked how orchestra is to work: to ask them now, and how. Else `null`. */
export async function offerSetUp($: EngineInterface): Promise<string | null> {
  return (await isInStart($)) ? texts.due : null
}

/** Whether somebody typed a start who has not seen the questions yet, and can answer them. */
async function isInStart($: EngineInterface): Promise<boolean> {
  const { value: said } = await $.state.get({ plugin: 'orchestra', key: 'saidBefore' })
  const { value: isScripted = false } = await $.state.get({ plugin: 'orchestra', key: 'isScripted' })
  return said !== undefined && !isScripted && !(await readGiven($, 'person', await findFolder($))).isThere
}

/** The first dialog of the set-up. In a start it holds every question that is asked there. */
export async function giveQuestions($: EngineInterface, week: Week): Promise<Answer> {
  if (week.kind === 'notReadYet') return { isDone: true, text: texts.onceMore }
  const inStart = await isInStart($)
  const names = (await findApplying($, week)).filter((name) => !inStart || !notInStart.includes(name))
  await changeSettings($, 'person', await findFolder($), {})
  // The account may be another by now than when its plan was asked for.
  await readTier($, true)
  const rest = names.slice(inOneDialog)
  await $.state.set({ plugin: 'orchestra', key: 'setUpRest' }, rest)
  const said = [
    ...(await putDialog($, names.slice(0, inOneDialog), week, inStart ? texts.opening : '')),
    ...(rest.length > 0 ? [texts.isFirst] : []),
    texts.ifClosed,
    ...(await sayWhatHolds($, week)),
  ]
  return { isDone: true, text: said.join('\n') }
}

/** Behind the answers of a dialog, which stand in the person's file by now: the questions it had no room for, or what holds. */
export async function goOnWithSetUp($: EngineInterface, week: Week): Promise<readonly string[]> {
  const { value: kept = [] } = await $.state.get({ plugin: 'orchestra', key: 'setUpRest' })
  await $.state.set({ plugin: 'orchestra', key: 'setUpRest' }, [])
  const rest = asked.filter((name) => kept.includes(name))
  const dialog =
    rest.length === 0 ? [] : [texts.isSecond, ...(await putDialog($, rest, week, texts.lastOnes(rest.length))), texts.ifClosed]
  return [...dialog, ...(await sayWhatHolds($, week))]
}

/**
 * What has Claude put these questions into one dialog and hand the answers back. The `opening` stands in the first question
 * itself, since what is written before a dialog may not reach the person.
 */
async function putDialog(
  $: EngineInterface,
  names: readonly PersonSetting[],
  week: Week,
  opening: string,
): Promise<readonly string[]> {
  // The question on the stop, which alone names the share, is asked only where the week was read.
  const used = week.kind === 'read' ? week.percent : 0
  // What was said for one work alone is no setting.
  const { values } = await readSettings($, await findFolder($), null)
  const questions = names.map((name) => ({ name, ...texts.questions[name](values[name], used) }))
  const forTool = questions.map(({ header, question, options }, index) => ({
    header,
    question: index === 0 ? `${opening}${question}` : question,
    multiSelect: false,
    options: options.map(({ label, description }) => ({ label, description })),
  }))
  const lines = questions.map(({ header, name, options }) =>
    texts.values(
      header,
      name,
      options.map(({ value }) => value),
    ),
  )
  return [texts.put, JSON.stringify(forTool), texts.save, ...lines]
}

async function sayWhatHolds($: EngineInterface, week: Week): Promise<readonly string[]> {
  const { values } = await readSettings($, await findFolder($), null)
  const parts = (await findApplying($, week)).map((name) => texts.part(name, values[name]))
  const noLimit = week.kind === 'noWeeklyWindow' ? `${texts.noLimit} ` : ''
  return [texts.say, `${noLimit}${texts.holds(parts)}`]
}

/** The settings that say something for this account and in this conversation. */
async function findApplying($: EngineInterface, week: Week): Promise<readonly PersonSetting[]> {
  const hasPages = (await $.tool.list()).some(({ name }) => name === publishTool)
  const hasWeek = week.kind !== 'noWeeklyWindow'
  const without: readonly PersonSetting[] = [
    ...(hasWeek ? [] : (['usageStopPercent', 'continueAfterReset'] as const)),
    ...(hasPages ? [] : (['publishPages'] as const)),
  ]
  return asked.filter((name) => !without.includes(name))
}
