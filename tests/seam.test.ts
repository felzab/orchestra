import type { AgentInfo, EngineInterface, SessionCompactInput, SessionCompactResult, SessionMessage } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Helper } from '../mod/core/records.ts'
import { answerCompact, compactAtSeam } from '../mod/events/seam.ts'
import { makeScope } from '../mod/events/session.ts'
import { noteTurnEnd } from '../mod/events/turn-end.ts'
import { findLiveSession } from '../mod/io/holder.ts'
import { answersTexts } from '../mod/text/answers.ts'
import { agentFiles, answerFrom, data, faultsIn, makeCaller, me, recorded, run, worked } from './caller.ts'
import { loadLimit } from './engine.ts'

const shop = `${data}/shop`
const at = recorded.createdAt
const ended = { answer: 'done', durationMs: 1, isAborted: false, turnId: 'one', reason: 'answer' } as const

/** A window: orchestra's own, or another, with the point at which Claude Code compacts, absent where that is off. */
interface Size {
  readonly isOwn?: boolean
  readonly point?: number
}
const own: Size = { isOwn: true, point: 467_000 }
const typed: Size = { point: 467_000 }
const small: Size = { point: 167_000 }
const large: Size = { point: 967_000 }

/**
 * This conversation in the open session of `shop`, whose compactions are counted. `running` is an agent at work. `said`
 * is what stands or happens now, which a test changes.
 */
async function sessionWith(size: Size, files: Readonly<Record<string, string>> = {}, running: string | null = null) {
  const engine = makeCaller({ files: { ...worked(me).files, ...files } })
  engine.state.set('heldWork', 'shop')
  const said = { tokens: 0, turns: 1, compactions: 0, rows: 0, text: '', compact: () => Promise.resolve({}) }
  const breakdown = () => ({
    totalTokens: said.tokens,
    ...(size.point === undefined ? {} : { autoCompactThreshold: size.point }),
  })
  const variable = size.isOwn === true ? '500000' : undefined
  const $ = {
    ...engine.$,
    plugin: { root: '/plugin' },
    agent: { list: () => Promise.resolve(running === null ? [] : [{ id: running, status: 'running' } as AgentInfo]) },
    env: {
      get: (name: string) =>
        name === 'CLAUDE_CODE_AUTO_COMPACT_WINDOW' ? Promise.resolve(variable) : engine.$.env.get(name),
    },
    session: {
      ...engine.$.session,
      usage: () => Promise.resolve({ context: { breakdown: breakdown() } }),
      turns: () => Promise.resolve(said.turns),
      append: (row: object) => {
        said.text = JSON.stringify(row)
        return Promise.resolve((said.rows += 1))
      },
    },
    command: {
      run: ({ command }: { readonly command: string }) => {
        if (command === 'compact') said.compactions += 1
        return said.compact()
      },
    },
  } as unknown as EngineInterface
  const scope = await makeScope($, run)
  const live = await findLiveSession($, scope)
  if (live === null) throw new Error('the session is live')
  /** Moves the clock over the timer, and lets all it set off come to its end. */
  const pass = async (): Promise<number> => {
    await $.clock.sleep(5_000)
    // Each key is worked out beside the script, as that of a scope is, so all that waits for one goes on meanwhile.
    for (let turn = 0; turn < 50; turn += 1) await keyOf('/shop')
    return said.compactions
  }
  /** Ends a turn at so many tokens, behind one that left the context small, and gives how often it was compacted. */
  const endAt = async (tokens: number): Promise<number> => {
    said.tokens = 0
    await compactAtSeam($, scope, live)
    said.tokens = tokens
    await compactAtSeam($, scope, live)
    return pass()
  }
  return { ...engine, $, said, pass, endAt }
}

const agent = (change: Parameters<typeof agentFiles>[2] = {}) => agentFiles('a1', 'S1-BUILD', change)
/** An agent whose report of the round `filed` stands, and the round that was judged, or `null`. */
const reported = (round: number, filed: number, judged: number | null, session = 'shop-1') => ({
  ...agent({ state: 'reported', rounds: round, session }),
  [`${shop}/reports/S1-BUILD.${String(filed)}.json`]: '{}',
  ...(judged === null
    ? {}
    : {
        [`${shop}/log/0001.jsonl`]: `${JSON.stringify({ at, kind: 'judged', session, conversation: me, agent: 'S1-BUILD', round: judged, verdict: 'accepted', reason: null })}\n`,
      }),
})
const asked = (holder: string, kind = 'question') => ({
  [`${shop}/ledger/0001.jsonl`]: `${JSON.stringify({ id: 'L-1', at, event: 'open', kind, text: 'Which till?', holder, agent: 'S1-BUILD' })}\n`,
})

test('the conversation is compacted at a seam past one of the two figures, and not while something waits for it', async () => {
  const rows: readonly (readonly [string, number, number, Size, Readonly<Record<string, string>>?, string?])[] = [
    ["orchestra's window at 300,000", 0, 300_000, own],
    ["orchestra's window past it", 1, 300_001, own],
    ['the same size by the person', 0, 301_000, typed],
    ['a window of 1,000,000', 0, 301_000, large],
    ['at the point', 0, 167_000, small],
    ['past the point', 1, 167_001, small],
    ['with an agent at work, up to the point', 0, 146_000, small, agent(), 'a1'],
    ['with an agent at work, past it', 1, 146_001, small, agent(), 'a1'],
    ['with compaction switched off', 0, 990_000, { isOwn: true }],
    ['a report nobody judged', 0, 301_000, own, reported(1, 1, null)],
    ['only an earlier round judged', 0, 301_000, own, reported(2, 2, 1)],
    ['an earlier round nobody judged, behind one without a report', 0, 301_000, own, reported(2, 1, null)],
    ['a judged report', 1, 301_000, own, reported(1, 1, 1)],
    ['a report of an earlier session', 1, 301_000, own, reported(1, 1, null, 'shop-0')],
    ['a question of an agent at work', 0, 301_000, own, { ...agent(), ...asked('coordinator') }, 'a1'],
    ['a question of one that has ended and was judged', 1, 301_000, own, { ...reported(1, 1, 1), ...asked('coordinator') }],
    ["the person's question", 1, 301_000, own, asked('person')],
    ['a finding', 1, 301_000, own, asked('coordinator', 'finding')],
  ]
  for (const [what, compactions, tokens, size, files, running] of rows) {
    const { endAt, ...engine } = await sessionWith(size, files, running)
    expect([what, await endAt(tokens), faultsIn(engine)]).toEqual([what, compactions, []])
  }
})

test('all of it is judged once more as the timer fires', async () => {
  const meanwhile: readonly (readonly [string, number, (one: Awaited<ReturnType<typeof sessionWith>>) => unknown])[] = [
    ['nothing', 1, () => null],
    ['another turn has begun', 0, ({ said }) => (said.turns += 1)],
    ['a question has come', 0, ({ files }) => Object.entries(asked('coordinator')).map(([path, text]) => files.set(path, text))],
  ]
  for (const [what, compactions, happen] of meanwhile) {
    const one = await sessionWith(own, agent(), 'a1')
    one.said.tokens = 0
    await noteTurnEnd(one.$, ended, run)
    one.said.tokens = 301_000
    await noteTurnEnd(one.$, ended, run)
    expect([what, one.said.compactions]).toEqual([what, 0])
    happen(one)
    expect([what, await one.pass()]).toEqual([what, compactions])
  }
})

test('a turn that the person broke off or that failed is no seam', async () => {
  const { $, said, pass } = await sessionWith(own)
  await noteTurnEnd($, ended, run)
  said.tokens = 301_000
  for (const reason of ['aborted', 'error'] as const) await noteTurnEnd($, { ...ended, reason }, run)
  expect(await pass()).toBe(0)
})

test('after an attempt that left the context as large none follows until it has been smaller', async () => {
  for (const compact of [() => Promise.resolve({}), () => Promise.reject(new Error('orchestra: $.command.run: not now'))]) {
    const { said, endAt, $, pass } = await sessionWith(own)
    said.compact = compact
    expect(await endAt(301_000)).toBe(1)
    await noteTurnEnd($, ended, run)
    expect(await pass()).toBe(1)
    expect(await endAt(301_000)).toBe(2)
  }
})

test('after a compaction that worked, the next turn that ends as large is compacted too', async () => {
  const { $, said, endAt, pass } = await sessionWith(own)
  said.compact = () => {
    said.tokens = 3_000
    return Promise.resolve({})
  }
  expect(await endAt(301_000)).toBe(1)
  said.tokens = 301_000
  await noteTurnEnd($, ended, run)
  expect(await pass()).toBe(2)
})

test('after a compaction at a seam the pages are named once, also where Claude Code passes the hook over', async () => {
  const rows: readonly (readonly [string, number, boolean, number, SessionCompactResult | null])[] = [
    // What came of it, how many texts, whether the hook is heard, the tokens left, and what the compaction gave.
    ['heard', 1, true, 3_000, { messages: [] }],
    ['passed over', 1, false, 3_000, { messages: [] }],
    ['called off', 0, true, 301_000, { skip: 'not now' }],
    ['passed over and called off', 0, false, 301_000, { skip: 'not now' }],
    ['refused', 0, false, 301_000, null],
  ]
  for (const [what, texts, isHeard, left, compacted] of rows) {
    const one = await sessionWith(own)
    one.said.compact = async () => {
      one.said.tokens = left
      if (compacted === null) throw new Error('orchestra: $.command.run: not now')
      const goOn = () => Promise.resolve(compacted)
      if (isHeard) await answerCompact(one.$, { trigger: 'manual', messages: [] }, { ...run, goOn })
      return {}
    }
    expect([what, await one.endAt(301_000), one.said.rows]).toEqual([what, 1, texts])
  }
})

test('while a work plans, the page on planning is among those to read again', async () => {
  for (const kind of ['plan', 'build']) {
    const work = { ...recorded, kind, sessions: [{ ...recorded.sessions[0], name: 'shop-plan' }] }
    const one = await sessionWith(own, { [`${shop}/work.json`]: JSON.stringify(work) })
    one.said.compact = () => Promise.resolve({ tokens: (one.said.tokens = 3_000) })
    expect([kind, await one.endAt(301_000), one.said.rows]).toEqual([kind, 1, 1])
    expect([kind, one.said.text.includes('/plugin/guide/planning.md')]).toEqual([kind, kind === 'plan'])
  }
})

test('after a compaction a work without a plan has the call for its check again, and no other has', async () => {
  const session = recorded.sessions[0]
  const rows: readonly (readonly [string, Readonly<Record<string, string>>, boolean])[] = [
    ['without a plan', {}, true],
    ['with a plan', { [`${shop}/plan.json`]: '{"format":1,"sessions":[]}' }, false],
    ['a review', { [`${shop}/work.json`]: JSON.stringify({ ...recorded, kind: 'review' }) }, false],
    ['one that nobody checks', { [`${shop}/work.json`]: JSON.stringify({ ...recorded, sessions: [{ ...session, way: 'quick' }] }) }, false],
  ]
  for (const [what, files, isGiven] of rows) {
    const one = await sessionWith(own, files)
    one.said.compact = () => Promise.resolve({ tokens: (one.said.tokens = 3_000) })
    await one.endAt(301_000)
    expect([what, one.said.rows, one.said.text.includes('Once all is built and committed, make this call'), one.said.text.includes('briefs/CHECK.md')]).toEqual([what, 1, isGiven, isGiven])
    expect(faultsIn(one)).toEqual([])
  }
})

test('a page that waits for answers is named after a compaction, as long as one of its questions is open', async () => {
  const items = ['L-1', 'L-2'].map((entry, index) => ({ number: index + 1, question: `${entry}?`, kind: 'approve', entry }))
  const line = (id: string, event: 'open' | 'close') => {
    const about = event === 'open' ? { kind: 'question', text: `${id}?`, holder: 'person' } : { how: 'answered', evidence: 'ruling 1' }
    return `${JSON.stringify({ id, at, event, ...about })}\n`
  }
  const path = `${shop}/asked/k3f2.json`
  const link = 'https://claude.ai/artifact/shop'
  const about = { page: 'k3f2', round: 2, path }
  const rows: readonly (readonly [string, string, string | null, readonly string[], string | null])[] = [
    ['a published page', 'waiting', link, [], answersTexts.waits({ ...about, count: 2, link })],
    ['a file, with one answered in the chat since', 'waiting', null, ['L-1'], answersTexts.waits({ ...about, count: 1, link: null })],
    ['each answered in the chat since', 'waiting', link, ['L-1', 'L-2'], null],
    ['an answered page', 'answered', link, [], null],
  ]
  for (const [what, state, address, closed, says] of rows) {
    const rounds = [{ round: 1, at, state: 'replaced', items }, { round: 2, at, state, items }]
    const one = await sessionWith(own, {
      [`${shop}/plan.json`]: '{"format":1,"sessions":[]}',
      [path]: JSON.stringify({ format: 1, page: 'k3f2', session: 'shop-1', link: address, rounds }),
      // The page of an earlier session.
      [`${shop}/asked/aaaa.json`]: JSON.stringify({ format: 1, page: 'aaaa', session: 'shop-0', link, rounds: [{ round: 1, at, state: 'waiting', items }] }),
      [`${shop}/ledger/0001.jsonl`]: [...items.map(({ entry }) => line(entry, 'open')), ...closed.map((id) => line(id, 'close'))].join(''),
    })
    one.said.compact = () => Promise.resolve({ tokens: (one.said.tokens = 3_000) })
    await one.endAt(301_000)
    const text = (JSON.parse(one.said.text) as { message: { content: { text: string }[] } }).message.content[0]?.text ?? ''
    expect([what, text.split('\n\n').slice(1)]).toEqual([what, says === null ? [] : [says]])
  }
})

test('after a compaction the coordinator of a live session finds which pages to read again, and no turn begins', { timeoutMs: loadLimit }, async ($, on) => {
  const { files } = worked(me, { conversations: [{ id: me, title: null, since: at }] })
  const engine = makeCaller({ files: { ...files, [`${shop}/plan.json`]: '{"format":1,"sessions":[]}', ...agent(), ...agentFiles('a2', 'S2-BUILD') } })
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now: Date.parse(at) })
  on('agent.list', () => ({ value: [] }))
  on('tool.register', () => ({ deny: 'it is only listed' }))
  const { appended } = mock.session(on)
  const messages: SessionMessage[] = [{ role: 'user', text: 'What came before.', toolUses: [] }]
  // What stands once it has run, so that a text that came ahead of it, and would be compacted too, goes red.
  let before = -1
  on('session.compact', (_$, e) => {
    before = appended().length
    return e.instructions === 'veto' ? { skip: 'not now' } : { messages }
  })
  const compact = async (e: Omit<SessionCompactInput, 'messages'>): Promise<number> => {
    const stood = appended().length
    await $.session.compact({ ...e, messages })
    expect(before).toBe(stood)
    return appended().length - stood
  }
  expect(await compact({ trigger: 'auto' })).toBe(0)
  // From here on the conversation holds the work.
  await $.session.start({ cwd: '/shop', surface: null, isInteractive: true })
  for (const [e, rows] of [
    [{ trigger: 'manual' }, 1],
    [{ trigger: 'auto' }, 1],
    [{ trigger: 'auto', agentId: 'a1' }, 0],
    [{ trigger: 'auto', agentId: 'of-another-plugin' }, 0],
    [{ trigger: 'precompute' }, 0],
    [{ trigger: 'precompute', agentId: 'a2' }, 0],
    [{ trigger: 'manual', instructions: 'veto' }, 0],
  ] as const) {
    expect([e, await compact(e)]).toEqual([e, rows])
  }
  // An agent of orchestra's that was compacted has that in its record, for whoever judges its report.
  const isCompacted = (name: string): unknown =>
    (JSON.parse(engine.files.get(`${shop}/agents/${name}.json`) ?? '') as Helper).isCompacted
  expect([isCompacted('S1-BUILD'), isCompacted('S2-BUILD')]).toEqual([true, undefined])
  const [row] = appended()
  const [block] = row?.message.content ?? []
  const text = block?.type === 'text' ? String(block.text) : ''
  expect(row?.message.type).toBe('user')
  const named = [...text.matchAll(/^- .*[\\/](guide[\\/]\w+\.md)$/gm)].map(([, page = '']) => page.replaceAll('\\', '/'))
  expect(named).toEqual(['guide/coordinator.md', 'guide/goals.md', 'guide/method.md', 'guide/traps.md'])
  // Without a plan the start's own page is all there is to go by, and Claude Code has put it back itself, so only the person's own words are read again.
  engine.files.delete(`${shop}/plan.json`)
  await compact({ trigger: 'manual' })
  const own = appended().at(-1)?.message.content[0]
  const said = own?.type === 'text' ? String(own.text).replaceAll('\\', '/') : ''
  expect(said.match(/^- .*$/gm)).toEqual([`- ${shop}/request.md`])
  expect(said).toMatch(/stands whole above, go on by it; where it is missing or cut short, read it: \S*\/skills\/start\/SKILL\.md\. /)
  expect(said).not.toContain('not in it any more')
  for (const path of [`${shop}/rulings.jsonl`, `${shop}/ledger`]) expect(said).toContain(path)
  expect(text).toContain('Before you decide or ask again, look in the rulings and the ledger.')
  for (const path of [`${shop}/rulings.jsonl`, `${shop}/ledger`]) expect(text).toContain(path)
  expect(faultsIn(engine)).toEqual([])
})
