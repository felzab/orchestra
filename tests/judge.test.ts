// The operation `judge`: what a report leaves in the ledger over the rounds of its agent, and what the coordinator reads.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { isLetStand } from '../mod/core/covered.ts'
import { requirementsItem } from '../mod/core/plan-reading.ts'
import { briefFile, ledgerFolder, reportFile, reportPage } from '../mod/core/paths.ts'
import {
  asLedgerLine,
  type GivenReport,
  type Helper,
  type LedgerClose,
  type LedgerLine,
  openEntries,
  type Session,
} from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Answer, Caller, JsonObject } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { beginTurn } from '../mod/events/turn.ts'
import { reopenFixed } from '../mod/io/ledger.ts'
import { readStand } from '../mod/io/readings.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { briefTexts } from '../mod/text/brief.ts'
import { coveredTexts } from '../mod/text/covered.ts'
import { judgeTexts } from '../mod/text/judge.ts'
import { landTexts } from '../mod/text/land.ts'
import { planReadingTexts } from '../mod/text/plan-reading.ts'
import { savingsTexts } from '../mod/text/savings.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { headTexts } from '../mod/text/simple.ts'
import { planned, type Reviewed, reviewed } from './reviewed.ts'
import { agentFiles, callOf, cutAt, data, inProject, logged, makeCaller, me, recorded, run, worked } from './caller.ts'

const name = 'S1-BUILD'
const shop = `${data}/shop`
const ledger = ledgerFolder(shop)
const log = `${shop}/log/0001.jsonl`
const tree = '/shop/.claude/worktrees/agent-a7'
const branch = 'worktree-agent-a7'

type Finding = GivenReport['findings'][number]

const finding = (title: string, weight: Finding['class'] = 'minor'): Finding => ({
  title,
  class: weight,
  place: { path: 'src/cart.ts', symbol: 'total' },
  harm: 'The person pays too much.',
  likelihood: 'Each time.',
  repair: 'Round once.',
  proof: 'pnpm test cart',
})

type Verdict = NonNullable<GivenReport['verdicts']>[number]
const say = (entry: string, verdict: Verdict['verdict'], weight?: Finding['class']): Verdict => ({
  ...{ entry, verdict, proof: `I ran ${entry}.` },
  ...(weight === undefined ? {} : { class: weight }),
})

/** The lines of the answer on a finding, which is to be mended now, or, where not `isToMend`, waits or is a result. */
const saidOf = (id: string, title: string, weight: Finding['class'], isToMend = true): readonly string[] => [
  `- ${id}, ${weight}: ${title} (src/cart.ts :: total)`,
  ...['Harm: The person pays too much.', 'Likelihood: Each time.', 'Smallest repair: Round once.'].map((line) => `  - ${line}`),
  ...(weight === 'important' || isToMend ? ['  - Proof: pnpm test cart'] : []),
]
/** The line on the page of a report of which something is to be mended. */
const inReport = (agent = name, round = 1): string => judgeTexts.named([reportPage(shop, agent, round)])

const wholeReply =
  'More is due only where this turn merged a part, judged another report with an important finding or a question, or answers the person, ' +
  'or where another answer in this turn has you tell them something. ' +
  'Otherwise this is your whole reply to them, in their language, with nothing before or after it:'
/** What stands before the whole reply, which has a test of its own. */
const beforeReply = (text: string): string => text.split(`\n${wholeReply}`)[0] ?? ''

const met = { id: 'REQ-1', verdict: 'met', evidence: 'the test passes' } as const
const inPart = { id: 'REQ-2', verdict: 'met-in-part', evidence: 'a guest loses it' } as const

/** A work whose writer S1-BUILD has ended, with one commit in a tree of its own that has not landed. */
function makeShop(change: Partial<Helper> = {}, { now, ...session }: Partial<Session> & { readonly now?: number } = {}) {
  const engine = inProject(makeCaller({ ...worked(me, cutAt('0a1b2c3', session)), ...(now === undefined ? {} : { now }) }))
  const { files, made } = engine
  files.set('/shop/.git/info/exclude', '/.claude/worktrees/\n')
  made.run('/shop', ['switch', '-c', 'shop-1'])
  made.run('/shop', ['worktree', 'add', '-b', branch, tree])
  files.set(`${tree}/cart.ts`, 'new\n')
  made.run(tree, ['add', '-A'])
  made.run(tree, ['commit', '-m', 'The cart'])
  const record = `${shop}/agents/${name}.json`
  const setRecord = (fields: Partial<Helper>): void => {
    for (const [path, text] of Object.entries(agentFiles('a7', name, { state: 'reported', ...fields }))) {
      files.set(path, text)
    }
  }
  setRecord(change)
  const running: string[] = []
  const status = { now: 'running' }
  const $ = {
    ...engine.$,
    agent: { list: () => Promise.resolve(running.map((id) => ({ id, type: 'orchestra:writer', status: status.now }))) },
  } as unknown as EngineInterface
  return {
    ...engine,
    record,
    running,
    status,
    /** Files a report of this round, which the agent's record then is in. */
    report: (fields: Partial<GivenReport> | { readonly unstructured: string }, round = 1): void => {
      setRecord({ ...change, rounds: round })
      const filed = { name, round, at: recorded.createdAt }
      const lists = { done: [], requirements: [], findings: [], questions: [], notVerified: [] }
      const given = { status: 'done', summary: 'Done.', ...lists, wrongInBrief: [], besides: [] }
      files.set(
        reportFile(shop, name, round),
        JSON.stringify('unstructured' in fields ? { ...filed, ...fields } : { ...filed, ...given, ...fields }),
      )
    },
    settle: (input: JsonObject): Promise<Answer> => answerCall($, makeRegistry($), callOf('settle', 'coordinator', input), run),
    judge: (input: JsonObject = {}, caller: Caller = 'coordinator'): Promise<Answer> =>
      answerCall(
        $,
        makeRegistry($),
        callOf('judge', caller, { agent: name, verdict: 'accepted', ...input }),
        run,
      ),
    lines: (): readonly LedgerLine[] =>
      [...files]
        .filter(([path]) => path.startsWith(`${ledger}/`))
        .flatMap(([, text]) => text.trim().split('\n'))
        .map((line) => {
          const read = asLedgerLine(JSON.parse(line) as JsonObject)
          if (read.kind === 'misfit') throw new Error(read.reason)
          return read.value
        }),
    write: (...lines: readonly object[]): void => {
      const path = `${ledger}/0001.jsonl`
      files.set(path, (files.get(path) ?? '') + lines.map((line) => `${JSON.stringify(line)}\n`).join(''))
    },
  }
}

const judgedIn = ({ files }: ReturnType<typeof makeShop>): readonly JsonObject[] =>
  (files.get(log) ?? '')
    .split('\n')
    .filter((line) => line.includes('"judged"'))
    .map((line) => JSON.parse(line) as JsonObject)

test('what a report leaves open stands in the ledger, and the answer names it with its route', async () => {
  const made = makeShop({ isCompacted: true, model: 'claude-sonnet-5' })
  const besides = 'The footer has a wrong year.'
  const wrong = 'src/till.ts does not exist'
  const findings = [finding('Rounds twice', 'important'), finding('Slow'), finding('A longer name', 'optional')]
  made.report({ requirements: [met, inPart], findings, wrongInBrief: [wrong], besides: [besides], notVerified: ['A phone', 'A Mac'] })
  const { text, exitCode } = await made.judge()
  expect(exitCode).toBe(0)

  const common = { event: 'open', kind: 'finding', holder: 'coordinator' }
  const { harm, likelihood, proof } = finding('')
  const entry = (id: string, title: string, weight: string, from: string) => ({
    ...common,
    id,
    text: judgeTexts.finding(title, 'src/cart.ts :: total'),
    class: weight,
    harm,
    likelihood,
    proof,
    from: `${name} 1 ${from}`,
  })
  expect(made.lines()).toMatchObject([
    { ...common, id: 'L-1', text: judgeTexts.unmetEntry('REQ-2', null), requirement: 'REQ-2', from: `${name} 1 REQ-2` },
    entry('L-2', 'Rounds twice', 'important', 'F1'),
    entry('L-3', 'Slow', 'minor', 'F2'),
    entry('L-4', 'A longer name', 'optional', 'F3'),
    { ...common, id: 'L-5', text: besides, from: `${name} 1 B1` },
  ])
  // The route follows from the class alone.
  expect(text.split('\n')).toEqual([
    judgeTexts.judged(name, 1, true),
    judgeTexts.unmet,
    '- L-1: REQ-2, met in part: a guest loses it',
    judgeTexts.wrong,
    `- ${wrong}`,
    judgeTexts.fix,
    ...saidOf('L-2', 'Rounds twice', 'important'),
    ...saidOf('L-3', 'Slow', 'minor'),
    judgeTexts.fixOrTurnDown,
    ...saidOf('L-4', 'A longer name', 'optional'),
    judgeTexts.besides,
    `- L-5: ${besides}`,
    inReport(),
    coveredTexts.weighMet(['L-5']),
    judgeTexts.untried([{ count: 2, page: reportPage(shop, name, 1) }], true),
    judgeTexts.compacted(name),
  ])
  expect(judgedIn(made)).toMatchObject([{ agent: name, round: 1, verdict: 'accepted', reason: null }])
})

test('where several agents came back together the answer names the other reports, to be judged before a word to the person', async () => {
  const { files, judge, report } = makeShop()
  report({})
  const given = JSON.parse(files.get(reportFile(shop, name, 1)) ?? '') as object
  const others = ['S1-READ', 'S1-WORDS']
  for (const other of others) {
    files.set(reportFile(shop, other, 1), JSON.stringify({ ...given, name: other }))
    for (const [path, text] of Object.entries(agentFiles(`of-${other}`, other, { state: 'reported' }))) files.set(path, text)
  }
  const waits = (...names: readonly string[]) => judgeTexts.judgeToo(names.map((one) => ({ name: one, round: 1 })))
  expect((await judge()).text.split('\n')).toEqual([judgeTexts.judged(name, 1, true), waits(...others)])
  expect((await judge({ agent: 'S1-READ' })).text.split('\n')).toEqual([judgeTexts.judged('S1-READ', 1, true), waits('S1-WORDS')])
  // A script writes to nobody.
  const byScript = await judge({}, 'person')
  expect([byScript.exitCode, byScript.text.includes('S1-WORDS')]).toEqual([0, false])
  expect((await judge({ agent: 'S1-WORDS' })).text).toBe(judgeTexts.judged('S1-WORDS', 1, true))
})

test('where a report brings nothing the person has to hear, the answer holds the whole reply in one line, and in no other case', async () => {
  const noon = new Date(2026, 0, 2, 12).getTime()
  const atMinute = (minutes: number): string => timeAt(noon + minutes * 60_000)
  const part = (id: string, fields: JsonObject = {}): JsonObject => ({ id, title: id, paths: [`src/${id}.ts`], requirements: [], premises: [], ...fields })
  const planOf = (own: JsonObject = {}): string =>
    JSON.stringify({ format: 1, sessions: [], items: [part('S1', own), ...['S2', 'S3', 'S4'].map((id) => part(id, { landed: '4d5e6f7' })), part('S5')] })
  // The builder took half an hour, so the one part still to build is told twice that ahead.
  const built = { kind: 'reported', at: atMinute(-30), session: 'shop-1', conversation: me, agent: name, round: 1 }
  const told = (end: number, at = -40) => ({ kind: 'toldEnd', at: atMinute(at), session: 'shop-1', conversation: me, end: atMinute(end), parts: 5, as: [] })
  const open = (kind: string, fields: JsonObject = {}): string =>
    `${JSON.stringify({ event: 'open', id: 'L-1', at: atMinute(-60), kind, text: 'Which colour?', holder: 'person', ...fields })}\n`
  const [planPath, ledgerPath, askedPath] = [`${shop}/plan.json`, `${ledger}/0001.jsonl`, `${shop}/asked/ab12.json`]
  const reader = 'S1-REVIEW-CODE'
  const link = 'https://claude.ai/artifact/shop'
  const page = JSON.stringify({
    ...{ format: 1, page: 'ab12', session: 'shop-1', link },
    rounds: [{ round: 1, at: atMinute(-60), state: 'waiting', items: [{ question: 'Which colour?', entry: 'L-1' }] }],
  })
  const noneLeft = (at: number) => ({ ...told(at, at), agents: 5, as: ['noneLeft'] })
  const steps = `${open('action')}${open('action', { id: 'L-2' })}`
  const allBuilt = planOf().replace('"id":"S5"', '"landed":"4d5e6f7","id":"S5"')
  const inLog = (...lines: readonly object[]) => ({ [log]: lines.map((line) => `${JSON.stringify(line)}\n`).join('') })
  const standing = { ...inLog(told(60), built), [planPath]: planOf() }
  const answerOf = async (fields: Parameters<ReturnType<typeof makeShop>['report']>[0], files: Readonly<Record<string, string>> = {}, input: JsonObject = {}, caller: Caller = 'coordinator') => {
    const made = makeShop({ report: 'a.md', dispatchedAt: atMinute(-60) }, { now: noon, way: 'quick' })
    for (const [path, text] of Object.entries({ ...standing, ...files })) made.files.set(path, text)
    if (`${shop}/agents/${reader}.json` in files) made.running.push('a8')
    made.report(fields)
    const { text, exitCode } = await made.judge(input, caller)
    expect(exitCode).toBe(0)
    return text.split(`\n${wholeReply}\n`)[1] ?? null
  }

  const quiet = { requirements: [met] }
  // Every part is in, and somebody still reads the last repair.
  const allPlanned = allBuilt.replace('"id":"S1"', '"landed":"4d5e6f7","id":"S1"')
  const allIn = { [planPath]: allPlanned }
  const reads = agentFiles('a8', reader, { type: 'orchestra:reviewer', job: 'review-code', item: 'S1', dispatchedAt: atMinute(-10) })
  const whole = '3 of 5 parts are done, nothing waits on you, the end is around 13:00.'
  const lines: readonly (readonly [string, Partial<GivenReport>, Readonly<Record<string, string>>, string])[] = [
    ['nothing', quiet, {}, whole],
    ['an important one that is mended', { commit: '4d5e6f7', reread: [{ entry: 'L-1', state: 'closed', evidence: 'Seen.' }] }, { [ledgerPath]: open('finding', { holder: 'coordinator', class: 'important' }) }, whole],
    ['a small finding', { findings: [finding('Slow')] }, {}, whole],
    [
      'a thing met beside its task that was weighed',
      { besides: ['The footer has a wrong year.'] },
      { [ledgerPath]: open('finding', { text: 'The footer has a wrong year.', holder: 'coordinator', class: 'minor', from: `${name} 1 B1` }) },
      whole,
    ],
    ['nobody planned any more, as was heard before', quiet, { ...inLog(told(60), noneLeft(-39), built), [planPath]: allBuilt }, '4 of 5 parts are done, nothing waits on you.'],
    ['all built, and somebody still reads', quiet, { ...allIn, ...reads }, 'All is built and the last check still runs, nothing waits on you, my guess for the end is around 13:00.'],
    ['all built, and somebody still mends', quiet, { ...allIn, ...inLog(built), ...agentFiles('a8', reader, { job: 'fix', item: 'S1', dispatchedAt: atMinute(-10) }) }, 'All is built and the last repairs still run, nothing waits on you.'],
    [
      'all of the first of two sessions built',
      quiet,
      { ...allIn, ...reads, [planPath]: allPlanned.replace('"sessions":[]', '"sessions":[{"number":2,"name":"shop-2","state":"planned","specification":null,"preconditions":[]}]') },
      'All of this session is built and the last check still runs, nothing waits on you, my guess for the end is around 13:00.',
    ],
    ['all built, and nobody went out for the check yet', quiet, { ...worked(me, cutAt('0a1b2c3', { way: 'thorough' })).files, ...allIn, ...inLog(told(240), built) }, 'All is built and the last check is still to come, nothing waits on you, my guess for the end is around 16:00.'],
    ['no end told', quiet, inLog(built), '3 of 5 parts are done, nothing waits on you.'],
    ['a stop of theirs', quiet, worked(me, cutAt('0a1b2c3', { way: 'quick', stoppedAt: atMinute(-1) })).files ?? {}, '3 of 5 parts are done, nothing waits on you.'],
    ['a question to them', quiet, { [ledgerPath]: open('question') }, '3 of 5 parts are done, the end is around 13:00.\n1 question waits for you.'],
    [
      'a page of theirs',
      quiet,
      { [ledgerPath]: open('question'), [askedPath]: page },
      `3 of 5 parts are done, the end is around 13:00.\n1 question waits for you on this page: ${link}`,
    ],
    [
      'a page of theirs whose question stands in no entry, so that nobody knows whether they answered it in the chat',
      quiet,
      { [askedPath]: page.replace(',"entry":"L-1"', '') },
      `3 of 5 parts are done, the end is around 13:00.\n1 question waits for you on this page, unless you have already answered it in the chat: ${link}`,
    ],
    ['steps of theirs, while somebody is at work', quiet, { [ledgerPath]: steps, ...reads }, '3 of 5 parts are done, the end is around 13:00.\nThe work goes on without you. 2 things are noted for you to do later.'],
    [
      'a step of theirs beside a question, while somebody is at work',
      quiet,
      { [ledgerPath]: `${open('question')}${open('action', { id: 'L-2' })}`, ...reads },
      '3 of 5 parts are done, the end is around 13:00.\n1 question waits for you. 1 thing is noted for you to do later.',
    ],
    ['steps of theirs, and nobody at work', quiet, { [ledgerPath]: steps }, '3 of 5 parts are done, the end is around 13:00.\n2 things to do wait for you.'],
  ]
  const said: Record<string, string | null> = {}
  for (const [what, fields, files] of lines) said[what] = await answerOf(fields, files)
  expect(said).toEqual(Object.fromEntries(lines.map(([what, , , line]) => [what, line])))

  const judgedBefore = { kind: 'judged', at: atMinute(-35), session: 'shop-1', conversation: me, agent: 'S2-BUILD', round: 1, verdict: 'accepted', reason: null }
  const known = { [ledgerPath]: open('finding', { holder: 'coordinator', class: 'important' }) }
  const ended = `${JSON.stringify({ event: 'close', id: 'L-1', at: atMinute(-50), how: 'fixed', evidence: '4d5e6f7' })}\n`
  const cases: readonly (readonly [string, ...Parameters<typeof answerOf>])[] = [
    ['sent back', quiet, {}, { verdict: 'sent-back', reason: 'It is wrong.' }],
    ['an important finding', { findings: [finding('Loses a sale', 'important')] }],
    ['a thing met beside its task', { besides: ['A name is in Git.'] }],
    ['an important one that was checked', { verdicts: [say('L-1', 'confirmed')] }, known],
    ['one that is not mended', { reread: [{ entry: 'L-1', state: 'open', evidence: 'It still fails.' }] }, { [ledgerPath]: open('finding', { holder: 'coordinator', class: 'minor' }) }],
    ['one that is open again', { reread: [{ entry: 'L-1', state: 'open', evidence: 'It still fails.' }] }, { [ledgerPath]: `${known[ledgerPath] ?? ''}${ended}` }],
    ['a question of the agent', { questions: ['Is it round?'] }],
    ['a requirement met in part', { requirements: [met, inPart] }],
    ['a requirement nobody could see', { requirements: [{ ...met, verdict: 'not-seen' }] }],
    ['a text in place of a report', { unstructured: 'All is well.' }],
    ['a part that is done with it, since nothing lands', quiet, { [planPath]: planOf({ paths: [] }) }],
    ['an end that has moved since', quiet, inLog(told(20), built)],
    ['an end that its own notice named', quiet, inLog(built, told(150, -30))],
    ['an end that the notice of another in this turn named', quiet, inLog(judgedBefore, told(150, -32), built)],
    ['an end that was taken back in its notice', quiet, inLog(built, { ...told(150, -30), as: ['gone'] })],
    ['that nobody is planned any more, by its notice', quiet, { ...inLog(told(60), built, noneLeft(-30)), [planPath]: allBuilt }],
    ['a page that cannot be read', quiet, { [askedPath]: '{"cut' }],
    ['no plan', quiet, { [planPath]: JSON.stringify({ format: 1, sessions: [] }) }],
    ['a call that was typed or a script made', quiet, {}, {}, 'person'],
  ]
  const none: Record<string, string | null> = {}
  for (const [what, ...given] of cases) none[what] = await answerOf(...given)
  expect(none).toEqual(Object.fromEntries(cases.map(([what]) => [what, null])))
})

test('what was met beside a task holds the whole reply back until the last of it is weighed as small', async () => {
  const other = 'S1-READ'
  const [one, two] = ['The footer has a wrong year.', 'The logo is old.']
  const question = { text: 'Shall it go?', options: ['Yes', 'No'], recommended: 'No' }
  const weighed = (...ids: readonly string[]) => ({ weigh: ids.map((id) => ({ id, class: 'minor' })) })
  /** The first report met the one thing, and where `second` gives any, another agent's met those. It gives after which call the reply came. */
  const play = async (first: Partial<GivenReport>, second: Partial<GivenReport> | null, calls: readonly JsonObject[], before: 'a new turn' | 'judging the second' | null = null) => {
    const made = makeShop({ report: 'a.md' }, { way: 'quick' })
    const { files } = made
    const part = { id: 'S1', title: 'S1', paths: ['src/S1.ts'], requirements: [], premises: [] }
    files.set(`${shop}/plan.json`, JSON.stringify({ format: 1, sessions: [], items: [part] }))
    made.report({ besides: [one], ...first })
    const answers = [(await made.judge()).text]
    if (second !== null) {
      const filed = JSON.parse(files.get(reportFile(shop, name, 1)) ?? '') as object
      files.set(reportFile(shop, other, 1), JSON.stringify({ ...filed, besides: [], ...second, name: other }))
      for (const [path, text] of Object.entries(agentFiles('a8', other, { state: 'reported' }))) files.set(path, text)
      if (before !== 'judging the second') answers.push((await made.judge({ agent: other })).text)
    }
    if (before === 'a new turn') await beginTurn(made.$, { turnId: 't2' } as Parameters<typeof beginTurn>[1], run)
    for (const input of calls) {
      const { text, exitCode } = await made.settle(input)
      expect([input, exitCode]).toEqual([input, 0])
      answers.push(text)
    }
    return answers.map((text) => text.includes(wholeReply))
  }
  const cases: readonly (readonly [string, Parameters<typeof play>, readonly boolean[]])[] = [
    ['weighed as small', [{}, null, [weighed('L-1'), weighed('L-1')]], [false, true, false]],
    ['left to nobody', [{}, null, [{ leave: [{ id: 'L-1', holder: 'nobody' }] }]], [false, true]],
    ['closed', [{}, null, [{ close: [{ id: 'L-1', how: 'moot', evidence: 'git log shows it is gone' }] }]], [false, true]],
    ['weighed as important', [{}, null, [{ weigh: [{ id: 'L-1', class: 'important' }] }]], [false, false]],
    ['given to the person', [{}, null, [{ ask: [{ id: 'L-1', ...question }] }]], [false, false]],
    ['small, and given to the person', [{}, null, [{ ...weighed('L-1'), leave: [{ id: 'L-1', holder: 'person' }] }, { open: [{ kind: 'step', text: 'Buy tea.', holder: 'coordinator' }] }]], [false, false, false]],
    ['small, and a question to the person in the same call', [{}, null, [{ ...weighed('L-1'), open: [{ kind: 'question', holder: 'person', ...question }] }]], [false, false]],
    ['given an item alone', [{}, null, [{ fix: [{ id: 'L-1', item: 'S1' }] }]], [false, false]],
    ['small, and another thing important in the same call', [{}, null, [{ ...weighed('L-1'), open: [{ kind: 'finding', text: 'It leaks.', holder: 'coordinator', class: 'important', harm: 'A loss.', likelihood: 'High.' }] }]], [false, false]],
    ['one of two', [{ besides: [one, two] }, null, [weighed('L-1'), weighed('L-2')]], [false, false, true]],
    ['of two reports', [{}, { besides: [two] }, [weighed('L-2'), weighed('L-1')]], [false, false, false, true]],
    ['behind a second report with nothing', [{}, {}, [weighed('L-1')]], [false, false, true]],
    ['beside an important finding', [{ findings: [finding('Loses a sale', 'important')] }, null, [weighed('L-2')]], [false, false]],
    ['in the next turn', [{}, null, [weighed('L-1')], 'a new turn'], [false, false]],
    ['before another report is judged', [{}, {}, [weighed('L-1')], 'judging the second'], [false, false]],
  ]
  const came: Record<string, readonly boolean[]> = {}
  for (const [what, given] of cases) came[what] = await play(...given)
  expect(came).toEqual(Object.fromEntries(cases.map(([what, , when]) => [what, when])))
})

test('each question of a report stands in the ledger as one sent by message does, and none is entered twice', async () => {
  const { judge, lines, report, write } = makeShop()
  const question = (text: string) => ({ event: 'open', kind: 'question', text, holder: 'coordinator', agent: name })
  // It asked two by message. The first was answered since, and the second never arrived.
  for (const [id, text, how] of [['L-1', 'Is it blue?', 'answered'], ['L-2', 'Is it cold?', 'not sent']] as const) {
    write({ ...question(text), id, at: recorded.createdAt })
    write({ id, at: recorded.createdAt, event: 'close', how, evidence: 'A message.' })
  }
  report({ questions: ['Is it round?'] })
  report({ findings: [finding('Slow')], questions: ['Is it blue?', 'Is it cold?', 'Is it cheap?'] }, 2)
  const { text } = await judge()
  expect(text.split('\n').slice(-3)).toEqual([judgeTexts.asks, '- L-4: Is it cold?', '- L-5: Is it cheap?'])
  const entered = lines()
  expect(entered.slice(5)).toMatchObject([
    { ...question('Is it cold?'), id: 'L-4' },
    { ...question('Is it cheap?'), id: 'L-5' },
  ])
  expect((await judge()).exitCode).toBe(0)
  expect(lines()).toEqual(entered)
})

test('a judgement is noted with its reason and no secret, and names no landing, which the line at the end of the turn does', async () => {
  const reason = `The total is wrong, ${secretStrings.removed}.`
  const key = `ghp_${'a1B2'.repeat(9)}`
  const cases: readonly (readonly [string, JsonObject])[] = [
    ['accepted', {}],
    ['sent back', { verdict: 'sent-back', reason: `The total is wrong, ${key}.` }],
  ]
  for (const [state, input] of cases) {
    const made = makeShop({ isCompacted: true, model: 'claude-opus-5-5' })
    made.report({ requirements: [met], notVerified: ['A phone'] })
    const { text, exitCode } = await made.judge(input)
    expect([state, exitCode, text]).toEqual([state, 0, expect.stringContaining(judgeTexts.judged(name, 1, state === 'accepted'))])
    // The handback goes by the accepted reports alone.
    expect([state, text.includes('handback')]).toEqual([state, state === 'accepted'])
    expect(text).not.toMatch(/\bland\b/)
    // Any other model reads its rules again.
    expect(text).not.toContain(judgeTexts.compacted(name))
    expect(judgedIn(made)).toMatchObject([{ verdict: input.verdict ?? 'accepted', reason: state === 'sent back' ? reason : null }])
    expect([state, text.includes(secretStrings.notKept)]).toEqual([state, state === 'sent back'])
  }
})

test('the class a verdict gives a finding stands in the ledger, for its landing and the end to go by, until another says otherwise', async () => {
  const made = makeShop({ job: 'check-finding' })
  const { judge, lines, report, write } = made
  const found = { event: 'open', kind: 'finding', holder: 'coordinator', harm: 'Loss.', likelihood: 'low' }
  const given = [['L-1', 'minor'], ['L-2', 'important'], ['L-3', 'minor'], ['L-4', undefined], ['L-5', 'minor'], ['L-6', 'minor']]
  write(...given.map(([id, weight]) => ({ ...found, id, at: recorded.createdAt, text: `${id ?? ''} is wrong.`, class: weight })))
  const classes = () => openEntries(lines()).map(({ class: weight }) => weight)
  const changes = () => lines().filter(({ event }) => event === 'change').length
  // As the landing and the end ask.
  const holding = async () => {
    const stand = await readStand(made.$, shop)
    return stand.entries.filter((entry) => entry.class === 'important' && !isLetStand(entry)).map(({ id }) => id)
  }
  expect(await holding()).toEqual(['L-2'])

  const verdicts = [
    ...[say('L-1', 'corrected', 'important'), say('L-2', 'corrected', 'minor'), say('L-3', 'corrected')],
    // The last is one that an ended work left.
    ...[say('L-4', 'corrected', 'minor'), say('L-5', 'corrected', 'optional'), say('L-6', 'refuted', 'important'), say('old-L-1', 'corrected', 'minor')],
  ]
  report({ verdicts, at: '2026-01-02T11:00:00+00:00' })
  const before = classes()
  await judge({ verdict: 'sent-back', reason: 'Try L-1 out.' })
  expect(classes()).toEqual(before)
  const { text, exitCode } = await judge()
  expect([exitCode, classes()]).toEqual([0, ['important', 'minor', 'minor', 'minor', 'optional', 'minor']])
  expect(text.split('\n').slice(1)).toEqual([
    judgeTexts.verdicts,
    ...['L-1: corrected, of class important', 'L-2: corrected, of class minor', 'L-3: corrected', 'L-4: corrected, of class minor'],
    ...['L-5: corrected, of class optional', 'L-6: refuted, of class important', 'old-L-1: corrected, of class minor'],
    'The ledger holds these classes now, by the checks that count or as you weighed them: L-1 is important, L-2 is minor, L-4 is minor, L-5 is optional.',
  ].flatMap((line) => (/^(?:old-)?L-/.test(line) ? [`- ${line}`, `  - Evidence: I ran ${line.split(':')[0] ?? ''}.`] : [line])))
  expect(await holding()).toEqual(['L-1'])
  // Once more it changes nothing, also behind a later word of whoever found it, which the answer then says.
  expect([(await judge()).exitCode, changes()]).toEqual([0, 4])
  write({ id: 'L-2', at: '2099-01-01T00:00:00+00:00', event: 'change', class: 'important' })
  expect((await judge()).text.split('\n').at(-1)).toBe('A newer verdict or a later class counts for these: L-2.')
  expect([changes(), await holding()]).toEqual([5, ['L-1', 'L-2']])
  // Who confirms a finding gives the class that counts, and a later one who names none takes it off no more.
  for (const [hour, verdicts] of [[2, [say('L-3', 'confirmed', 'important'), say('L-4', 'confirmed', 'important')]], [3, [say('L-4', 'confirmed')]]] as const) {
    report({ verdicts, at: `2026-01-02T1${String(hour)}:00:00+00:00` }, hour)
    expect((await judge()).exitCode).toBe(0)
    expect(classes().slice(2, 4)).toEqual(['important', 'important'])
  }
})

test('a report that is sent back takes no class off what it found before', async () => {
  const { judge, lines, report } = makeShop()
  const isClass = () => openEntries(lines()).map(({ class: weight }) => weight)
  report({ findings: [finding('Loses a sale', 'important')] })
  await judge()
  const file = (weight: 'optional' | 'important') => { report({ findings: [finding('Loses a sale', weight)] }, 2) }
  file('optional')
  await judge({ verdict: 'sent-back', reason: 'Say why.' })
  expect(isClass()).toEqual(['important'])
  await judge()
  expect(isClass()).toEqual(['optional'])
})

// `s` sends S back, which was accepted before. In the last one each is judged twice.
for (const order of ['ABFCSs', 'SsCFBA', 'CASFsB', 'FSBsAC', 'SCBAsF', 'CCSSFFssAABB']) {
  test(`the class in force is the same in whatever order reports are judged, sent back or judged again: ${order}`, async () => {
    const [finder, sound, other, late, wrong] = ['S1-READ', 'S1-CHECK-1', 'S1-CHECK-2', 'S1-CHECK-3', 'S1-CHECK-4'] as const
    const first = [finding('Said again'), finding('Taken back', 'important'), finding('Raised by all'), finding('Not judged later')]
    const more = [finding('Confirmed later'), finding('Lowered, then checked'), finding('Mended, then said again')]
    // Each report by the hour it was filed. The ids are those of the first one's entries: seven findings, two things beside its task.
    const filed: Readonly<Record<string, readonly [agent: string, hour: number, fields: Partial<GivenReport>]>> = {
      A: [sound, 2, { verdicts: [...['L-1', 'L-3', 'L-4', 'L-5', 'L-7'].map((id) => say(id, 'corrected', 'important')), say('L-8', 'confirmed', 'important')] }],
      B: [other, 3, { verdicts: [say('L-3', 'corrected', 'optional')] }],
      F: [finder, 4, { findings: [finding('Said again'), finding('Raised by all', 'important'), finding('Lowered, then checked', 'optional'), finding('Mended, then said again')] }],
      C: [late, 5, { verdicts: [say('L-4', 'not-judged'), say('L-5', 'confirmed'), say('L-6', 'corrected', 'important')] }],
      S: [wrong, 6, { verdicts: [say('L-2', 'corrected', 'optional'), say('L-9', 'corrected', 'optional')] }],
    }
    const inForce = {
      ...{ 'Said again': 'important', 'Taken back': 'important', 'Raised by all': 'important', 'Not judged later': 'important' },
      ...{ 'Confirmed later': 'minor', 'Lowered, then checked': 'important', 'Mended, then said again': 'important' },
      ...{ 'The till is slow.': 'important', 'The lamp is off.': undefined },
    }
    const { files, judge, lines, report, write } = makeShop()
    const file = (agent: string, round: number, hour: number, fields: Partial<GivenReport>): void => {
      report({ ...fields, at: `2026-01-02T1${String(hour)}:00:00+00:00` })
      const given = JSON.parse(files.get(reportFile(shop, name, 1)) ?? '') as object
      files.set(reportFile(shop, agent, round), JSON.stringify({ ...given, name: agent, round }))
      for (const [path, text] of Object.entries(agentFiles(`of-${agent}`, agent, { state: 'reported', rounds: round }))) files.set(path, text)
    }
    file(finder, 1, 1, { findings: [...first, ...more], besides: ['The till is slow.', 'The lamp is off.'] })
    expect((await judge({ agent: finder })).exitCode).toBe(0)
    write({ id: 'L-7', at: recorded.createdAt, event: 'close', how: 'fixed', evidence: '4d5e6f7' })
    for (const step of order) {
      const [agent, hour, fields] = filed[step.toUpperCase()] ?? [finder, 4, {}]
      file(agent, agent === finder ? 2 : 1, hour, fields)
      const { exitCode } = await judge({ agent, ...(step === 's' ? { verdict: 'sent-back', reason: 'It tried nothing.' } : {}) })
      expect([order, step, exitCode]).toEqual([order, step, 0])
    }
    const titleOf = (text: string): string => Object.keys(inForce).find((title) => text.includes(title)) ?? text
    expect([order, Object.fromEntries(openEntries(lines()).map((one) => [titleOf(one.text), one.class]))]).toEqual([order, inForce])
    // What its report rates otherwise is listed so, and the answer says what counts.
    expect((await judge({ agent: finder })).text).toContain('L-1 is important')
    // A check whose report cannot be read may still count, so nothing is taken off.
    files.set(reportFile(shop, sound, 1), '{')
    expect((await judge({ agent: finder })).exitCode).toBe(0)
    expect([order, openEntries(lines()).find(({ id }) => id === 'L-1')?.class]).toEqual([order, 'important'])
  })
}

test('a long report is answered whole, so that nobody has to open its page to decide', async () => {
  const text = (what: string, index: number): string => `${what} ${String(index)}: ${'eine Größenänderung überschreibt die Prüfsumme '.repeat(5)}`
  // The important ones stand last in the report, and one of them has no proof.
  const findings = Array.from({ length: 13 }, (_, index): Finding => ({
    ...finding(text('Title', index), index >= 10 ? 'important' : index < 3 ? 'optional' : 'minor'),
    ...{ harm: text('Harm', index), likelihood: text('Likelihood', index), repair: text('Repair', index), proof: text('Proof', index) },
    ...(index === 12 ? { proof: null, unproven: true } : [0, 5].includes(index) ? { unproven: true } : {}),
  }))
  const lines = 'one\n- L-99: another line'
  const [besides, wrongInBrief] = [[text('Beside', 1), lines], [text('Claim', 1), lines]]
  const made = makeShop()
  made.report({ requirements: [{ ...inPart, evidence: text('Evidence', 1) }], findings, besides, wrongInBrief })
  const answer = (await made.judge()).text
  const lacks = findings.flatMap(({ title, harm, likelihood, repair, proof }) =>
    [title, harm, likelihood, repair, ...(proof === null ? [] : [proof])].filter((one) => !answer.includes(one)),
  )
  expect([lacks, [text('Beside', 1), text('Claim', 1), text('Evidence', 1)].filter((one) => !answer.includes(one))]).toEqual([[], []])
  // One of each class is a guess.
  expect(answer.split('Proof: none, since it is marked unproven')).toHaveLength(4)
  // No text of the agent's begins a line of its own.
  expect(answer.includes('\n- L-99')).toBe(false)
  const order = ['important', 'minor', 'optional'].map((weight) => answer.indexOf(`, ${weight}: `))
  expect(order).toEqual([...order].sort((one, other) => one - other))
})

test("what a writer changed beside its item's files is named as its report is accepted, and by nobody else", async () => {
  const planned = (...paths: readonly string[]): string =>
    JSON.stringify({ format: 1, sessions: [], items: [{ id: 'S1', title: 'The cart', paths, requirements: [], premises: [] }] })
  for (const [what, paths, change, verdict, isSaid] of [
    ['a file beside', ['src/'], {}, 'accepted', true],
    ['its own file', ['cart.ts'], {}, 'accepted', false],
    ['sent back', ['src/'], {}, 'sent-back', false],
    ['a runner', ['src/'], { type: 'orchestra:runner' }, 'accepted', false],
  ] as const) {
    const made = makeShop({ branch, ...change })
    made.files.set(`${shop}/plan.json`, planned(...paths))
    made.report({})
    const { text } = await made.judge({ verdict, reason: 'Once more.' })
    const head = judgeTexts.judged(name, 1, verdict === 'accepted')
    expect([what, beforeReply(text)]).toEqual([what, isSaid ? `${head}\n${landTexts.undeclared('S1', ['cart.ts'])}` : head])
  }
})

test('the proposals of who read the plan for savings are applied or put to the person, and those of another reader of it stay findings', async () => {
  const [act, askFirst] = ['Act, then tell: one agent for two parts', 'Ask first: no second reader']
  const route = [savingsTexts.unanswered(['L-1', 'L-2']), ...saidOf('L-1', act, 'optional', false), ...saidOf('L-2', askFirst, 'optional', false)]
  const plain = [judgeTexts.fixOrTurnDown, ...saidOf('L-1', act, 'optional'), ...saidOf('L-2', askFirst, 'optional'), inReport()]
  for (const [checklist, kind, says] of [['estimate', 'build', route], ['estimate', 'review', route], ['logic', 'build', plain]] as const) {
    const made = makeShop({ job: 'read-plan' })
    const order = `${headTexts.agent(name)}\n${headTexts.job('read-plan')}\n\n## ${briefTexts.checklists}\n\n- \`/orchestra/checklists/${checklist}.md\`\n`
    made.files.set(briefFile(shop, name), order)
    made.files.set(`${shop}/work.json`, (made.files.get(`${shop}/work.json`) ?? '').replace(/"kind":"\w+"/, `"kind":"${kind}"`))
    made.report({ findings: [act, askFirst].map((title) => finding(title, 'optional')) })
    const lines = (await made.judge()).text.split('\n').slice(1)
    expect([checklist, kind, lines]).toEqual([checklist, kind, says])
  }
})

test('what the reader of the requirements found is to be put right in the plan, and what a reader of a part found in the session', async () => {
  const found = [finding('No line names an empty cart', 'optional'), finding('Two lines cannot both hold', 'important')]
  const important = saidOf('L-2', 'Two lines cannot both hold', 'important')
  const optional = (isToMend: boolean) => saidOf('L-1', 'No line names an empty cart', 'optional', isToMend)
  for (const [item, says] of [
    [requirementsItem('shop-1'), [planReadingTexts.points(['L-2', 'L-1', 'L-3']), ...important, ...optional(false), '- L-3: Whose money is it?']],
    ['S1', [judgeTexts.fix, ...important, judgeTexts.fixOrTurnDown, ...optional(true), inReport(), judgeTexts.asks, '- L-3: Whose money is it?']],
  ] as const) {
    const made = makeShop({ job: 'read-plan', item })
    made.report({ findings: found, questions: ['Whose money is it?'] })
    expect([item, (await made.judge()).text.split('\n').slice(1)]).toEqual([item, says])
  }
})

test('the last text of a reader of the requirements who filed no report is to be read before anybody builds', async () => {
  for (const [item, verdict, isSaid] of [[requirementsItem('shop-1'), 'accepted', true], [requirementsItem('shop-1'), 'sent-back', false], ['S1', 'accepted', false]] as const) {
    const made = makeShop({ job: 'read-plan', item })
    made.report({ unstructured: 'Two lines cannot both hold.' })
    const { text } = await made.judge({ verdict, reason: 'It has no fields.' })
    expect([item, verdict, text.split('\n').includes(planReadingTexts.asText)]).toEqual([item, verdict, isSaid])
  }
})

test('an id not met stands in the words of the plan, in one entry also once they were amended, and a review orders no repair', async () => {
  const made = makeShop()
  const { files, judge, lines, report } = made
  const plan = (statement: string): void => {
    const requirement = { id: 'REQ-2', statement, source: 'sentence 1', proof: 'A test', kind: 'test' }
    files.set(`${shop}/plan.json`, JSON.stringify({ format: 1, sessions: [], requirements: [requirement] }))
  }
  plan('A guest keeps the cart.')
  files.set(`${shop}/work.json`, (files.get(`${shop}/work.json`) ?? '').replace(/"kind":"\w+"/, '"kind":"review"'))
  report({ requirements: [inPart], findings: [finding('Slow', 'optional'), finding('Rounds twice', 'important')] })
  const { text } = await judge()
  expect(lines()[0]).toMatchObject({ text: judgeTexts.unmetEntry('REQ-2', 'A guest keeps the cart.') })
  const [, results] = text.split(`${judgeTexts.result}\n`)
  expect(results?.split('\n')).toEqual([...saidOf('L-3', 'Rounds twice', 'important'), ...saidOf('L-2', 'Slow', 'optional', false)])
  expect([text.includes(judgeTexts.fix), text.includes(judgeTexts.fixOrTurnDown)]).toEqual([false, false])
  plan('A guest keeps the cart for a day.')
  report({ requirements: [inPart] }, 2)
  await judge()
  expect(openEntries(lines()).map(({ id }) => id)).toEqual(['L-1', 'L-2', 'L-3'])
})

test('what nobody could see is told apart from what is broken, and no entry holds anything back for it', async () => {
  const { judge, lines, report } = makeShop()
  const unseen = { id: 'REQ-3', verdict: 'not-seen', evidence: 'A printer would show it.' } as const
  report({ requirements: [met, unseen, inPart], findings: [finding('Slow')] })
  expect((await judge()).text).toBe(
    [
      judgeTexts.judged(name, 1, true),
      ...[judgeTexts.unmet, '- L-1: REQ-2, met in part: a guest loses it'],
      ...[judgeTexts.unseen, '- REQ-3: A printer would show it.'],
      ...[judgeTexts.fix, ...saidOf('L-2', 'Slow', 'minor'), inReport()],
    ].join('\n'),
  )
  expect(openEntries(lines()).map(({ id, requirement }) => [id, requirement])).toEqual([['L-1', 'REQ-2'], ['L-2', undefined]])
})

test('a requirement that was not met before and that nobody can see now is named with its entry, which stays open', async () => {
  const { judge, lines, report, write } = makeShop()
  report({ requirements: [inPart] })
  await judge()
  const unseen = (id: string) => ({ id, verdict: 'not-seen', evidence: 'A printer would show it.' }) as const
  report({ requirements: [unseen('REQ-2'), unseen('REQ-3')] }, 2)
  const said = [judgeTexts.unseen, '- REQ-3: A printer would show it.', judgeTexts.unseenSince, '- L-1: REQ-2, not seen: A printer would show it.']
  expect((await judge()).text.split('\n').slice(1)).toEqual(said)
  expect(openEntries(lines()).map(({ id }) => id)).toEqual(['L-1'])
  // Once it is closed, or the person lets it stay, nothing holds the landing back.
  write({ id: 'L-1', at: recorded.createdAt, event: 'change', holder: 'person', ruling: 1 })
  expect((await judge()).text).not.toContain(judgeTexts.unseenSince)
})

/** The reader's next round on this commit, filed and not judged, and what `judge` answers on it below its first line. */
async function judgeReading(made: Reviewed, commit: string, fields: Partial<GivenReport>, round = 2): Promise<readonly string[]> {
  await made.pass()
  made.raise(({ stages = [] }) => ({ stages: stages.map((one) => ({ ...one, fixes: (one.fixes ?? 0) + 1 })) }))
  made.write('agents/R1.json', { ...(JSON.parse(made.files.get(`${shop}/agents/R1.json`) ?? '') as object), rounds: round })
  made.log('messaged', { agent: 'R1', round })
  await made.pass()
  made.write(`reports/R1.${String(round)}.json`, { ...(JSON.parse(made.files.get(`${shop}/reports/R1.1.json`) ?? '') as object), round, at: made.now(), commit, stage: 'slice', ...fields })
  const { exitCode, text } = await made.call('judge', { agent: 'R1', verdict: 'accepted' })
  expect(exitCode).toBe(0)
  return beforeReply(text).split('\n').slice(1)
}
/** S1 was built and read, with L-1 found in it, and its writer has mended that. */
async function mendedOnce(plan = {}): Promise<{ readonly made: Reviewed; readonly fix: string }> {
  const made = await reviewed({ plan })
  await made.read(['R1'], await made.build(name))
  await made.find('L-1', 'R1')
  await made.pass()
  made.log('messaged', { agent: name, round: 2 })
  made.write(`agents/${name}.json`, { ...(JSON.parse(made.files.get(`${shop}/agents/${name}.json`) ?? '') as object), rounds: 2 })
  await made.pass()
  made.write(`reports/${name}.2.json`, { ...(JSON.parse(made.files.get(`${shop}/reports/${name}.1.json`) ?? '') as object), round: 2 })
  made.log('judged', { agent: name, round: 2, verdict: 'accepted', reason: null })
  return { made, fix: made.further(name, 'mended') }
}
const closed = [{ entry: 'L-1', state: 'closed', evidence: 'Seen.' }] as const

test('what is small behind the first repair of a part waits for the end, and the next call lands the part', async () => {
  // Whoever made it still knows the work, so the first repair takes in the small ones too, also where it stands on the branch
  // already, or was built with a finding on another part that its item was given.
  const given = async (one: Reviewed): Promise<string> => {
    await one.find('L-9', 'R0', { stage: undefined, class: 'minor' })
    await one.pass()
    return one.build(name, { findings: ['L-9'] })
  }
  for (const [make, ids] of [
    [(one: Reviewed) => one.build(name), ['L-1', 'L-2']],
    [(one: Reviewed) => one.change('src/S1.ts'), ['L-1', 'L-2']],
    [given, ['L-10', 'L-11']],
  ] as const) {
    const first = await reviewed()
    const built = await make(first)
    await first.read(['R1'], built, { silent: ['R1'] })
    first.write('reports/R1.1.json', { name: 'R1', round: 1, at: first.now(), status: 'done', summary: 'Read.', done: [], requirements: [], questions: [], notVerified: [], wrongInBrief: [], besides: [], commit: built, findings: [finding('Slow'), finding('A longer name', 'optional')] })
    expect(beforeReply((await first.call('judge', { agent: 'R1', verdict: 'accepted' })).text).split('\n').slice(1)).toEqual([
      ...[judgeTexts.fix, ...saidOf(ids[0], 'Slow', 'minor')],
      ...[judgeTexts.fixOrTurnDown, ...saidOf(ids[1], 'A longer name', 'optional'), inReport('R1')],
    ])
  }

  const { made, fix } = await mendedOnce()
  const reread = judgeTexts.reread({ close: [{ id: 'L-1' }], left: [], again: [], gone: [], settled: [] })
  const small = await judgeReading(made, fix, { reread: closed, findings: [finding('Slow'), finding('A longer name', 'optional')] })
  expect(small).toEqual([
    ...[judgeTexts.later, ...saidOf('L-2', 'Slow', 'minor', false), ...saidOf('L-3', 'A longer name', 'optional', false)],
    ...[...reread, coveredTexts.smallWait({ item: 'S1', ids: ['L-2', 'L-3'], agent: name })],
  ])
  expect((await made.call('land', { agent: name })).exitCode).toBe(0)

  // The part has landed, and its finder reads a change of the coordinator's own.
  made.made.clock.now = Date.parse(made.now())
  const own = await judgeReading(made, await made.change('src/S1.ts', 'S1', 'once more\n'), { reread: closed, findings: [finding('Too loud')] }, 3)
  expect(own.slice(0, 4)).toEqual([judgeTexts.later, ...saidOf('L-4', 'Too loud', 'minor', false)].slice(0, 4))
  expect(own.at(-1)).toBe(coveredTexts.smallWait({ item: 'S1', ids: ['L-2', 'L-3', 'L-4'], agent: null }))
})

test('behind the first repair another round is named for what matters alone, also by a part that builds on it, and what is small waits', async () => {
  const reread = judgeTexts.reread({ close: [{ id: 'L-1' }], left: [], again: [], gone: [], settled: [] })
  const heavy = await mendedOnce()
  const mixed = [finding('Rounds twice', 'important'), finding('Slow'), finding('A longer name', 'optional')]
  const small = [judgeTexts.later, ...saidOf('L-3', 'Slow', 'minor', false), ...saidOf('L-4', 'A longer name', 'optional', false)]
  expect(await judgeReading(heavy.made, heavy.fix, { reread: closed, findings: mixed })).toEqual([
    ...[judgeTexts.fix, ...saidOf('L-2', 'Rounds twice', 'important'), ...small],
    ...[...reread, inReport('R1', 2)],
  ])
  // The same where the part has landed, and its finder reads a change of the coordinator's own.
  const landed = await mendedOnce()
  await judgeReading(landed.made, landed.fix, { reread: closed })
  expect((await landed.made.call('land', { agent: name })).exitCode).toBe(0)
  landed.made.made.clock.now = Date.parse(landed.made.now())
  const own = await landed.made.change('src/S1.ts', 'S1', 'once more\n')
  expect(await judgeReading(landed.made, own, { reread: closed, findings: mixed }, 3)).toEqual(expect.arrayContaining([judgeTexts.fix, ...small]))
  const below = await mendedOnce({ items: [planned('S1', 'The till'), planned('S2', 'The drawer', { paths: ['src/cart.ts'] })] })
  expect(await judgeReading(below.made, below.fix, { reread: closed, findings: [finding('Slow')] })).toEqual([judgeTexts.fix, ...saidOf('L-2', 'Slow', 'minor'), ...reread, inReport('R1', 2)])

  // A small one that is not mended waits as well, and nobody is told to give it to an item first. What was met beside the task is
  // to be weighed before the part lands.
  const left = await mendedOnce()
  left.made.give('L-1', { class: 'minor' })
  const lost = 'Where the disk is full, the last bookings are gone.'
  const said = await judgeReading(left.made, left.fix, { reread: [{ entry: 'L-1', state: 'open', evidence: 'Seen.' }], besides: [lost] })
  expect(said).toEqual([
    ...[judgeTexts.besides, `- L-2: ${lost}`],
    ...judgeTexts.reread({ close: [], left: [{ id: 'L-1', evidence: 'Seen.' }], again: [], gone: [], settled: [], waiting: ['L-1'] }),
    coveredTexts.weighMet(['L-2']),
    coveredTexts.smallWait({ item: 'S1', ids: ['L-1'], agent: name }),
  ])
  expect(said.join(' ')).not.toContain('no item')
})

test('what a later round names again has to be given to its item anew, but not what another item has', async () => {
  const { judge, lines, report, write } = makeShop()
  const findings = [finding('Rounds twice', 'important'), finding('Slow'), finding('Too loud')]
  report({ requirements: [inPart], findings })
  await judge()
  const given = [['L-1', 'S1'], ['L-2', 'S1'], ['L-3', 'S3'], ['L-4', 'S1']]
  write(...given.map(([id, item]) => ({ id, at: recorded.createdAt, event: 'change', item })))
  const items = () => openEntries(lines()).map(({ id, item }) => [id, item])
  // The same round, judged once more, says nothing new.
  await judge()
  expect(items()).toEqual(given)
  report({ requirements: [inPart], findings: findings.slice(0, 2) }, 2)
  await judge()
  expect(items()).toEqual([['L-1', undefined], ['L-2', undefined], ['L-3', 'S3'], ['L-4', 'S1']])
})

test('an id that was left out opens nothing, and one that is wanted after all opens again', async () => {
  const { files, judge, lines, report } = makeShop()
  const plan = (change: object): void => {
    const requirement = { id: 'REQ-2', statement: 'A guest keeps the cart.', source: 'sentence 1', proof: 'A test', kind: 'test' }
    files.set(`${shop}/plan.json`, JSON.stringify({ format: 1, sessions: [], requirements: [{ ...requirement, ...change }] }))
  }
  const leftOut: readonly object[] = [
    { dropped: { ruling: 1 } },
    { notBuilt: 'AM-1' },
    { carried: { holder: 'person', ruling: null } },
    { carried: { holder: 'shop-2', ruling: null } },
  ]
  report({ requirements: [met, inPart] })
  for (const change of leftOut) {
    plan(change)
    const { text } = await judge()
    expect([change, lines(), text]).toEqual([
      change,
      [],
      judgeTexts.judged(name, 1, true),
    ])
  }
  // This session owes what was carried to it.
  plan({ carried: { holder: 'shop-1', ruling: null } })
  expect((await judge()).text).toContain('REQ-2')
  expect(openEntries(lines()).map(({ id }) => id)).toEqual(['L-1'])
})

test('a report judged again, and a later round of the agent, open nothing twice and close what is met', async () => {
  const made = makeShop()
  const { files, judge, lines, report, write } = made
  const openIds = (): readonly string[] => openEntries(lines()).map(({ id }) => id)
  const close = (id: string, how: string): void => {
    write({ id, at: recorded.createdAt, event: 'close', how, evidence: 'By hand.' })
  }
  const findings = [finding('Rounds twice', 'important'), finding('Slow')]
  report({ requirements: [met, inPart], findings, besides: ['The footer has a wrong year.'] })

  // Nothing is judged before the entries stand.
  made.holdFile(`${ledger}/0001.jsonl`, 'EPERM', 1000)
  expect([(await judge()).exitCode, openIds(), judgedIn(made)]).toEqual([1, [], []])
  made.holdFile(`${ledger}/0001.jsonl`, 'EPERM', 0)
  // Cut off behind the entries: the log cannot be written.
  files.set(log, 'no line\n')
  made.holdFile(log, 'EPERM', 1000)
  expect((await judge()).exitCode).toBe(1)
  expect([openIds(), judgedIn(made)]).toEqual([['L-1', 'L-2', 'L-3', 'L-4'], []])
  made.holdFile(log, 'EPERM', 0)
  files.delete(log)
  // An entry that was closed since stays closed.
  close('L-3', 'fixed')
  const again = await judge()
  expect([again.exitCode, openIds()]).toEqual([0, ['L-1', 'L-2', 'L-4']])
  expect(again.text).toContain(judgeTexts.settled([{ id: 'L-3' }]))

  // The next round meets the id, and names the one finding again and the one that was closed as fixed.
  const second = [finding('Slow'), finding('Rounds twice', 'minor')]
  report({ requirements: [met, { ...inPart, verdict: 'met' }], findings: second }, 2)
  // Sent back, the claim that it is met counts for nothing.
  await judge({ verdict: 'sent-back', reason: 'REQ-2 still fails.' })
  expect(openIds()).toContain('L-1')
  await judge()
  // An entry that is kept has the class of the latest report.
  expect(openEntries(lines()).find(({ id }) => id === 'L-2')).toMatchObject({ class: 'minor' })
  const closed = lines().filter((line): line is LedgerClose => line.event === 'close' && line.id === 'L-1')
  expect(closed).toMatchObject([{ how: 'fixed', evidence: reportPage(shop, name, 2) }])
  expect(openIds()).toEqual(['L-2', 'L-4', 'L-5'])
  expect(openEntries(lines()).at(-1)).toMatchObject({
    text: `${judgeTexts.openAgain('L-3')}${judgeTexts.finding('Slow', 'src/cart.ts :: total')}`,
    from: `${name} 2 F1`,
  })

  // The one opened again is found under its new text, and one that was no defect stays closed.
  close('L-2', 'not a defect')
  // New words had closed the finding on the id, and it is not met by those either.
  close('L-1', 'moot')
  report({ requirements: [met, inPart], findings }, 3)
  expect((await judge()).text).toContain(judgeTexts.settled([{ id: 'L-2' }]))
  expect(openIds()).toEqual(['L-4', 'L-5', 'L-6'])
  expect(openEntries(lines()).at(-1)).toMatchObject({
    text: `${judgeTexts.openAgain('L-1')}${judgeTexts.unmetEntry('REQ-2', null)}`,
    requirement: 'REQ-2',
  })
  expect(judgedIn(made).map(({ round }) => round)).toEqual([1, 2, 2, 3])

  // What `undo` opened again has another text, and is found by its place in the earlier report.
  write({ id: 'L-5', at: recorded.createdAt, event: 'close', how: 'fixed', evidence: 'abc1234' })
  await reopenFixed(made.$, await makeScope(made.$, run), 'abc1234')
  report({ requirements: [met, inPart], findings }, 4)
  await judge()
  expect(openIds()).toEqual(['L-4', 'L-6', 'L-7'])

  // A line nobody can read may be the one that says what stands.
  files.set(`${ledger}/0001.jsonl`, `${files.get(`${ledger}/0001.jsonl`) ?? ''}no line\n`)
  const shut = await judge()
  expect([shut.exitCode, shut.text.includes(`${ledger}/0001.jsonl`), judgedIn(made).length]).toEqual([1, true, 5])
})

test('each finding a reading leaves holds its stage, and its reading of the fix closes with the commit it read what it calls closed', async () => {
  const { judge, lines, report } = makeShop()
  const besides = ['The footer has a wrong year.']
  report({ stage: 'slice', commit: '4d5e6f7', requirements: [inPart], findings: [finding('Rounds twice'), finding('Slow')], besides })
  await judge()
  const standing = () => openEntries(lines()).map(({ id, stage }) => [id, stage])
  expect(standing()).toEqual(['L-1', 'L-2', 'L-3', 'L-4'].map((id) => [id, 'slice']))

  const said = (entry: string, state: 'closed' | 'open') => ({ entry, state, evidence: 'I read the lines.' })
  const first = [said('L-1', 'closed'), said('L-2', 'open')]
  report({ commit: '8e9f0a1', reread: first }, 2)
  // Sent back, the claim closes nothing.
  await judge({ verdict: 'sent-back', reason: 'L-1 still fails.' })
  expect(standing()).toHaveLength(4)
  // Two fixes were read before either round was judged. What the later one says of an entry counts.
  report({ commit: '8e9f0a1', reread: first }, 3)
  report({ commit: 'b2c3d4e', reread: [said('L-2', 'closed'), said('L-3', 'open'), said('L-9', 'closed')] }, 4)
  const { text } = await judge()
  expect(text.split('\n').slice(1, 5)).toEqual(
    judgeTexts.reread({ close: [{ id: 'L-2' }, { id: 'L-1' }], left: [{ id: 'L-3', evidence: 'I read the lines.' }], again: [], gone: ['L-9'], settled: [] }),
  )
  const closes = () => lines().flatMap((line) => (line.event === 'close' ? [[line.id, line.how, line.evidence]] : []))
  expect(closes()).toEqual([
    ['L-2', 'fixed', 'b2c3d4e'],
    ['L-1', 'fixed', '8e9f0a1'],
  ])
  const before = lines()
  expect((await judge()).exitCode).toBe(0)
  expect(lines()).toEqual(before)

  // An order that names no stage gives its report none.
  report({ findings: [finding('Too loud')] }, 5)
  await judge()
  expect(standing().at(-1)).toEqual(['L-5', undefined])
})

test('what a reader calls closed stays open where the fix it read was given up or taken back, and is closed where the fix stands', async () => {
  type Shop = ReturnType<typeof makeShop>
  const land = ({ made }: Shop): string => {
    made.run('/shop', ['merge', '--no-ff', '-m', 'Merge the cart', branch])
    return made.commitOf('shop-1') ?? ''
  }
  const givenUp = ({ made }: Shop) => ({
    ...{ kind: 'discarded', agent: name, branches: [{ branch, tip: made.commitOf(branch) }], reason: 'Another way.' },
  })
  const undone = (landing: string, revert: string) => ({ kind: 'undone', landing, revert })
  const cases: readonly (readonly [string, (shop: Shop, landing: () => string) => readonly object[], boolean])[] = [
    ['it waits for its landing', () => [], false],
    ['it was given up', (shop) => [givenUp(shop)], true],
    ['what was left behind its landing was given up', (shop, landing) => [undone(landing(), 'r1'), undone('r1', 'r2'), givenUp(shop)], false],
    ['it was taken back', (_shop, landing) => [undone(landing(), 'r1')], true],
    ['a later change was taken back', ({ files, made }, landing) => {
      landing()
      files.set('/shop/own.ts', 'new\n')
      for (const args of [['add', '-A'], ['commit', '-m', 'Another change']]) made.run('/shop', args)
      return [undone(made.commitOf('shop-1') ?? '', 'r1')]
    }, false],
  ]
  for (const [what, prepare, isOpen] of cases) {
    const shop = makeShop()
    shop.report({ findings: [finding('Slow')] })
    await shop.judge()
    const written = prepare(shop, () => land(shop)).map((one) => ({ at: recorded.createdAt, session: 'shop-1', conversation: me, ...one }))
    shop.files.set(log, `${shop.files.get(log) ?? ''}${written.map((one) => `${JSON.stringify(one)}\n`).join('')}`)
    shop.report({ commit: shop.made.commitOf(branch) ?? '', reread: [{ entry: 'L-1', state: 'closed', evidence: 'I read it.' }] }, 2)
    const { text, exitCode } = await shop.judge()
    expect([what, exitCode, openEntries(shop.lines()).length === 1, text.includes(judgeTexts.unmended(['L-1']))]).toEqual([what, 0, isOpen, isOpen])
  }
})

test('what the reader of a fix calls open is closed by no landing, before its report or after it, and opens once', async () => {
  const made = makeShop()
  const { judge, lines, report, write } = made
  const wrote = { ...finding('Too loud'), proof: 'I only read it.', unproven: true }
  report({ findings: [finding('Rounds twice', 'important'), finding('Slow'), finding('Old'), wrote] })
  await judge()
  // What stands beside the mark is no proof.
  expect(openEntries(lines()).map(({ proof }) => proof)).toEqual(['pnpm test cart', 'pnpm test cart', 'pnpm test cart', undefined])
  const line = (id: string, event: string, fields: object) => ({ id, at: recorded.createdAt, event, ...fields })
  const ended = (id: string, how: string, evidence = '4d5e6f7') => line(id, 'close', { how, evidence })
  write(
    line('L-1', 'change', { item: 'S1', ruling: 2 }),
    // The change was the coordinator's own, which `land` records before anybody reads it.
    ...[ended('L-1', 'fixed'), line('L-2', 'change', { item: 'S1' }), ended('L-3', 'ruled')],
  )
  const evidence = 'It still rounds.'
  const reread = ['L-1', 'L-2', 'L-3'].map((entry) => ({ entry, state: 'open' as const, evidence }))
  report({ commit: '4d5e6f7', reread }, 2)
  const { text } = await judge()
  expect(text.split('\n').slice(1, 7)).toEqual(
    judgeTexts.reread({ close: [], left: [{ id: 'L-2', evidence }], again: [{ of: 'L-1', id: 'L-5', evidence }], gone: [], settled: [{ id: 'L-3', evidence }] }),
  )
  const items = () => openEntries(lines()).map(({ id, item, ruling }) => [id, item, ruling])
  expect(items()).toEqual([['L-2', undefined, undefined], ['L-4', undefined, undefined], ['L-5', undefined, undefined]])
  expect(openEntries(lines()).at(-1)).toMatchObject({
    text: `${judgeTexts.openAgain('L-1')}${judgeTexts.finding('Rounds twice', 'src/cart.ts :: total')}`,
    class: 'important',
  })

  // Given anew since, it keeps its item, and nothing opens a second time, also once it is mended.
  write({ ...line('L-2', 'change', { item: 'S1' }), at: '2026-03-02T03:04:05+00:00' }, ended('L-5', 'fixed', '8e9f0a1'))
  // The item it was given to mends it.
  write({ ...ended('L-2', 'fixed', 'b2c3d4e'), at: '2026-03-03T03:04:05+00:00' })
  const before = lines()
  const all = ['L-1', 'L-2', 'L-3'].map((id) => ({ id, evidence }))
  expect((await judge()).text.split('\n').slice(1)).toEqual(judgeTexts.reread({ close: [], left: [], again: [], gone: [], settled: all }))
  // An undo of the change that had closed it finds it opened again already, by other words.
  await reopenFixed(made.$, await makeScope(made.$, run), '4d5e6f7')
  expect(lines()).toEqual(before)

  // And the other way round, where the undo comes before the report is judged.
  const undone = makeShop()
  undone.report({ findings: [finding('Slow')] })
  await undone.judge()
  undone.write(ended('L-1', 'fixed'))
  await reopenFixed(undone.$, await makeScope(undone.$, run), '4d5e6f7')
  undone.report({ commit: '4d5e6f7', reread: reread.slice(0, 1) }, 2)
  await undone.judge()
  expect(openEntries(undone.lines()).map(({ id }) => id)).toEqual(['L-2'])
})

test('what the person leaves as it is stays theirs, whoever names it again or calls it open', async () => {
  const { judge, lines, report, write } = makeShop()
  const findings = [finding('Rounds twice', 'important'), finding('Slow'), finding('Too loud')]
  report({ findings, besides: ['The footer has a wrong year.'] })
  await judge()
  const left = ['L-1', 'L-2', 'L-4']
  write(...left.map((id) => ({ id, at: recorded.createdAt, event: 'change', holder: 'person', ruling: 1 })))
  const theirs = () => openEntries(lines()).flatMap(({ id, holder, ruling }) => (holder === 'person' && ruling === 1 ? [id] : []))
  // The same report once more, and a later round that rates one of them higher.
  for (const [round, weight] of [[1, 'minor'], [2, 'important']] as const) {
    report({ findings: findings.map((one) => (one.title === 'Slow' ? { ...one, class: weight } : one)) }, round)
    const { text } = await judge()
    expect([round, text.split('\n').slice(1), theirs()]).toEqual([
      round,
      [judgeTexts.fix, ...saidOf('L-3', 'Too loud', 'minor'), judgeTexts.settled([{ id: 'L-1' }, { id: 'L-2', class: round === 1 ? undefined : weight }]), inReport(name, round)],
      left,
    ])
  }
  const reread = ['L-1', 'L-3'].map((entry) => ({ entry, state: 'open' as const, evidence: `${entry} is there.` }))
  report({ commit: '4d5e6f7', reread }, 3)
  const { text } = await judge()
  expect(text.split('\n').slice(1)).toEqual(judgeTexts.reread({ close: [], left: [{ id: 'L-3', evidence: 'L-3 is there.' }], again: [], gone: [], settled: [{ id: 'L-1', evidence: 'L-1 is there.' }] }))
  expect(text).toContain('`settle`:\n- L-3: L-3 is there.\n')
  expect(theirs()).toEqual(left)
})

test('a round that was not judged before the agent went on is taken in with the next, and judged where that has no report', async () => {
  const besides = 'The footer has a wrong year.'
  const made = makeShop()
  const { judge, lines, report } = made
  const openFrom = () => openEntries(lines()).map(({ id, from }) => [id, from])
  const findings = [finding('Slow'), finding('Rounds twice')]
  report({ requirements: [inPart], findings, besides: [besides], notVerified: ['A phone', 'A Mac'] })
  const answers = [{ ...inPart, verdict: 'met' as const }]
  report({ requirements: answers, findings: [finding('Rounds twice')], notVerified: ['A tablet', 'A phone'] }, 2)
  const { text } = await judge()
  expect(text).toContain(judgeTexts.untried([{ count: 2, page: reportPage(shop, name, 2) }], true))
  expect(text).toContain(judgeTexts.untriedBefore([{ count: 1, page: reportPage(shop, name, 1) }], true))
  // The later round answers for the requirement, and what both rounds name stands once.
  expect(openFrom()).toEqual([
    ['L-1', `${name} 2 F1`],
    ['L-2', `${name} 1 F1`],
    ['L-3', `${name} 1 B1`],
  ])
  expect(text).toContain([judgeTexts.earlier, ...saidOf('L-2', 'Slow', 'minor'), `- L-3: ${besides}`, judgeTexts.named([2, 1].map((round) => reportPage(shop, name, round)))].join('\n'))
  // Taken in, the first round opens nothing again that was mended since.
  made.write({ id: 'L-1', at: recorded.createdAt, event: 'close', how: 'fixed', evidence: 'abc1234' })
  report({ requirements: [], findings: [] }, 3)
  await judge()
  expect(openFrom().map(([id]) => id)).toEqual(['L-2', 'L-3'])
  // What is settled by now is named as that, also where an earlier round alone names it.
  made.write({ id: 'L-2', at: recorded.createdAt, event: 'close', how: 'not a defect', evidence: 'A verdict.' })
  report({ findings: [finding('Slow')] }, 4)
  report({}, 5)
  expect((await judge()).text.split('\n').slice(1)).toEqual([judgeTexts.settled([{ id: 'L-2' }])])

  // The next round ended by an error.
  const broken = makeShop()
  broken.report({ requirements: [met], findings: [finding('Slow')] })
  broken.report({}, 2)
  broken.files.delete(reportFile(shop, name, 2))
  const answer = await broken.judge()
  expect([answer.exitCode, answer.text.split('\n')[0]]).toEqual([0, judgeTexts.judged(name, 1, true)])
  expect(broken.lines()).toMatchObject([{ id: 'L-1', from: `${name} 1 F1` }])
  expect((await broken.judge()).text).toContain(judgeTexts.noReport(name, 2))
})

test('a report filed as text names each id of its order as not answered, and no entry', async () => {
  const made = makeShop()
  const lines = ['REQ-1', 'REQ-2'].map((id) => `- ${briefTexts.requirement(id, 'It holds.', 'ruling 1', 'a test')}`)
  const header = `${headTexts.agent(name)}\n${headTexts.job('build')}`
  made.files.set(briefFile(shop, name), `${header}\n\n## ${briefTexts.requirements}\n\n${lines.join('\n')}\n`)
  // The plan has moved one of them to another item since.
  const item = { id: 'S1', title: 'The cart', paths: ['cart.ts'], requirements: ['REQ-1'], premises: [] }
  made.files.set(`${shop}/plan.json`, JSON.stringify({ format: 1, sessions: [], items: [item] }))
  made.report({ unstructured: 'I am done.' })
  expect(await made.judge()).toEqual({
    text: [
      judgeTexts.judged(name, 1, true),
      judgeTexts.unanswered(['REQ-1', 'REQ-2'], reportPage(shop, name, 1)),
    ].join('\n'),
    exitCode: 0,
  })
  expect([made.lines(), judgedIn(made).length]).toEqual([[], 1])

  // An order nobody can read just now is named, since the ids stand nowhere else.
  const order = briefFile(shop, name)
  const read = made.$.fs.read
  made.$.fs.read = ((path: string) =>
    path === order ? Promise.reject(new Error('EBUSY: resource busy, open failed: EBUSY')) : read(path)) as typeof read
  expect((await made.judge()).text).toContain(order)
})

test('no report is judged of an agent that runs, has filed none or is not of this session, nor sent back without a reason', async () => {
  const cases: readonly (readonly [string, (made: ReturnType<typeof makeShop>) => unknown, JsonObject])[] = [
    [judgeTexts.runs(name), ({ running }) => running.push('a7'), {}],
    // Its turn is over, and a command of its own still runs.
    [judgeTexts.waits(name), ({ running, status }) => { status.now = 'waiting'; running.push('a7') }, {}],
    [judgeTexts.noReport(name, 1), ({ files }) => files.delete(reportFile(shop, name, 1)), {}],
    [judgeTexts.noAgent, () => undefined, { agent: 'S9-BUILD' }],
    [
      judgeTexts.otherSession(name, 'shop-0'),
      ({ files, record }) => files.set(record, (files.get(record) ?? '').replace('"shop-1"', '"shop-0"')),
      {},
    ],
    [judgeTexts.needsReason, () => undefined, { verdict: 'sent-back' }],
  ]
  for (const [reason, prepare, input] of cases) {
    const made = makeShop()
    made.report({ requirements: [inPart] })
    prepare(made)
    const { text, exitCode } = await made.judge(input)
    expect([text.includes(reason), exitCode === 0, made.lines(), logged(made)]).toEqual([true, false, [], []])
  }
})
