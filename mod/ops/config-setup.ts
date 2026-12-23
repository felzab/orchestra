// The set-up: which questions its window asks, and what the reply after it says.
//
// The call that gives out the questions makes the person's file, since in a terminal a window closed with Escape ends the
// turn and no later call would. By that file the next start knows that the window was seen.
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
import { type AskedName, setUpTexts as texts } from '../text/setup.ts'

/** The one tool that says that a session can publish a page (docs/platform.md, D36). */
const publishTool = 'mcp__claude-artifacts__publish_files'

/** With `questions` the questions of the set-up window that apply, and with `done` its `answers` saved. */
export function answerSetUp($: EngineInterface, call: Call): Promise<Outcome> {
  return call.input.setup === 'done' ? saveAnswers($, call) : giveQuestions($, call)
}

async function giveQuestions($: EngineInterface, call: Call): Promise<Outcome> {
  if (!call.isTyped) return ran([texts.nobodyTyped, ...listOf(await readSettings($, call), [], null)])
  const week = await readUsage($)
  if (week.kind === 'notReadYet') return ran([texts.onceMore])
  const asked = await findAsked($, call, week)
  const settings = await readAnew($, call)
  const unmade = endUnwritten(await changeSettings($, call, 'person', {}, { isAnswered: true }))
  if (unmade !== null) return unmade

  const isChosen = asked.some((name) => settings.inForce[name].source !== 'default')
  const noLimit = week.kind === 'noWeeklyWindow' ? [texts.noLimit] : []
  const list = listOf(settings, asked, week)
  if (asked.length === 0) return ran([texts.noWindow, ...noLimit, ...list])
  // Their answers are settings and no rulings of a work. The first dialog that is drawn ends this.
  await $.state.set({ plugin: 'orchestra', key: 'setUpOpen' }, true)
  // The window changes what the person set, and a word for this session or work alone is none of that.
  const questions = asked.map((name) => ({ name, ...texts.questions[name](settings.byFile.person[name].value) }))
  const forTool = questions.map(({ header, question, options }) => ({
    header,
    question,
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
  return ran([
    [texts.put, JSON.stringify(forTool)].join('\n'),
    [texts.save, ...values].join('\n'),
    texts.ifClosed,
    [...noLimit, texts.closed(holdsOf(settings, asked), isChosen)].join(' '),
    ...list,
  ])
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
  // Right behind the write, before anything else can break or be stopped.
  if (chosen.length > 0 && call.caller === 'coordinator') $.ui.log(texts.saved(chosen.map(chosenIs)))

  const after = await readSettings($, call)
  const outranked = chosen.flatMap((name) => {
    const { value, source } = after.inForce[name]
    if ((source !== 'session' && source !== 'work') || isSame(value, answers[name])) return []
    return [texts.outranked(chosenIs(name), source, texts.holds[name](value))]
  })
  // It writes nothing where another conversation holds the folder.
  const unlogged =
    Object.keys(answers).length === 0 ? null : endUnwritten(await logLine($, call, 'configured', { set: answers }))

  const week = await readUsage($)
  const asked = await findAsked($, call, week)
  const { text } = ran([
    texts.say,
    [
      texts.isSetUp,
      ...(week.kind === 'noWeeklyWindow' ? [texts.noLimit] : []),
      texts.answered(holdsOf(after, asked)),
    ].join(' '),
    ...outranked,
    answers.usageStopPercent === 100 ? await step(ruleSteps.askCredits, () => askCredits($, call)) : null,
    ...listOf(after, asked, week),
    unlogged?.text ?? null,
  ])
  return { kind: unlogged === null ? 'ran' : 'failed', text }
}

/** The questions that apply, in their order. */
async function findAsked($: EngineInterface, call: Call, week: Week): Promise<readonly AskedName[]> {
  const [hasGh, tools] = await Promise.all([findGh($, call), $.tool.list()])
  const applies: Readonly<Record<AskedName, boolean>> = {
    usageStopPercent: week.kind === 'read',
    faultReports: hasGh,
    publishPages: tools.some(({ name }) => name === publishTool),
  }
  return (['usageStopPercent', 'faultReports', 'publishPages'] as const).filter((name) => applies[name])
}

/** Whether GitHub's program is there, without which no report can go out. */
async function findGh($: EngineInterface, { signal }: Call): Promise<boolean> {
  try {
    return (await $.process.run(['gh', '--version'], { timeoutMs: 5000 })).exitCode === 0
  } catch (error) {
    if (signal.aborted) throw error
    return false
  }
}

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
 * Every entry the window did not ask about with its value in force, in groups. That of the project comes where something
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
