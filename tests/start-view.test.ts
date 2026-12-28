// What `begin` says of the work it goes on with, and of how it was started.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Helper, PlannedItem, PlannedSession, Session, Work } from '../mod/core/records.ts'
import { composeView, type ViewPart } from '../mod/core/start-view.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCommand } from '../mod/events/command.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { answersTexts } from '../mod/text/answers.ts'
import { awayTexts } from '../mod/text/away.ts'
import { briefTexts } from '../mod/text/brief.ts'
import { dueTexts } from '../mod/text/due.ts'
import { folderTexts } from '../mod/text/folder.ts'
import { planReadingTexts } from '../mod/text/plan-reading.ts'
import { setUpTexts } from '../mod/text/setup.ts'
import { startViewTexts } from '../mod/text/start-view.ts'
import { statusTexts } from '../mod/text/status.ts'
import { workTexts } from '../mod/text/work.ts'
import { agentFiles, callOf, cutAt, data, held, inProject, makeCaller, me, recorded, run } from './caller.ts'

const shop = `${data}/shop`
const at = recorded.createdAt
const bytes = (text: string): number => new TextEncoder().encode(text).length

/** The first session of the work `shop` in this conversation, or in the one `change` names. */
const session = (change: Partial<Session> = {}): Session => ({
  number: 1,
  name: 'shop-1',
  branch: null,
  base: null,
  conversations: [{ id: me, title: null, since: at }],
  start: at,
  end: null,
  way: 'thorough',
  wayReason: null,
  stoppedAt: null,
  beganAt: '0a1b2c3',
  ...change,
})
const inOther = { conversations: [{ id: 'other', title: null, since: at }] }
const recordOf = (change: Partial<Work>): string => JSON.stringify({ ...recorded, ...change })

const planned = (change: Partial<PlannedSession> = {}): PlannedSession => ({
  number: 2,
  name: 'shop-2',
  state: 'planned',
  specification: null,
  preconditions: [],
  ...change,
})
const planOf = (sessions: readonly PlannedSession[], items: readonly Partial<PlannedItem>[] = []): string =>
  JSON.stringify({
    format: 1,
    sessions,
    items: items.map((one) => ({ title: `the ${one.id ?? ''}`, paths: [`${one.id ?? ''}/`], requirements: [], premises: [], ...one })),
  })

/** The ledger's lines, each an open entry with the next number. */
const ledgerOf = (entries: readonly { kind: string; text: string; holder: string; agent?: string; item?: string; trigger?: string; ruling?: number; from?: string }[]): string =>
  entries.map((entry, index) => `${JSON.stringify({ ...entry, id: `L-${String(index + 1)}`, at, event: 'open' })}\n`).join('')
const logOf = (conversation: string): string =>
  `${JSON.stringify({ at, kind: 'opened', session: 'shop-1', conversation })}\n`

const engineOf = (files: Readonly<Record<string, string>>) => {
  const engine = makeCaller({ files })
  const $ = {
    ...engine.$,
    plugin: { root: '/plugin' },
    agent: { list: () => Promise.resolve([]) },
  } as unknown as EngineInterface
  return { ...engine, $ }
}
type Folder = Pick<ReturnType<typeof engineOf>, '$' | 'state' | 'files'>

/** The model's call of `begin`, by default in the turn of a start the person typed. */
const begin = (folder: Folder, input: JsonObject = {}, isTyped = true) => {
  if (isTyped) folder.state.set('typedStart', { page: 'start', turnId: 'one' })
  return answerCall(folder.$, makeRegistry(folder.$), callOf('begin', 'coordinator', input), run)
}
/** The part behind the sentence on the work that is gone on with. */
const viewIn = (text: string): string => {
  const parts = text.split('\n\n')
  return parts[parts.findIndex((part) => part.startsWith('This conversation goes on with')) + 1] ?? ''
}

test('a plan session that is taken up names the page with its steps, and one that builds does not', async () => {
  for (const kind of ['plan', 'build'] as const) {
    const work = recordOf({ kind, sessions: [session({ name: 'shop-plan' })] })
    const { text } = await begin(engineOf({ [`${shop}/work.json`]: work }))
    expect([kind, text.includes(startViewTexts.plans('/plugin/guide/planning.md'))]).toEqual([kind, kind === 'plan'])
    // Before its approval every item of such a session is given up.
    const plan = planOf([], [{ id: 'S1', dropped: 'not wanted' }])
    const { text: over } = await begin(engineOf({ [`${shop}/work.json`]: work, [`${shop}/plan.json`]: plan }))
    expect([kind, over.includes(startViewTexts.allLanded)]).toEqual([kind, kind === 'build'])
  }
})

test('a page that waits for answers is named behind the questions to the person', async () => {
  const items = [{ number: 1, question: 'Which colour?', kind: 'approve', entry: 'L-1' }]
  const asked = { format: 1, page: 'k3f2', session: 'shop-1', link: null, rounds: [{ round: 1, at, state: 'waiting', items }] }
  const path = `${shop}/asked/k3f2.json`
  // While its session is open, and once that has ended and another one is planned.
  for (const end of [null, at]) {
    const { text } = await begin(
      engineOf({
        [`${shop}/work.json`]: recordOf({ sessions: [session({ ...(end === null ? {} : inOther), end })] }),
        [`${shop}/plan.json`]: planOf([planned()]),
        [`${shop}/ledger/0001.jsonl`]: ledgerOf([{ kind: 'question', text: 'Which colour?', holder: 'person' }]),
        [path]: JSON.stringify(asked),
      }),
    )
    expect([end, viewIn(text)]).toEqual([
      end,
      expect.stringContaining(
        `- L-1 (question): "Which colour?"\n${answersTexts.waits({ page: 'k3f2', round: 1, count: 1, link: null, path })}`,
      ),
    ])
  }
})

test('the view leaves out nothing of the person, and counts what else would pass 2,000 bytes', () => {
  const always = (length: number, letter = 'x'): ViewPart => ({ lines: [letter.repeat(length)] })
  const list = (length: number, letter = 'y'): ViewPart => ({ lines: [letter.repeat(length)], count: `${letter}: many` })
  const cases: [string, readonly ViewPart[], readonly string[]][] = [
    ['it just fits', [always(999), list(1000)], ['x'.repeat(999), 'y'.repeat(1000)]],
    ['one byte too many', [always(1000), list(1000)], ['x'.repeat(1000), 'y: many']],
    ['letters of two bytes', [always(501, 'ü'), list(1000)], ['ü'.repeat(501), 'y: many']],
    ['what stands behind it is laid down first', [list(1000), always(1500)], ['y: many', 'x'.repeat(1500)]],
    ['the lines of the person alone are too many', [list(10), always(2500), list(3, 'z')], ['y: many', 'x'.repeat(2500), 'zzz']],
    ['a part without a line', [{ lines: [], count: 'none' }, always(1)], ['x']],
  ]
  for (const [name, parts, lines] of cases) expect(composeView(parts), name).toEqual(lines)
})

test('before a planned session the view names what it needs, what waits and what was left, each once and in its place', async () => {
  const precondition = { text: 'The branch is pushed', command: ['git', 'push', '--dry-run'] }
  const step = { kind: 'step', text: 'Pay the invoice', holder: 'person' }
  const asked = { kind: 'question', text: 'Which colour?', holder: 'person' }
  const findings = (count: number) =>
    Array.from({ length: count }, (_one, index) => ({ kind: 'finding', text: `Fault ${String(index)} of the till`, holder: 'coordinator', item: 'S3' }))
  const work = recordOf({ sessions: [session({ ...inOther, end: at })] })
  const view = async (count: number) => {
    const claim = { kind: 'claim', text: 'src/till.ts', holder: 'S1-BUILD' }
    const { text } = await begin(
      engineOf({
        [`${shop}/work.json`]: work,
        [`${shop}/plan.json`]: planOf([planned({ specification: 'specs/shop-2.md', preconditions: [precondition] })]),
        [`${shop}/ledger/0001.jsonl`]: ledgerOf([claim, step, ...findings(count), asked]),
        [`${shop}/log/0001.jsonl`]: logOf('other'),
        [`${shop}/notes/shop-1.md`]: 'Mind the till.',
      }),
    )
    return viewIn(text)
  }
  const before = [
    startViewTexts.planned('shop-2', `${shop}/specs/shop-2.md`),
    workTexts.preconditions,
    workTexts.precondition(precondition),
    startViewTexts.lastLine(at),
    startViewTexts.persons,
  ]
  const note = startViewTexts.note(`${shop}/notes/shop-1.md`)
  expect((await view(1)).split('\n')).toEqual([
    ...before,
    '- L-2 (step): "Pay the invoice"',
    '- L-4 (question): "Which colour?"',
    startViewTexts.inherited,
    '- L-3 (finding, Claude has it, S3 fixes it): "Fault 0 of the till"',
    note,
  ])
  const full = await view(40)
  expect(bytes(full)).toBeLessThan(2001)
  expect(full.split('\n')).toEqual([
    ...before,
    '- L-2 (step): "Pay the invoice"',
    '- L-43 (question): "Which colour?"',
    `${startViewTexts.inherited} 40, named in ${shop}/ledger.`,
    note,
  ])

  // Many that the person let stand are a number, however much room there is.
  const stand = Array.from({ length: 6 }, () => ({ kind: 'finding', text: 'The sign is grey', holder: 'person', ruling: 1 }))
  const settled = engineOf({
    ...{ [`${shop}/work.json`]: work, [`${shop}/plan.json`]: planOf([planned()]) },
    [`${shop}/ledger/0001.jsonl`]: ledgerOf(stand),
  })
  expect(viewIn((await begin(settled)).text)).toBe(`Next session: "shop-2".\n${statusTexts.letStand} 6, named in ${shop}/ledger.`)

  // What Claude left as it is stands there too, and not with what the next session inherits.
  const aside = engineOf({
    ...{ [`${shop}/work.json`]: work, [`${shop}/plan.json`]: planOf([planned()]) },
    [`${shop}/ledger/0001.jsonl`]: ledgerOf([{ kind: 'finding', text: 'The sign is grey', holder: 'nobody', from: 'S1-BUILD 1 B1' }]),
  })
  expect(viewIn((await begin(aside)).text)).toBe(`Next session: "shop-2".\n${statusTexts.letStand}\n- L-1 (finding, with: nobody): "The sign is grey"`)

  // The plan's sentence stands in where no specification says what the session builds.
  const builds = 'The back office of the shop.'
  for (const [plan, said] of [
    [planned(), 'Next session: "shop-2".'],
    [planned({ builds }), `Next session: "shop-2". It builds, in the plan's words: "${builds}".`],
    [planned({ builds, specification: 'a.md' }), startViewTexts.planned('shop-2', `${shop}/a.md`)],
  ] as const) {
    const bare = engineOf({ [`${shop}/work.json`]: work, [`${shop}/plan.json`]: planOf([plan]) })
    expect(viewIn((await begin(bare)).text)).toBe(said)
  }
})

test('of a session that stopped the view says what landed, what is left, who left work, what waits and what is next', async () => {
  const project = inProject(
    engineOf({
      [held]: JSON.stringify({ conversation: me, title: null, work: 'shop' }),
      [`${shop}/plan.json`]: planOf(
        [planned({ name: 'shop-3' })],
        [
          { id: 'S1', landed: '4d5e6f7' },
          { id: 'S2' },
          { id: 'S3' },
          { id: 'S4', after: ['S2'] },
          { id: 'S5', dropped: 'not wanted' },
          ...['S6', 'S7', 'S8', 'S9'].map((id) => ({ id, after: ['S1'] })),
        ],
      ),
      [`${shop}/ledger/0001.jsonl`]: ledgerOf([
        { kind: 'claim', text: 'S3/a.ts', holder: 'S2-BUILD' },
        { kind: 'step', text: 'Pay the invoice', holder: 'person' },
        { kind: 'question', text: 'Which till?', holder: 'coordinator' },
        { kind: 'finding', text: 'The till is slow', holder: 'coordinator', item: 'S6' },
        // Nothing the person has to do, since they decided on it.
        { kind: 'finding', text: 'The sign is grey', holder: 'person', ruling: 1 },
        { kind: 'dispatch', text: 'Send S7-BUILD', holder: 'coordinator', agent: 'S7-BUILD', trigger: 'reset' },
        { kind: 'finding', text: 'The sign is crooked', holder: 'coordinator' },
      ]),
      [`${shop}/briefs/S7-BUILD.md`]: [
        briefTexts.agent('S7-BUILD'),
        briefTexts.job('build'),
        briefTexts.item('S7', 'the S7'),
      ].join('\n'),
      [`${shop}/log/0001.jsonl`]: logOf(me),
    }),
  )
  const { made, files } = project
  made.run('/shop', ['switch', '-c', 'shop-1'])
  const tip = made.run('/shop', ['rev-parse', 'HEAD']).stdout.trim()
  const open = session({ ...cutAt(tip), number: 2, name: 'shop-2' })
  files.set(`${shop}/work.json`, recordOf({ sessions: [session({ end: at }), open] }))
  const filed = { state: 'reported', report: 'reports/S2-BUILD.1.json' } as const
  const silent = { state: 'stopped', tree: null, branch: null, created: [] } as const
  const agents: [string, string, Partial<Helper>][] = [
    // Its work waits to land.
    ['a2', 'S2-BUILD', { ...filed, item: 'S2' }],
    // Cut off before it changed a file.
    ['a6', 'S6-BUILD', { ...silent, item: 'S6' }],
    // Cut off in its second round, so that the report is the first one's.
    ['a8', 'S8-BUILD', { ...filed, state: 'stopped', rounds: 2, item: 'S8' }],
    // Taken up by another one, whose work was given up.
    ['a9', 'S9-BUILD', { ...silent, item: 'S9' }],
    ['b9', 'S9-BUILD-2', { ...silent, ...filed, item: 'S9', succeeds: 'S9-BUILD' }],
    // Of the session before, kept as the person wished.
    ['a0', 'S0-BUILD', { state: 'stopped', session: 'shop-1', item: 'S0' }],
    // The reader `end` had sent out, whose item is no item of the plan.
    ['a1', 'shop-2-READ-PLAN', { ...silent, item: 'shop-2', type: 'orchestra:reviewer', job: 'read-plan' }],
    // Those who read the plan by an order of `plan-show`, whose work a new order takes up.
    ['a3', 'shop-2-SAVINGS-READ-PLAN', { ...silent, item: 'shop-2-SAVINGS', type: 'orchestra:reviewer', job: 'read-plan' }],
    ['a4', 'shop-2-REQUIREMENTS-READ-PLAN', { ...silent, item: 'shop-2-REQUIREMENTS', type: 'orchestra:reviewer', job: 'read-plan' }],
  ]
  for (const [id, name, change] of agents) {
    if (change.tree !== null) {
      const tree = `/shop/.claude/worktrees/agent-${id}`
      made.run('/shop', ['worktree', 'add', '-b', `worktree-agent-${id}`, tree, 'shop-1'])
      files.set(`${tree}/new.ts`, id)
    }
    for (const [path, text] of Object.entries(agentFiles(id, name, { session: 'shop-2', ...change }))) files.set(path, text)
  }
  const left = workTexts.helpers('shop', ['S6-BUILD', 'S8-BUILD'].map((name) => ({ name, dispatchedAt: at })))
  const { text } = await begin(project)
  expect(viewIn(text).split('\n')).toEqual([
    startViewTexts.began(at),
    left,
    workTexts.endCutOff('shop-2', 'shop-2-READ-PLAN'),
    startViewTexts.persons,
    '- L-2 (step): "Pay the invoice"',
    startViewTexts.undecided,
    '- L-3 (question, Claude has it): "Which till?"',
    '- L-7 (finding, Claude has it): "The sign is crooked"',
    statusTexts.letStand,
    '- L-5 (finding): "The sign is grey"',
    'Not landed: S2 "the S2", S3 "the S3", S4 "the S4", S6 "the S6", S7 "the S7", S8 "the S8", S9 "the S9".',
    'Landed: S1 "the S1".',
    'These agents have reported, and their work has not landed: S2-BUILD (S2).',
    'These agents wait to go out: S7-BUILD (S7). Where this answer says to make one of these calls again, make it now. ' +
      'Otherwise orchestra names each once it may go out.',
    'Next item that is ready: S9 "the S9".',
  ])

  files.set(`${shop}/ledger/0002.jsonl`, ledgerOf([{ kind: 'step', text: 'x'.repeat(2500), holder: 'person' }]).replace('L-1', 'L-9'))
  expect((await begin(project)).text, 'however long the lines of the person are').toContain(left)
})

test('what Claude left half made is named as its own, and what the person changed as theirs', async () => {
  const project = inProject(engineOf({ '/shop/till.ts': 'one\n', '/shop/sign.ts': 'one\n', '/shop/a.ts': 'one\n' }))
  const { made, files } = project
  const git = (...args: readonly string[]): string => made.run('/shop', args).stdout.trim()
  const commit = (path: string, text: string): string => {
    files.set(path, text)
    git('add', '-A')
    git('commit', '-m', `Change ${path}`)
    return git('rev-parse', 'HEAD')
  }
  git('switch', '-c', 'shop-1')
  const open = session(cutAt(git('rev-parse', 'HEAD'), { carried: ['sign.ts'] }))
  files.set(`${shop}/work.json`, recordOf({ sessions: [open] }))
  files.set(`${shop}/plan.json`, planOf([], [{ id: 'S1' }]))
  const landed = commit('/shop/a.ts', 'two\n')
  const line = (kind: string, fields: object, of = 'shop-1'): string =>
    `${JSON.stringify({ at, kind, session: of, conversation: me, ...fields })}\n`
  const edit = (name: string, of?: string): string => line('ownEdit', { path: `/shop/${name}` }, of)
  files.set(
    `${shop}/log/0001.jsonl`,
    [
      edit('a.ts'),
      line('landed', { agent: null, commit: landed, item: 'S1', paths: ['a.ts'], steps: [] }),
      ...['till.ts', 'sign.ts', 'new/one.ts'].map((name) => edit(name)),
      edit('old.ts', 'shop-0'),
    ].join(''),
  )
  const unrecorded = commit('/shop/b.ts', 'two\n')
  // The person changed `a.ts` once Claude's change of it had landed, and `old.ts` is an earlier session's.
  for (const name of ['till.ts', 'sign.ts', 'new/one.ts', 'a.ts', 'old.ts']) files.set(`/shop/${name}`, 'three\n')
  const { text } = await begin(project)
  expect(text).toContain(folderTexts.halfMade(['sign.ts', 'till.ts', 'new/'], ['sign.ts']))
  // Without `HEAD` it would hide what the person has staged, which a commit by the file's path takes along.
  expect(text).toContain('Look with `git diff HEAD`, ')
  expect(text).toContain('no Git commit yet: "a.ts", "old.ts". The playback says')
  expect(text).toContain(startViewTexts.unrecorded([{ id: unrecorded, subject: 'Change /shop/b.ts' }]))
  // New work would carry them to its own branch, where they counted as the person's.
  const beside = (await begin(project, { new: true })).text
  expect(beside).toContain(folderTexts.halfMadeOf('shop', 'shop-1', ['sign.ts', 'till.ts', 'new/'], ['sign.ts']))
  expect(beside).toContain('no Git commit yet: "a.ts", "old.ts". The playback says')

  files.set(`${shop}/log/0002.jsonl`, line('landed', { agent: null, commit: unrecorded, item: 'S1', paths: ['b.ts'], steps: [] }))
  expect((await begin(project)).text).not.toContain('the log holds none of them')

  // A line that cannot be read may be the landing of a commit, and costs nothing else.
  const path = `${shop}/log/0002.jsonl`
  files.set(path, '{"at":')
  const cut = (await begin(project)).text
  expect(cut).not.toContain('the log holds none of them')
  expect(cut).toContain(startViewTexts.ready({ id: 'S1', title: 'the S1' }))
  // A whole file that does not open may hold the judgement of a report.
  const read = (from: string): Promise<string> =>
    from === path ? Promise.reject(new Error(`$.fs.read(${from}) failed: EBUSY`)) : project.$.fs.read(from)
  const $ = { ...project.$, fs: { ...project.$.fs, read } } as unknown as EngineInterface
  expect((await begin({ ...project, $ })).text).toContain(startViewTexts.nextUnknown)
})

test('a session that stopped with nothing to send out says why', async () => {
  const waits = (trigger: string, kind = 'dispatch'): Readonly<Record<string, string>> => ({
    [`${shop}/ledger/0001.jsonl`]: ledgerOf([
      { kind, text: 'Send it', holder: 'coordinator', agent: 'S1-BUILD', trigger },
    ]),
    [`${shop}/briefs/S1-BUILD.md`]: [
      briefTexts.agent('S1-BUILD'),
      briefTexts.job('build'),
      briefTexts.item('S1', 'the S1'),
    ].join('\n'),
  })
  const isHeld = startViewTexts.held([{ name: 'S1-BUILD', item: 'S1' }])
  const none = startViewTexts.landed([])
  const over = planOf([], [{ id: 'S1', landed: '4d5e6f7' }, { id: 'S2', dropped: 'not wanted' }])
  const circle = planOf([], [{ id: 'S1', after: ['S2'] }, { id: 'S2', after: ['S1'] }])
  const isOver = startViewTexts.landed([{ id: 'S1', title: 'the S1' }])
  const began = startViewTexts.began(at)
  const read = { state: 'reported', report: 'reports/S1-READ.1.json', type: 'orchestra:reviewer', job: 'review-code' } as const
  const review = {
    [`${shop}/work.json`]: recordOf({ kind: 'review', sessions: [session()] }),
    ...agentFiles('a1', 'S1-READ', { ...read, item: 'S1', tree: null, branch: null, created: [] }),
    [`${shop}/log/0001.jsonl`]: `${JSON.stringify({ at, kind: 'judged', session: 'shop-1', conversation: me, agent: 'S1-READ', round: 1, verdict: 'accepted', reason: null })}\n`,
  }
  const cases: [string | null, readonly string[], Readonly<Record<string, string>>?][] = [
    // Without a plan none is missed.
    [null, [began]],
    [planOf([], []), [began, startViewTexts.noItem]],
    // As the reader the end sends out.
    [planOf([], []), [began, isHeld, startViewTexts.noItem], waits('reset')],
    [over, [isOver, startViewTexts.allLanded]],
    [planOf([], [{ id: 'S1', dropped: 'not wanted' }]), [began, startViewTexts.allLanded]],
    [planOf([], [{ id: 'S1', landed: '4d5e6f7' }, { id: 'S2', stage: 'whole' }]), [isOver, startViewTexts.allLanded]],
    [over, [isOver, isHeld, startViewTexts.allLanded], waits('reset')],
    [circle, [none, startViewTexts.noneReady], { [`${shop}/work.json`]: recordOf({ sessions: [session({ way: 'simple' })] }) }],
    // Before anybody builds at `thorough`, that is not what keeps them back.
    [circle, [none, planReadingTexts.due]],
    [
      planOf([], [{ id: 'S1', requirements: ['REQ-1'] }]),
      [none, planReadingTexts.waitsForAnswer(['S1'])],
      { [`${shop}/ledger/0001.jsonl`]: ledgerOf([{ kind: 'question', text: 'Two readings (plan.json :: REQ-1)', holder: 'person', from: 'shop-1-REQUIREMENTS-READ-PLAN 1 F1' }]) },
    ],
    // Of a review the parts are named that nobody has read, and what a stage left behind is no part of a work that builds.
    [planOf([], [{ id: 'S1', stage: 'slice' }, { id: 'S2', stage: 'slice' }]), [began, startViewTexts.unread([{ id: 'S2', title: 'the S2' }])], review],
    [planOf([], [{ id: 'S1', stage: 'whole' }]), [began]],
    [planOf([], [{ id: 'S1' }]), [none, isHeld], waits('reset')],
    [planOf([], [{ id: 'S1' }]), [none, isHeld], waits('reset', 'message')],
    // No other one has a place either.
    [planOf([], [{ id: 'S1' }, { id: 'S2' }]), [none, isHeld], waits('slot')],
    // The stop was lifted, and the conversation ended before the agent was sent out.
    [planOf([], [{ id: 'S1' }]), [none, isHeld], waits('go-on')],
    // Whose record it is cannot be read.
    [
      planOf([], [{ id: 'S1' }, { id: 'S2' }]),
      [none, startViewTexts.nextUnknown],
      { [`${shop}/agents/S1-BUILD.json`]: '{"cut' },
    ],
  ]
  for (const [plan, last, more = {}] of cases) {
    const files = { [`${shop}/work.json`]: recordOf({ sessions: [session()] }), ...more }
    const { text } = await begin(engineOf(plan === null ? files : { ...files, [`${shop}/plan.json`]: plan }))
    expect(viewIn(text).split('\n').slice(-last.length)).toEqual(last)
  }

  // While somebody reads the requirements that is why, and the view names that one among those at work.
  const reader = { state: 'running', type: 'orchestra:reviewer', job: 'read-plan', item: 'shop-1-REQUIREMENTS', tree: null, branch: null } as const
  const folder = engineOf({
    [`${shop}/work.json`]: recordOf({ sessions: [session()] }),
    [`${shop}/plan.json`]: planOf([], [{ id: 'S1' }, { id: 'S2' }]),
    ...agentFiles('a1', 'shop-1-REQUIREMENTS-READ-PLAN', reader),
  })
  const list = () => Promise.resolve([{ id: 'a1', type: 'orchestra:reviewer', status: 'running' }])
  const { text } = await begin({ ...folder, $: { ...folder.$, agent: { list } } as unknown as EngineInterface })
  expect([text.includes('shop-1-REQUIREMENTS-READ-PLAN'), text.includes(startViewTexts.noneReady)]).toEqual([true, false])
})

test('no agent is to go out again for a document whose report was judged or is still to be judged', async () => {
  const design = 'shop/design/inventory.md'
  const item = { state: 'reported', report: 'reports/S1-BUILD.1.json', tree: null, branch: null, created: [] } as const
  const files = {
    [`${shop}/work.json`]: recordOf({ kind: 'plan', sessions: [session({ name: 'shop-plan' })] }),
    [`${shop}/plan.json`]: planOf([], [{ id: 'S1', paths: [design] }, { id: 'S2', paths: ['shop/design/data.md'] }]),
    [`${shop}/reports/S1-BUILD.1.json`]: '{}',
    ...agentFiles('a1', 'S1-BUILD', { ...item, session: 'shop-plan' }),
  }
  const judged = { at, kind: 'judged', session: 'shop-plan', conversation: 'other', agent: 'S1-BUILD', round: 1, reason: null }
  for (const [verdict, next] of [['sent-back', 'S2'], ['accepted', 'S2'], [null, 'S2']] as const) {
    const log: Record<string, string> = verdict === null ? {} : { [`${shop}/log/0001.jsonl`]: `${JSON.stringify({ ...judged, verdict })}\n` }
    const { text } = await begin(engineOf({ ...files, ...log }))
    expect([verdict, viewIn(text)]).toEqual([verdict, expect.stringContaining(startViewTexts.ready({ id: next, title: `the ${next}` }))])
    expect([verdict, viewIn(text).includes('nobody has judged their reports yet: S1-BUILD (S1).')]).toEqual([verdict, verdict === null])
    expect([verdict, viewIn(text).includes(dueTexts.sentBack('S1', 'S1-BUILD'))]).toEqual([verdict, verdict === 'sent-back'])
  }
})

test("where begin did not lift the person's stop the view opens with it, and where it did the view is silent", async () => {
  const files = {
    [held]: JSON.stringify({ conversation: me, title: null, work: 'shop' }),
    [`${shop}/work.json`]: recordOf({ sessions: [session({ stoppedAt: at })] }),
    [`${shop}/plan.json`]: planOf([], [{ id: 'S1' }]),
  }
  const view = viewIn((await begin(engineOf(files), {}, false)).text)
  expect(view).toStartWith(startViewTexts.stopStands)
  expect(view).toContain(startViewTexts.ready({ id: 'S1', title: 'the S1' }))
  expect((await begin(engineOf(files))).text).not.toContain(startViewTexts.stopStands)
})

test('a planned session does not begin in the conversation that holds a whole one, and everything else does', async () => {
  const ended = session({ end: at })
  const till = { ...recorded, name: 'till' }
  const tillPath = `${data}/till/work.json`
  const plan = { [`${shop}/plan.json`]: planOf([planned()]) }
  const says = workTexts.beginsElsewhere('shop-2')
  const cases: [string, Readonly<Record<string, string>>, JsonObject, boolean][] = [
    ['its session before ended here', { ...plan, [`${shop}/work.json`]: recordOf({ sessions: [ended] }) }, {}, true],
    // As after `/clear`: another conversation than the one that is named.
    ['it ended in another', { ...plan, [`${shop}/work.json`]: recordOf({ sessions: [{ ...ended, ...inOther }] }) }, {}, false],
    ['new work', { ...plan, [`${shop}/work.json`]: recordOf({ sessions: [ended] }) }, { new: true }, false],
    [
      "another work's session ended here",
      {
        ...plan,
        [`${shop}/work.json`]: recordOf({ sessions: [{ ...ended, ...inOther }] }),
        [tillPath]: JSON.stringify({ ...till, end: { at, how: 'done' }, sessions: [{ ...ended, name: 'till-1' }] }),
      },
      {},
      true,
    ],
    [
      'a session that stopped',
      {
        [`${shop}/work.json`]: recordOf({ sessions: [ended] }),
        [tillPath]: JSON.stringify({ ...till, sessions: [session({ ...inOther, name: 'till-1' })] }),
      },
      { work: 'till' },
      false,
    ],
    ['none is planned', { [`${shop}/work.json`]: recordOf({ sessions: [ended] }) }, {}, false],
    [
      'none is planned, and it ended in another',
      { [`${shop}/work.json`]: recordOf({ sessions: [{ ...ended, ...inOther }] }) },
      {},
      false,
    ],
  ]
  for (const [name, files, input, isElsewhere] of cases) {
    const folder = engineOf(files)
    const { text, exitCode } = await begin(folder, input)
    expect([name, text === says, exitCode]).toEqual([name, isElsewhere, isElsewhere ? 1 : 0])
    // Said before the person chooses the next session, so that they know what it takes.
    expect([name, text.includes('the next one needs a new conversation')]).toEqual([name, name === 'none is planned'])
    if (!isElsewhere) continue
    expect(folder.steps).toEqual([])
    // Nothing in this conversation takes the folder back from the one that begins the session.
    expect(folder.state.get('typedStart')).toBeNull()
  }
})

test('the set-up that a start puts first is not noted as one the person typed', async () => {
  const folder = engineOf({})
  expect((await begin(folder)).text).toContain(setUpTexts.due)
  expect(folder.state.get('typedStart')).toEqual({ page: 'start', turnId: 'one' })
})

test('begin says where the files of each work stand that waits and is not gone on with', async () => {
  const till = `${data}/till`
  const works = {
    [`${shop}/work.json`]: recordOf({ sessions: [session({ ...inOther, end: at })] }),
    [`${till}/work.json`]: JSON.stringify({ ...recorded, name: 'till', sessions: [session({ ...inOther, name: 'till-1', end: at })] }),
  }
  const shops = startViewTexts.filesOf('shop', shop)
  const tills = startViewTexts.filesOf('till', till)
  const cases: [string, Readonly<Record<string, string>>, JsonObject, readonly boolean[]][] = [
    ['new work beside them', works, { new: true }, [true, true]],
    ['several, and none is named', works, {}, [true, true]],
    [
      'the one this conversation works on already',
      { ...works, [held]: JSON.stringify({ conversation: me, title: null, work: 'shop' }) },
      {},
      [false, true],
    ],
  ]
  for (const [name, files, input, said] of cases) {
    const lines = (await begin(engineOf(files), input)).text.split('\n')
    expect([name, ...[shops, tills].map((line) => lines.includes(line))]).toEqual([name, ...said])
  }
})

test('begin names what spares the person questions in default and in accept-edits mode, and in no other', async () => {
  const { defaultMode, acceptEditsMode } = startViewTexts
  for (const mode of ['default', 'acceptEdits', 'bypassPermissions', 'dontAsk', 'auto', 'plan', undefined]) {
    const folder = engineOf({})
    folder.state.set('mode', mode)
    const { text } = await begin(folder)
    expect([mode, text.includes(defaultMode), text.includes(acceptEditsMode)]).toEqual([mode, mode === 'default', mode === 'acceptEdits'])
  }
})

test("the line on the person's return is Claude's to pass on where Claude called", async () => {
  const work = recordOf({ away: { since: at }, sessions: [session(inOther)] })
  const { text } = await begin(engineOf({ [`${shop}/work.json`]: work }))
  expect(text).toStartWith(`${awayTexts.tell}\n\nYou count as back.`)
})

test('begin says that nobody can answer where a script typed the start, and never to a person who is there', async () => {
  const files = { [`${shop}/work.json`]: recordOf({ sessions: [session({ ...inOther, end: at })] }) }
  const mine = { ...files, [held]: JSON.stringify({ conversation: me, title: null, work: 'shop' }) }
  type Kind = 'composer' | 'sdk'
  const cases: [string, Readonly<Record<string, string>>, JsonObject, readonly [string, Kind][], boolean][] = [
    ['by a script', files, {}, [['start', 'sdk']], true],
    ['by a script, with a request', files, { new: true }, [['start', 'sdk']], true],
    ['by a script, in a conversation that holds the work', mine, {}, [['start', 'sdk']], true],
    ['by the person', files, {}, [['start', 'composer']], false],
    ['by the person, after a script', files, {}, [['start', 'sdk'], ['start', 'composer']], false],
    ['by nobody, as where the person wrote after a page of another name', files, {}, [['setup', 'composer']], false],
    ['by nobody, after a page a script typed', files, {}, [['setup', 'sdk']], false],
  ]
  for (const [name, given, input, pages, isSaid] of cases) {
    const folder = engineOf(given)
    for (const [page, kind] of pages) {
      const presentation = { isFullscreen: false, columns: 80 }
      await answerCommand(folder.$, { command: `orchestra:${page}`, args: '', origin: { kind }, presentation }, run)
    }
    // The first call takes the folder where a work goes on, which uses a typed start up.
    for (const time of ['first', 'once more']) {
      const { text } = await begin(folder, input, false)
      expect([name, time, text.includes(startViewTexts.nobodyThere)]).toEqual([name, time, isSaid])
      // A work that was opened and has ended leaves no step to do, so a bare command stands behind none.
      const [sentence = ''] = /[^.]*last line[^.]*\./.exec(text) ?? []
      expect([name, time, sentence.includes('open no session')]).toEqual([name, time, isSaid])
    }
  }
})
