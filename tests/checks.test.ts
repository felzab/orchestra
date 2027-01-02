// What is written down of an agent that checks, as Claude Code tells of it.
import type { AgentReportInput, AgentSpawnInput, ToolCallInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { errandLines, olderLine, placeLine } from '../mod/core/check.ts'
import type { Check, Look, Work } from '../mod/core/work.ts'
import { refuseCall, sendAgent, takeReport } from '../mod/events/checks.ts'
import { answerIsolate } from '../mod/events/isolate.ts'
import { beginTurn } from '../mod/events/session.ts'
import { placeWork } from '../mod/io/branches.ts'
import { settleLooks } from '../mod/io/looks.ts'
import { begin } from '../mod/ops/begin.ts'
import { end } from '../mod/ops/end.ts'
import { open } from '../mod/ops/open.ts'
import { branchTexts } from '../mod/text/branches.ts'
import { checkTexts } from '../mod/text/check.ts'
import { endTexts } from '../mod/text/end.ts'
import { stopTexts } from '../mod/text/stop.ts'
import { sessionTexts, workTexts } from '../mod/text/work.ts'
import { checkRecord, data, inProject, lookRecord, makeCaller, me, workRecord } from './caller.ts'
import { settle, standIn } from './engine.ts'

const provider = { plugin: 'orchestra@inline', tier: 'user' } as const
const spawned: AgentSpawnInput = {
  tool_use_id: 'u1',
  prompt: 'Look at it.',
  description: 'Check',
  subagentType: 'orchestra:check',
  provider,
  parentModel: 'claude-opus-5-6',
  background: true,
  fork: false,
}
/** As a command of the agent's own ends, for which it waited. */
const woken: AgentSpawnInput = { ...spawned, tool_use_id: '', prompt: '<task-notification>', resume: { agentId: 'a1' } }
const started = () => Promise.resolve({ model: 'claude-opus-5-6', agentId: 'a1' })

function checked(work: Partial<Work> = {}) {
  const engine = inProject(makeCaller({ work }))
  const report = (text: string, change: Partial<AgentReportInput> = {}) =>
    takeReport(engine.$, { agentId: 'a1', subagentType: 'orchestra:check', provider, status: 'completed', text, ...change })
  const filed = () => engine.files.get(`${data}/works/shop/reports/a1.1.md`)
  const looks = () => engine.record().checks.flatMap((check) => check.looks)
  return { ...engine, report, filed, looks }
}

test('an agent that waited for a command goes on with the same look, and the longer of its answers stands first', async () => {
  const { $, report, filed, looks } = checked()
  await sendAgent($, spawned, started)
  await report('I wait for the tests.')
  expect(looks()).toMatchObject([{ status: 'completed' }])
  await sendAgent($, woken, started)
  expect(looks()).toMatchObject([{ status: null, answeredAt: null }])
  await report('The till is wrong, and so is the list of what was sold.')
  expect(looks()).toMatchObject([{ status: 'completed' }])
  expect(filed()).toBe('The till is wrong, and so is the list of what was sold.\n\n---\n\nI wait for the tests.\n')
  // Woken by a server that it had left running, it has nothing to add.
  await sendAgent($, woken, started)
  await report('')
  expect(looks()).toMatchObject([{ status: 'completed' }])
})

test('an answer that comes before the start is written down belongs to that look', async () => {
  const { $, report, filed, looks } = checked()
  let answered: Promise<void> | undefined
  await sendAgent($, spawned, async () => {
    answered = report('The till is right.')
    // Long enough for the report to be filed, had it not waited for this start.
    await settle($)
    return started()
  })
  await answered
  expect(looks()).toMatchObject([{ status: 'completed' }])
  expect(filed()).toBe('The till is right.\n')
})

test('an agent that failed, was stopped or handed over nothing has looked at nothing, and the end asks for a check', async () => {
  for (const [text, status, kept] of [
    ['', 'failed', 'failed'],
    ['Half of it.', 'stopped', 'stopped'],
    [' ', 'completed', 'failed'],
    ['The subagent ended without delivering a report. It said: hm', 'completed', 'failed'],
  ] as const) {
    const { $, agents, report, filed, looks } = checked()
    await sendAgent($, spawned, started)
    await report(text, { status })
    agents.push({ id: 'a1', type: 'orchestra:check', status: 'idle' })
    expect([looks()[0]?.status, filed()]).toEqual([kept, undefined])
    const { isDone, text: said } = await end($, {})
    expect([isDone, said.startsWith(checkTexts.notChecked(''))]).toEqual([false, true])
  }
})

test('an agent has answered once it ended, also where Claude Code lists it no longer, and one of an earlier process has not', async () => {
  const { $, agents, report, looks, record } = checked()
  await sendAgent($, spawned, started)
  agents.push({ id: 'a1', type: 'orchestra:check', status: 'running', tokenCount: 120_000 })
  await report('The till is right.')
  expect((await settleLooks($, record())).checks[0]?.looks).toMatchObject([{ answeredAt: null, tokens: 120_000 }])
  agents.splice(0)
  await settleLooks($, record())
  expect(looks()[0]?.answeredAt).not.toBe(null)

  const earlier = checked({ checks: [checkRecord({ agentId: 'a9', looks: [lookRecord({ answeredAt: null })] })] })
  await settleLooks(earlier.$, earlier.record())
  expect(earlier.looks()[0]?.answeredAt).toBe(null)
})

test('the errand of an agent is told by the line behind its order, and no other agent is written down', async () => {
  for (const [line, errand] of [
    ['', 'all'],
    [`\n${errandLines.harm} the till loses money.`, 'harm'],
    [`\n${errandLines.made}`, 'made'],
    [`\nA later stage brings the letters. ${checkTexts.missingHarm}`, 'harm'],
    // A line that only speaks of one.
    [`\nThey asked "${errandLines.made}" and wrote "${errandLines.harm} it breaks", and ${placeLine('a1')}`, 'all'],
  ] as const) {
    const { $, record } = checked()
    await sendAgent($, { ...spawned, prompt: `Look at it.${line}` }, started)
    await sendAgent($, { ...spawned, subagentType: 'Explore' }, () =>
      Promise.resolve({ model: 'claude-opus-5-6', agentId: 'a2' }),
    )
    expect(record().checks.map((check) => [check.agentId, check.errand])).toEqual([['a1', errand]])
  }
})

/** A message of Claude's to an agent that has ended. */
const messaged: AgentSpawnInput = { ...spawned, prompt: 'Try the till again.', resume: { agentId: 'a1' } }
const at = '2026-01-02T03:04:00.000Z'

/** A project whose last commit came behind the look of an agent that has its copy. */
function corrected(errand: Check['errand'], change: Partial<Look>) {
  const engine = checked()
  const { made, files } = engine
  made.run('/shop', ['worktree', 'add', '-b', 'worktree-agent-a1', '/shop/.claude/worktrees/agent-a1'])
  const checks = [checkRecord({ errand, looks: [lookRecord({ commit: made.commitOf('main'), ...change })] })]
  files.set(`${data}/works/shop/work.json`, JSON.stringify({ ...engine.record(), checks }))
  files.set('/shop/till.ts', 'one')
  made.run('/shop', ['add', 'till.ts'])
  made.run('/shop', ['commit', '-m', 'till'])
  return engine
}

test('a message has the agent look again at the last commit, which its copy stands on by then', async () => {
  // Nobody has written down yet that it answered, which only its last look can be told.
  const { $, agents, looks, made } = corrected('all', { answeredAt: null })
  agents.push({ id: 'a1', type: 'orchestra:check', status: 'idle' })
  const copy = () => made.run('/shop/.claude/worktrees/agent-a1', ['rev-parse', 'HEAD']).stdout.trim()
  let seen = ''
  await sendAgent($, messaged, () => {
    seen = copy()
    return started()
  })
  const head = made.commitOf('main')
  expect([seen, looks().map(({ commit }) => commit === head)]).toEqual([head, [false, true]])
  expect(looks()[0]?.answeredAt).not.toBe(null)
})

test('a message to an agent that costs more to wake is kept for a new one, whose call takes its place', async () => {
  for (const errand of ['all', 'harm'] as const) {
    const { $, files, record } = corrected(errand, { answeredAt: '2026-01-02T02:00:00.000Z', tokens: 200_000 })
    const isStarted: string[] = []
    const answer = await sendAgent($, messaged, () => {
      isStarted.push('a1')
      return started()
    })
    const message = `${data}/works/shop/reports/a1.message.md`
    expect([isStarted, files.get(message)]).toEqual([[], 'Try the till again.\n'])
    const deny = answer.deny ?? ''
    expect([deny.includes(message), deny.includes(checkTexts.sameHarm)]).toEqual([true, errand === 'harm'])
    const { prompt } = JSON.parse(deny.slice(deny.indexOf('{'), deny.lastIndexOf('}') + 1)) as { readonly prompt: string }
    await sendAgent($, { ...spawned, prompt }, () => Promise.resolve({ model: 'claude-opus-5-6', agentId: 'a2' }))
    expect(record().checks.at(-1)).toMatchObject({ agentId: 'a2', errand: 'all', inPlaceOf: 'a1' })
  }
})

test('an agent whose copy cannot be brought to the new commit is not left asked for: somebody fresh goes out', async () => {
  for (const errand of ['all', 'harm', 'made'] as const) {
    const { $, files, made } = corrected(errand, {})
    const copy = '/shop/.claude/worktrees/agent-a1'
    // The copy went, and something was left where the new one is to stand.
    made.run('/shop', ['worktree', 'remove', '--force', copy])
    files.set(`${copy}/held.log`, '1')
    const { deny = '' } = await sendAgent($, messaged, started)
    // Somebody in the place of one who read how it is made would count as one who checked it.
    expect([errand, deny.includes(placeLine('a1')), deny.includes(checkTexts.sameHarm)]).toEqual([errand, errand !== 'made', errand === 'harm'])
  }
})

test('an agent that reviewed without Git has no copy, so somebody fresh looks at what is built behind it', async () => {
  const { $, record } = corrected('all', { commit: null })
  expect((await sendAgent($, messaged, started)).deny).toContain(placeLine('a1'))
  expect(record().checks.flatMap(({ looks }) => looks).length).toBe(1)
  // A review that goes on needs none.
  const review = checked({ kind: 'question', checks: [checkRecord()] })
  expect(await sendAgent(review.$, messaged, started)).toMatchObject({ agentId: 'a1' })
})

test('where Git refuses the copy of an agent, it does not start, and Claude Code makes none of its own', async () => {
  const { $, made } = checked()
  made.run('/shop', ['switch', '-c', 'worktree-agent-a1'])
  let isPassedOn = false
  const isolated = { name: 'agent-a1', from: '/shop', for: 'agent', agentId: 'a1', base: 'fresh' } as const
  const { deny } = await answerIsolate($, isolated, () => {
    isPassedOn = true
    return Promise.resolve({ deny: 'It makes none.' })
  })
  expect([deny?.includes("'worktree-agent-a1' already exists"), isPassedOn]).toEqual([true, false])
})

/** A look that `agentId` was asked for at this minute, which has given its answer but is not told as ended yet. */
const asked = (agentId: string, minute: number, commit: string | null, change: Partial<Check> = {}): Check =>
  checkRecord({ agentId, looks: [lookRecord({ askedAt: `2026-01-02T03:0${String(minute)}:00.000Z`, commit, answeredAt: null })], ...change })

test('a look that ends behind a later wish has seen all up to its commit, so that only what came since is still to be checked', async () => {
  const { made, files, record, $, agents } = checked()
  const commits = [made.commitOf('main')]
  for (const name of ['one', 'two', 'three']) {
    files.set(`/shop/${name}.ts`, name)
    made.run('/shop', ['add', '-A'])
    made.run('/shop', ['commit', '-m', name])
    commits.push(made.commitOf('main'))
  }
  const [zero = '', one = '', two = '', three = ''] = commits
  const fromAfter = async (work: Partial<Work>, ended: readonly string[]) => {
    files.set(`${data}/works/shop/work.json`, JSON.stringify({ ...record(), from: zero, wishAt: '2026-01-02T03:05:00.000Z', ...work }))
    agents.splice(0, agents.length, ...ended.map((id) => ({ id, type: 'orchestra:check', status: 'completed' as const })))
    await settleLooks($, record())
    return record().from
  }
  expect(await fromAfter({ checks: [asked('a1', 1, two)] }, ['a1'])).toBe(two)
  expect(await fromAfter({ checks: [asked('a1', 6, two)] }, ['a1'])).toBe(zero)
  expect(await fromAfter({ checks: [asked('a1', 1, two, { errand: 'harm' })] }, ['a1'])).toBe(zero)
  const failed = lookRecord({ askedAt: '2026-01-02T03:01:00.000Z', commit: two, answeredAt: null, status: 'failed' })
  expect(await fromAfter({ checks: [asked('a1', 1, two, { looks: [failed] })] }, ['a1'])).toBe(zero)
  // Two that end in the other order than they were asked for, and a review that ends behind the start of what is built.
  const both = [asked('a1', 1, one), asked('a2', 2, three)]
  expect(await fromAfter({ checks: both }, ['a2'])).toBe(three)
  expect(await fromAfter({ checks: both, from: three }, ['a1'])).toBe(three)
  expect(await fromAfter({ checks: both }, ['a1', 'a2'])).toBe(three)
  // Behind it one message is asked for, and nobody goes out for all of it once more.
  await fromAfter({ checks: [asked('a1', 1, two)] }, ['a1'])
  expect((await end($, {})).text).toBe(checkTexts.wishNotSeen(checkTexts.sendWish('a1', `${data}/works/shop/answers.jsonl`)))
})

test('a question on what an agent found goes to it, since nothing changed that anybody else could look at', async () => {
  const { $, files, record, made } = checked()
  made.run('/shop', ['worktree', 'add', '-b', 'worktree-agent-a1', '/shop/.claude/worktrees/agent-a1'])
  const checks = [checkRecord({ looks: [lookRecord({ commit: made.commitOf('main'), answeredAt: '2026-01-02T02:00:00.000Z', tokens: 200_000 })] })]
  files.set(`${data}/works/shop/work.json`, JSON.stringify({ ...record(), checks }))
  expect(await sendAgent($, messaged, started)).toMatchObject({ agentId: 'a1' })
})

test('no agent starts while the stop of the person stands, and a wake by a command of its own does', async () => {
  const { $ } = checked({ stoppedAt: at })
  expect(await sendAgent($, spawned, started)).toEqual({ deny: stopTexts.refused('shop') })
  expect(await sendAgent($, { ...spawned, subagentType: 'Explore' }, started)).toEqual({ deny: stopTexts.refused('shop') })
  expect(await sendAgent($, woken, started)).toMatchObject({ agentId: 'a1' })
})

test('at the stop of the week no agent starts but a check of the work', async () => {
  const rateLimits = [{ kind: 'seven_day', percentUsed: 80 }]
  const $ = standIn(checked().$, { session: { usage: () => Promise.resolve({ rateLimits }) } })
  expect(await sendAgent($, { ...spawned, subagentType: 'Explore' }, started)).toEqual({ deny: expect.stringContaining('80 %') })
  expect(await sendAgent($, spawned, started)).toMatchObject({ agentId: 'a1' })
})

test('a check without a copy of the project gets the right call, and one with nothing to look at goes out only once told where', async () => {
  const { $, record, files, made } = checked()
  const call = { tool: 'Agent', subagent_type: 'orchestra:check', description: 'Check', prompt: 'Look at it.' }
  const refusal = (e: object) => refuseCall($, e as ToolCallInput)
  expect((await refusal(call))?.startsWith(checkTexts.needsCopy('{').slice(0, -1))).toBe(true)
  expect(await refusal({ ...call, isolation: 'worktree' })).toBe(null)
  expect(await refusal({ ...call, subagent_type: 'Explore' })).toBe(null)

  const from = made.commitOf('main')
  files.set(`${data}/works/shop/work.json`, JSON.stringify({ ...record(), from }))
  const prompt = checkTexts.order(`${data}/works/shop/answers.jsonl`, from)
  const given = { ...call, prompt, isolation: 'worktree' }
  expect(await refusal(given)).toBe(checkTexts.nothingToCheck)
  expect(await refusal({ ...given, prompt: `${prompt}\nIt stands in /shop/out.` })).toBe(null)
  // Where commits stand that nobody has checked, the line that `open` gives is something to look at, and it is a check of all.
  made.run('/shop', ['switch', '-c', 'hers'])
  files.set('/shop/hers.ts', 'one')
  made.run('/shop', ['add', '-A'])
  made.run('/shop', ['commit', '-m', 'hers'])
  const { from: start } = await placeWork($, { folder: '/shop', name: 'shop', stoodOn: 'hers', branch: null }, 'new')
  files.set(`${data}/works/shop/work.json`, JSON.stringify({ ...record(), from: start, stoodOn: 'hers' }))
  const line = olderLine(from ?? '')
  // The work can have gone on in a conversation that has not seen it open.
  expect((await end($, {})).text).toContain(`"${line}"`)
  const order = checkTexts.order(`${data}/works/shop/answers.jsonl`, start)
  expect(await refusal({ ...given, prompt: order })).toBe(checkTexts.nothingToCheck)
  expect(await refusal({ ...given, prompt: `${order}\n${line}` })).toBe(null)
  await sendAgent($, { ...spawned, prompt: `${order}\n${line}` }, started)
  expect(record().checks[0]).toMatchObject({ errand: 'all', olderFrom: from, inPlaceOf: null })
  expect(await refuseCall(makeCaller({ work: {} }).$, given as unknown as ToolCallInput)).toBe(null)
})

/** A work on a branch of its own, with one new file of so many lines. `call` gives why a check of it does not go out, or `null`. */
function built(lines: number, change: Partial<Work> = {}) {
  const engine = checked()
  const { $, files, made } = engine
  const from = made.commitOf('main')
  const add = (name: string, count: number) => {
    files.set(`/shop/${name}.ts`, 'a line\n'.repeat(count))
    made.run('/shop', ['add', '-A'])
    made.run('/shop', ['commit', '-m', name])
  }
  made.run('/shop', ['switch', '-c', 'shop'])
  add('till', lines)
  files.set(`${data}/works/shop/work.json`, JSON.stringify({ ...engine.record(), from, stoodOn: 'main', ...change }))
  const order = checkTexts.order(`${data}/works/shop/answers.jsonl`, from)
  const call = (prompt = order) =>
    refuseCall($, { tool: 'Agent', subagent_type: 'orchestra:check', prompt, isolation: 'worktree' } as unknown as ToolCallInput)
  return { ...engine, add, call, order }
}

test('above 5,000 lines the first check waits once for somebody who reads how the work is made', async () => {
  // Each its own wish, since a call that is made again goes out.
  const wishAt = (minute: number): string => `2026-01-02T04:${String(minute).padStart(2, '0')}:00.000Z`
  expect(await built(4900, { wishAt: wishAt(1) }).call()).toBe(null)

  const large = built(5001, { wishAt: wishAt(2) })
  const refusal = (await large.call()) ?? ''
  const { prompt } = JSON.parse(refusal.slice(refusal.indexOf('{\n'))) as { readonly prompt: string }
  expect([refusal.startsWith(checkTexts.unread('')), prompt]).toEqual([true, `${large.order}\n${errandLines.made}`])
  const harm = `${large.order}\n${errandLines.harm} the till loses money.`
  expect([await large.call(prompt), await large.call(), (await large.call(harm)) === null, await large.call(harm)]).toEqual([null, null, false, null])

  // Behind an answer the check goes out at its first call, as long as not as much again was built since.
  const read = async (minute: number, status: 'completed' | 'failed', more: number) => {
    const work = built(5001, { wishAt: wishAt(minute) })
    await work.$.clock.sleep(2 * 3_600_000)
    const start = () => {
      work.made.run('/shop', ['worktree', 'add', '-b', 'worktree-agent-a1', '/shop/.claude/worktrees/agent-a1'])
      return started()
    }
    await sendAgent(work.$, { ...spawned, prompt: `${work.order}\n${errandLines.made}` }, start)
    await work.report('Ten points.', { status })
    work.add('more', more)
    return (await work.call()) === null
  }
  expect([await read(3, 'completed', 100), await read(4, 'failed', 100), await read(5, 'completed', 5001)]).toEqual([true, false, false])
  expect(await built(5001, { wishAt: wishAt(6), kind: 'question' }).call()).toBe(null)
  // What stood there before the work began counts once it is to be checked too.
  const behind = built(5001, { wishAt: wishAt(9) })
  behind.add('wish', 100)
  const head = behind.made.commitOf('shop~1')
  behind.files.set(`${data}/works/shop/work.json`, JSON.stringify({ ...behind.record(), from: head }))
  const older = olderLine(behind.made.commitOf('main') ?? '')
  expect([await behind.call(), (await behind.call(`${behind.order}\n${older}`))?.includes(behind.order.split('\n').at(-1) ?? '')]).toEqual([null, true])
  // A correction of what a check found is no first check.
  const seen = built(5001, { wishAt: wishAt(7) })
  const looks = [lookRecord({ askedAt: wishAt(8), commit: seen.made.commitOf('main') })]
  seen.files.set(`${data}/works/shop/work.json`, JSON.stringify({ ...seen.record(), checks: [checkRecord({ looks })] }))
  expect(await seen.call(`${seen.order}\n${placeLine('a1')}`)).toBe(null)
})

test('nobody checks a folder that has left the branch of the work: it is brought back first', async () => {
  const { $, made, call, record, files, looks } = built(3)
  files.set(`${data}/works/shop/work.json`, JSON.stringify({ ...record(), checks: [checkRecord()] }))
  made.run('/shop', ['switch', 'main'])
  const left = `${branchTexts.returns('shop', 'main')} ${branchTexts.andBringOver}`
  expect([await call(), await sendAgent($, messaged, started), looks().length]).toEqual([left, { deny: left }, 1])
  made.run('/shop', ['switch', 'shop'])
  expect(await call()).toBe(null)
})

test('an answer goes to the work it was asked for, also where another one was opened here since', async () => {
  const { $, files, state, report, filed, looks } = checked()
  await sendAgent($, spawned, started)
  files.set(`${data}/works/till/work.json`, JSON.stringify(workRecord({ name: 'till' })))
  state.set('heldWork', 'till')
  await report('The till is right.')
  expect([filed(), looks()[0]?.status]).toEqual(['The till is right.\n', 'completed'])
})

test('an answer is filed with its work also where another conversation took the folder or the work meanwhile', async () => {
  for (const [change, said] of [
    [{ gaveWayTo: 'till' }, sessionTexts.gaveWay('shop', 'till', 0)],
    [{ conversations: [me, 'another'] }, sessionTexts.wentOn('shop', null, 0)],
  ] as const) {
    const { $, agents, files, record, report, filed, looks, appended } = checked()
    await sendAgent($, spawned, started)
    files.set(`${data}/works/shop/work.json`, JSON.stringify({ ...record(), ...change }))
    await report('The sum is wrong.\nNot opened: b.ts')
    agents.push({ id: 'a1', type: 'orchestra:check', status: 'idle' })
    await beginTurn($)
    expect([filed(), looks()[0]?.answeredAt !== null, looks()[0]?.notOpened]).toEqual(['The sum is wrong.\nNot opened: b.ts\n', true, 'b.ts'])
    // Nothing else of the record is written from here, and nobody is sent to read what was left.
    expect([record(), appended.map(({ text }) => text)]).toMatchObject([change, [sessionTexts.wentOnForModel(said)]])
  }
})

test('a review is read only once each share of it has an answer, and until then each step names what is missing', async () => {
  const { $, agents, report, record } = checked({ kind: 'question' })
  const order = checkTexts.order(`${data}/works/shop/answers.jsonl`)
  const send = (agentId: string, share: string) =>
    sendAgent($, { ...spawned, prompt: `${order}\n${share}` }, () => Promise.resolve({ model: 'claude-opus-5-6', agentId }))
  const answer = async (agentId: string) => {
    await report('Two faults.\nNot opened: none', { agentId })
    await settleLooks($, record())
  }
  const shares = ['Your share: till/', 'Your share: tests/', 'Your share:\nletters/ and lists/']
  for (const [index, share] of shares.entries()) {
    await $.clock.sleep(1000)
    await send(`a${String(index)}`, share)
  }
  await answer('a1')
  // The others went with the computer. While one is at work it is not missing.
  const says = async (...missing: readonly string[]) => {
    const text = checkTexts.unreadShares(missing)
    const [begun, opened] = [(await begin($, {})).text, (await open($, { work: 'shop' })).text]
    expect([begun.includes(text), begun.includes('all is built'), opened.includes(text), opened.includes('correct')]).toEqual([true, false, true, false])
    expect(opened).toContain(workTexts.wasReviewed([`${data}/works/shop/reports/a1.1.md`]))
    // With what is asked for behind an answer nobody goes out for the whole review once more.
    expect(opened).not.toContain(checkTexts.callForReview(''))
    return end($, {})
  }
  agents.push({ id: 'a0', type: 'orchestra:check', status: 'running' })
  expect((await says(shares[2] ?? '')).text).toBe(endTexts.stillChecking)
  agents.splice(0)
  const held = await says(shares[0] ?? '', shares[2] ?? '')
  expect([held.isDone, held.text.startsWith(checkTexts.unreadShares([shares[0] ?? '', shares[2] ?? '']))]).toEqual([false, true])
  // Somebody else reads one of them.
  await send('a3', shares[0] ?? '')
  await answer('a3')
  const text = checkTexts.unreadShares([shares[2] ?? ''])
  const [first, second] = [await end($, {}), await end($, {})]
  expect([first.isDone, first.text.startsWith(text), second.isDone]).toEqual([false, true, true])
  expect(second.text).toContain(`${text}\n${endTexts.saysUnread}`)
})

test('a wish on the way in a review adds to it, and what was given out before still has to be read', async () => {
  const { $, record } = checked({ kind: 'question' })
  await sendAgent($, { ...spawned, prompt: 'Your share: till/' }, started)
  await $.clock.sleep(1000)
  const { text } = await open($, { work: 'shop', wish: true })
  expect([text.includes(checkTexts.unreadShares(['Your share: till/'])), text.includes(checkTexts.callForReview(''))]).toEqual([true, true])
  expect(record().wishAt).toBe(workRecord().wishAt)
})

test('what one answered before the last wish leaves its share unread, and what it answered since holds where it is cut off later', async () => {
  const { $, report, record } = checked({ kind: 'question' })
  const go = async (agentId: string, answer: string | null, resume = {}) => {
    await $.clock.sleep(1000)
    await sendAgent($, { ...spawned, ...resume, prompt: checkTexts.order(`${data}/works/shop/answers.jsonl`) }, () => Promise.resolve({ model: 'claude-opus-5-6', agentId }))
    await report(answer ?? '', { agentId, status: answer === null ? 'stopped' : 'completed' })
    await settleLooks($, record())
  }
  const again = (agentId: string) => go(agentId, null, { resume: { agentId } })
  const unread = async () => (await open($, { work: 'shop' })).text.includes(checkTexts.unreadShares(['']))
  await go('a1', 'Two faults.\nNot opened: none')
  await again('a1')
  expect([await unread(), (await end($, {})).isDone]).toEqual([false, true])
  // They want it reviewed again, and neither somebody new nor the one who knows it comes to an answer.
  await $.clock.sleep(1000)
  await open($, { work: 'shop' })
  await go('a2', null)
  expect(await unread()).toBe(true)
  await again('a1')
  expect([await unread(), (await end($, {})).isDone]).toEqual([true, false])
  await go('a3', 'It holds.\nNot opened: b.ts')
  await again('a3')
  expect([await unread(), (await end($, {})).text]).toEqual([false, checkTexts.leftUnread([checkTexts.notOpened('a3', 'b.ts')])])
})

test('of two answers to one look the later one says what was left unopened', async () => {
  const left = async (...answers: readonly string[]) => {
    const { $, report, looks } = checked()
    await sendAgent($, spawned, started)
    for (const answer of answers) await report(answer)
    return looks()[0]?.notOpened
  }
  const long = 'The till is wrong, and so is the list of what was sold.'
  expect(await left('I wait.\nNot opened: none', `${long}\nNot opened: b.ts`)).toBe('b.ts')
  expect(await left(`${long}\nNot opened: b.ts`, 'Done.\nNot opened: none')).toBe(null)
  expect(await left(`${long}\nNot opened: b.ts`, 'My report stands.')).toBe('b.ts')
})

test('while the stop of the person stands Claude is not told to have files read, and the end names them', async () => {
  const { $, agents, report, appended, record, files } = checked({ kind: 'question' })
  await sendAgent($, spawned, started)
  files.set(`${data}/works/shop/work.json`, JSON.stringify({ ...record(), stoppedAt: at }))
  await report('One fault.\nNot opened: b.ts')
  agents.push({ id: 'a1', type: 'orchestra:check', status: 'idle' })
  await settleLooks($, record())
  expect(appended).toEqual([])
  expect((await end($, {})).text).toBe(checkTexts.leftUnread([checkTexts.notOpened('a1', 'b.ts')]))
})

test('what an answer names as not opened, or does not say, is told to Claude and holds the end once', async () => {
  const told = async (answers: readonly string[], line = '') => {
    const { $, agents, report, appended, record } = checked({ kind: 'question' })
    for (const [index, answer] of answers.entries()) {
      const again = index === 0 ? {} : { resume: { agentId: 'a1' } }
      await sendAgent($, { ...spawned, ...again, prompt: `Look at it.${line}` }, started)
      await report(answer)
      agents.splice(0, 1, { id: 'a1', type: 'orchestra:check', status: 'idle' })
      await settleLooks($, record())
    }
    const first = await end($, {})
    return { told: appended.map(({ text }) => text), first, second: first.isDone ? first : await end($, {}) }
  }
  for (const [answer, files] of [
    ['One fault.\n\nNot opened: b.test.ts, docs/c.md', 'b.test.ts, docs/c.md'],
    ['One fault.\n\n**Not opened:** `b.test.ts`.', '`b.test.ts`'],
    ['One fault.\n\nNot opened: none (of b.lock only the head was read)', 'none (of b.lock only the head was read)'],
    ['One fault.\n\nNot opened: none (b.lock left out as generated)', 'none (b.lock left out as generated)'],
    ['One fault.\n\nNot opened: .gitignore', '.gitignore'],
    ['One fault.', ''],
    ['One fault.\n\n**Not opened:**\n\n- b.ts\n- docs/c.md\n\n- d.md', 'b.ts, docs/c.md, d.md'],
    ['One fault.\n\nNot opened (too many to read): b.ts', 'b.ts'],
    ['One fault.\n\nNot opened (of the share):\n- c.ts', 'c.ts'],
  ] as const) {
    const text = checkTexts.notOpened('a1', files)
    const { told: said, first, second } = await told([answer])
    expect([said, first, second.isDone]).toEqual([[text], { isDone: false, text: checkTexts.leftUnread([text]) }, true])
  }
  const isQuiet = async (...given: Parameters<typeof told>) => {
    const { told: said, first } = await told(...given)
    return said.length === 0 && first.isDone
  }
  for (const line of ['Not opened: none.', '"Not opened: none"', '`Not opened: none`', '> ## Not opened: "none".', 'Not opened: `none`', 'Not opened: nothing', 'Not opened: `.git` (a file of Git)', 'Not opened: none (b.lock and c.ts read as their diffs, new files whole)']) {
    expect([line, await isQuiet([`One fault.\n\n${line}`])]).toEqual([line, true])
  }
  expect(await isQuiet(['It loses money.'], `\n${errandLines.harm} the till loses money.`)).toBe(true)
  // A further message is answered in short. Where files were left, its answer has to say what became of them.
  expect(await isQuiet(['One fault.\nNot opened: none', 'It holds now.'])).toBe(true)
  const both = await told(['One fault.\nNot opened: b.ts', 'Nothing in it.'])
  expect(both.told).toEqual([checkTexts.notOpened('a1', 'b.ts'), checkTexts.notOpened('a1', '')])
  const read = await told(['One fault.\nNot opened: b.ts', 'Nothing in it.\nNot opened: none'])
  expect([read.told.length, read.first.isDone]).toEqual([1, true])
})

test('neither an answer nor a message that is kept holds a key', async () => {
  const key = `ghp_${'a1B2'.repeat(9)}`
  const answered = checked()
  await sendAgent(answered.$, spawned, started)
  await answered.report(`The page shows ${key}.`)
  const kept = corrected('all', { answeredAt: '2026-01-02T02:00:00.000Z', tokens: 200_000 })
  await sendAgent(kept.$, { ...messaged, prompt: `Look for ${key}.` }, started)
  const files = [answered.filed(), kept.files.get(`${data}/works/shop/reports/a1.message.md`)]
  expect(files.map((text) => [text === undefined, text?.includes(key)])).toEqual([
    [false, false],
    [false, false],
  ])
})
