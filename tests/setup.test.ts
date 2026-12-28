import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { configSchema } from '../mod/core/config.ts'
import { beginTurn, typePage } from '../mod/core/holder.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { configFileTexts } from '../mod/text/config-file.ts'
import { extraUsageTexts } from '../mod/text/extra-usage.ts'
import { setUpTexts as texts } from '../mod/text/setup.ts'
import { callOf, data, makeCaller, me, run, worked } from './caller.ts'

const mine = `${data}/my-settings.json`
const projects = '/shop/.claude/orchestra/config.json'
/** A page of the person's whose turn is the one the call is made in. */
const typed = (page: 'start' | 'setup') => ({ page, turnId: 'this-turn' })

/** A computer with all six questions, but for what a case takes away. */
interface Has {
  /** The weekly figure: `none` for an account without one, and `early` before the first reply. */
  readonly week?: 'none' | 'early'
  /** The share of the week used so far. */
  readonly used?: number
  readonly pages?: false
  readonly plan?: string
  /** What stands in the person's file, or in the project's. */
  readonly stored?: JsonObject
  readonly project?: JsonObject
  /** Whether nobody typed the page. */
  readonly isUntyped?: true
  readonly files?: Readonly<Record<string, string>>
}

function sit({ week, used = 12, pages, plan = 'max_5x', stored, project, isUntyped, files = {} }: Has = {}) {
  const engine = makeCaller({
    files: {
      ...files,
      ...(stored === undefined ? {} : { [mine]: JSON.stringify(stored) }),
      ...(project === undefined ? {} : { [projects]: JSON.stringify(project) }),
    },
  })
  const usage = {
    rateLimits: week === undefined ? [{ kind: 'seven_day', percentUsed: used }] : [],
    ...(week === 'early' ? {} : { promptCache: {} }),
  }
  const programs: Readonly<Record<string, string>> = { claude: JSON.stringify({ planTier: plan }) }
  const start = ([name = '']: readonly string[]) => {
    const stdout = programs[name]
    if (stdout === undefined) return Promise.reject(new Error(`$.process.run(${name}) failed to start: ENOENT`))
    return Promise.resolve({ exitCode: 0, stdout, stderr: '' })
  }
  const tools = ['Read', ...(pages === false ? [] : ['mcp__claude-artifacts__publish_files'])]
  const $ = {
    ...engine.$,
    session: { ...engine.$.session, usage: () => Promise.resolve(usage) },
    process: { run: start },
    tool: { ...engine.$.tool, list: () => Promise.resolve(tools.map((name) => ({ name }))) },
  } as unknown as EngineInterface
  if (isUntyped !== true) engine.state.set('typedStart', typed('setup'))
  return { ...engine, $ }
}
type Desk = ReturnType<typeof sit>

/** A call of the model's. */
const call = ({ $ }: Desk, operation: string, input: JsonObject): Promise<Answer> =>
  answerCall($, makeRegistry($), callOf(operation, 'coordinator', input), run)
const ask = (desk: Desk) => call(desk, 'config', { setup: 'questions' })
const save = (desk: Desk, answers?: JsonObject) =>
  call(desk, 'config', { setup: 'done', ...(answers === undefined ? {} : { answers }) })

interface Question {
  readonly header: string
  readonly question: string
  readonly options: readonly { readonly label: string; readonly description: string }[]
}
/** The dialogs an answer brings, each as the ask tool takes it. */
const dialogsIn = ({ text }: Answer): readonly (readonly Question[])[] =>
  text
    .split('\n')
    .filter((line) => line.startsWith('['))
    .map((line) => JSON.parse(line) as Question[])
const dialogIn = (answer: Answer): readonly Question[] => dialogsIn(answer).flat()
/** What each dialog of the set-up came with, where the person sends each off without an answer. */
async function askAll(desk: Desk): Promise<readonly Answer[]> {
  const given: Answer[] = []
  for (let next = await ask(desk); dialogsIn(next).length > 0; next = await save(desk)) given.push(next)
  return given
}
const markedIn = (answer: Answer) =>
  dialogIn(answer).map(({ header, options }) => [
    header,
    ...options.filter(({ label }) => label.endsWith('(current setting)')).map(({ label }) => label),
  ])
const kept = (desk: Desk): unknown => JSON.parse(desk.files.get(mine) ?? 'null')
/** The list in an answer, without what stands before its first heading. */
const listIn = ({ text }: Answer) => text.slice(text.indexOf('**'))

const listsIn = ({ text }: Answer): boolean => text.includes(texts.inOwnWords)

// The window

test('the set-up holds six questions in these words, and the call says what each answer is worth', async () => {
  const answers = await askAll(sit())
  expect(answers.map(({ exitCode }) => exitCode)).toEqual([0, 0])
  expect(answers.flatMap(dialogIn)).toEqual([
    {
      header: 'Week',
      question:
        'The weekly stop. Your Claude plan has a weekly limit, which you find under Settings > Usage. Orchestra can work for hours, so a little before the limit it begins nothing new: agents at work finish, and what Claude builds itself is saved and waits. Nothing you have is lost by that. This week 12 % is used so far. At how many percent should it stop? You can also type a number of your own, such as 98.',
      multiSelect: false,
      options: [
        { label: '95 %, fits Ultra', description: 'No new work begins once 95 % of your weekly limit is used.' },
        { label: '90 %, fits Max', description: 'No new work begins once 90 % is used.' },
        {
          label: '80 %, fits Pro, or if you are not sure (current setting)',
          description: 'The careful figure. You can change it at any time.',
        },
      ],
    },
    {
      header: 'Reset',
      question:
        "When the weekly limit starts anew. That happens once a week, at a time of your account's own, and work that the weekly stop held back can then go on. For example, the stop comes on Monday evening with two tasks left, and your limit starts anew on Tuesday morning. Should orchestra then go on with the two tasks by itself, or wait until you write? It can go on by itself only if you leave this computer on and this conversation open, and only if the limit starts anew within 24 hours.",
      multiSelect: false,
      options: [
        {
          label: 'Wait for me (current setting)',
          description: 'Nothing of the new week is used before you write. One message is enough, and the work goes on.',
        },
        {
          label: 'Go on by itself',
          description: 'The work can be done when you come back, and it has then used a part of your new week.',
        },
      ],
    },
    {
      header: 'Checking',
      question:
        'How thoroughly work is checked. Before a piece of work counts as done, other agents, which are further copies of Claude working in the background, can read it and try it out to find mistakes. The more they check, the longer it takes and the more of your weekly limit it uses. For example, a notice for the door needs little checking, and the total of an invoice needs a lot. How thoroughly should work be checked where you say nothing else?',
      multiSelect: false,
      options: [
        {
          label: 'Claude chooses (recommended) (current setting)',
          description:
            'Little where a mistake is harmless and shows at once, a lot where it could do damage. Claude tells you before the work begins, and you can change it.',
        },
        {
          label: 'Thorough',
          description:
            'A second agent also looks for the one mistake that would do the most harm. In work that goes by a plan several agents read each part and the whole. It takes the longest and uses the most of your weekly limit.',
        },
        {
          label: 'Simple',
          description:
            'One agent that made none of it checks all of it once, and once more what was corrected. It is faster and uses less of your weekly limit.',
        },
      ],
    },
    {
      header: 'Model',
      question:
        'The model of the agents. Orchestra hands parts of the work to agents, the further copies of Claude that work in the background. Claude comes in several models, and some are better at hard work than others. For example, one agent makes a page while another looks for mistakes in it, and both use the model you choose here. The model of this conversation stays as it is. Which one should the agents use?',
      multiSelect: false,
      options: [
        {
          label: 'Opus (recommended) (current setting)',
          description: 'Good at long and difficult work, which is most of what agents do. Orchestra is made for it.',
        },
        {
          label: 'Sonnet',
          description: 'For lighter, clearly described tasks. Choose it if Claude has told you that your account may not use Opus.',
        },
        {
          label: 'Haiku',
          description: 'The fast one, for simple tasks. Much of what agents do here is harder than that.',
        },
        {
          label: 'Fable',
          description:
            'The most capable, for the hardest work. On some plans it is not part of the weekly limit and is paid for on top, so check first what your plan includes.',
        },
      ],
    },
    {
      header: 'Reports',
      question:
        "The last questions about orchestra.\n\nFault reports. If a part of orchestra breaks, mostly after an update of Claude Code, it can write a report for the people who make it. Do you want to see such a report, so that you can send it yourself? You send it on GitHub, a public website for programs, and need an account there. Without one, choose \"Never\". The report is public and stands under your GitHub name. It holds version numbers, your operating system and the place of the fault in orchestra's own code. It holds no file, no project name and nothing you wrote.",
      multiSelect: false,
      options: [
        {
          label: 'Show me each one first (recommended) (current setting)',
          description: 'You read it, and it is published only if you send it yourself.',
        },
        { label: 'Never', description: 'You are told of the fault alone, and the report stays on this computer.' },
      ],
    },
    {
      header: 'Pages',
      question:
        "Pages. Some things are easier to judge by looking than by reading, for example two versions of a screen. Orchestra then builds a page. May it put the page on your Claude account, so that you can open it on your phone? It is stored on Anthropic's servers, and only you see it unless you share it. A page can hold pictures of your screens, with whatever they show at that moment.",
      multiSelect: false,
      options: [
        { label: 'Yes (recommended)', description: 'Every such page opens on your phone and your computer.' },
        { label: 'Ask me each time', description: 'You decide page by page.' },
        {
          label: 'No (current setting)',
          description: 'The page stays a file on this computer, so you may not be able to see it on your phone.',
        },
      ],
    },
  ])
  for (const line of [
    '- Week: "usageStopPercent" is 95, 90, 80, or the whole number from 1 to 100 that they typed',
    '- Reset: "continueAfterReset" is false, true',
    '- Checking: "thoroughness" is "auto", "thorough", "simple"',
    '- Model: "agentModel" is "opus", "sonnet", "haiku", "fable"',
    '- Reports: "faultReports" is "show-first", "never"',
    '- Pages: "publishPages" is "always", "ask", "never"',
  ]) {
    expect(answers.flatMap(({ text }) => text.split('\n'))).toContain(line)
  }
})

test('the value in force is marked, and a question that does not apply is left out', async () => {
  const [stop, reset, checking, model, faults, pages] = [
    ['Week', '80 %, fits Pro, or if you are not sure (current setting)'],
    ['Reset', 'Wait for me (current setting)'],
    ['Checking', 'Claude chooses (recommended) (current setting)'],
    ['Model', 'Opus (recommended) (current setting)'],
    ['Reports', 'Show me each one first (recommended) (current setting)'],
    ['Pages', 'No (current setting)'],
  ]
  const chosen = {
    usageStopPercent: 90,
    continueAfterReset: true,
    thoroughness: 'simple',
    agentModel: 'sonnet',
    faultReports: 'never',
    publishPages: 'ask',
  }
  // Each with how many questions its dialogs hold.
  const cases: readonly (readonly [Has, readonly number[], unknown])[] = [
    [{ plan: 'max_20x' }, [4, 2], [['Week', '95 %, fits Ultra (current setting)'], reset, checking, model, faults, pages]],
    [
      { stored: chosen },
      [4, 2],
      [
        ['Week', '90 %, fits Max (current setting)'],
        ['Reset', 'Go on by itself (current setting)'],
        ['Checking', 'Simple (current setting)'],
        ['Model', 'Sonnet (current setting)'],
        ['Reports', 'Never (current setting)'],
        ['Pages', 'Ask me each time (current setting)'],
      ],
    ],
    [{ stored: { usageStopPercent: 98 } }, [4, 2], [['Week', '98 % (current setting)'], reset, checking, model, faults, pages]],
    [{ week: 'none' }, [4], [checking, model, faults, pages]],
    [{ pages: false }, [4, 1], [stop, reset, checking, model, faults]],
    [{ week: 'none', pages: false }, [3], [checking, model, faults]],
    [{ week: 'early' }, [], []],
    [{ isUntyped: true }, [], []],
  ]
  for (const [has, sizes, marks] of cases) {
    const desk = sit(has)
    const answers = await askAll(desk)
    expect([has, answers.every(({ exitCode }) => exitCode === 0), answers.flatMap(markedIn)]).toEqual([has, true, marks])
    expect([has, answers.map((answer) => dialogIn(answer).length)]).toEqual([has, sizes])
    expect([has, answers.map(({ text }) => text.includes(texts.isFirst))]).toEqual([has, sizes.map((_, at) => at < sizes.length - 1)])
  }
})

test('a set-up that a start puts first is one dialog, and a typed one still asks about the weekly reset and the model', async () => {
  const headers = async (page: 'start' | 'setup', has: Has, isBehindStart = false) => {
    const desk = sit(has)
    // As the turn leaves it in which the person types the set-up behind a start that opened nothing.
    desk.state.set('typedStart', isBehindStart ? beginTurn(typePage(typed('start'), page), 'later') : typed(page))
    return (await askAll(desk)).map((answer) => dialogIn(answer).map(({ header }) => header))
  }
  expect(await headers('start', {})).toEqual([['Week', 'Checking', 'Reports', 'Pages']])
  expect(await headers('start', { pages: false })).toEqual([['Week', 'Checking', 'Reports']])
  expect(await headers('setup', {})).toEqual([['Week', 'Reset', 'Checking', 'Model'], ['Reports', 'Pages']])
  expect(await headers('setup', {}, true)).toEqual([['Week', 'Reset', 'Checking', 'Model'], ['Reports', 'Pages']])
  expect(await headers('setup', { pages: false })).toEqual([['Week', 'Reset', 'Checking', 'Model'], ['Reports']])
})

test('the first dialog is saved before the second is given out, and the reply comes once, for both', async () => {
  const first = { usageStopPercent: 90, continueAfterReset: true, thoroughness: 'simple', agentModel: 'sonnet' }
  const second = { faultReports: 'never', publishPages: 'ask' }
  const desk = sit()
  expect(dialogIn(await ask(desk))).toHaveLength(4)
  // The answers given while this stands are no rulings. The dialog that is drawn ends it.
  expect(desk.state.get('setUpOpen')).toBe(true)
  desk.state.set('setUpOpen', false)

  const between = await save(desk, first)
  expect(kept(desk)).toEqual(first)
  expect(markedIn(between).map(([header]) => header)).toEqual(['Reports', 'Pages'])
  expect(desk.state.get('setUpOpen')).toBe(true)
  // Closed, the second leaves this to say, which holds the answers of the first, and no call is due.
  const holds =
    'Orchestra is set up: no new work begins once 90 % of your weekly limit is used, work held back by the weekly stop goes on by itself once the limit starts anew, one fresh agent checks the work and two check a large one, agents use Sonnet, fault reports go out only if you send them and pages stay files on this computer.'
  const parts = between.text.split('\n\n')
  expect([parts[0], parts[parts.indexOf(texts.ifClosed(false)) + 1]]).toEqual([texts.isSecond, holds])
  expect([parts.includes(texts.say(false)), listIn(between).includes(texts.inOwnWords)]).toEqual([false, true])

  const last = await save(desk, second)
  expect(kept(desk)).toEqual({ ...first, ...second })
  expect([dialogsIn(last).length, last.text.split('\n\n')[0], desk.state.get('setUpOpen')]).toEqual([0, texts.say(false), false])
  expect(last.text).toContain('agents use Sonnet, fault reports stay on this computer and you are asked about each page.')

  // Typed again behind a first dialog, the set-up begins anew.
  await ask(desk)
  await save(desk)
  expect([dialogIn(await ask(desk)).length, dialogIn(await save(desk)).length]).toEqual([4, 2])
})

test('the stop says how much of the week is used, and an answer at or below that says what it would mean', async () => {
  const reached = ' That much is used already, so no new work would begin until the limit starts anew.'
  const cases: readonly (readonly [Has, string, readonly boolean[]])[] = [
    [{ used: 12 }, 'This week 12 % is used so far.', [false, false, false]],
    [{ used: 82 }, 'This week 82 % is used so far.', [false, false, true]],
    [{ used: 90 }, 'This week 90 % is used so far.', [false, true, true]],
    // A figure of the person's own is an answer too.
    [{ used: 87.5, stored: { usageStopPercent: 85 } }, 'This week 87.5 % is used so far.', [false, false, true, true]],
  ]
  for (const [has, said, marks] of cases) {
    const [stop] = dialogIn(await ask(sit(has)))
    expect([has, stop?.question.includes(said)]).toEqual([has, true])
    expect([has, stop?.options.map(({ description }) => description.endsWith(reached))]).toEqual([has, marks])
  }
})

test('before the weekly figure is there the call says to come again, and without one no share is named', async () => {
  expect((await ask(sit({ week: 'early' }))).text).toBe(texts.onceMore)
  expect((await ask(sit({ week: 'none', pages: false }))).text).not.toContain('%')
  expect((await ask(sit({ isUntyped: true }))).text.startsWith(`${texts.nobodyTyped}\n\n**`)).toBe(true)
})

// The file and the answers

test('the file stands once the questions were given out and holds what was answered, a default too, and nothing else', async () => {
  const stop98 = { usageStopPercent: 98 }
  const all = {
    usageStopPercent: 80,
    continueAfterReset: false,
    thoroughness: 'auto',
    agentModel: 'opus',
    faultReports: 'show-first',
    publishPages: 'never',
  }
  const cases: readonly (readonly [string, Has, (desk: Desk) => Promise<unknown>, unknown])[] = [
    ['the questions alone, as after Escape', {}, ask, {}],
    ['to be called once more', { week: 'early' }, ask, null],
    ['asked by nobody', { isUntyped: true }, ask, null],
    ['the questions beside a stored value', { stored: stop98 }, ask, stop98],
    ['all six', {}, (desk) => save(desk, all), all],
    ['one of six', {}, (desk) => save(desk, { faultReports: 'never' }), { faultReports: 'never' }],
    ['none', {}, (desk) => save(desk), {}],
    ['none beside a stored value', { stored: stop98 }, (desk) => save(desk), stop98],
    ['answered by nobody', { isUntyped: true }, (desk) => save(desk, all), null],
  ]
  for (const [name, has, act, file] of cases) {
    const desk = sit(has)
    await act(desk)
    expect([name, kept(desk)]).toEqual([name, file])
  }
})

test('answers nobody typed are refused with the way to save them, and the answers end the set-up', async () => {
  const desk = sit({ isUntyped: true })
  const answers = { usageStopPercent: 97 }
  const byModel = await save(desk, answers)
  expect([byModel.exitCode, byModel.text.includes(texts.notSaved)]).toEqual([1, true])
  const incoming = { ...callOf('config', 'person', { setup: 'done', answers }), origin: 'sdk' }
  const byScript = await answerCall(desk.$, makeRegistry(desk.$), incoming, run)
  expect([byScript.exitCode, byScript.text.includes(configFileTexts.notByScript)]).toEqual([1, true])

  const open = sit()
  await ask(open)
  await save(open, answers)
  expect(open.state.get('setUpRest')).toEqual([])
  // The person who typed the set-up sees what was saved, though the model may not tell.
  expect(open.logged.map(({ text }) => text)).toEqual([
    'Saved from the set-up: no new work begins once 97 % of your weekly limit is used.',
  ])
})

// The reply

test('the reply names what was asked with the value in force, and nothing else', async () => {
  const stop = 'no new work begins once 80 % of your weekly limit is used'
  const faults = 'fault reports go out only if you send them'
  const reset = 'work held back by the weekly stop waits for you'
  const how = 'Claude chooses how thoroughly work is checked, agents use Opus'
  const careful = 'I work with the careful defaults: '
  const ends = 'To change any of it, type `/orchestra:setup`.'
  const closed: readonly (readonly [Has, string])[] = [
    [{}, `${careful}${stop}, ${reset}, ${how}, ${faults} and pages stay files on this computer. ${ends}`],
    [{ plan: 'max_20x', pages: false }, `${careful}${stop.replace('80', '95')}, ${reset}, ${how} and ${faults}. ${ends}`],
    [{ week: 'none', pages: false }, `${texts.noLimit} ${careful}${how} and ${faults}. ${ends}`],
    // Nothing is called a default where the person chose something before.
    [
      { stored: { usageStopPercent: 98 }, pages: false },
      `Nothing was changed: ${stop.replace('80', '98')}, ${reset}, ${how} and ${faults}. ${ends}`,
    ],
  ]
  for (const [has, reply] of closed) {
    expect((await ask(sit(has))).text.split('\n\n')).toContain(reply)
  }

  const answered: readonly (readonly [Has, JsonObject, string])[] = [
    [
      {},
      { usageStopPercent: 95, publishPages: 'always' },
      `Orchestra is set up: ${stop.replace('80', '95')}, ${reset}, ${how}, ${faults} and pages go to your Claude account.`,
    ],
    [
      { pages: false },
      { usageStopPercent: 90, continueAfterReset: true, thoroughness: 'simple', agentModel: 'haiku' },
      `Orchestra is set up: ${stop.replace('80', '90')}, work held back by the weekly stop goes on by itself once the limit starts anew, one fresh agent checks the work and two check a large one, agents use Haiku and ${faults}.`,
    ],
    [
      { week: 'none' },
      { faultReports: 'never', publishPages: 'ask' },
      `${texts.noLimit} Orchestra is set up: ${how}, fault reports stay on this computer and you are asked about each page.`,
    ],
  ]
  for (const [has, answers, reply] of answered) {
    expect((await save(sit(has), answers)).text.split('\n\n').slice(0, 2)).toEqual([texts.say(false), reply])
  }
})

test('a word for this session or work is no setting: the window marks the own value, and the reply says until when it counts', async () => {
  const withWord = (reach: 'session' | 'work', stored?: JsonObject) => {
    const ruling = {
      number: 1,
      at: '2026-01-02T03:04:05+00:00',
      session: 'shop-1',
      question: null,
      options: [],
      recommended: null,
      answer: 'Go past the stop today.',
      reach,
      source: 'chat',
      withdraws: null,
      sets: { usageStopPercent: 100 },
    }
    const files = { ...worked(me).files, [`${data}/shop/rulings.jsonl`]: `${JSON.stringify(ruling)}\n` }
    return sit({ files, plan: 'max_20x', pages: false, ...(stored === undefined ? {} : { stored }) })
  }
  const window = await ask(withWord('session'))
  expect(markedIn(window)[0]).toEqual(['Week', '95 %, fits Ultra (current setting)'])
  expect(dialogIn(window)[0]?.options).toHaveLength(3)
  expect(window.text).toContain('Nothing was changed: no new work begins once 100 % of your weekly limit is used, ')
  expect(markedIn(await ask(withWord('work', { usageStopPercent: 98 })))[0]).toEqual(['Week', '98 % (current setting)'])

  // With a second dialog the reply comes after it, and still says so of an answer to the first.
  const two = sit({ files: Object.fromEntries(withWord('work').files) })
  await ask(two)
  const between = await save(two, { usageStopPercent: 100 })
  expect(between.text.split('\n\n')).toContain(texts.sayLater(extraUsageTexts.unread))
  await ask(two)
  await save(two, { usageStopPercent: 90 })
  expect((await save(two, { faultReports: 'never' })).text).toContain('Your choice is saved: no new work begins once 90 %')

  for (const reach of ['session', 'work'] as const) {
    const desk = withWord(reach)
    expect((await save(desk, { usageStopPercent: 100 })).text).toContain('extra usage is switched on')
    const { text } = await save(desk, { usageStopPercent: 90 })
    expect(kept(desk)).toEqual({ usageStopPercent: 90 })
    expect(text.split('\n\n')).toContain(
      `Your choice is saved: no new work begins once 90 % of your weekly limit is used. It counts once what you said for this ${reach} alone has ended; until then no new work begins once 100 % of your weekly limit is used.`,
    )
  }
})

// The list

test('every entry stands in a dialog or in the list, under its heading, and the project has one where it sets something', async () => {
  const everything = [
    '**The week**',
    '- Weekly stop: 80 % of your weekly limit',
    '- Work held at the weekly stop: waits for you once the weekly limit starts anew',
    '',
    '**What leaves this computer**',
    '- Reports of faults in orchestra: shown to you, and only you can send them',
    '- Pages: stay files on this computer',
    '',
    '**How the work is done**',
    '- How thoroughly work is checked: Claude chooses for each piece of work',
    '- Rounds of fixes before I ask you: 2',
    '- Agents use: Opus',
    '- Searches are stopped after: 120 seconds',
    '',
    '**What is kept**',
    '- Working files, and Git branches with discarded work, are kept for: 7 days',
    '',
  ]
  const ofProject = (gate: string) => [
    '**This project**',
    `- The project's own check: ${gate}`,
    "- Run before an agent's work is merged: none",
    '- Prepares a fresh copy of the project: none',
  ]
  const unset = [texts.inOwnWords, '', texts.ifFound, ...ofProject('none')]
  // The plan another test left is forgotten by a window of this one.
  await ask(sit())
  const { text } = await ask(sit({ isUntyped: true }))
  expect(listIn({ text, exitCode: 0 }).split('\n')).toEqual([...everything, ...unset])
  // No branch is known here, so the list says nothing of one.
  const entries = Object.keys(configSchema.properties).length - 1
  expect(text.split('\n').filter((line) => line.startsWith('- '))).toHaveLength(entries)

  // What the set-up asks about is left out of the list, and the heading of a group with nothing left goes with it.
  const rest = [
    '**How the work is done**',
    '- Rounds of fixes before I ask you: 2',
    '- Searches are stopped after: 120 seconds',
    '',
    ...everything.slice(-3),
  ]
  expect(listIn(await save(sit())).split('\n')).toEqual([...rest, ...unset])
  // It is the same where the questions are given out, as at a first start.
  expect(listIn(await ask(sit())).split('\n')).toEqual([...rest, ...unset])
  expect(texts.inOwnWords).toBe(
    'If you want anything else changed, just tell me. In another conversation, type `/orchestra:setup` and your wish behind it, for example `/orchestra:setup keep working files for 30 days`.',
  )
  // Without a weekly figure the list has the stop and names no share.
  expect(listIn(await save(sit({ week: 'none' }))).split('\n').slice(0, 3)).toEqual([
    '**The week**',
    `- ${texts.noStop}`,
    '- Work held at the weekly stop: waits for you once the weekly limit starts anew',
  ])

  const steps = [
    { command: 'npm test', paths: ['src/**'] },
    { command: 'npm run lint', paths: ['**'] },
  ]
  for (const [gate, shown] of [
    ['npm test', '`npm test`'],
    [steps, '`npm test`, `npm run lint`'],
  ] as const) {
    const list = listIn(await save(sit({ project: { gate } })))
    expect(list.split('\n')).toEqual([...rest, ...ofProject(shown), '', texts.inOwnWords])
  }
  expect(listIn(await save(sit({ project: { base: 'next' } })))).toContain('- Sessions start from the Git branch: next\n')
})

// The first start

test('a start the person typed says that the set-up is due while their file is missing, and the window then opens', async () => {
  // Going on with a work takes the folder, which uses the typed start up.
  const waiting = worked(me).files ?? {}
  const cases: readonly (readonly [string, Has, JsonObject, boolean])[] = [
    ['new work', {}, { new: true }, true],
    ['a work that is gone on with', { files: waiting }, {}, true],
    ['the file is there', { stored: {} }, { new: true }, false],
    ['nobody typed it', { isUntyped: true }, { new: true }, false],
  ]
  for (const [name, has, input, isDue] of cases) {
    const desk = sit(has)
    if (has.isUntyped !== true) desk.state.set('typedStart', typed('start'))
    const { text } = await call(desk, 'begin', input)
    expect([name, text.includes(texts.due)]).toEqual([name, isDue])
    // Each call that changes the work takes the folder once more, and the window may come behind one.
    if (has.files !== undefined) {
      expect((await call(desk, 'note', { kind: 'most-important', text: 'The till is old.' })).exitCode).toBe(0)
    }
    const given = await ask(desk)
    expect([name, dialogIn(given).length, listsIn(given)]).toEqual([name, has.isUntyped === true ? 0 : 4, has.isUntyped === true])
    // What happens after the weekly reset and the model hold as they are by default.
    if (has.isUntyped !== true) expect([name, dialogIn(given).map(({ header }) => header)]).toEqual([name, ['Week', 'Checking', 'Reports', 'Pages']])
    // The person came with a work, so the first question says first what these are.
    expect([name, dialogIn(given).map(({ question }) => question.startsWith(texts.opening))]).toEqual([
      name,
      has.isUntyped === true ? [] : [true, false, false, false],
    ])
    if (isDue) {
      // What was saved opens the dialog or the message that comes next, short, and the whole list is for who typed the set-up.
      const saved = await save(desk, { usageStopPercent: 90, publishPages: 'always' })
      const stop = 'no new work begins once 90 % of your weekly limit is used, work held back by the weekly stop waits for you, '
      // It stands in the next question, and the person reads no line of the program's beside it.
      expect([name, desk.logged.map(({ text }) => text).filter((text) => text.startsWith('Saved'))]).toEqual([name, []])
      expect([name, listsIn(saved), given.text.split('\n\n').at(-2)]).toEqual([name, false, texts.ifClosed(true)])
      expect([name, saved.text.split('\n\n')]).toEqual([name, [
        'What you write before a dialog may not reach the person. So open the first question of your next dialog with this, or your next message to them where that comes first, as a paragraph of its own that ends with "Now to your work.":',
        expect.stringMatching(new RegExp(`^Orchestra is set up: ${stop}.*agents use Opus, .* and pages go to your Claude account\\. To change any of it, type \`/orchestra:setup\`\\.$`)),
      ]])
    }
    // It does not come back.
    if (isDue) expect([name, (await call(desk, 'begin', input)).text.includes(texts.due)]).toEqual([name, false])
  }
})
