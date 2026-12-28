import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { FaultPlace } from '../mod/core/fault.ts'
import { withoutHome } from '../mod/core/issue-text.ts'
import type { Issue } from '../mod/core/records.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { guard } from '../mod/io/fault.ts'
import { askPart } from '../mod/events/turn.ts'
import { step } from '../mod/io/work.ts'
import { answerCall, answerTyped } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { faultTexts } from '../mod/text/faults.ts'
import { issueTexts } from '../mod/text/issue.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { callOf, makeCaller, run, shownIn } from './caller.ts'
import type { Engine } from './engine.ts'

const data = 'C:/data/orchestra'

interface Has {
  readonly faultReports?: string
  readonly version?: string
  readonly surfaces?: readonly string[]
  /** The tags of the releases as `gh` prints them, or `null` where there is no `gh`. */
  readonly tags?: readonly string[] | null
}

const onWindows = { USERPROFILE: 'C:/Users/anna', XDG_DATA_HOME: 'C:/data', XDG_CACHE_HOME: 'C:/cache' }

/** A conversation that was told of no fault yet. */
function beginAnew({ state }: Pick<Engine, 'state'>): void {
  state.delete('toldFaults')
  state.set('reportShown', false)
}

/** A computer with Windows, in whose folder orchestra may meet its first fault. */
function sit({ faultReports, version = '1.0.1', surfaces = ['desktop'], tags = null }: Has = {}) {
  const engine = makeCaller({
    platform: 'windows',
    env: onWindows,
    files: {
      '/plugin/.claude-plugin/plugin.json': JSON.stringify({ version }),
      ...(faultReports === undefined ? {} : { [`${data}/my-settings.json`]: JSON.stringify({ faultReports }) }),
    },
  })
  engine.state.set('mode', 'acceptEdits')
  beginAnew(engine)
  /** The calls of `gh`. */
  const calls: string[] = []
  const start = (argv: readonly string[]) => {
    if (argv[0] === 'cmd.exe') return Promise.resolve({ exitCode: 0, stdout: '[Version 10.0.26100]\r\n', stderr: '' })
    if (argv[0] === 'gh') calls.push(argv.join(' '))
    if (argv[0] !== 'gh' || tags === null) return Promise.reject(new Error('failed to start: ENOENT'))
    const stdout = tags.map((tag) => `refs/tags/orchestra--v${tag}\n`).join('')
    return Promise.resolve({ exitCode: 0, stdout, stderr: '' })
  }
  const $ = {
    ...engine.$,
    plugin: { name: 'orchestra', root: '/plugin' },
    process: { run: start },
    session: {
      ...engine.$.session,
      surfaces: () => Promise.resolve(surfaces),
      version: () => Promise.resolve({ version: '2.1.356' }),
    },
    agent: { list: () => Promise.resolve([{ id: 'a1', type: "anna's clerk" }]) },
  } as unknown as EngineInterface
  const issues = () =>
    [...engine.files].filter(([path]) => path.includes('/issues/')).map(([, text]) => JSON.parse(text) as Issue)
  return { ...engine, $, calls, issues }
}
type Desk = ReturnType<typeof sit>

const place: FaultPlace = { event: 'turn.complete', operation: null, tool: null, agentId: null }

/** An error with these frames of orchestra's own, as Claude Code writes them. */
function thrownIn(frames: readonly string[], message = "undefined is not an object (evaluating 'a.b')"): Error {
  const error = new TypeError(message)
  const lines = frames.map((frame) => frame.replace(/^(.*):(\d+)$/, '    at $1 ([source:4]:$2:9)'))
  error.stack = [`TypeError: ${message}`, ...lines].join('\n')
  return error
}

/** Has a handler throw, and gives what the person was shown for it. */
async function meet(desk: Desk, error: () => unknown, at: Partial<FaultPlace> = {}): Promise<readonly string[]> {
  const before = shownIn(desk).length
  const thrown = guard(desk.$, { ...place, ...at }, run.signal, () => Promise.reject(error() as Error))
  await expect(thrown).rejects.toBeDefined()
  return shownIn(desk).slice(before)
}

const linkIn = (text: string): string => text.split('\n').find((line) => line.startsWith('https://')) ?? ''
/** The fields a link fills in, decoded. */
function decoded(link: string): Readonly<Record<string, string>> {
  const fields: Record<string, string> = {}
  new URL(link).searchParams.forEach((value, name) => {
    fields[name] = value
  })
  return fields
}

const issue = ({ $ }: Desk, input: JsonObject, caller: 'coordinator' | 'person' = 'coordinator'): Promise<Answer> =>
  answerCall($, makeRegistry($), callOf('issue', caller, input), run)

/** What the command answers that the line on a fault names, typed as it stands there. */
async function readReport(desk: Desk, line = shownIn(desk).at(-1) ?? ''): Promise<string> {
  const [, typed = ''] = / type: \/orchestra:do (.*)$/.exec(line) ?? []
  const { text, exitCode } = await answerTyped(desk.$, makeRegistry(desk.$), typed, 'composer', run, { command: 'orchestra:do', words: '' })
  expect([typed, exitCode]).toEqual([typed, 0])
  return text
}

// A fault

test('the first fault of its sort is one line that names the command for its report, and with never the sentence alone', async () => {
  const error = () => thrownIn(['readShare:88', '<anonymous>:41'])
  for (const faultReports of [undefined, 'show-first']) {
    const desk = sit(faultReports === undefined ? {} : { faultReports })
    const lines = await meet(desk, error)
    const signature = desk.issues()[0]?.signature ?? ''
    expect(lines).toEqual([
      `Orchestra had a fault of its own and left one step out; your work goes on. You can report it, so that it gets repaired. To read the finished report, with the link to send it by, type: /orchestra:do issue kind=fault signature=${signature}`,
    ])
    const report = [
      'This link opens the report below on GitHub, already filled in. It is published only if you send it there, under your GitHub name.',
      '',
      `https://github.com/felzab/orchestra/issues/new?template=report.yml&title=fault%3A+TypeError+at+readShare%3A88&kind=fault&versions=orchestra+1.0.1%2C+Claude+Code+2.1.356%2C+windows+10.0.26100&where=event+turn.complete%2C+permission+mode+acceptEdits&what=TypeError%3A+undefined+is+not+an+object%2C+at+readShare%3A88%2C+anonymous%3A41&expected=The+handler+ends+without+an+error.&signature=${signature}&filed-by=a+person%2C+through+orchestra`,
      '',
      '```text',
      'Title: fault: TypeError at readShare:88',
      'Kind: fault',
      'Versions: orchestra 1.0.1, Claude Code 2.1.356, windows 10.0.26100',
      'Where: event turn.complete, permission mode acceptEdits',
      'What happened or what is asked: TypeError: undefined is not an object, at readShare:88, anonymous:41',
      'Expected: The handler ends without an error.',
      `Signature: ${signature}`,
      'Filed by: a person, through orchestra',
      '```',
      '',
      'Before you send it, look for an update of orchestra, which may hold the repair: say to Claude "Update orchestra". It works from your next conversation on.',
    ]
    expect((await readReport(desk)).split('\n')).toEqual(report)
    // Claude, asked for it, gets the same with the order to hand it on, and nothing of it stands beside the answers.
    const { text, exitCode } = await issue(desk, { kind: 'fault', signature })
    expect([exitCode, text]).toEqual([0, [issueTexts.handOn, '', ...report].join('\n')])
    expect(shownIn(desk)).toEqual(lines)
    // The answer to a typed command names the way itself.
    const typed = sit(faultReports === undefined ? {} : { faultReports })
    expect(await meet(typed, error, { event: 'command.run', isAnswered: true })).toEqual([])
  }

  const quiet = sit({ faultReports: 'never', tags: ['1.0.3'] })
  const told = await meet(quiet, error)
  const signature = quiet.issues()[0]?.signature ?? ''
  expect([told, quiet.calls]).toEqual([[faultTexts.recorded(null, signature)], []])
  // Updated since: what the person has is said as of now, and not as of the fault.
  quiet.files.set('/plugin/.claude-plugin/plugin.json', JSON.stringify({ version: '1.0.2' }))
  const asked = (await issue(quiet, { kind: 'fault', signature })).text
  expect(asked).toContain(`Signature: ${signature}\n`)
  expect(asked).toContain('orchestra 1.0.3 is out, and you have 1.0.2.')
})

test('ten throws offer one report and leave the count 10, and it holds no path and no name of anybody', async () => {
  const desk = sit()
  const planted = ['C:/Users/anna/secret-bakery', "anna's clerk", 'annas-ledger']
  const at = { tool: 'mcp__annas-ledger__pay', agentId: 'a1' }
  const shown: string[] = []
  for (let round = 0; round < 10; round += 1) {
    if (round === 5) beginAnew(desk)
    shown.push(...(await meet(desk, () => thrownIn(['readShare:88'], planted.join(' ')), at)))
  }
  const [{ count, signature } = { count: 0, signature: '' }] = desk.issues()
  expect(count).toBe(10)
  expect(shown).toEqual(Array.from({ length: 2 }, () => `${faultTexts.broke(null)} ${issueTexts.offer(signature)}`))
  const report = await readReport(desk)
  expect(report).toContain('\nWhere: event turn.complete, another tool, another agent, permission mode acceptEdits\n')
  // Once it was read, a later conversation tells of the fault alone.
  beginAnew(desk)
  expect(await meet(desk, () => thrownIn(['readShare:88'], planted.join(' ')), at)).toEqual([faultTexts.recorded(null, signature)])
  const all = [...shown, report, JSON.stringify(decoded(linkIn(report)))].join('\n')
  for (const value of [...planted, 'anna']) expect([value, all.includes(value)]).toEqual([value, false])
})

test('a failed call is named in the title by the operation and the call, and not by the helper around each step or part', async () => {
  const desk = sit()
  const failed = (): Error =>
    Object.assign(new Error('orchestra: $.fs.write(C:/a) failed: EIO'), { name: 'HooksError', stack: '' })
  const inStep = (name: string, error = failed()): Promise<unknown> =>
    step(name, () => Promise.reject(Object.assign(error, { stack: '' }))).catch((caught: unknown) => caught)
  const titleOf = async (of: Desk): Promise<string> =>
    (await readReport(of)).split('\n').find((line) => line.startsWith('Title: ')) ?? ''
  const titles: string[] = []
  for (const [operation, error] of [
    ['open', await inStep('write the request')],
    ['settle', await inStep('write the ledger')],
    [null, failed()],
    ['start', await inStep('make the tree', new Error('a message nobody knows'))],
  ] as const) {
    beginAnew(desk)
    await meet(desk, () => error, { operation })
    titles.push(await titleOf(desk))
  }
  // The helper's frame is what is passed over, so it has to be there.
  expect(desk.issues().some(({ report }) => JSON.stringify(report.what.frames).startsWith('["step:'))).toBe(true)
  // A part of a handler is wrapped by another helper, which records the fault itself.
  beginAnew(desk)
  await askPart(desk.$, { event: 'turn.start', signal: run.signal }, 'say what is due', () => Promise.reject(failed()))
  titles.push(await titleOf(desk))
  expect(titles).toEqual([
    'Title: fault: HooksError in open at $.fs.write',
    'Title: fault: HooksError in settle at $.fs.write',
    'Title: fault: HooksError at $.fs.write',
    'Title: fault: Error in start',
    'Title: fault: HooksError at $.fs.write',
  ])
})

test('the last line names a newer release once on this computer, and else says to look for one', async () => {
  const [inTerminal, inApp] = [
    'Before you send it, look for an update of orchestra, which may hold the repair: run `claude plugin update orchestra@orchestra`. It works from your next conversation on.',
    'Before you send it, look for an update of orchestra, which may hold the repair: say to Claude "Update orchestra". It works from your next conversation on.',
  ]
  const cases: readonly (readonly [Has, readonly string[]])[] = [
    [{ surfaces: ['terminal'], tags: null }, [inTerminal, inTerminal]],
    [{ surfaces: ['desktop'], tags: ['1.0.0', '1.0.1'] }, [inApp, inApp]],
    [
      { surfaces: ['desktop'], tags: ['1.0.0', '1.0.2', '1.0.1'] },
      [
        'Before you send it: orchestra 1.0.2 is out, and you have 1.0.1. The new one may hold the repair, so say to Claude "Update orchestra". It works from your next conversation on.',
        inApp,
      ],
    ],
    [
      { surfaces: ['terminal'], tags: ['1.10.0', '1.9.0'], version: '1.9.0' },
      [
        "Before you send it: orchestra 1.10.0 is out, and you have 1.9.0. The new one may hold the repair, so run `claude plugin update orchestra@orchestra`. It works from your next conversation on. Orchestra can update itself from now on. For that, type `/plugin` once, open Marketplaces, choose orchestra's and turn on auto-update.",
        inTerminal,
      ],
    ],
  ]
  for (const [has, last] of cases) {
    const desk = sit(has)
    const told: unknown[] = []
    for (const frame of ['one:1', 'two:2']) {
      beginAnew(desk)
      await meet(desk, () => thrownIn([frame]))
      told.push((await readReport(desk)).split('\n').at(-1))
    }
    expect([has, told]).toEqual([has, last])
    // It only reads, once for each report.
    const read =
      'gh api --hostname github.com repos/felzab/orchestra/git/matching-refs/tags/orchestra--v --jq .[].ref'
    expect(desk.calls).toEqual([read, read])
  }
})

test('a conversation offers one report, also of two faults at once, and a later one offers what nobody has read', async () => {
  const desk = sit()
  const errors = ['one:1', 'two:2', 'three:3'].map((frame) => () => thrownIn([frame]))
  // Both read that no report was offered before either can write that it offers one.
  let asked = 0
  let release = (): void => undefined
  const haveBothAsked = new Promise<void>((resolve) => {
    release = resolve
  })
  const get = async (ref: { readonly key: string }): Promise<unknown> => {
    const answer = await desk.$.state.get(ref as never)
    if (ref.key !== 'reportShown') return answer
    asked += 1
    if (asked === 2) release()
    await haveBothAsked
    return answer
  }
  const slow = { ...desk, $: { ...desk.$, state: { ...desk.$.state, get } } as unknown as EngineInterface }
  await Promise.all(errors.slice(0, 2).map((error) => meet(slow, error)))
  for (const error of errors) await meet(desk, error)
  const offers = (lines: readonly string[]) => lines.filter((line) => line.includes('type: /orchestra:do issue '))
  const sentences = (lines: readonly string[]) => lines.filter((line) => line.includes('type /orchestra:issue (fault '))
  expect([offers(shownIn(desk)).length, sentences(shownIn(desk)).length]).toEqual([1, 2])

  // Each later conversation meets all three, and the person reads what it offers.
  await readReport(desk, offers(shownIn(desk))[0])
  for (const count of [1, 1, 0]) {
    beginAnew(desk)
    const before = shownIn(desk).length
    for (const error of errors) await meet(desk, error)
    const lines = shownIn(desk).slice(before)
    expect([offers(lines).length, sentences(lines).length]).toEqual([count, 3 - count])
    if (count === 1) await readReport(desk, offers(lines)[0])
  }
  expect(new Set(offers(shownIn(desk))).size).toBe(3)
})

test('the report is there where git, the plan and what the conversation is drawn on cannot be asked', async () => {
  const desk = sit()
  const no = () => Promise.reject(new Error('planted'))
  const deaf = { ...desk.$, vcs: { detect: no }, session: { ...desk.$.session, surfaces: no } } as unknown as EngineInterface
  await meet({ ...desk, $: deaf }, () => thrownIn(['readShare:88']))
  const report = await readReport({ ...desk, $: deaf })
  expect([linkIn(report) === '', report.split('\n').at(-1)]).toEqual([false, issueTexts.look(false)])
})

// What the person asks for

const asked = {
  line: 'can two people share one work?',
  where: '/orchestra:start, 50 % & more',
  what: 'We both open the folder.\n\nWhat happens then?',
  expected: 'To know it beforehand.',
}

test('a report, a question and a wish each give the seven sections and a link of the same words, and send nothing', async () => {
  for (const kind of ['report', 'question', 'wish']) {
    const desk = sit({ tags: ['1.0.2'] })
    const { text, exitCode } = await issue(desk, { kind, ...asked })
    const versions = 'orchestra 1.0.1, Claude Code 2.1.356, windows 10.0.26100'
    // The person sees no result of a call of Claude's, so it is told to hand the text on, and no loose line holds any of it.
    expect([kind, exitCode, text.split('\n').slice(0, 4), shownIn(desk)]).toEqual([
      kind,
      0,
      [issueTexts.handOn, '', issueTexts.opens(kind as 'wish', true), ''],
      [],
    ])
    const lines = [
      '',
      '```text',
      `Title: ${kind}: ${asked.line}`,
      `Kind: ${kind}`,
      `Versions: ${versions}`,
      `Where: ${asked.where}`,
      'What happened or what is asked: We both open the folder.',
      '',
      'What happens then?',
      `Expected: ${asked.expected}`,
      'Signature: none',
      'Filed by: a person, through orchestra',
      '```',
      '',
      `Before you send it, look for an update of orchestra, which may ${kind === 'report' ? 'hold the repair' : 'already bring what you ask for'}: say to Claude "Update orchestra". It works from your next conversation on.`,
    ]
    expect(text.split('\n').slice(5)).toEqual(lines)
    const { line, ...words } = asked
    expect(decoded(linkIn(text))).toEqual({
      template: `${kind}.yml`,
      title: `${kind}: ${line}`,
      kind,
      versions,
      ...words,
      signature: 'none',
      'filed-by': 'a person, through orchestra',
    })
    expect(desk.calls).toEqual([])
  }

  // Whoever types the call reads the text in its answer.
  const typed = sit()
  const answer = await issue(typed, { kind: 'wish', ...asked }, 'person')
  expect([answer.text.startsWith(issueTexts.opens('wish', true)), shownIn(typed)]).toEqual([true, []])
})

test('a text too long for a link is given whole, with a link that fills in the title alone', async () => {
  const fits = sit()
  const short = await issue(fits, { kind: 'wish', ...asked, what: 'x'.repeat(1200) })
  expect(decoded(linkIn(short.text))).toMatchObject({ what: 'x'.repeat(1200), 'filed-by': 'a person, through orchestra' })

  const desk = sit()
  // The block around the text holds one of its own.
  const what = `${'Слово '.repeat(450)}\n\`\`\`\nls\n\`\`\``
  const { text, exitCode } = await issue(desk, { kind: 'wish', ...asked, what })
  expect([exitCode, text.includes(`: ${what}\n`), decoded(linkIn(text))]).toEqual([
    0,
    true,
    { template: 'wish.yml', title: `wish: ${asked.line}` },
  ])
  expect(text.split('\n').filter((line) => line.startsWith('````'))).toEqual(['````text', '````'])
  expect(text.split('\n')[2]).toBe(
    'This link opens a new wish on GitHub with its title alone, since the rest is too long for a link: paste each part below into the field of its name. It is published only if you send it there, under your GitHub name.',
  )
})

test("the person's home folder reads as ~ in the title and in each part of the text", async () => {
  const cases: readonly (readonly [text: string, home: string, told: string])[] = [
    // Windows: with either slash and in any case, as JSON has it, by Git Bash, in an address, by its short name, and as
    // Claude Code names its folder of a project.
    [String.raw`At C:\Users\anna\bakery, "c:/users/ANNA/a.ts" and C:\\Users\\anna.`, 'C:\\Users\\anna', String.raw`At ~\bakery, "~/a.ts" and ~.`],
    ["cd '/c/Users/Anna Lee/shop'", 'C:/Users/Anna Lee/', "cd '~/shop'"],
    ['file:///C:/Users/Anna%20L%C3%B6w/a.mjs', 'C:\\Users\\Anna L\u00f6w', 'file:///~/a.mjs'],
    [String.raw`C:\Users\ANNALE~1\AppData\Local\Temp`, 'C:/Users/Anna Lee', String.raw`~\AppData\Local\Temp`],
    [String.raw`~\.claude\projects\C--Users-anna-bakery and c--users-annabel`, 'C:/Users/anna', String.raw`~\.claude\projects\~-bakery and c--users-annabel`],
    // macOS and Linux.
    ['/Users/anna.lee/a.ts, file:///Users/anna.lee/a.mjs and ~/.claude/projects/-Users-anna-lee-bakery', '/Users/anna.lee', '~/a.ts, file://~/a.mjs and ~/.claude/projects/~-bakery'],
    ['bash: /home/anna/.bashrc: line 3, ~/.claude/projects/-home-anna-shop and "/home/anna"', '/home/anna', 'bash: ~/.bashrc: line 3, ~/.claude/projects/~-shop and "~"'],
    // Other folders, whose names only begin so or look so, and a home folder that names nobody.
    [String.raw`C:\Users\annabel C:\Users\anna-old C:\Users\anna.lee`, 'C:/Users/anna', String.raw`C:\Users\annabel C:\Users\anna-old C:\Users\anna.lee`],
    ['/home/a.b+c/x, /home/axb+c and /HOME/a.b+c', '/home/a.b+c', '~/x, /home/axb+c and /HOME/a.b+c'],
    ['npm --root src/root/index.ts', '/root', 'npm --root src/root/index.ts'],
  ]
  for (const [text, home, told] of cases) expect([text, home, withoutHome(text, home)]).toEqual([text, home, told])

  const desk = sit()
  const at = String.raw`It failed at C:\Users\anna\a.ts`
  const { text } = await issue(desk, { kind: 'report', line: at, where: at, what: at, expected: at })
  const all = [text, JSON.stringify(decoded(linkIn(text)))].join('\n')
  expect([all.includes('anna'), all.split('It failed at ~').length - 1]).toEqual([false, 8])
})

test('a key stands in neither the text nor the link, a problem of security gets the private address alone, and no wrong call gives a text', async () => {
  // Made up and put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const all = { line: key, where: key, what: `It said ${key}.`, expected: key }
  const desk = sit()
  const { text } = await issue(desk, { kind: 'report', ...all })
  const said = [text, JSON.stringify(decoded(linkIn(text)))].join('\n')
  expect([said.includes(key), said.includes(`It said ${secretStrings.removed}.`)]).toEqual([false, true])
  expect(text.split('\n').at(-1)).toBe(secretStrings.notKept)

  const safe = await issue(desk, { kind: 'security' })
  expect(safe.exitCode).toBe(0)
  expect(safe.text).toContain('https://github.com/felzab/orchestra/security/advisories/new')
  expect(safe.text).not.toContain('/issues/')

  const signature = '7c1e90ab42d6'
  const wrong: readonly (readonly [JsonObject, number])[] = [
    [{ kind: 'idea', ...asked }, 2],
    [{ kind: 'wish', ...asked, signature }, 2],
    [{ kind: 'wish', line: asked.line }, 2],
    [{ kind: 'security', what: 'It is open.' }, 2],
    [{ kind: 'fault', signature: '../my-settings' }, 2],
    [{ kind: 'fault', signature }, 1],
  ]
  for (const [input, exitCode] of wrong) {
    const answer = await issue(sit(), input)
    expect([input, answer.exitCode, answer.text.includes('/issues/new')]).toEqual([input, exitCode, false])
  }
})
