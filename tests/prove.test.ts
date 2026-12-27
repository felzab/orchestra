// Which proof counts for a requirement: on which commit it ran, what it rests on, and what a call leaves in the plan.
import { expect, test } from 'claude-code/testing'
import { partsIn } from '../mod/core/likely.ts'
import type { Helper, Plan, PlannedItem, PlannedRequirement, Session, Work } from '../mod/core/records.ts'
import { tableOf } from '../mod/core/requirement-table.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { prove } from '../mod/ops/prove.ts'
import { proveTexts } from '../mod/text/prove.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { settleTexts } from '../mod/text/settle.ts'
import { callOf, cutAt, data, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'

const folder = `${data}/shop`
const planPath = `${folder}/plan.json`

/**
 * A project in whose session `shop-1` this conversation works. S1 holds REQ-1 and REQ-2 and has landed, S2 holds REQ-3 and
 * has not, S3 holds REQ-4 and changes no file, REQ-5 was dropped, and REQ-6 is on no item.
 */
function shop(change: Partial<Session> = {}) {
  const session = { conversations: [{ id: me, title: null, since: recorded.createdAt }], ...change }
  const engine = inProject(makeCaller({ files: worked(me, cutAt('0a1b2c3', session)).files ?? {} }))
  const { files, made } = engine
  const git = (...args: readonly string[]): string => {
    const { exitCode, stdout } = made.run('/shop', args)
    expect([args, exitCode]).toEqual([args, 0])
    return stdout.trim()
  }
  let count = 0
  const commit = (): string => {
    count += 1
    files.set(`/shop/${String(count)}.txt`, `${String(count)}\n`)
    git('add', '-A')
    git('commit', '-m', 'Work')
    return git('rev-parse', 'HEAD')
  }
  const base = git('rev-parse', 'HEAD')
  git('switch', '-c', 'shop-1')
  /** Lands the work of an agent on S1, as `land` does. */
  const land = (inSession = 'shop-1'): { readonly own: string; readonly landing: string } => {
    git('switch', '-c', `agent-${String(count)}`)
    const own = commit()
    git('switch', 'shop-1')
    git('merge', '--no-ff', '--no-edit', git('for-each-ref', '--format=%(refname)', '--contains', own))
    const landing = git('rev-parse', 'HEAD')
    const about = { at: recorded.createdAt, kind: 'landed', session: inSession, conversation: me }
    const line = { ...about, agent: 'S1-BUILD', commit: landing, item: 'S1', paths: [], steps: [] }
    const log = `${folder}/log/0001.jsonl`
    files.set(log, `${files.get(log) ?? ''}${JSON.stringify(line)}\n`)
    setLanded(landing)
    return { own, landing }
  }
  const requirement = (number: number, more: Partial<PlannedRequirement> = {}): PlannedRequirement => ({
    ...{ id: `REQ-${String(number)}`, statement: 'It adds up.', source: 'derived: the till', proof: 'A test' },
    ...{ kind: 'test', session: 'shop-1', ...more },
  })
  const item = (id: string, requirements: readonly string[], paths: readonly string[]): PlannedItem => ({
    ...{ id, title: 'The till', paths, requirements, premises: [] },
  })
  const plan: Plan = {
    format: 1,
    sessions: [],
    requirements: [...[1, 2, 3, 4].map((number) => requirement(number)), requirement(5, { dropped: { ruling: 1 } }), requirement(6)],
    items: [
      item('S1', ['REQ-1', 'REQ-2', 'REQ-5'], ['src/till.ts']),
      item('S2', ['REQ-3'], ['src/tax.ts']),
      item('S3', ['REQ-4'], []),
    ],
  }
  files.set(planPath, JSON.stringify(plan))
  const read = (): Plan => JSON.parse(files.get(planPath) ?? '') as Plan
  const setLanded = (landed: string | undefined): void => {
    const now = read()
    const items = now.items?.map((one) => (one.id === 'S1' ? { ...one, landed } : one))
    files.set(planPath, JSON.stringify({ ...now, items }))
  }
  const ruling = (number: number, withdraws: number | null) => ({
    ...{ number, at: recorded.createdAt, session: 'shop-1', question: null, options: [], recommended: null },
    ...{ answer: `Answer ${String(number)}`, reach: 'question', source: 'chat', withdraws, sets: null },
  })
  files.set(`${folder}/rulings.jsonl`, [ruling(1, null), ruling(2, null), ruling(3, 2)].map((one) => `${JSON.stringify(one)}\n`).join(''))
  const report = (name: string, verdict: string | null, more: JsonObject = {}): string => {
    const [agent, round] = name.split('.')
    const none = { done: [], findings: [], questions: [], notVerified: [], wrongInBrief: [], besides: [] }
    const requirements = verdict === null ? [] : [{ id: 'REQ-1', verdict, evidence: 'It needs a printer.' }]
    return JSON.stringify({ name: agent, round: Number(round), at: recorded.createdAt, status: 'done', summary: 'Read.', requirements, ...none, ...more })
  }
  const said = [
    ...([['S1-READ.2', null], ['S3-READ.1', 'not-seen'], ['S4-READ.9', 'not-seen'], ['S4-READ.10', 'met']] as const),
    ...([['S5-READ.1', 'not-seen'], ['S5-READ.2', null], ['S6-READ.1', 'not-met'], ['S6-READ.2', null], ['S7-READ.1', 'not-met']] as const),
  ] as const
  for (const [name, verdict] of said) {
    files.set(`${folder}/reports/${name}.json`, report(name, verdict))
  }
  /** The text of an agent that ended without the call, as the program files it. */
  const cut = (round: number): string =>
    JSON.stringify({ name: 'S8-READ', round, at: recorded.createdAt, unstructured: 'REQ-1 is not met.' })
  /** A round that read the repair of L-1, which says that REQ-1 is not met, and of L-2. */
  const again = (round: number, state: 'open' | 'closed'): string =>
    report(`S8-READ.${String(round)}`, null, { reread: [{ entry: 'L-1', state, evidence: 'e' }, { entry: 'L-2', state: 'open', evidence: 'e' }] })
  const about = { at: recorded.createdAt, event: 'open', kind: 'finding', text: 'Not yet met.', holder: 'coordinator' }
  /** Files these rounds of one reader's reports. */
  const fileRounds = (...rounds: readonly string[]): void => {
    for (const path of [...files.keys()]) if (path.includes('/S8-READ.')) files.delete(path)
    for (const [place, text] of rounds.entries()) files.set(`${folder}/reports/S8-READ.${String(place + 1)}.json`, text)
    files.set(`${folder}/ledger/0001.jsonl`, [{ ...about, id: 'L-1', requirement: 'REQ-1' }, { ...about, id: 'L-2' }].map((one) => `${JSON.stringify(one)}\n`).join(''))
  }
  return {
    files,
    git,
    base,
    commit,
    land,
    setLanded,
    rounds: { report, cut, again, fileRounds },
    prove: (...entries: readonly JsonObject[]): Promise<Answer> =>
      answerCall(engine.$, { operations: [prove(engine.$)] }, callOf('prove', 'coordinator', { entries }), run),
    evidence: (id: string) => read().requirements?.find((one) => one.id === id)?.evidence ?? [],
    states: () => {
      const work = JSON.parse(files.get(`${folder}/work.json`) ?? '') as Work
      const rows = tableOf({ plan: read(), work, amendments: [], rulings: [] })
      return rows.slice(0, 4).map(({ state }) => state)
    },
  }
}

const tested = (id: string, commit?: string, more: JsonObject = {}): JsonObject => ({
  ...{ requirements: [id], kind: 'test', what: 'pnpm test', exitCode: 0 },
  ...(commit === undefined ? {} : { commit }),
  ...more,
})

test('a proof counts on a commit of the branch that holds the landing, and on what stands, and else its reason is named', async () => {
  const { base, land, commit, git, prove, files } = shop()
  const { own, landing } = land()
  const later = commit()
  git('switch', '-c', 'aside', landing)
  const aside = commit()
  git('switch', 'shop-1')
  const read = (what: string): JsonObject => ({
    ...{ requirements: ['REQ-1'], kind: 'reading', what, result: 'Nothing found', commit: 'dead1' },
  })
  const seen = (what: string): JsonObject => ({ requirements: ['REQ-1'], kind: 'look', what, result: 'Fits' })
  const before = (at: string): string => proveTexts.beforeLanding(at, 'S1', landing)
  const cases: readonly (readonly [string, JsonObject, string | null])[] = [
    ['the landing itself', tested('REQ-1', landing), null],
    ['a later commit, by its first digits', tested('REQ-1', later.slice(0, 8)), null],
    ["the writer's own commit", tested('REQ-1', own), before(own)],
    ["the session's base", tested('REQ-1', base), before(base)],
    [
      'a commit beside the branch',
      tested('REQ-1', aside),
      proveTexts.notOnBranch(aside, 'shop-1', { item: 'S1', as: landing }),
    ],
    ['one Git does not know', tested('REQ-1', 'f'.repeat(40)), proveTexts.unknownCommit('f'.repeat(40))],
    ['none', tested('REQ-1'), proveTexts.noCommit('shop-1')],
    ['an evaluation counts as one that ran', tested('REQ-1', base, { kind: 'evaluation' }), before(base)],
    ['a driven run that answers in words', { ...read('/till'), kind: 'driven', commit: later }, null],
    ['an exit code other than 0', tested('REQ-1', later, { exitCode: 1 }), proveTexts.failedRun('test', 1)],
    ['an item that has not landed', tested('REQ-3', later), proveTexts.notLanded('REQ-3', 'S2')],
    ['an item that changes no file', tested('REQ-4'), null],
    ['on no item', tested('REQ-6', later), proveTexts.onNoItem('REQ-6')],
    ['dropped', tested('REQ-5', later), proveTexts.isOver('REQ-5', 'dropped')],
    ['not in the plan', tested('REQ-7', later), proveTexts.noRequirement('REQ-7')],
    ['a report that stands', read('S1-READ'), null],
    ['one nobody filed', read('S2-READ'), proveTexts.noReport('S2-READ')],
    ['one that says nobody could see it', read('S3-READ'), proveTexts.notShown('S3-READ', 'REQ-1', 'not-seen')],
    ['one that said so and has seen it since', read('S4-READ'), null],
    ['one that said so and then read a fix', read('S5-READ'), proveTexts.notShown('S5-READ', 'REQ-1', 'not-seen')],
    ['one that called it unmet and then read the fix', read('S6-READ'), null],
    ['one that calls it unmet', read('S7-READ'), proveTexts.notShown('S7-READ', 'REQ-1', 'not-met')],
    ['a decision that stands', seen('ruling 1'), null],
    ['one that was taken back', seen('ruling 2'), proveTexts.noRuling('ruling 2')],
    ['one that is not there', seen('ruling 9'), proveTexts.noRuling('ruling 9')],
  ]
  const plan = files.get(planPath) ?? ''
  for (const [name, entry, fault] of cases) {
    files.set(planPath, plan)
    const { text, exitCode } = await prove(entry)
    expect([name, exitCode, files.get(planPath) === plan]).toEqual([name, fault === null ? 0 : 1, fault !== null])
    // Nothing ran on a commit that is given with a reading, so it is not kept.
    if (name === 'a report that stands') expect(files.get(planPath)).not.toContain('dead1')
    if (fault !== null) expect([name, text]).toEqual([name, expect.stringContaining(proveTexts.refused([proveTexts.inEntry(0, fault)]))])
  }
  // The damaged line may be the one that takes the decision back.
  const rulings = `${folder}/rulings.jsonl`
  files.set(rulings, `${files.get(rulings) ?? ''}{"number": 4,\n`)
  expect((await prove(seen('ruling 1'))).text).toContain(rulings)
})

test('a reading that says nothing of a requirement, or that its repair does not hold, proves nothing', async () => {
  const { land, prove, files, rounds: { report, cut, again, fileRounds } } = shop()
  land()
  const unmet = report('S8-READ.1', 'not-met')
  const path = `${folder}/reports/S8-READ.2.json`
  const asks = (round: number): string => report(`S8-READ.${String(round)}`, null, { status: 'needs-answer' })
  const cases: readonly (readonly [string, readonly string[], string | null])[] = [
    ['it ended without a report', [cut(1)], proveTexts.saysNothing('S8-READ')],
    ['it waits on a question', [asks(1)], proveTexts.saysNothing('S8-READ')],
    ['unmet, and then cut off', [unmet, cut(2)], proveTexts.notShown('S8-READ', 'REQ-1', 'not-met')],
    ['unmet, and then a question', [unmet, asks(2)], proveTexts.notShown('S8-READ', 'REQ-1', 'not-met')],
    ['unmet, and the repair does not hold', [unmet, again(2, 'open')], proveTexts.notMended('S8-READ', 2, 'REQ-1', 'L-1')],
    ['unmet, and a damaged report on the repair', [unmet, '{'], path],
    ['unmet, and the second repair holds', [unmet, again(2, 'open'), again(3, 'closed')], null],
    ['met, whatever was found besides', [report('S8-READ.1', 'met'), again(2, 'open')], null],
    ['nothing said of it, as by a reader who held it as text', [report('S8-READ.1', null)], null],
  ]
  const plan = files.get(planPath) ?? ''
  for (const [name, filed, fault] of cases) {
    files.set(planPath, plan)
    fileRounds(...filed)
    const { text, exitCode } = await prove({ requirements: ['REQ-1'], kind: 'reading', what: 'S8-READ', result: 'Nothing found' })
    expect([name, exitCode, files.get(planPath) === plan]).toEqual([name, fault === null ? 0 : 1, fault !== null])
    if (fault !== null) expect([name, text]).toEqual([name, expect.stringContaining(fault)])
  }
})

test('a call is taken whole or not at all, and what it shows holds until the item lands again', async () => {
  const { land, prove, states, evidence, setLanded, files } = shop()
  // As an agent's report left them, whoever met them since.
  const about = { at: recorded.createdAt, event: 'open', kind: 'finding', text: 'Not yet met.', holder: 'coordinator' }
  const unmet = ['REQ-1', 'REQ-3'].map((id, index) => ({ ...about, id: `L-${String(index + 1)}`, requirement: id }))
  const ledger = `${folder}/ledger/0001.jsonl`
  files.set(ledger, unmet.map((one) => `${JSON.stringify(one)}\n`).join(''))
  const { landing: first } = land()
  const both = { ...tested('REQ-1', first.slice(0, 8)), requirements: ['REQ-1', 'REQ-2'] }
  const refused = await prove(both, tested('REQ-3', first), tested('REQ-4'))
  expect(refused).toEqual({
    exitCode: 1,
    text: expect.stringContaining(proveTexts.refused([proveTexts.inEntry(1, proveTexts.notLanded('REQ-3', 'S2'))])),
  })
  expect(states()).toEqual(['built', 'built', 'open', 'open'])

  const closed = settleTexts.closed([{ id: 'L-1', how: 'fixed' }])
  expect(await prove(both, tested('REQ-4'))).toEqual({
    exitCode: 0,
    text: `${proveTexts.proven(['REQ-1', 'REQ-2', 'REQ-4'])}\n\n${closed}`,
  })
  const closes = (files.get(ledger) ?? '').trim().split('\n').slice(2)
  expect(closes.map((one) => JSON.parse(one) as object)).toMatchObject([
    { id: 'L-1', event: 'close', how: 'fixed', evidence: 'pnpm test: 0' },
  ])
  expect(states()).toEqual(['proven', 'proven', 'open', 'proven'])
  expect(evidence('REQ-1')).toEqual([
    { at: expect.any(String), kind: 'test', what: 'pnpm test', result: '0', commit: first, landing: first },
  ])
  // The same once more changes nothing.
  await prove(both)
  expect(evidence('REQ-1')).toHaveLength(1)

  const { landing: second } = land()
  expect(states()).toEqual(['built', 'built', 'open', 'proven'])
  await prove(tested('REQ-1', second))
  expect(states()).toEqual(['proven', 'built', 'open', 'proven'])
  // As an undo of the second landing leaves the item: what was shown for the first counts again.
  setLanded(first)
  expect(states()).toEqual(['proven', 'proven', 'open', 'proven'])
})

test('the proof the plan holds already closes no finding that came behind it, and the call that was cut off is still made good', async () => {
  const { land, commit, prove, files } = shop()
  const { landing } = land()
  const ledger = `${folder}/ledger/0001.jsonl`
  const found = (id: string, at: string): string => `${JSON.stringify({ id, at, event: 'open', kind: 'finding', text: 'REQ-1 is not met.', holder: 'coordinator', class: 'important', requirement: 'REQ-1' })}\n`
  expect((await prove(tested('REQ-1', landing))).text).toBe(proveTexts.proven(['REQ-1']))
  files.set(ledger, found('L-1', '2099-01-01T00:00:00.000Z'))
  expect((await prove(tested('REQ-1', landing))).text).toBe(`${proveTexts.proven(['REQ-1'])}\n\n${proveTexts.sameProof(['L-1'])}`)
  // On the commit of its repair it is another proof, and one older than the proof was closed by it but for the cut.
  expect((await prove(tested('REQ-1', commit()))).text).toContain(settleTexts.closed([{ id: 'L-1', how: 'fixed' }]))
  files.set(ledger, found('L-1', '2000-01-01T00:00:00.000Z'))
  expect((await prove(tested('REQ-1', landing))).text).toContain(settleTexts.closed([{ id: 'L-1', how: 'fixed' }]))
  // Without a landing the repair leaves the same proof.
  const small = { requirements: ['REQ-4'], kind: 'test', what: 'pnpm test', exitCode: 0 }
  await prove(small)
  files.set(ledger, found('L-1', '2099-01-01T00:00:00.000Z').replaceAll('REQ-1', 'REQ-4'))
  expect((await prove(small)).text).toContain(settleTexts.closed([{ id: 'L-1', how: 'fixed' }]))
})

test('a proof of another kind than the plan names stands beside it and proves nothing alone', async () => {
  const { land, prove, states, evidence } = shop()
  const { landing } = land()
  const used = { requirements: ['REQ-1'], kind: 'driven', what: '/till', result: 'It said why not', commit: landing }
  expect(await prove(used)).toEqual({ exitCode: 0, text: proveTexts.beside('REQ-1', 'driven', 'test') })
  expect([evidence('REQ-1').length, states()[0]]).toEqual([1, 'built'])
  // Evidence is copied from the output of programs, where a key turns up easily.
  const { text } = await prove({ ...used, result: `It said ghp_${'a1'.repeat(18)}` })
  expect(text).toContain(proveTexts.maskedIn(['entries[0].result']))
  expect(evidence('REQ-1')[1]?.result).toBe(`It said ${secretStrings.removed}`)
})

test('a last step that a ruling leaves with the person is entered as theirs, once, and only beside a proof that counts', async () => {
  const { land, prove, evidence, files } = shop()
  const { landing } = land()
  const ledger = `${folder}/ledger/0001.jsonl`
  const entries = (): readonly object[] => (files.get(ledger) ?? '').split('\n').filter(Boolean).map((one) => JSON.parse(one) as object)
  const left = { step: 'Open it with a double-click: no question comes.', ruling: 1 }
  const proof = { ...tested('REQ-1', landing), left }

  for (const [what, entry, fault, code] of [
    ['of two requirements', { ...proof, requirements: ['REQ-1', 'REQ-2'] }, proveTexts.leftOfOne('entries[0].left'), 2],
    ['by a ruling that was taken back', { ...proof, left: { ...left, ruling: 2 } }, proveTexts.noRuling('ruling 2'), 1],
  ] as const) {
    const { exitCode, text } = await prove(entry)
    expect([what, exitCode, text.includes(fault), entries(), evidence('REQ-1')]).toEqual([what, code, true, [], []])
  }
  // The plan asks for a test, so this proves nothing and leaves nothing to do but the proof.
  const beside = await prove({ requirements: ['REQ-1'], kind: 'look', what: 'ruling 1', result: 'Fits', left })
  expect([beside.exitCode, beside.text.includes(proveTexts.notLeft('REQ-1')), entries()]).toEqual([0, true, []])

  const said = { exitCode: 0, text: `${proveTexts.proven(['REQ-1'])}\n\n${proveTexts.leftWith('REQ-1', 'L-1')}` }
  expect(await prove(proof)).toEqual(said)
  // The same call once more, as after one that was cut off, enters it no second time.
  expect(await prove(proof)).toEqual(said)
  expect(entries()).toMatchObject([{ id: 'L-1', event: 'open', kind: 'step', holder: 'person', requirement: 'REQ-1', text: left.step, note: proveTexts.leftBy(1) }])
})

test('what somebody was to do for a requirement ends once it is proven, and a last look at it and any other step stay', async () => {
  const { land, prove, files } = shop()
  const { landing } = land()
  const ledger = `${folder}/ledger/0001.jsonl`
  const step = { at: recorded.createdAt, event: 'open', kind: 'step', holder: 'person' }
  const steps = [
    { ...step, id: 'L-1', text: settleTexts.step('REQ-1', 'It adds up.'), requirement: 'REQ-1' },
    { ...step, id: 'L-2', text: 'Open it once.', requirement: 'REQ-1', note: proveTexts.leftBy(1) },
    { ...step, id: 'L-3', text: 'Renew the certificate.' },
    { ...step, id: 'L-4', text: settleTexts.step('REQ-2', 'It adds up.'), requirement: 'REQ-2' },
  ]
  files.set(ledger, steps.map((one) => `${JSON.stringify(one)}\n`).join(''))
  expect(await prove(tested('REQ-1', landing))).toMatchObject({ exitCode: 0, text: expect.stringContaining(settleTexts.closed([{ id: 'L-1', how: 'fixed' }])) as unknown })
  const closes = (files.get(ledger) ?? '').trim().split('\n').slice(steps.length).map((one) => JSON.parse(one) as object)
  expect(closes).toMatchObject([{ id: 'L-1', event: 'close', how: 'fixed', evidence: 'pnpm test: 0' }])
})

test('drafts are proven and done by the word of the person who approved them, and a part whose writer had a tree still has to land', async () => {
  const { prove, files } = shop()
  const drafts = `${folder}/design/look`
  const read = (): Plan => JSON.parse(files.get(planPath) ?? '') as Plan
  const put = (...paths: readonly string[]): void => {
    const { requirements = [], items = [], ...plan } = read()
    const asked = requirements.map((one) => (one.id === 'REQ-3' ? { ...one, kind: 'reading' } : one))
    files.set(planPath, JSON.stringify({ ...plan, requirements: asked, items: items.map((one) => (one.id === 'S2' ? { ...one, paths } : one)) }))
  }
  const writer: Helper = { name: 'S2-BUILD', session: 'shop-1', state: 'reported', report: 'a.md', type: 'orchestra:writer', job: 'build', item: 'S2' }
  /** Of S1 and S2, which nobody has landed, and S3, on which somebody is still to work. */
  const open = (): number | undefined =>
    partsIn({ kind: 'build', plan: read(), session: { name: 'shop-1', way: 'simple', branch: 'shop-1', stages: [] }, helpers: [writer] })?.open
  const approved = { requirements: ['REQ-3'], kind: 'look', what: 'ruling 1', result: 'The bright one' }
  // An order that holds a file of the project besides gives its writer a tree.
  put(drafts, 'src/tax.ts')
  expect((await prove(approved)).text).toContain(proveTexts.notLanded('REQ-3', 'S2'))
  put(drafts)
  expect(open()).toBe(3)
  expect((await prove({ ...approved, what: 'ruling 2' })).text).toContain(proveTexts.noRuling('ruling 2'))
  expect(await prove(approved)).toEqual({ exitCode: 0, text: proveTexts.proven(['REQ-3']) })
  expect(open()).toBe(2)
})

test('without a branch a command and its exit code are enough, and of an earlier session only the branch is asked', async () => {
  const free = shop({ branch: null, base: null })
  expect((await free.prove(tested('REQ-3'))).exitCode).toBe(0)
  expect(free.states()[2]).toBe('proven')
  // The session whose requirement it is has one, so its item has to land first, whoever proves it.
  const second = shop({ branch: null, base: null })
  const file = `${folder}/work.json`
  const work = JSON.parse(second.files.get(file) ?? '') as Work
  const [now] = work.sessions
  const sessions = [{ ...now, branch: 'shop-1', end: recorded.createdAt }, { ...now, number: 2, name: 'shop-2' }]
  second.files.set(file, JSON.stringify({ ...work, sessions }))
  expect((await second.prove(tested('REQ-3'))).text).toContain(proveTexts.notLanded('REQ-3', 'S2'))

  // The landing was squashed into the base, so that no branch holds it any more.
  const { land, git, base, commit, prove, states } = shop()
  const { landing } = land('shop-0')
  git('switch', '-c', 'next', base)
  git('branch', '-D', 'shop-1')
  git('switch', '-c', 'shop-1')
  const later = commit()
  expect([(await prove(tested('REQ-1', later))).exitCode, states()[0]]).toEqual([0, 'proven'])
  // The branch itself is asked all the same.
  expect((await prove(tested('REQ-1', landing))).text).toContain(proveTexts.notOnBranch(landing, 'shop-1', null))
})

test('once the session of a review builds, what stands on a part it read is proven without a landing, and what was repaired with one', async () => {
  const { base, land, commit, git, prove, states, evidence, files } = shop()
  const { landing } = land()
  // A repair in an agent's tree that never came in.
  git('switch', '-c', 'aside')
  const aside = commit()
  git('switch', 'shop-1')
  const plan = JSON.parse(files.get(planPath) ?? '') as Plan
  const { items = [] } = plan
  const readAs = (id: string, ...paths: readonly string[]): PlannedItem => ({ id, title: id, stage: 'slice', paths, requirements: [], premises: [] })
  const onPart = items.map((one): PlannedItem => (one.id === 'S2' ? { ...one, stage: 'slice' } : one))
  const cases: readonly (readonly [string, readonly PlannedItem[]])[] = [
    ['on the part itself', onPart],
    ['on an item named beforehand, which was cut as a part', [...items, readAs('S4', 'src/till.ts', 'src/tax.ts')]],
  ]
  for (const [name, now] of cases) {
    files.set(planPath, JSON.stringify({ ...plan, items: now }))
    // No landing is asked for, and the commit is, as of anything that ran.
    expect((await prove(tested('REQ-3'))).text).toContain(proveTexts.noCommit('shop-1'))
    expect((await prove(tested('REQ-3', aside))).text).toContain(proveTexts.notOnBranch(aside, 'shop-1', null))
    expect([name, states()[2]]).toEqual([name, 'open'])
    expect([name, (await prove(tested('REQ-3', base))).exitCode, states()[2]]).toEqual([name, 0, 'proven'])
    expect(evidence('REQ-3')).toMatchObject([{ commit: base, landing: null }])
  }
  // The repair of S1 has landed, so what ran before it shows nothing of it.
  expect((await prove(tested('REQ-1', base))).text).toContain(proveTexts.beforeLanding(base, 'S1', landing))
})

test('a proof without what its kind needs is refused by the field', async () => {
  const { prove } = shop()
  const cases = [
    ['test', 'exitCode'],
    ['evaluation', 'exitCode'],
    ['driven', 'exitCode'],
    ['look', 'result'],
  ] as const
  for (const [kind, field] of cases) {
    const { text, exitCode } = await prove({ requirements: ['REQ-1'], kind, what: 'pnpm test' })
    expect([kind, exitCode]).toEqual([kind, 2])
    expect(text).toContain(proveTexts.lacks(`entries[0].${field}`, kind))
  }
})
