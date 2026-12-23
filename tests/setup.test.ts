import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { configSchema } from '../mod/core/config.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { configFileTexts } from '../mod/text/config-file.ts'
import { setUpTexts as texts } from '../mod/text/setup.ts'
import { callOf, data, makeCaller, me, run, worked } from './caller.ts'

const mine = `${data}/my-settings.json`
const projects = '/shop/.claude/orchestra/config.json'
/** A page of the person's whose turn is the one the call is made in. */
const typed = (page: 'start' | 'setup') => ({ page, turnId: 'this-turn' })

/** A computer with all three questions, but for what a case takes away. */
interface Has {
  /** The weekly figure: `none` for an account without one, and `early` before the first reply. */
  readonly week?: 'none' | 'early'
  readonly gh?: false
  readonly pages?: false
  readonly plan?: string
  /** What stands in the person's file, or in the project's. */
  readonly stored?: JsonObject
  readonly project?: JsonObject
  /** Whether nobody typed the page. */
  readonly isUntyped?: true
  readonly files?: Readonly<Record<string, string>>
}

function sit({ week, gh, pages, plan = 'max_5x', stored, project, isUntyped, files = {} }: Has = {}) {
  const engine = makeCaller({
    files: {
      ...files,
      ...(stored === undefined ? {} : { [mine]: JSON.stringify(stored) }),
      ...(project === undefined ? {} : { [projects]: JSON.stringify(project) }),
    },
  })
  const usage = {
    rateLimits: week === undefined ? [{ kind: 'seven_day', percentUsed: 12 }] : [],
    ...(week === 'early' ? {} : { promptCache: {} }),
  }
  const programs: Readonly<Record<string, string>> = {
    ...(gh === false ? {} : { gh: 'gh version 2' }),
    claude: JSON.stringify({ planTier: plan }),
  }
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
  readonly options: readonly { readonly label: string }[]
}
/** The dialog an answer brings, as the ask tool takes it. */
const dialogIn = ({ text }: Answer): readonly Question[] =>
  JSON.parse(text.split('\n').find((line) => line.startsWith('[')) ?? '[]') as Question[]
const markedIn = (answer: Answer) =>
  dialogIn(answer).map(({ header, options }) => [
    header,
    ...options.filter(({ label }) => label.endsWith('(now)')).map(({ label }) => label),
  ])
const kept = (desk: Desk): unknown => JSON.parse(desk.files.get(mine) ?? 'null')
/** The list in an answer, without what stands before its first heading. */
const listIn = ({ text }: Answer) => text.slice(text.indexOf('**'))

// The window

test('the window holds three questions in these words, and the call says what each answer is worth', async () => {
  const answer = await ask(sit())
  expect(answer.exitCode).toBe(0)
  expect(dialogIn(answer)).toEqual([
    {
      header: 'Week',
      question:
        "The weekly stop. Orchestra can work for hours and use up your week's allowance. So it stops starting new work a little before the allowance is used up, and lets what is running finish. On a smaller plan it has to stop earlier. At how much of the week's allowance should it stop? You can also type a number of your own, such as 98.",
      multiSelect: false,
      options: [
        { label: '95 %, fits Ultra', description: "New work stops once 95 % of the week's allowance is used." },
        { label: '90 %, fits Max', description: 'New work stops once 90 % is used.' },
        {
          label: '80 %, fits Pro, or if you are not sure (now)',
          description: 'The careful figure. You can change it at any time.',
        },
      ],
    },
    {
      header: 'Faults',
      question:
        "Fault reports. Sometimes a part of orchestra breaks, mostly after an update of Claude Code. May orchestra then report the fault on GitHub, so that it gets fixed? Such a report is public and stands under your GitHub name. It holds version numbers, your operating system, the place of the fault in orchestra's own code and what kinds of steps came just before it. It holds no file, no project name and nothing you wrote.",
      multiSelect: false,
      options: [
        {
          label: 'Show me each one first (recommended) (now)',
          description: 'You read it and say yes or no. Nothing is sent before that.',
        },
        { label: 'Never', description: 'The report stays on this computer.' },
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
          label: 'No (now)',
          description: 'The page stays a file on this computer, so you may not be able to see it on your phone.',
        },
      ],
    },
  ])
  for (const line of [
    '- Week: "usageStopPercent" is 95, 90, 80, or the whole number from 1 to 100 that they typed',
    '- Faults: "faultReports" is "show-first", "never"',
    '- Pages: "publishPages" is "always", "ask", "never"',
  ]) {
    expect(answer.text.split('\n')).toContain(line)
  }
})

test('the value in force is marked, and a question that does not apply is left out', async () => {
  const [stop, faults, pages] = [
    ['Week', '80 %, fits Pro, or if you are not sure (now)'],
    ['Faults', 'Show me each one first (recommended) (now)'],
    ['Pages', 'No (now)'],
  ]
  const cases: readonly (readonly [Has, unknown])[] = [
    [{ plan: 'max_20x' }, [['Week', '95 %, fits Ultra (now)'], faults, pages]],
    [
      { stored: { usageStopPercent: 90, faultReports: 'never', publishPages: 'ask' } },
      [
        ['Week', '90 %, fits Max (now)'],
        ['Faults', 'Never (now)'],
        ['Pages', 'Ask me each time (now)'],
      ],
    ],
    [{ stored: { usageStopPercent: 98 } }, [['Week', '98 % (now)'], faults, pages]],
    [{ week: 'none' }, [faults, pages]],
    [{ gh: false }, [stop, pages]],
    [{ pages: false }, [stop, faults]],
    [{ week: 'none', gh: false, pages: false }, []],
    [{ week: 'early' }, []],
    [{ isUntyped: true }, []],
  ]
  for (const [has, dialog] of cases) {
    const desk = sit(has)
    const answer = await ask(desk)
    expect([has, answer.exitCode, markedIn(answer)]).toEqual([has, 0, dialog])
    // The answers given while this stands are no rulings.
    expect([has, desk.state.get('setUpOpen') ?? false]).toEqual([has, markedIn(answer).length > 0])
  }
})

test('before the weekly figure is there the call says to come again, and where nothing is asked what holds is said', async () => {
  expect((await ask(sit({ week: 'early' }))).text).toBe(texts.onceMore)
  const none = (await ask(sit({ week: 'none', gh: false, pages: false }))).text
  expect(none.startsWith(`${texts.noWindow}\n\n${texts.noLimit}\n\n**`)).toBe(true)
  expect(none).not.toContain('%')
  expect((await ask(sit({ isUntyped: true }))).text.startsWith(`${texts.nobodyTyped}\n\n**`)).toBe(true)
})

// The file and the answers

test('the file stands once the questions were given out and holds what was answered, a default too, and nothing else', async () => {
  const stop98 = { usageStopPercent: 98 }
  const all = { usageStopPercent: 80, faultReports: 'show-first', publishPages: 'never' }
  const cases: readonly (readonly [string, Has, (desk: Desk) => Promise<unknown>, unknown])[] = [
    ['the questions alone, as after Escape', {}, ask, {}],
    ['no question applied', { week: 'none', gh: false, pages: false }, ask, {}],
    ['to be called once more', { week: 'early' }, ask, null],
    ['asked by nobody', { isUntyped: true }, ask, null],
    ['the questions beside a stored value', { stored: stop98 }, ask, stop98],
    ['all three', {}, (desk) => save(desk, all), all],
    ['one of three', {}, (desk) => save(desk, { faultReports: 'never' }), { faultReports: 'never' }],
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
  expect(open.state.get('setUpOpen')).toBe(false)
  // The person sees what was saved, though the model may not tell.
  expect(open.logged.map(({ text }) => text)).toEqual([
    "Saved from the set-up window: new work stops once 97 % of the week's allowance is used.",
  ])
})

// The reply

test('the reply names what was asked with the value in force, and nothing else', async () => {
  const stop = "ew work stops once 80 % of the week's allowance is used"
  const faults = 'faults are shown to you before anything is sent'
  const careful = 'I work with the careful defaults: '
  const ends = '`/orchestra:setup` changes that.'
  const closed: readonly (readonly [Has, string])[] = [
    [{}, `${careful}n${stop}, ${faults} and pages stay files. ${ends}`],
    [{ plan: 'max_20x', gh: false }, `${careful}n${stop.replace('80', '95')} and pages stay files. ${ends}`],
    [{ week: 'none', pages: false }, `${texts.noLimit} ${careful}${faults}. ${ends}`],
    // Nothing is called a default where the person chose something before.
    [
      { stored: { usageStopPercent: 98 }, gh: false, pages: false },
      `Nothing was changed: n${stop.replace('80', '98')}. ${ends}`,
    ],
  ]
  for (const [has, reply] of closed) {
    expect((await ask(sit(has))).text.split('\n\n')).toContain(reply)
  }

  const answered: readonly (readonly [Has, JsonObject, string])[] = [
    [
      {},
      { usageStopPercent: 95, publishPages: 'always' },
      `N${stop.replace('80', '95')}, ${faults} and pages go to your Claude account.`,
    ],
    [{ gh: false, pages: false }, { usageStopPercent: 90 }, `N${stop.replace('80', '90')}.`],
    [
      { week: 'none' },
      { faultReports: 'never', publishPages: 'ask' },
      `${texts.noLimit} Reports of faults stay on this computer and you are asked about each page.`,
    ],
  ]
  for (const [has, answers, reply] of answered) {
    expect((await save(sit(has), answers)).text.split('\n\n').slice(0, 2)).toEqual([
      texts.say,
      `Orchestra is set up. ${reply}`,
    ])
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
    return sit({ files, plan: 'max_20x', gh: false, pages: false, ...(stored === undefined ? {} : { stored }) })
  }
  const window = await ask(withWord('session'))
  expect(markedIn(window)).toEqual([['Week', '95 %, fits Ultra (now)']])
  expect(dialogIn(window)[0]?.options).toHaveLength(3)
  expect(window.text).toContain("Nothing was changed: new work stops once 100 % of the week's allowance is used.")
  expect(markedIn(await ask(withWord('work', { usageStopPercent: 98 })))).toEqual([['Week', '98 % (now)']])

  for (const reach of ['session', 'work'] as const) {
    const desk = withWord(reach)
    expect((await save(desk, { usageStopPercent: 100 })).text).toContain('extra usage is switched on')
    const { text } = await save(desk, { usageStopPercent: 90 })
    expect(kept(desk)).toEqual({ usageStopPercent: 90 })
    expect(text.split('\n\n')).toContain(
      `Your choice is saved: new work stops once 90 % of the week's allowance is used. It counts once what you said for this ${reach} alone has ended; until then new work stops once 100 % of the week's allowance is used.`,
    )
  }
})

// The list

test('every entry stands in the window or in the list, under its heading, and the project has one where it sets something', async () => {
  const everything = [
    '**The week**',
    "- Weekly stop: 80 % of the week's allowance",
    '- Work held at the weekly stop: waits for you after the weekly reset',
    '',
    '**What leaves this computer**',
    '- Reports of faults in orchestra: shown to you before anything is sent',
    '- Pages: stay files on this computer',
    '',
    '**How the work is done**',
    '- How thoroughly work is checked: Claude chooses for each piece of work',
    '- Rounds of fixes before I ask you: 2',
    '- Agents run on: Opus',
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

  // What the window asks about is left out of the list, and the heading of a group with nothing left goes with it.
  const asked = ['- Weekly stop:', '- Reports of', '- Pages:', '**What leaves']
  const rest = everything.filter((line) => !asked.some((start) => line.startsWith(start)))
  rest.splice(3, 1)
  expect(listIn(await save(sit())).split('\n')).toEqual([...rest, ...unset])
  // Without a weekly figure the list has the stop and names no share.
  expect(listIn(await save(sit({ week: 'none' }))).split('\n').slice(0, 2)).toEqual([
    '**The week**',
    `- ${texts.noStop}`,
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
    expect([name, dialogIn(await ask(desk)).length]).toEqual([name, has.isUntyped === true ? 0 : 3])
    // It does not come back.
    if (isDue) expect([name, (await call(desk, 'begin', input)).text.includes(texts.due)]).toEqual([name, false])
  }
})
