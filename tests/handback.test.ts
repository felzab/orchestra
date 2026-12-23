// The handback: what the last reply of a session tells the person, from the files as they stand.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Helper, LogLine, Plan, Session, Work } from '../mod/core/records.ts'
import type { Answer, Caller, JsonObject } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { answerCall } from '../mod/ops/do.ts'
import { end } from '../mod/ops/end.ts'
import { handbackParts } from '../mod/ops/handback.ts'
import { handbackTexts } from '../mod/text/handback.ts'
import { agentFiles, callOf, cutAt, data, faultsIn, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'

const { headings, updates } = handbackTexts
const five = [headings.outcome, headings.done, headings.checked, headings.yours, headings.left]
const shop = `${data}/shop`
const at = recorded.createdAt
const jsonLines = (lines: readonly object[]): string => lines.map((line) => `${JSON.stringify(line)}\n`).join('')

interface State {
  readonly session?: Partial<Session>
  readonly plan?: Partial<Plan>
  readonly log?: readonly (JsonObject & { readonly kind: string })[]
  readonly files?: Readonly<Record<string, string>>
  readonly surfaces?: readonly string[]
  /** What Git answers from now on to each look at its branches, a rejection where it ran out of its time. */
  readonly listed?: () => Promise<{ readonly exitCode: number; readonly stdout: string; readonly stderr: string }>
}

/** A project in whose session `shop-1` this conversation works, on its own branch unless `session` says otherwise. */
function project({ session, plan, log = [], files = {}, surfaces = [], listed }: State) {
  const conversations = [{ id: me, title: null, since: at }]
  const engine = inProject(
    makeCaller({
      files: {
        ...worked(me, { ...cutAt('0a1b2c3', { isBranchOurs: false }), conversations, ...session }).files,
        [`${shop}/plan.json`]: JSON.stringify({ format: 1, sessions: [], ...plan }),
        [`${shop}/log/0001.jsonl`]: jsonLines(log.map((one) => ({ at, session: 'shop-1', conversation: me, ...one }))),
        ...files,
      },
    }),
  )
  engine.made.run('/shop', ['switch', '-c', 'shop-1'])
  const { process } = engine.$
  const $ = {
    ...engine.$,
    process: {
      run: (...[argv, init]: Parameters<typeof process.run>) =>
        listed !== undefined && argv.includes('for-each-ref') ? listed() : process.run(argv, init),
    },
    agent: { list: () => Promise.resolve([]) },
    session: { ...engine.$.session, surfaces: () => Promise.resolve(surfaces) },
  } as unknown as EngineInterface
  const operations = [end($, handbackParts($), [])]
  return {
    ...engine,
    end: (caller: Caller = 'coordinator'): Promise<Answer> =>
      answerCall($, { operations, holds: [] }, callOf('end', caller), { ...run }),
    /** The handback where the person ends the work here, which nothing but the facts says. */
    stop: async (): Promise<string> => {
      const read = (name: string) => JSON.parse(engine.files.get(`${shop}/${name}`) ?? '') as unknown
      const work = read('work.json') as Work
      const [own] = work.sessions
      if (own === undefined) throw new Error('the record holds a session')
      const call = { ...(await makeScope($, run)), input: {}, agentId: null, origin: null, isTyped: false, notes: [] }
      const facts = {
        call: { ...call, caller: 'coordinator' as const },
        folder: shop,
        work,
        session: own,
        plan: read('plan.json') as Plan,
        next: null,
        lines: (engine.files.get(`${shop}/log/0001.jsonl`) ?? '')
          .split('\n')
          .filter((line) => line !== '')
          .map((line) => JSON.parse(line) as LogLine),
        endsWork: 'Leave it there.',
        isAgain: false,
      }
      const said: (string | null)[] = []
      for (const one of handbackParts($)) if (one.kind === 'section') said.push(await one.text(facts))
      return said.filter((one) => one !== null).join('\n\n')
    },
  }
}

/** Each part of the handback by its heading, in their order. */
const partsOf = (text: string): ReadonlyMap<string, string> =>
  new Map(
    text
      .split(/^## /m)
      .slice(1)
      .map((one): [string, string] => {
        const [heading = '', ...body] = one.trim().split('\n')
        return [heading, body.join('\n').trim()]
      }),
  )

const requirement = (id: string, statement: string, more: object = {}) => ({
  id,
  statement,
  source: 'sentence 1',
  proof: 'A test',
  session: 'shop-1',
  ...more,
})
const shown = (landing: string | null) => ({
  kind: 'test' as const,
  evidence: [{ at, kind: 'test' as const, what: 'pnpm test', result: '0', commit: landing, landing }],
})
const item = (id: string, title: string, requirements: readonly string[], landed?: string) => ({
  id,
  title,
  paths: ['src/planned.ts'],
  requirements,
  premises: [],
  ...(landed === undefined ? {} : { landed }),
})
const landing = (id: string, commit: string, ...paths: readonly string[]) => ({
  kind: 'landed',
  agent: `${id}-BUILD`,
  commit,
  item: id,
  paths,
  steps: [],
})
const next = { number: 2, name: 'shop-2', state: 'planned' as const, specification: null, preconditions: [] }
const entry = (id: string, kind: string, text: string, holder: string, more: object = {}) => ({
  id,
  at,
  event: 'open',
  kind,
  text,
  holder,
  ...more,
})
/** A work whose one session has ended, so that no handback after it is the first on this computer. */
const earlier = JSON.stringify({
  ...recorded,
  name: 'barn',
  workspace: '/barn',
  end: { at, how: 'done' },
  sessions: recorded.sessions.map((one) => ({ ...one, name: 'barn-1', end: at })),
})

test('each thing of the session stands once under its heading, and last how the next one begins', async () => {
  const words = (statement: string) => ({ statement, proof: 'A test' })
  const amendment = { evidence: 'Seen.', ruling: null, specificationLines: [], costOfReversal: 'None' }
  const state: State = {
    plan: {
      sessions: [{ ...next, builds: 'the back office.' }],
      requirements: [
        requirement('REQ-1', 'It adds up.', shown('b2')),
        requirement('REQ-2', 'It prints.', { dropped: { ruling: 1 } }),
        requirement('REQ-3', 'It exports.', { carried: { holder: 'shop-2', ruling: null }, session: 'shop-2' }),
        requirement('REQ-4', 'It pays out.', { carried: { holder: 'the bank', ruling: 2 } }),
        requirement('REQ-5', 'It counts stock.', { session: 'shop-2' }),
        // The step in which the insurer took it over is closed.
        requirement('REQ-6', 'It insures.', { carried: { holder: 'the insurer', ruling: 3 } }),
      ],
      items: [item('S1', 'The till', ['REQ-1'], 'b2'), item('S2', 'The drawer', []), item('S3', 'The shelf', [])],
    },
    log: [
      landing('S1', 'b1', 'src/a.ts'),
      landing('S1', 'b2', 'src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts'),
      landing('S2', 'c1', 'src/gone.ts'),
      { ...landing('S3', 'a1', 'src/shelf.ts'), session: 'shop-0' },
      { ...landing('S1', 'a2', 'src/kept.ts'), session: 'shop-0' },
      { ...landing('S2', 'f1', 'src/old.ts'), session: 'shop-0' },
      { kind: 'undone', landing: 'f1', revert: 'f2', session: 'shop-0' },
      // One change of the coordinator's own, in two commits.
      { ...landing('', 'd1', 'src/own.ts'), agent: null, item: null },
      { ...landing('', 'd2', 'src/own.ts'), agent: null, item: null },
      { ...landing('', 'e1', 'src/direct.ts'), agent: null, item: null },
      {
        kind: 'gateRan',
        commit: 'b200000000',
        commands: [
          { command: 'pnpm test', exitCode: 0, seconds: 1, output: 'o' },
          { command: 'pnpm lint', exitCode: 1, seconds: 1, output: 'o' },
          { command: 'pnpm e2e', exitCode: null, seconds: 1, output: 'o' },
        ],
        notRun: ['pnpm audit'],
      },
      { kind: 'undone', landing: 'c1', revert: 'c2' },
      { kind: 'undone', landing: 'a1', revert: 'a3' },
      { kind: 'undone', landing: 'd1', revert: 'd3' },
      { kind: 'undone', landing: 'd2', revert: 'd3' },
      // Two undos that were undone, so that what they took back stands.
      { kind: 'undone', landing: 'b2', revert: 'b3' },
      { kind: 'undone', landing: 'b3', revert: 'b4' },
      { kind: 'undone', landing: 'a2', revert: 'a4' },
      { kind: 'undone', landing: 'a4', revert: 'a5' },
      { kind: 'noted', number: 1, note: 'unasked', text: 'The readme was wrong' },
      { kind: 'noted', number: 2, note: 'unasked', text: 'The readme was mended', replaces: 1 },
      { kind: 'noted', number: 3, note: 'by-hand', text: 'The branch was merged by hand' },
      { kind: 'noted', number: 4, note: 'mishap', text: 'A test hung' },
      { kind: 'noted', number: 5, note: 'unasked', text: 'Long ago', session: 'shop-0' },
    ],
    files: {
      [`${shop}/ledger/0001.jsonl`]: jsonLines([
        entry('L-1', 'question', 'Blue or red?', 'person'),
        entry('L-2', 'finding', 'The total rounds down', 'coordinator', { requirement: 'REQ-3' }),
        entry('L-3', 'claim', 'src/claimed.ts', 'S1-BUILD'),
        entry('L-4', 'dispatch', 'Dispatch S9-BUILD', 'coordinator'),
        entry('L-5', 'step', 'The bank opens the account', 'the bank', { requirement: 'REQ-4' }),
        entry('L-6', 'step', 'The colours are to be picked', 'shop-2'),
      ]),
      [`${shop}/amendments.jsonl`]: jsonLines([
        {
          ...amendment,
          id: 'AM-1',
          at: '2026-01-01T00:00:00+00:00',
          changes: [{ requirement: 'REQ-1', planned: words('Before'), built: words('Earlier') }],
          reason: 'Another session',
          decidedBy: 'coordinator',
        },
        {
          ...amendment,
          id: 'AM-2',
          at,
          changes: [
            { requirement: 'REQ-1', planned: words('It adds'), built: words('It adds up') },
            { requirement: 'REQ-2', planned: words('It prints'), built: null, dropped: true },
          ],
          reason: 'Nobody prints',
          decidedBy: 'person',
        },
      ]),
      [`${data}/barn/work.json`]: earlier,
    },
  }
  const typed: string[] = []
  for (const caller of ['coordinator', 'person'] as const) {
    const one = project(state)
    for (const [agentId, name, more] of [
      ['a7', 'S1-BUILD', {}],
      ['a8', 'S2-BUILD', { keptAt: at }],
    ] satisfies [string, string, Partial<Helper>][]) {
      const tree = `/shop/.claude/worktrees/agent-${agentId}`
      one.made.run('/shop', ['worktree', 'add', '-b', `worktree-agent-${agentId}`, tree])
      one.files.set(`${tree}/own.ts`, 'new\n')
      const written = agentFiles(agentId, name, { state: 'reported', ...more })
      for (const [path, text] of Object.entries(written)) one.files.set(path, text)
    }
    const { exitCode, text } = await one.end(caller)
    typed.push(text)
    expect([exitCode, one.asked, faultsIn(one)]).toEqual([0, [], []])
    expect([...one.files.keys()].filter((path) => path.includes('handback'))).toEqual([])
  }
  expect(typed[0]).toBe(typed[1])

  const parts = partsOf(typed[0] ?? '')
  const more = [headings.amended, headings.unasked, headings.byHand, headings.next]
  expect([...parts.keys()]).toEqual([...five, ...more])
  const under = (heading: string): string => parts.get(heading) ?? ''
  expect(under(headings.outcome)).toStartWith('The session `shop-1` has ended.')
  expect(under(headings.outcome)).toContain('1 shown to hold, 1 given up on your word, 2 passed on.')
  expect(under(headings.outcome)).not.toContain('It counts stock')
  expect(under(headings.done)).toStartWith(
    [
      '- The till: `src/a.ts`, `src/b.ts`, `src/c.ts`, 1 more',
      '- A change outside the planned work: `src/direct.ts`',
      '- Taken back: The shelf: `src/shelf.ts`',
      '',
      'All of it is on the Git branch `shop-1`.\n',
    ].join('\n'),
  )
  expect(under(headings.checked)).toStartWith('Shown to hold: 1 by a test.\n')
  expect(under(headings.checked)).toEndWith(
    'b200000: `pnpm test` passed, `pnpm lint` failed, `pnpm e2e` did not finish, `pnpm audit` did not run, since you have not said yes to it. ' +
      '7 changes came after that and were not checked by them.',
  )
  expect(under(headings.yours)).toBe(
    '- Blue or red?\n- The work is on the Git branch `shop-1`. ' +
      'If it is not in `main` yet, tell Claude to merge it before the session `shop-2` begins.',
  )
  const [found, bank, colours, exported, mine, kept, ...others] = under(headings.left).split('\n')
  expect(found).toBe('- The total rounds down. Claude has this.')
  expect(bank).toBe('- The bank opens the account. The bank has this.')
  expect(colours).toBe('- The colours are to be picked. This is for the session `shop-2`.')
  expect(exported).toBe('- It exports. This is for the session `shop-2`.')
  expect(mine).toMatch(/^- The agent S1-BUILD, .*agent-a7\).*`\/orchestra:start` in this folder asks/)
  expect(kept).toMatch(/^- The agent S2-BUILD, .*agent-a8\)\. It stays, as you said\.$/)
  expect(others).toEqual(['- The session `shop-2`. What it builds: the back office.'])
  expect(under(headings.amended)).toBe(
    '- Planned: It adds. Now: It adds up. Given up: It prints. You decided it: Nobody prints.',
  )
  expect(under(headings.unasked)).toBe('- The readme was mended.')
  expect(under(headings.byHand)).toBe('- The branch was merged by hand.')
  expect(under(headings.next)).toStartWith(
    'Next is `shop-2`. What it builds: the back office. ' +
      'Open a new conversation in this folder and type `/orchestra:start`.\n\nFrom your phone: ',
  )
})

test('with nothing to name the five parts stand alone, and each kind of session names what it has', async () => {
  const files = { [`${data}/barn/work.json`]: earlier }
  const one = project({ files })
  const text = (await one.end()).text
  expect([...partsOf(text).keys()]).toEqual(five)
  expect(partsOf(text).get(headings.yours)).toBe(handbackTexts.nothingYours)
  expect(partsOf(text).get(headings.left)).toBe(handbackTexts.nothingLeft)
  expect(text).toContain(handbackTexts.workDone('shop'))

  const plan = {
    requirements: [requirement('REQ-1', 'It says which till fits.', shown(null))],
    items: [item('S1', 'The comparison', ['REQ-1'])],
  }
  const reads = partsOf(
    (await project({ files, plan, session: { branch: null, base: null, way: 'quick' } }).end()).text,
  )
  expect(reads.get(headings.done)).toStartWith('- The comparison: `src/planned.ts`\n')
  expect(reads.get(headings.checked)).toEndWith('No second reader looked at this work.')
  expect(text).not.toContain('No second reader')
  expect([...reads.values()].join('\n')).not.toMatch(/branch|own checks/)

  // The sweep deletes the session's branch once it is merged, and the next session's plan need not say what it builds.
  const merged = project({
    files,
    plan: { ...plan, sessions: [next] },
    session: { isBranchOurs: true },
    log: [landing('S1', 'b1', 'src/a.ts')],
  })
  const last = partsOf((await merged.end()).text)
  expect(last.get(headings.done)).toContain('Its Git branch `shop-1` is gone. Orchestra deletes it only once')
  expect(last.get(headings.yours)).toBe(handbackTexts.nothingYours)
  expect(last.get(headings.left)).toBe('- The session `shop-2`.')
  expect(last.get(headings.next)).toStartWith('Next is `shop-2`. Open a new conversation')

  const planning = project({
    files,
    plan: { sessions: [{ ...next, builds: 'The page.', specification: 'specs/shop-2.md' }] },
    session: { name: 'shop-plan', branch: null, base: null },
  })
  const planned = partsOf((await planning.end()).text)
  expect(planned.get(headings.done)).toStartWith(
    `- The session \`shop-2\`. What it builds: The page. Its specification: \`${shop}/specs/shop-2.md\`.\n\n` +
      `The design is in \`${shop}/design\`.`,
  )
  expect(planned.get(headings.left)).toBe('- The session `shop-2`. What it builds: The page.')
})

test('where Git does not answer, nothing is said of the branch, and what needs no Git stays named', async () => {
  for (const listed of [
    () => Promise.resolve({ exitCode: 128, stdout: '', stderr: 'fatal: planted' }),
    () => Promise.resolve({ exitCode: 0, stdout: '', stderr: '' }),
    () => Promise.reject(new Error('planted: out of time')),
  ]) {
    const one = project({
      listed,
      log: [landing('S1', 'b1', 'src/a.ts')],
      files: {
        ...agentFiles('a7', 'S1-BUILD', { state: 'reported' }),
        [`${data}/barn/work.json`]: earlier,
        [`${shop}/ledger/0001.jsonl`]: jsonLines([
          entry('L-1', 'question', 'Blue or red?', 'person'),
          entry('L-2', 'finding', 'The total rounds down', 'coordinator'),
        ]),
      },
    })
    const parts = partsOf(await one.stop())
    expect(parts.get(headings.done)).not.toContain('Git')
    expect(parts.get(headings.yours)).toBe('- Blue or red?')
    expect(parts.get(headings.left)).toStartWith('- The total rounds down. Claude has this.')
  }
  const silent = project({
    listed: () => Promise.resolve({ exitCode: 128, stdout: '', stderr: 'fatal: planted' }),
    files: agentFiles('a7', 'S1-BUILD', { state: 'reported' }),
  })
  expect(partsOf(await silent.stop()).get(headings.left)).toBe(
    "- Git could not say whether an agent's work is still unmerged.",
  )
})

test('where the person ends the work, each requirement nobody closed is named in its words, and the branch of what stays', async () => {
  const one = project({
    plan: {
      sessions: [next],
      requirements: [
        requirement('REQ-1', 'It adds up.', shown('b1')),
        requirement('REQ-2', 'It prints.'),
        requirement('REQ-3', 'It exports.', { carried: { holder: 'shop-2', ruling: null }, session: 'shop-2' }),
        requirement('REQ-4', 'It counts stock.', { session: 'shop-2' }),
      ],
      items: [item('S1', 'The till', ['REQ-1', 'REQ-2'], 'b1')],
    },
  })
  const tree = '/shop/.claude/worktrees/agent-a7'
  one.made.run('/shop', ['worktree', 'add', '-b', 'worktree-agent-a7', tree])
  one.files.set(`${tree}/own.ts`, 'new\n')
  one.made.run(tree, ['add', '-A'])
  one.made.run(tree, ['commit', '-m', "The agent's own"])
  for (const [path, text] of Object.entries(agentFiles('a7', 'S1-BUILD', { state: 'reported' }))) one.files.set(path, text)
  const parts = partsOf(await one.stop())
  expect(parts.get(headings.outcome)).toContain(handbackTexts.workStopped('shop'))
  expect(parts.get(headings.outcome)).toEndWith(`${handbackTexts.unmet}\n- It exports.\n- It counts stock.`)
  expect(parts.get(headings.checked)).toContain(`${handbackTexts.unshown}\n- It prints.\n`)
  expect(parts.get(headings.left)).toContain(handbackTexts.branch('worktree-agent-a7', true))
  expect(parts.get(headings.left)).not.toContain('shop-2')
  expect(parts.has(headings.next)).toBe(false)
})

test('the first handback on a computer alone says how updates come by themselves, in the words of where it is read', async () => {
  for (const [surfaces, says] of [
    [['desktop', 'mobile'], updates.app],
    [['terminal'], updates.terminal],
    [[], updates.either],
  ] as const) {
    const first = project({ surfaces })
    expect([surfaces, partsOf((await first.end()).text).get(headings.yours)]).toEqual([surfaces, says])
    expect([...first.files.keys()].filter((path) => path.includes('settings'))).toEqual([])
  }
  expect([updates.app.includes('/plugin'), updates.app.includes('`autoUpdate`')]).toEqual([false, true])
  expect([updates.terminal.includes('`/plugin`'), updates.terminal.includes('autoUpdate')]).toEqual([true, false])
  const later = project({ files: { [`${data}/barn/work.json`]: earlier } })
  expect(partsOf((await later.end()).text).get(headings.yours)).toBe(handbackTexts.nothingYours)
  // The person ends the work between two sessions, so the last one had its handback already.
  const between = partsOf(await project({ session: { end: at } }).stop())
  expect(between.get(headings.yours)).toBe(handbackTexts.nothingYours)
})
