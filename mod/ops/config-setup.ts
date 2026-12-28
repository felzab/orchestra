// The set-up: which questions its dialogs ask, and what is said after them.
//
// The call that gives out the questions makes the person's file, since in a terminal a dialog closed with Escape ends the
// turn and no later call would. By that file the next start knows that the questions were seen. For the same reason the
// answers of a first dialog are saved before the second is given out: closing that one loses none of them.
import type { EngineInterface } from 'claude-code'
import { configSchema } from '../core/config.ts'
import type { Call, JsonValue, Outcome } from '../core/types.ts'
import { changeSettings, entryNames, isSame, readSettings, type Settings } from '../io/config.ts'
import { askCredits } from '../io/extra-usage.ts'
import { logLine } from '../io/log.ts'
import { readTier } from '../io/plan-tier.ts'
import { readUsage, type Week } from '../io/usage.ts'
import { endUnwritten, ran, refuse, step } from '../io/work.ts'
import { configFileTexts } from '../text/config-file.ts'
import { ruleSteps } from '../text/rule.ts'
import { type Group, groupHeadings } from '../text/config-setup.ts'
import { askable, type AskedName, setUpTexts as texts } from '../text/setup.ts'

/** The one tool that says that a session can publish a page (docs/platform.md, D36). */
const publishTool = 'mcp__claude-artifacts__publish_files'

/** How many questions the ask tool takes in one dialog. */
const inOneDialog = 4

/** With `questions` the first dialog of the set-up, and with `done` its `answers` saved and the second, where there is one. */
export function answerSetUp($: EngineInterface, call: Call): Promise<Outcome> {
  return call.input.setup === 'done' ? saveAnswers($, call) : giveQuestions($, call)
}

/**
 * Whether a start put the set-up before its work, and the person did not type it. A page typed as this turn began has the
 * turn's id by now, and one without it was noted by the start itself.
 */
async function isInStart($: EngineInterface): Promise<boolean> {
  const { value: typed = null } = await $.state.get({ plugin: 'orchestra', key: 'typedStart' })
  return typed !== null && (typed.turnId === null || (typed.page === 'start' && typed.isSetUp !== true))
}

async function giveQuestions($: EngineInterface, call: Call): Promise<Outcome> {
  if (!call.isTyped) return ran([texts.nobodyTyped, ...listOf(await readSettings($, call), [], null)])
  const week = await readUsage($)
  if (week.kind === 'notReadYet') return ran([texts.onceMore])
  const inStart = await isInStart($)
  const told = await findTold($, week)
  const asked = askedOf(told, inStart)
  const settings = await readAnew($, call)
  const unmade = endUnwritten(await changeSettings($, call, 'person', {}, { isAnswered: true }))
  if (unmade !== null) return unmade

  const isChosen = told.some((name) => settings.inForce[name].source !== 'default')
  const noLimit = week.kind === 'noWeeklyWindow' ? [texts.noLimit] : []
  const rest = asked.slice(inOneDialog)
  await $.state.set({ plugin: 'orchestra', key: 'setUpRest' }, rest)
  return ran([
    ...(await putDialog($, settings, asked.slice(0, inOneDialog), week, inStart ? texts.opening : '')),
    rest.length > 0 ? texts.isFirst : null,
    texts.ifClosed(inStart),
    [...noLimit, texts.closed(holdsOf(settings, told), isChosen)].join(' '),
    ...(inStart ? [] : listOf(settings, told, week)),
  ])
}

/**
 * What has the model put these questions into one dialog and hand the answers back. The `opening` stands in the first
 * question itself, since what is written before a dialog may not reach the person.
 */
async function putDialog(
  $: EngineInterface,
  { byFile }: Settings,
  names: readonly AskedName[],
  week: Week,
  opening: string,
): Promise<readonly string[]> {
  // The question on the stop, which alone names the share, is asked only where the week was read.
  const used = week.kind === 'read' ? week.percent : 0
  // The set-up changes what the person set, and a word for this session or work alone is none of that.
  const questions = names.map((name) => ({ name, ...texts.questions[name](byFile.person[name].value, used) }))
  const forTool = questions.map(({ header, question, options }, index) => ({
    header,
    question: index === 0 ? `${opening}${question}` : question,
    multiSelect: false,
    options: options.map(({ label, description }) => ({ label, description })),
  }))
  const values = questions.map(({ header, name, options }) =>
    texts.values(
      header,
      name,
      options.map(({ value }) => value),
    ),
  )
  // Their answers are settings and no rulings of a work. The first dialog that is drawn ends this.
  await $.state.set({ plugin: 'orchestra', key: 'setUpOpen' }, true)
  return [[texts.put, JSON.stringify(forTool)].join('\n'), [texts.save, ...values].join('\n')]
}

async function saveAnswers($: EngineInterface, call: Call): Promise<Outcome> {
  await $.state.set({ plugin: 'orchestra', key: 'setUpOpen' }, false)
  // `config` hands the set-up over before it looks who may change a value of the person's.
  if (!call.isTyped) return refuse(call.caller === 'person' ? configFileTexts.notByScript : texts.notSaved)
  const answers = (call.input.answers ?? {}) as Readonly<Partial<Record<AskedName, JsonValue>>>
  const unsaved = endUnwritten(await changeSettings($, call, 'person', answers, { isAnswered: true }))
  if (unsaved !== null) return unsaved

  const chosen = entryNames.filter((name): name is AskedName => name in answers)
  const chosenIs = (name: AskedName): string => texts.holds[name](answers[name] ?? null)
  const inStart = await isInStart($)
  // Right behind the write, before anything else can break or be stopped. In a start the next question opens with it.
  if (chosen.length > 0 && call.caller === 'coordinator' && !inStart) $.ui.log(texts.saved(chosen.map(chosenIs)))

  const after = await readSettings($, call)
  // It writes nothing where another conversation holds the folder.
  const unlogged =
    Object.keys(answers).length === 0 ? null : endUnwritten(await logLine($, call, 'configured', { set: answers }))

  const week = await readUsage($)
  const told = await findTold($, week)
  // Of the answers to an earlier dialog too, since what is said of them comes once.
  const outranked = told.flatMap((name) => {
    const [own, { value, source }] = [after.byFile.person[name], after.inForce[name]]
    if (own.source === 'default' || (source !== 'session' && source !== 'work') || isSame(value, own.value)) return []
    return [texts.outranked(texts.holds[name](own.value), source, texts.holds[name](value))]
  })
  const credits =
    answers.usageStopPercent === 100 ? await step(ruleSteps.askCredits, () => askCredits($, call)) : null
  const { value: kept = [] } = await $.state.get({ plugin: 'orchestra', key: 'setUpRest' })
  await $.state.set({ plugin: 'orchestra', key: 'setUpRest' }, [])
  const rest = askable.filter((name) => kept.includes(name))
  const opening =
    rest.length === 0
      ? [texts.say(inStart)]
      : [
          texts.isSecond,
          ...(await putDialog($, after, rest, week, texts.lastOnes(rest.length))),
          credits === null ? null : texts.sayLater(credits),
          // A start has no second dialog.
          texts.ifClosed(false),
        ]
  const { text } = ran([
    ...opening,
    [
      ...(week.kind === 'noWeeklyWindow' ? [texts.noLimit] : []),
      texts.answered(holdsOf(after, told)),
      ...(inStart ? [texts.changesThat] : []),
    ].join(' '),
    ...outranked,
    rest.length === 0 ? credits : null,
    ...(inStart ? [] : listOf(after, told, week)),
    unlogged?.text ?? null,
  ])
  return { kind: unlogged === null ? 'ran' : 'failed', text }
}

/** The entries that a set-up tells of, in the order of its questions: those that apply to this account and conversation. */
async function findTold($: EngineInterface, week: Week): Promise<readonly AskedName[]> {
  const tools = await $.tool.list()
  const applies: Readonly<Record<AskedName, boolean>> = {
    usageStopPercent: week.kind === 'read',
    continueAfterReset: week.kind === 'read',
    thoroughness: true,
    agentModel: true,
    faultReports: true,
    publishPages: tools.some(({ name }) => name === publishTool),
  }
  return askable.filter((name) => applies[name])
}

/** What a start does not ask, since a person who came with a work cannot judge it yet. What is told behind the answers names both. */
const notInStart: readonly AskedName[] = ['continueAfterReset', 'agentModel']

/** Those it asks about. In a start they fit into one dialog. */
const askedOf = (told: readonly AskedName[], inStart: boolean): readonly AskedName[] =>
  told.filter((name) => !inStart || !notInStart.includes(name))

/** The settings, with the plan asked for anew where the person stored no weekly stop: the account may be another by now. */
async function readAnew($: EngineInterface, call: Call): Promise<Settings> {
  const settings = await readSettings($, call)
  if (settings.byFile.person.usageStopPercent.source !== 'default') return settings
  await readTier($, true)
  return readSettings($, call, null, true)
}

const holdsOf = ({ inForce }: Settings, asked: readonly AskedName[]): readonly string[] =>
  asked.map((name) => texts.holds[name](inForce[name].value))

/**
 * Every entry the set-up did not ask about with its value in force, in groups. That of the project comes where something
 * sets one of its entries; else it stands behind the list, for a coordinator who found a command of the project's, since
 * no program looks for one. `week` is `null` where nobody read it.
 */
function listOf({ inForce }: Settings, asked: readonly AskedName[], week: Week | null): readonly string[] {
  const named: readonly string[] = asked
  const describe = (group: Group): string | null => {
    const names = entryNames.filter(
      (name) => configSchema.properties[name]['x-group'] === group && !named.includes(name),
    )
    const given = names.map((name) =>
      name === 'usageStopPercent' && week?.kind === 'noWeeklyWindow'
        ? texts.noStop
        : texts.lines[name](inForce[name].value),
    )
    const lines = given.filter((line) => line !== null)
    return lines.length === 0 ? null : [`**${groupHeadings[group]}**`, ...lines.map((line) => `- ${line}`)].join('\n')
  }
  const ofPerson = (['week', 'sharing', 'work', 'kept'] as const).map(describe).filter((text) => text !== null)
  const ofProject = describe('project') ?? ''
  const isSet = entryNames.some(
    (name) => configSchema.properties[name]['x-group'] === 'project' && inForce[name].source !== 'default',
  )
  return isSet
    ? [...ofPerson, ofProject, texts.inOwnWords]
    : [...ofPerson, texts.inOwnWords, `${texts.ifFound}\n${ofProject}`]
}
