import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { FaultPlace } from '../mod/core/fault.ts'
import { withoutHome } from '../mod/core/issue-text.ts'
import type { Issue } from '../mod/core/records.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { guard } from '../mod/io/fault.ts'
import { askPart } from '../mod/events/turn.ts'
import { step } from '../mod/io/work.ts'
import { answerCall } from '../mod/ops/do.ts'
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
  readonly platform?: 'windows' | 'linux'
  readonly env?: Readonly<Record<string, string>>
}

const onWindows = { USERPROFILE: 'C:/Users/anna', XDG_DATA_HOME: 'C:/data', XDG_CACHE_HOME: 'C:/cache' }

/** A conversation that was told of no fault yet. */
function beginAnew({ state }: Pick<Engine, 'state'>): void {
  state.delete('toldFaults')
  state.set('reportShown', false)
}

/** A computer, with Windows where nothing else is said, in whose folder orchestra may meet its first fault. */
function sit({ faultReports, version = '1.0.1', surfaces = ['desktop'], tags = null, platform = 'windows', env = onWindows }: Has = {}) {
  const engine = makeCaller({
    platform,
    env,
    files: {
      '/plugin/.claude-plugin/plugin.json': JSON.stringify({ version }),
      ...(faultReports === undefined ? {} : { [`${data}/my-settings.json`]: JSON.stringify({ faultReports }) }),
    },
  })
  engine.state.set('mode', 'acceptEdits')
  beginAnew(engine)
  /** The calls of `gh`. */
  const calls: string[] = []
  /** How many reports count as shown as each of them begins. */
  const shownBefore: number[] = []
  const start = (argv: readonly string[]) => {
    if (argv[0] === 'cmd.exe') return Promise.resolve({ exitCode: 0, stdout: '[Version 10.0.26100]\r\n', stderr: '' })
    if (argv[0] === 'gh') {
      calls.push(argv.join(' '))
      shownBefore.push(issues().filter(({ isShown }) => isShown).length)
    }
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
  return { ...engine, $, calls, shownBefore, issues }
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

const linkIn = (lines: readonly string[]): string => lines.find((line) => line.startsWith('https://')) ?? ''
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

// A fault

test('the first fault of its sort shows the whole report with its link, and with never the sentence alone', async () => {
  const error = () => thrownIn(['readShare:88', '<anonymous>:41'])
  for (const faultReports of [undefined, 'show-first']) {
    const desk = sit(faultReports === undefined ? {} : { faultReports })
    const lines = await meet(desk, error)
    const signature = desk.issues()[0]?.signature ?? ''
    expect(lines).toEqual([
      'Orchestra had a fault of its own and left one step out; your work goes on.',
      'You can report it, so that it gets repaired. This link opens the report below on GitHub, already filled in. It is published only if you send it there, under your GitHub name.',
      `https://github.com/felzab/orchestra/issues/new?template=report.yml&title=fault%3A+TypeError+at+readShare%3A88&kind=fault&versions=orchestra+1.0.1%2C+Claude+Code+2.1.356%2C+windows+10.0.26100&where=event+turn.complete%2C+permission+mode+acceptEdits&what=TypeError%3A+undefined+is+not+an+object%2C+at+readShare%3A88%2C+anonymous%3A41&expected=The+handler+ends+without+an+error.&signature=${signature}&filed-by=a+person%2C+through+orchestra`,
      'Title: fault: TypeError at readShare:88',
      'Kind: fault',
      'Versions: orchestra 1.0.1, Claude Code 2.1.356, windows 10.0.26100',
      'Where: event turn.complete, permission mode acceptEdits',
      'What happened or what is asked: TypeError: undefined is not an object, at readShare:88, anonymous:41',
      'Expected: The handler ends without an error.',
      `Signature: ${signature}`,
      'Filed by: a person, through orchestra',
      'Before you send it, look for an update of orchestra, which may hold the repair: say to Claude "Update orchestra". It works from your next conversation on.',
    ])
    // The answer to the coordinator later is the same text, above which another sentence stands.
    const { text, exitCode } = await issue(desk, { kind: 'fault', signature })
    expect([exitCode, text.endsWith(lines.slice(2).join('\n'))]).toEqual([0, true])
    // An answer keeps its own sentence and never holds the report, so the report is shown beside it.
    beginAnew(desk)
    const [first] = await meet(desk, error, { event: 'command.run', isAnswered: true })
    expect(first).toBe('Orchestra had a fault of its own and could not answer this command.')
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

test('ten throws show one report and leave the count 10, and it holds no path and no name of anybody', async () => {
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
  expect(shown.filter((line) => line.startsWith('https://'))).toHaveLength(1)
  expect(shown.at(-1)).toBe(faultTexts.recorded(null, signature))
  expect(shown).toContain('Where: event turn.complete, another tool, another agent, permission mode acceptEdits')
  const all = [...shown, JSON.stringify(decoded(linkIn(shown)))].join('\n')
  for (const value of [...planted, 'anna']) expect([value, all.includes(value)]).toEqual([value, false])
})

test('a failed call is named in the title by the operation and the call, and not by the helper around each step or part', async () => {
  const desk = sit()
  const failed = (): Error =>
    Object.assign(new Error('orchestra: $.fs.write(C:/a) failed: ENOSPC'), { name: 'HooksError', stack: '' })
  const inStep = (name: string, error = failed()): Promise<unknown> =>
    step(name, () => Promise.reject(Object.assign(error, { stack: '' }))).catch((caught: unknown) => caught)
  const titles: string[] = []
  for (const [operation, error] of [
    ['open', await inStep('write the request')],
    ['plan', await inStep('write the plan')],
    [null, failed()],
    ['start', await inStep('make the tree', new Error('a message nobody knows'))],
  ] as const) {
    beginAnew(desk)
    const lines = await meet(desk, () => error, { operation })
    titles.push(lines.find((line) => line.startsWith('Title: ')) ?? '')
  }
  // The helper's frame is what is passed over, so it has to be there.
  expect(desk.issues().some(({ report }) => JSON.stringify(report.what.frames).startsWith('["step:'))).toBe(true)
  // A part of a handler is wrapped by another helper, which records the fault itself.
  beginAnew(desk)
  const before = shownIn(desk).length
  await askPart(desk.$, { event: 'turn.start', signal: run.signal }, 'say what is due', () => Promise.reject(failed()))
  titles.push(shownIn(desk).slice(before).find((line) => line.startsWith('Title: ')) ?? '')
  expect(titles).toEqual([
    'Title: fault: HooksError in open at $.fs.write',
    'Title: fault: HooksError in plan at $.fs.write',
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
    [{ surfaces: ['desktop'], tags: ['0.5.3', '1.0.1'] }, [inApp, inApp]],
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
        "Before you send it: orchestra 1.10.0 is out, and you have 1.9.0. The new one may hold the repair, so run `claude plugin update orchestra@orchestra`. It works from your next conversation on. If you want new versions to come by themselves: type `/plugin`, open Marketplaces, choose orchestra's and turn on auto-update.",
        inTerminal,
      ],
    ],
  ]
  for (const [has, last] of cases) {
    const desk = sit(has)
    const told: unknown[] = []
    for (const frame of ['one:1', 'two:2']) {
      beginAnew(desk)
      told.push((await meet(desk, () => thrownIn([frame]))).at(-1))
    }
    expect([has, told]).toEqual([has, last])
    // It only reads, once for each report.
    const read =
      'gh api --hostname github.com repos/felzab/orchestra/git/matching-refs/tags/orchestra--v --jq .[].ref'
    expect(desk.calls).toEqual([read, read])
    // Where the conversation ends in this wait, the person has seen no report.
    expect(desk.shownBefore).toEqual([0, 1])
  }
})

test('a conversation shows one whole report, also of two faults at once, and a later one shows what was held back', async () => {
  const desk = sit()
  const errors = ['one:1', 'two:2', 'three:3'].map((frame) => () => thrownIn([frame]))
  // Both read that no report was shown before either can write that it shows one.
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
  const isLink = (line: string): boolean => line.startsWith('https://')
  const sentences = (lines: readonly string[]) => lines.filter((line) => line.includes('type /orchestra:issue (fault '))
  const first = shownIn(desk)
  expect([first.filter(isLink).length, sentences(first).length]).toEqual([1, 2])

  // The person asks for one of the two that were held back, and so has seen it.
  const [, signature = ''] = /fault ([0-9a-f]{12})/.exec(sentences(first)[0] ?? '') ?? []
  await issue(desk, { kind: 'fault', signature })
  // Each later conversation meets all three.
  for (const reports of [1, 0]) {
    beginAnew(desk)
    const before = shownIn(desk).length
    for (const error of errors) await meet(desk, error)
    const lines = shownIn(desk).slice(before)
    expect([lines.filter(isLink).length, sentences(lines).length]).toEqual([reports, 3 - reports])
  }
  expect(new Set(shownIn(desk).filter(isLink)).size).toBe(3)
})

test('the report is shown where git, the plan and what the conversation is drawn on cannot be asked', async () => {
  const desk = sit()
  const no = () => Promise.reject(new Error('planted'))
  const deaf = { ...desk.$, vcs: { detect: no }, session: { ...desk.$.session, surfaces: no } } as unknown as EngineInterface
  const lines = await meet({ ...desk, $: deaf }, () => thrownIn(['readShare:88']))
  expect([linkIn(lines) === '', lines.at(-1)]).toEqual([false, issueTexts.look(false)])
  // The sentence on each further fault sends the person here.
  const { text, exitCode } = await issue({ ...desk, $: deaf }, { kind: 'fault', signature: desk.issues()[0]?.signature ?? '' })
  expect([exitCode, text.endsWith(lines.slice(2).join('\n'))]).toEqual([0, true])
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
    expect([kind, exitCode, text.split('\n').slice(0, 3)]).toEqual([
      kind,
      0,
      [issueTexts.isShown, '', issueTexts.opens(kind as 'wish', true)],
    ])
    const lines = [
      `Title: ${kind}: ${asked.line}`,
      `Kind: ${kind}`,
      `Versions: ${versions}`,
      `Where: ${asked.where}`,
      'What happened or what is asked: We both open the folder.',
      // An empty line is shown too, so that pasted paragraphs do not run together.
      ' ',
      'What happens then?',
      `Expected: ${asked.expected}`,
      'Signature: none',
      'Filed by: a person, through orchestra',
      `Before you send it, look for an update of orchestra, which may ${kind === 'report' ? 'hold the repair' : 'already bring what you ask for'}: say to Claude "Update orchestra". It works from your next conversation on.`,
    ]
    expect(text.split('\n').slice(4)).toEqual(lines)
    expect(shownIn(desk)).toEqual(text.split('\n').slice(2))
    const { line, ...words } = asked
    expect(decoded(linkIn(shownIn(desk)))).toEqual({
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
  // One that just fits is a link in one line, where a text of its length is cut.
  const fits = sit()
  await issue(fits, { kind: 'wish', ...asked, what: 'x'.repeat(1200) })
  expect(decoded(linkIn(shownIn(fits)))).toMatchObject({ what: 'x'.repeat(1200), 'filed-by': 'a person, through orchestra' })

  const desk = sit()
  const what = 'Слово '.repeat(450).trim()
  const { text, exitCode } = await issue(desk, { kind: 'wish', ...asked, what })
  expect([exitCode, text.includes(`: ${what}\n`), decoded(linkIn(shownIn(desk)))]).toEqual([
    0,
    true,
    { template: 'wish.yml', title: `wish: ${asked.line}` },
  ])
  // A terminal draws no more of one line, and the person pastes what they see.
  const shown = shownIn(desk)
  expect([shown.filter((line) => line.length > 2000), shown.join('').includes(what)]).toEqual([[], true])
  expect(shown[0]).toBe(
    'This link opens a new wish on GitHub with its title alone, since the rest is too long for a link: paste each part below into the field of its name. It is published only if you send it there, under your GitHub name.',
  )
})

test("the person's home folder reads as ~ in the title and in each part of the text", async () => {
  const cases: readonly (readonly [text: string, home: string, told: string, beside?: string])[] = [
    [String.raw`At C:\Users\anna\bakery, "c:/users/ANNA/a.ts" and C:\\Users\\anna.`, 'C:\\Users\\anna', String.raw`At ~\bakery, "~/a.ts" and ~.`],
    ['At /c/Users/anna/a.ts and /mnt/c/Users/anna', 'C:/Users/anna/', 'At ~/a.ts and ~'],
    // Claude Code's folder of a project, in which each sign but a letter and a digit is a "-".
    [String.raw`~\.claude\projects\C--Users-anna-bakery and c--users-annabel`, 'C:/Users/anna', String.raw`~\.claude\projects\~-bakery and c--users-annabel`],
    ['~/.claude/projects/-Users-anna-lee-bakery', '/Users/anna.lee', '~/.claude/projects/~-bakery'],
    ['../../Users/anna.lee/a.ts and file:///Users/anna.lee/a.mjs', '/Users/anna.lee', '../..~/a.ts and file://~/a.mjs'],
    ['npm --root src/root/index.ts', '/root', 'npm --root src/root/index.ts'],
    // An address, as Node and as an editor write it.
    ['file:///C:/Users/Anna%20L%C3%B6w/a.mjs', 'C:\\Users\\Anna Löw', 'file:///~/a.mjs'],
    // An umlaut as two signs, as macOS hands it on.
    ['C:/Users/Anna Lo\u0308w/a.ts and file:///C:/Users/Anna%20Lo%CC%88w/a.ts', 'C:/Users/Anna L\u00f6w', '~/a.ts and file:///~/a.ts'],
    ['file:///c%3A/Users/anna/a.ts and C%3A%5CUsers%5Canna', 'C:/Users/anna', 'file:///~/a.ts and ~'],
    // The short names of Windows.
    [String.raw`C:\Users\ANNALE~1\AppData and C:\Users\ANNA~2.LEE\x`, 'C:/Users/anna lee', String.raw`~\AppData and ~\x`],
    // Windows as Linux within it sees it, where the name can be another one.
    ['/mnt/c/Users/Anna.Lee/shop, /mnt/d/Users/b.', '/home/anna', '~/shop, ~.'],
    [String.raw`cd /mnt/c/Users/Anna\ Lee/shop, "/mnt/c/Users/Anna Lee" and /mnt/c/Users/anna and src/a.ts`, '/home/anna', 'cd ~/shop, "~" and ~ and src/a.ts', 'c:/Users/Anna Lee'],
    ['file:///mnt/c/Users/Anna%20Lee/a.mjs and %2Fmnt%2Fc%2FUsers%2FAnna%2Fshop', '/home/anna', 'file://~/a.mjs and ~%2Fshop'],
    [String.raw`C:\Users\Anna\shop, "C:\\Users\\Anna Lee\\a.ts" and file:///c%3A/Users/Anna%20Lee/a.ts`, '/home/anna', String.raw`~\shop, "~\\a.ts" and file:///~/a.ts`, 'c:/Users/Anna Lee'],
    ['/home/anna/.claude/projects/-mnt-c-Users-Anna-shop/x.jsonl', '/home/anna', '~/.claude/projects/~/x.jsonl'],
    ['/mnt/c/Users/Anna/.claude/projects/C--Users-Anna-shop/x.jsonl', '/home/anna', '~/.claude/projects/~/x.jsonl'],
    ['/mnt/c/Users/annaに保存 /mnt/c/Users/太郎/a', '/home/anna', '~に保存 ~/a'],
    // Linux within Windows as Windows sees it, and an address with small letters in its codes.
    [String.raw`\\wsl.localhost\Ubuntu\home\anna\shop, {"cwd":"\\\\wsl$\\Ubuntu-24.04\\home\\anna.b"} and //wsl.localhost/Debian/home/anna/a.ts`, 'C:/Users/Anna Lee', String.raw`~\shop, {"cwd":"~"} and ~/a.ts`],
    [String.raw`~\.claude\projects\--wsl-localhost-Ubuntu-24-04-home-anna-shop\x.jsonl`, 'C:/Users/Anna Lee', String.raw`~\.claude\projects\~\x.jsonl`],
    ['%2fhome%2fanna%2fshop', '/home/anna', '~%2fshop'],
    // A space as a shell has it, in a log too, and a path whose backslashes the shell took out.
    [String.raw`cd /c/Users/Anna\ Lee/shop, {"command":"ls C:/Users/Anna\\ Lee/a"}`, 'C:/Users/Anna Lee', 'cd ~/shop, {"command":"ls ~/a"}'],
    ['bash: cd: C:Usersannabakery: No such file or directory', 'C:/Users/anna', 'bash: cd: ~bakery: No such file or directory'],
    // From a project beside the home folder.
    [String.raw`..\..\Users\anna\AppData\x.ts and ../../Users/anna/a.ts`, 'C:/Users/anna', String.raw`..\~\AppData\x.ts and ../~/a.ts`],
    // Cut at the space of the name, as a program and as Bash cut it.
    [String.raw`'C:\Users\Anna' is not recognized, 'C:UsersAnna' and /c/Users/Anna: No such file`, 'C:/Users/Anna Lee', "'~' is not recognized, '~' and ~: No such file"],
    ['`/mnt/c/Users/Anna Maria Lee` and /mnt/c/Users/Anna Maria Lee/shop', '/home/anna', '`~` and ~/shop', 'c:/Users/Anna Maria Lee'],
    // What Linux itself prints, read on Windows, and prompts.
    ['bash: /home/lee/.bashrc: line 3, ~/.claude/projects/-home-lee-shop/x.jsonl and lee@DESKTOP-1:/srv$', 'C:/Users/anna', 'bash: ~/.bashrc: line 3, ~/.claude/projects/~/x.jsonl and ~:/srv$'],
    ["ls: cannot access 'C:/Program Files/Git/home/anna/shop'", 'C:/Users/Anna Lee', "ls: cannot access 'C:/Program Files/Git~/shop'"],
    ['anna@Annas-MacBook-Pro.local shop % npm i joanna@latest', '/Users/anna', '~ shop % npm i joanna@latest'],
    ['anna@192.168.1.5: Permission denied, anna@5CG1234ABC MINGW64, anna@1.2.3', '/home/anna', '~: Permission denied, ~ MINGW64, anna@1.2.3'],
    ['-rw-r--r--  1 anna  staff  1234 a.json\ndrwxr-xr-x+ 2 root anna 64 b\n1 anna 2', '/home/anna', '-rw-r--r--  1 ~  staff  1234 a.json\ndrwxr-xr-x+ 2 root ~ 64 b\n1 anna 2'],
    ['-rw-r--r-- 1 Anna Lee 197121 9 a.json', 'C:/Users/Anna Lee', '-rw-r--r-- 1 ~ 197121 9 a.json'],
    // Of Git Bash, read in WSL, where the first word alone is the name.
    ['-rw-r--r-- 1 anna lee 197121 9 a.json', '/home/anna', '-rw-r--r-- 1 ~ 197121 9 a.json', 'c:/Users/anna lee'],
    // Indented, in a sentence and in JSON.
    ['  -rw-r--r-- 1 anna staff 1 a, it shows drwxr-xr-x 2 root anna 64 b, {"stdout":"total 8\\n-rw-r--r-- 1 anna staff 1 a"}', '/home/anna', '  -rw-r--r-- 1 ~ staff 1 a, it shows drwxr-xr-x 2 root ~ 64 b, {"stdout":"total 8\\n-rw-r--r-- 1 ~ staff 1 a"}'],
    // Behind a line break as JSON writes it, and behind a colour.
    ['{"stdout":"done\\nanna@laptop:~/shop$ ls"} \u001b[01;32manna@laptop\u001b[00m:~$', '/home/anna', '{"stdout":"done\\n~:~/shop$ ls"} \u001b[01;32m~\u001b[00m:~$'],
    ['{"stdout":"total 4\\n/home/lee/shop"} \u001b[34m/home/lee', 'C:/Users/anna', '{"stdout":"total 4\\n~/shop"} \u001b[34m~'],
    [String.raw`{"stdout":"done\nC:\\Users\\Anna\\shop"}`, '/home/anna', String.raw`{"stdout":"done\n~\\shop"}`],
    [String.raw`Cannot find module 'C:\Program Files\Git\home\anna\x.js'`, 'C:/Users/Anna Lee', String.raw`Cannot find module 'C:\Program Files\Git~\x.js'`],
    // The prompt of Bash on a Mac, and the owner of a folder as Git on Windows names it.
    ['Annas-MacBook-Pro:my shop anna$ claude', '/Users/anna', '~$ claude'],
    ['is owned by:\n\tDESKTOP-1/anna (S-1-5-21-1)', 'C:/Users/anna', 'is owned by:\n\t~ (S-1-5-21-1)'],
    // In WSL without the folders of Windows in `PATH`.
    [String.raw`cd /mnt/c/Users/Anna\ Lee/shop; mv /mnt/c/Users/anna src/x`, '/home/anna', 'cd ~/shop; mv ~ src/x'],
    [String.raw`D:\Anna\shop and /d/Anna/shop`, String.raw`D:\Anna`, String.raw`~\shop and ~/shop`],
    // A letter in the wrong character set, and as JSON in ASCII has it.
    [String.raw`C:\Users\J` + '\ufffd' + String.raw`rg\shop, C:\Users\J` + '\u00c3\u00b6' + String.raw`rg\shop, C:\Users\J?rg\shop and "C:\\Users\\J\u00f6rg"`, 'C:/Users/J\u00f6rg', String.raw`~\shop, ~\shop, ~\shop and "~"`],
    // Languages that put no space behind it.
    [String.raw`C:\Users\annaに保存 C:\Users\anna에서`, 'C:/Users/anna', '~に保存 ~에서'],
    // Other folders, whose names only begin so.
    [String.raw`C:\Users\annaб C:\Users\annaé`, 'C:/Users/anna', String.raw`C:\Users\annaб C:\Users\annaé`],
    [String.raw`C:\Users\annabel C:\Users\anna-old C:\Users\anna.lee`, 'C:/Users/anna', String.raw`C:\Users\annabel C:\Users\anna-old C:\Users\anna.lee`],
    ['/home/a.b+c/x, /home/axb+c and /HOME/a.b+c', '/home/a.b+c', '~/x, /home/axb+c and /HOME/a.b+c'],
    ['/home/anna', '/', '/home/anna'],
  ]
  // What only looks like it stays on each system.
  const others = ['https://api.github.com/users/anna', "import { a } from '../users/service.ts'", 'file:///Users/annabel/a.ts', 'src/users/anna.ts', 'The user anna is signed in.']
  const homes = ['C:/Users/anna', '/Users/anna', '/home/anna']
  const kept = others.flatMap((text) => homes.map((home): (typeof cases)[number] => [text, home, text]))
  for (const [text, home, told, beside] of [...cases, ...kept]) expect([text, home, withoutHome(text, home, beside)]).toEqual([text, home, told])

  const desk = sit()
  const at = String.raw`It failed at C:\Users\anna\a.ts`
  const { text } = await issue(desk, { kind: 'report', line: at, where: at, what: at, expected: at })
  const all = [text, JSON.stringify(decoded(linkIn(shownIn(desk))))].join('\n')
  expect([all.includes('anna'), all.split('It failed at ~').length - 1]).toEqual([false, 8])
  // In WSL the name on Windows can be another one, which stands in `PATH`.
  const env = { HOME: '/home/anna', PATH: '/usr/bin:/mnt/c/Windows:/mnt/c/Users/Jan van Dijk/AppData/Local/Microsoft/WindowsApps' }
  const across = await issue(sit({ platform: 'linux', env }), { kind: 'report', line: 'a', where: 'b', what: 'At /mnt/c/Users/Jan van Dijk', expected: 'c' })
  expect(across.text).toContain('At ~\n')
})

// Drawn texts, for two laws: nothing of the account's name goes out in a path or a prompt, and a text without it stays as it is.

/** The last two are common words, and the last but two has no word of three letters. */
const accounts = ['anna', 'Felicitas', 'Anna Lee', 'Jan van Dijk', 'Anna Maria Lee', 'anna.lee', 'Jean-Luc', 'Bj\u00f6rn L\u00f6w', "Sean O'Brien", 'Jo', 'Mark', 'will power']
/** What a Linux takes as the name of an account. */
const inLinux = (account: string): string => (account.normalize('NFD').toLowerCase().split(' ')[0] ?? '').replace(/[^a-z.-]/g, '')
const dashed = (path: string): string => path.replace(/[^A-Za-z0-9]/g, '-')
const escaped = (path: string): string => path.replaceAll(/[\\ ']/g, '\\$&')
/** Each letter beyond ASCII as a program with the wrong character set prints it, and as one that writes JSON in ASCII alone. */
const damaged = (path: string): readonly string[] =>
  ['\ufffd', '?', '\u251c\u2562', '\\u00f6'].map((sign) => path.replace(/[^ -~]/g, sign)).filter((one) => one !== path)
/** Whoever sits there at computers named after them or not, and at an address. */
const promptsOf = (account: string): readonly string[] => {
  const own = inLinux(account).replace(/\W/g, '-')
  return ['DESKTOP-1', '5CG1234ABC', '192.168.1.5', `${own}-desktop`, `${own}s-MacBook-Pro.local`].map((host) => `${account}@${host}`)
}

/** Two lines of `ls -l`, one with whoever owns the file and one with their group. */
const listedOf = (name: string): readonly string[] => [`-rw-r--r-- 1 ${name} staff 12 a.json`, `drwxr-xr-x 2 root ${name} 64 b`]

/** A path below the home folder of Windows, by whatever wrote it, and the lines that name the account alone. */
function ofWindows(account: string): readonly string[] {
  const path = `C:\\Users\\${account}\\shop\\a.ts`
  const slashed = path.replaceAll('\\', '/')
  const inShell = slashed.replace('C:', '/c')
  const short = account.toUpperCase().normalize('NFD').replace(/[^A-Z]/g, '').slice(0, 6)
  return [
    ...[path, path.replaceAll('\\', '\\\\'), slashed, inShell, escaped(inShell), `/mnt${inShell}`, escaped(`/mnt${inShell}`)],
    ...[path.replaceAll('\\', ''), `C:\\Users\\${account}`, `C:\\Users\\${account.split(' ')[0] ?? ''}`, `/mnt/c/Users/${account}`],
    ...[`file:///${encodeURI(slashed)}`, `file://${encodeURI(`/mnt${inShell}`)}`, encodeURIComponent(path), encodeURIComponent(inShell)],
    ...[path.replace('C:', '..\\..'), `C:\\Users\\${short}~1\\AppData\\a.ts`],
    ...[`~\\.claude\\projects\\${dashed(`C:\\Users\\${account}\\shop`)}\\a.jsonl`, `/tmp/${dashed(`/mnt/c/Users/${account}/shop`)}/a.jsonl`],
    ...[`\\\\wsl.localhost\\Ubuntu\\mnt\\c\\Users\\${account}\\shop`, ...damaged(path), ...damaged(inShell)],
    ...[...promptsOf(account).map((prompt) => `${prompt} MINGW64 ~/shop`), ...listedOf(account), `DESKTOP-1/${account} (S-1-5-21-1)`],
  ]
}
/** The same for a home folder of Linux or macOS. */
const ofUnix = (home: string): readonly string[] => [
  ...[`${home}/shop/a.ts`, home, `file://${home}/a.ts`, encodeURIComponent(`${home}/shop`), `../..${home}/a.ts`],
  ...[`~/.claude/projects/${dashed(`${home}/shop`)}/a.jsonl`, ...promptsOf(home.split('/').at(-1) ?? '').map((prompt) => `${prompt}:~/shop$`)],
]
/** The lines that name an account of Linux or macOS alone, the last one the prompt of an older Mac. */
const byName = (name: string): readonly string[] => [...listedOf(name), `${name.replace(/\W/g, '-')}s-MacBook-Pro:shop ${name}$ claude`]
/** The last two are what Git Bash makes of a path before Linux gets it, and how a program of Windows prints that. */
const inWsl = (home: string): readonly string[] => [
  ...['\\\\wsl.localhost\\Ubuntu', '\\\\wsl$\\Ubuntu'].flatMap((host) => {
    const path = `${host}${home.replaceAll('/', '\\')}\\shop`
    return [path, path.replaceAll('\\', '\\\\'), path.replaceAll('\\', '/'), `C:/claude/${dashed(path)}/a.jsonl`]
  }),
  ...[`C:/Program Files/Git${home}/shop`, `C:\\Program Files\\Git${home.replaceAll('/', '\\')}\\shop`],
]

/** What stands around a path. */
const around: readonly ((path: string, other: string) => string)[] = [
  (path) => path,
  (path) => `It failed at ${path}: No such file`,
  (path) => `'${path}' is not recognized`,
  (path) => `{"cwd":"${path}","n":1}`,
  (path) => `Open \`${path}\` first`,
  (path) => `at load (${path}:12:3)`,
  (path) => `[${path}]>`,
  (path) => `${path}\nThen it stopped.`,
  (path) => `{"stdout":"done\\n${path}"}`,
  (path) => `\u001b[01;32m${path}\u001b[00m`,
  (path, other) => `cp ${path} ${other}`,
]

const harmless = [
  ...['It will not mark the user as done, 50 % & more.', 'markdown, goodwill and Leeds', 'annabel, Joanna and Johann'],
  ...['https://api.github.com/users/octocat/repos?per_page=100', 'https://a.example/home/page', "import { a } from '../users/service.ts'"],
  ...['D:\\src\\users\\list.ts', 'src/home/index.ts', '/usr/lib/node_modules/npm', '~/.claude/settings.json', 'C:\\Program Files\\Git'],
  ...['npm --root ./x', 'a@example.com', '{"a":"\\n%20\\u00e9"}', '\u4fdd\u5b58\u3067\u304d\u306a\u3044', 'git show HEAD~1:README.md'],
  ...['left-pad@https://registry.npmjs.org/x.tgz', 'loadShop@https://a.example/a.js:12:3', "Can't resolve '@/home/Hero'"],
]

/** Each word of a name, whole and as what is left of it without its letters beyond ASCII. */
const wordsOf = (account: string): readonly string[] =>
  [/[^\p{L}]+/u, /[^a-z]+/].flatMap((gap) => `${account} ${inLinux(account)}`.normalize('NFC').toLowerCase().split(gap)).filter((word) => word.length > 1)
const isLeft = (told: string, account: string): boolean => {
  const left = told.replace(/%[0-9a-f]{2}(?:%[0-9a-f]{2})*/gi, (codes) => decodeURIComponent(codes)).normalize('NFC').toLowerCase()
  return wordsOf(account).some((word) => left.includes(word))
}

/**
 * One account on one system: its home folder, with that of Windows beside it in WSL, and each path below them. The third is
 * also a WSL without the folders of Windows in `PATH`, where a name of Windows is known up to its first space.
 */
function seats(account: string) {
  const inHome = `/home/${inLinux(account)}`
  const onMac = `/Users/${inLinux(account)}`
  const both = [...ofWindows(account), ...inWsl(inHome)]
  const named = byName(inLinux(account))
  return [
    { home: `C:\\Users\\${account}`, beside: null, paths: [...both, ...ofUnix(inHome).filter((path) => !path.startsWith('..'))] },
    { home: inHome, beside: `C:/Users/${account}`, paths: [...ofUnix(inHome), ...named, ...both] },
    { home: inHome, beside: null, paths: [...ofUnix(inHome), ...named, `C:\\Users\\${inLinux(account)}\\shop`, `/mnt/c${onMac}/shop`] },
    { home: onMac, beside: null, paths: [...ofUnix(onMac), ...named] },
  ]
}

test("no drawn text holds a word of the account's name from a path or a prompt, and a harmless one stays sign for sign", () => {
  let state = 7
  const oneOf = <T>(some: readonly T[]): T => {
    state = (state * 48_271) % 2_147_483_647
    return some[state % some.length] as T
  }
  const found: string[] = []
  for (let number = 0; number < 1500; number += 1) {
    const account = oneOf(accounts)
    const { home, beside, paths } = oneOf(seats(account))
    const write = oneOf([(path: string) => path, (path: string) => path.normalize('NFD'), ...(home.startsWith('C:') ? [(path: string) => path.toUpperCase(), (path: string) => path.toLowerCase()] : [])])
    const text = oneOf(around)(write(oneOf(paths)), write(oneOf(paths)))
    const told = withoutHome(text, home, beside)
    if (isLeft(told, account)) found.push(`${home}: ${text} -> ${told}`)
    const kept = [oneOf(harmless), oneOf(harmless)].join(' ')
    const same = withoutHome(kept, home, beside)
    if (same !== kept) found.push(`${home}: ${kept} -> ${same}`)
  }
  expect([found.length, found.slice(0, 5)]).toEqual([0, []])
})

test('a key stands in neither the text nor the link, a problem of security gets the private address alone, and no wrong call gives a text', async () => {
  // Made up and put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const all = { line: key, where: key, what: `It said ${key}.`, expected: key }
  const desk = sit()
  const { text } = await issue(desk, { kind: 'report', ...all })
  const said = [text, JSON.stringify(decoded(linkIn(shownIn(desk))))].join('\n')
  expect([said.includes(key), said.includes(`It said ${secretStrings.removed}.`)]).toEqual([false, true])
  expect(text).toContain(secretStrings.notKept)
  // The answer has Claude repeat nothing, so they hear of it from the program.
  expect(shownIn(desk).at(-1)).toBe(secretStrings.notKept)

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
