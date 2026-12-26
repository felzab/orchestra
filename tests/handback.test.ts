// The handback: what the last reply of a session tells the person, from the files as they stand.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Helper, Plan, Session, Work } from '../mod/core/records.ts'
import type { Answer, Caller, JsonObject } from '../mod/core/types.ts'
import { answerCommand } from '../mod/events/command.ts'
import { noteTurnEnd } from '../mod/events/turn-end.ts'
import { answerCall } from '../mod/ops/do.ts'
import { end } from '../mod/ops/end.ts'
import { handbackParts } from '../mod/ops/handback.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { endTexts } from '../mod/text/end.ts'
import { handbackSteps, handbackTexts } from '../mod/text/handback.ts'
import { judgeTexts } from '../mod/text/judge.ts'
import { settleTexts } from '../mod/text/settle.ts'
import { plainText, statusTexts } from '../mod/text/status.ts'
import { workTexts } from '../mod/text/work.ts'
import { agentFiles, callOf, cutAt, data, faultsIn, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'

const { headings, updates } = handbackTexts
const five = [headings.outcome, headings.done, headings.checked, headings.yours, headings.left]
const shop = `${data}/shop`
const at = recorded.createdAt
const jsonLines = (lines: readonly object[]): string => lines.map((line) => `${JSON.stringify(line)}\n`).join('')

interface State {
  readonly kind?: Work['kind']
  readonly session?: Partial<Session>
  readonly plan?: Partial<Plan>
  readonly log?: readonly (JsonObject & { readonly kind: string })[]
  readonly files?: Readonly<Record<string, string>>
  readonly surfaces?: readonly string[]
  /** Whether the person had read a reply before the work was opened, `null` where nothing says so. */
  readonly hadReplied?: boolean | null
  /** What Git answers from now on to each look at its branches, a rejection where it ran out of its time. */
  readonly listed?: () => Promise<{ readonly exitCode: number; readonly stdout: string; readonly stderr: string }>
}

/** A project in whose session `shop-1` this conversation works, on its own branch unless `session` says otherwise. */
function project({ kind = 'build', session, plan, log = [], files = {}, surfaces = [], hadReplied = true, listed }: State) {
  const conversations = [{ id: me, title: null, since: at }]
  const filled = (one: JsonObject): JsonObject => ({ at, session: 'shop-1', conversation: me, ...one })
  const mine = worked(me, { ...cutAt('0a1b2c3', { isBranchOurs: false }), conversations, ...session })
  const record = JSON.parse(mine.files?.[`${shop}/work.json`] ?? '') as Work
  const engine = inProject(
    makeCaller({
      files: {
        ...mine.files,
        [`${shop}/work.json`]: JSON.stringify({ ...record, kind }),
        [`${shop}/plan.json`]: JSON.stringify({ format: 1, sessions: [], ...plan }),
        ...(log.length === 0 ? {} : { [`${shop}/log/0001.jsonl`]: jsonLines(log.map(filled)) }),
        ...files,
      },
    }),
  )
  if (hadReplied !== null) engine.state.set('hadReplied', hadReplied)
  engine.made.run('/shop', ['switch', '-c', 'shop-1'])
  const { process } = engine.$
  const $ = {
    ...engine.$,
    process: {
      run: (...[argv, init]: Parameters<typeof process.run>) => {
        if (listed !== undefined && argv.includes('for-each-ref')) return listed()
        return process.run(argv, init)
      },
    },
    agent: { list: () => Promise.resolve([]) },
    session: { ...engine.$.session, surfaces: () => Promise.resolve(surfaces) },
  } as unknown as EngineInterface
  // What nobody has read and the figures have their own fixtures, in end-review.test.ts and final.test.ts.
  const elsewhere: readonly string[] = [handbackSteps.unread, handbackSteps.figures]
  const operations = [end($, handbackParts($).filter(({ name }) => !elsewhere.includes(name)))]
  return {
    ...engine,
    end: (caller: Caller = 'coordinator', input: JsonObject = {}): Promise<Answer> =>
      answerCall($, { operations }, callOf('end', caller, input), { ...run }),
    /** The handback where the person ends the work here. */
    stop: async (): Promise<string> =>
      (await answerCall($, { operations }, callOf('end', 'coordinator', { endsWork: 'Leave it there.' }), { ...run }))
        .text,
  }
}

/** The closing message with nothing left out, as it is kept beside the work's files. */
const fullOf = ({ files }: { readonly files: ReadonlyMap<string, string> }, session = 'shop-1'): string => files.get(`${shop}/handbacks/${session}.md`) ?? ''

/** Each part of the handback by its heading, in their order, without the lines on the full version behind them. */
const partsOf = (text: string): ReadonlyMap<string, string> =>
  new Map(
    (text.split(`\n\n${handbackTexts.isShort}`)[0] ?? '')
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

const saving = { class: 'optional', from: 'shop-1-SAVINGS-READ-PLAN 1 F1' }

test('each thing of the session stands once under its heading, and last how the next one begins', async () => {
  const words = (statement: string) => ({ statement, proof: 'A test' })
  const amendment = { evidence: 'Seen.', ruling: null, specificationLines: [], costOfReversal: 'None' }
  const state: State = {
    plan: {
      sessions: [{ ...next, builds: 'the back office.' }, { ...next, name: 'shop-3', builds: 'the shop window' }],
      requirements: [
        requirement('REQ-1', 'It adds up.', shown('b2')),
        requirement('REQ-2', 'It prints.', { dropped: { ruling: 1 } }),
        requirement('REQ-3', 'It exports.', { carried: { holder: 'shop-2', ruling: null }, session: 'shop-2' }),
        requirement('REQ-4', 'It pays out.', { carried: { holder: 'the bank', ruling: 2 } }),
        requirement('REQ-5', 'It counts stock.', { session: 'shop-2' }),
        // The step in which the insurer took it over is closed.
        requirement('REQ-6', 'It insures.', { carried: { holder: 'the insurer', ruling: 3 } }),
        requirement('REQ-7', 'It hums.', { notBuilt: 'AM-2', session: 'shop-2' }),
        requirement('REQ-8', 'It folds.', { notBuilt: 'AM-2', session: 'shop-2' }),
      ],
      items: [
        item('S1', 'The till', ['REQ-1', 'REQ-7'], 'b2'),
        item('S2', 'The drawer.', ['REQ-2', 'REQ-8']),
        item('S3', 'The shelf', []),
        // What it was to meet went to another item before it was struck.
        { ...item('S4', 'The rack', []), dropped: 'The shelf does it.' },
      ],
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
            { requirement: 'REQ-1', planned: words('It adds'), built: words('It adds up.') },
            { requirement: 'REQ-2', planned: words('It prints'), built: null, dropped: true },
            { requirement: 'REQ-3', planned: { ...words('It rounds'), proof: 'reading: no command can tell' }, built: { ...words('It rounds'), proof: 'test: pnpm test' } },
            { requirement: 'REQ-5', planned: { statement: 'It counts', proof: 'test: pnpm test' }, built: { statement: 'It counts stock.', proof: 'reading: no command can tell' } },
          ],
          reason: 'Nobody prints',
          decidedBy: 'person',
        },
      ]),
      [`${data}/barn/work.json`]: earlier,
    },
  }
  const [typed, wholes]: [string[], string[]] = [[], []]
  for (const caller of ['coordinator', 'person'] as const) {
    const one = project(state)
    for (const [agentId, name, more] of [
      ['a7', 'S1-BUILD', {}],
      ['a8', 'S2-BUILD', { item: 'S2', keptAt: at }],
      ['a9', 'S4-BUILD', { item: 'S4' }],
      ['a6', 'S3-BUILD', { item: 'S3', state: 'stopped' }],
      ['a5', 'S1-USE', { item: 'S1', state: 'stopped' }],
    ] satisfies [string, string, Partial<Helper>][]) {
      const tree = `/shop/.claude/worktrees/agent-${agentId}`
      one.made.run('/shop', ['worktree', 'add', '-b', `worktree-agent-${agentId}`, tree])
      // In the copies of the two that were stopped Git names nothing.
      if (agentId !== 'a6' && agentId !== 'a5') one.files.set(`${tree}/own.ts`, 'new\n')
      const written = agentFiles(agentId, name, { state: 'reported', ...more })
      for (const [path, text] of Object.entries(written)) one.files.set(path, text)
    }
    const { exitCode, text } = await one.end(caller)
    typed.push(text)
    expect([exitCode, one.asked, faultsIn(one)]).toEqual([0, [], []])
    wholes.push(fullOf(one))
  }
  // Claude alone reads where the full version lies, and passes it on without its path.
  const path = handbackTexts.fullAt(`${shop}/handbacks/shop-1.md`)
  expect(typed[0]).toBe(`${typed[1] ?? ''}\n\n${path}`)
  expect(typed[1]).toEndWith(`\n\n${handbackTexts.isShort}`)
  expect(partsOf(wholes[0] ?? '').get(headings.checked)).toStartWith('Shown to hold: 1 by a test.\n- It adds up.\n')

  const parts = partsOf(typed[0] ?? '')
  const more = [headings.amended, headings.unasked, headings.byHand, headings.next]
  expect([...parts.keys()]).toEqual([...five, ...more])
  const under = (heading: string): string => parts.get(heading) ?? ''
  expect(typed[0]?.match(/has ended/g)).toHaveLength(1)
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
  expect(under(headings.checked)).toStartWith('Shown to hold: 1 by a test.\n\n')
  expect(under(headings.checked)).toEndWith(
    'b200000: `pnpm test` passed, `pnpm lint` failed, `pnpm e2e` did not finish, `pnpm audit` did not run, since you have not said yes to it. ' +
      '7 changes came after that and were not checked by them.',
  )
  expect(under(headings.yours)).toBe(
    '- Blue or red?\n- If the work on the Git branch `shop-1` is not in `main` yet, tell Claude to merge it before the ' +
      'session `shop-2` begins.',
  )
  const [found, bank, colours, exported, mine, kept, struck, tried, unused, ...others] = under(headings.left).split('\n')
  expect(found).toBe('- The total rounds down. Claude has this.')
  expect(bank).toBe('- The bank opens the account. The bank has this.')
  expect(colours).toBe('- The colours are to be picked. This is for the session `shop-2`.')
  expect(exported).toBe('- It exports. This is for the session `shop-2`.')
  const inCopy = (id: string): string => `changes in no Git commit yet, /shop/.claude/worktrees/agent-${id}`
  // It has landed, and one of the two things it was to meet is still wanted.
  expect(mine).toBe(
    `- Further work on "The till" is not merged (agent S1-BUILD, ${inCopy('a7')}). ` +
      'It stays, and the next `/orchestra:start` in this folder asks what is to become of it.',
  )
  expect(kept).toBe(
    `- Work on "The drawer", which was left out of the plan, is not merged (agent S2-BUILD, ${inCopy('a8')}). ` +
      'It stays, as you said. Once you no longer need it, tell Claude to remove it.',
  )
  expect(struck).toStartWith('- Work on "The rack", which was left out of the plan, is not merged (agent S4-BUILD, ')
  expect(tried).toBe(`- For "The till", whose finished work is already on the session's Git branch: ${endTexts.stopped('S1-USE', '/shop/.claude/worktrees/agent-a5')}`)
  expect(unused).toBe(`- For "The shelf": ${endTexts.stopped('S3-BUILD', '/shop/.claude/worktrees/agent-a6')}`)
  // The one that comes next stands under how it goes on.
  expect(others).toEqual(['- The session `shop-3`. What it builds: the shop window.'])
  expect(under(headings.amended)).toBe(
    '- Planned: It adds. Now: It adds up. Given up: It prints. ' +
      'It rounds. It is now shown to hold in another way: test: pnpm test. Before: reading: no command can tell. ' +
      'Planned: It counts. Now: It counts stock. It is now shown to hold in another way: reading: no command can tell. Before: test: pnpm test. ' +
      'You decided it: Nobody prints.',
  )
  expect(under(headings.unasked)).toBe('- The readme was mended.')
  expect(under(headings.byHand)).toBe('- The branch was merged by hand.')
  expect(under(headings.next)).toBe(
    'Next is `shop-2`. What it builds: the back office. ' +
      'Open a new conversation in this folder and type `/orchestra:start`.\n\n' +
      'To go on from your phone, first prepare this computer: keep it awake, leave the desktop app open, and in the ' +
      "app's settings, under **Code** or **Claude Code**, set **Use Remote Control from your phone and other devices** " +
      'to **Continue and start new sessions**. If `shop` is not in the **Folders** list of the settings, add it. ' +
      'Then, on the phone, open **Code** in the Claude app, tap this computer under **Devices**, choose `shop` and type ' +
      '`/orchestra:start`.',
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
  const reads = partsOf((await project({ files, plan, session: { branch: null, base: null } }).end()).text)
  expect(reads.get(headings.done)).toStartWith('- The comparison: `src/planned.ts`\n')
  expect(text).not.toContain('No second reader')
  expect([...reads.values()].join('\n')).not.toMatch(/branch|own checks/)

  // One that nobody has shown yet was made all the same, by a writer whose report was accepted.
  const unshown = { requirements: [requirement('REQ-1', 'It says which till fits.')], items: plan.items }
  const written = agentFiles('a7', 'S1-BUILD', { state: 'reported', report: 'S1-BUILD.1.json', tree: null, branch: null })
  const log = [{ kind: 'judged', agent: 'S1-BUILD', round: 1, verdict: 'accepted', reason: null }]
  for (const [name, state, says] of [
    ['made', { files: { ...files, ...written }, log }, '- The comparison: `src/planned.ts`\n'],
    ['not begun', { files }, handbackTexts.nothingDone],
  ] as const) {
    const built = partsOf((await project({ ...state, plan: unshown, session: { branch: null, base: null } }).end()).text)
    expect([name, built.get(headings.done)]).toEqual([name, expect.stringMatching(new RegExp(`^${says}`))])
  }

  const requirements = Array.from({ length: 7 }, (_, at) => requirement(`REQ-${String(at + 1)}`, `It does ${String(at + 1)}`, shown(null)))
  const many = project({ files, plan: { requirements }, session: { branch: null, base: null } })
  expect(partsOf((await many.end()).text).get(headings.checked)).toBe('Shown to hold: 7 by a test.')
  expect(partsOf(fullOf(many)).get(headings.checked)?.split('\n').slice(1)).toEqual([1, 2, 3, 4, 5, 6, 7].map((one) => `- It does ${String(one)}.`))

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
  expect(last.get(headings.left)).toBe(handbackTexts.nothingBeside)
  expect(last.get(headings.next)).toStartWith('Next is `shop-2`. Open a new conversation')

  // A file nobody can read may hold what is theirs to do.
  const cut = { ...files, [`${shop}/ledger/0001.jsonl`]: '{\n', [`${shop}/amendments.jsonl`]: '{\n' }
  const torn = partsOf((await project({ files: cut, plan: { sessions: [next] } }).end()).text)
  for (const one of [headings.yours, headings.left, headings.amended]) expect([one, torn.get(one)]).toEqual([one, expect.stringContaining('cannot be read')])

  const plans: State = {
    kind: 'plan',
    files,
    plan: {
      sessions: [{ ...next, builds: 'The page.', specification: 'specs/shop-2.md' }, { ...next, name: 'shop-3', builds: 'The app' }],
    },
    session: { name: 'shop-plan', branch: null, base: null },
  }
  const planned = partsOf((await project(plans).end()).text)
  expect(planned.get(headings.done)).toStartWith(
    `- The session \`shop-2\`. What it builds: The page. Its specification: \`${shop}/specs/shop-2.md\`.\n` +
      '- The session `shop-3`. What it builds: The app.\n\n' +
      `The design is in \`${shop}/design\`.`,
  )
  expect(planned.get(headings.left)).toBe(handbackTexts.nothingBeside)
  expect(planned.get(headings.checked)).toBe(`${handbackTexts.nothingBuilt}\n${handbackTexts.noReader}`)

  // Its readers had the drafts repaired, and the person has approved what came of that. The last reader has the note alone.
  const reader = (name: string, on: string) =>
    agentFiles(name, name, { session: 'shop-plan', state: 'reported', job: 'read-plan', item: on, report: on === 'S4' ? null : 'reports/a.md' })
  const words = { statement: 'It adds.', proof: 'A test' }
  const change = { requirement: 'REQ-1', planned: words, built: { ...words, statement: 'It adds up.' } }
  const repair = { id: 'AM-1', at, changes: [change], reason: 'The reader found it', evidence: 'Seen.', decidedBy: 'coordinator' }
  const amendments = jsonLines([{ ...repair, ruling: null, specificationLines: [], costOfReversal: 'None' }])
  for (const [item, says] of [['S3', handbackTexts.planRead], ['S4', handbackTexts.noReader], ['shop-plan', handbackTexts.noReader]] as const) {
    const more = { ...files, ...reader('A-READ', item), [`${shop}/amendments.jsonl`]: amendments }
    const read = partsOf((await project({ ...plans, files: more }).end()).text)
    expect([item, read.get(headings.checked)]).toEqual([item, `${handbackTexts.nothingBuilt}\n${says}`])
    expect([item, read.has(headings.amended)]).toEqual([item, false])
  }
  // The person had it build after all, so it is handed back like any other.
  const turned = partsOf((await project({ ...plans, kind: 'build' }).end()).text)
  expect(turned.get(headings.done)).toStartWith(handbackTexts.nothingDone)
  expect(turned.get(headings.checked)).toBe(handbackTexts.noneShown)
})

test('what waits for a last look of the person is counted apart from what was shown to hold, and the look is named once', async () => {
  const statements = ['It opens.', 'It prints.', 'It adds up.']
  const requirements = statements.map((statement, index) => requirement(`REQ-${String(index + 1)}`, statement, shown(null)))
  const steps = ['Open it with a double-click.', 'Print one sheet.', 'Add two prices.']
  for (const [waiting, met, checked, listed] of [
    [1, '2 shown to hold, 1 waits for your own look', 'Shown to hold: 2 by a test.\n\n1 point waits for your own look', ['- It prints.\n- It adds up.', '- It opens.']],
    [2, '1 shown to hold, 2 wait for your own look', 'Shown to hold: 1 by a test.\n\n2 points wait for your own look', ['- It adds up.', '- It opens.\n- It prints.']],
    [3, '3 wait for your own look', '3 points wait for your own look', ['', '- It opens.\n- It prints.\n- It adds up.']],
  ] as const) {
    const open = steps.slice(0, waiting).map((step, index) => entry(`L-${String(index + 1)}`, 'step', step, 'person', { requirement: `REQ-${String(index + 1)}` }))
    const one = project({
      // Neither a look that was made counts, nor a step that somebody else has.
      files: {
        [`${data}/barn/work.json`]: earlier,
        [`${shop}/ledger/0001.jsonl`]: jsonLines([
          ...open,
          entry('L-8', 'step', 'Order paper.', 'the printer', { requirement: 'REQ-3' }),
          ...[entry('L-9', 'step', 'Look at it.', 'person', { requirement: 'REQ-3' }), { id: 'L-9', at, event: 'close', how: 'fixed', evidence: 'They saw it.' }],
        ]),
      },
      plan: { requirements, sessions: [next] },
      session: { branch: null, base: null },
    })
    const short = (await one.end()).text
    const full = fullOf(one)
    for (const text of [short, full]) {
      expect(partsOf(text).get(headings.outcome)).toContain(`What it had to meet: ${met}.`)
      expect(partsOf(text).get(headings.yours)).toBe(steps.slice(0, waiting).map((step) => `- ${step}`).join('\n'))
      for (const step of steps.slice(0, waiting)) expect(text.split(step)).toHaveLength(2)
    }
    expect(partsOf(short).get(headings.checked)).toBe(`${checked}.`)
    const [held, waits] = listed
    const inFull = checked.replace('.\n\n', `.\n${held}\n\n`)
    expect(partsOf(full).get(headings.checked)).toBe(`${inFull}:\n${waits}`)
  }
})

test('the end of a small work with nothing left is one paragraph, and any other at its level has the five parts', async () => {
  const quick: State = {
    session: { way: 'quick' },
    plan: {
      requirements: [requirement('REQ-1', 'It is red.', shown('b1'))],
      items: [item('S1', 'Make the button red', ['REQ-1'], 'b1')],
    },
    log: [
      landing('S1', 'b1', 'src/a.css'),
      { kind: 'gateRan', commit: 'b100000000', commands: [{ command: 'pnpm test', exitCode: 0, seconds: 1, output: 'o' }] },
    ],
    files: { [`${data}/barn/work.json`]: earlier },
  }
  const change = 'If you want something changed, type `/orchestra:start` and what it is.'
  const small = project(quick)
  const paragraph =
    'The work `shop` has ended. What was done: Make the button red: `src/a.css`. It was shown to hold by a test. ' +
    "The project's own checks last ran in your folder as it stood then, at the Git commit b100000: `pnpm test` passed. " +
    'No second reader looked at this work. If the work on the Git branch `shop-1` is not in `main` yet, tell Claude to ' +
    `merge it when you want it there. ${change}`
  // The same where it is given once more.
  expect((await small.end('person')).text).toBe(`${paragraph}\n\n${handbackTexts.isShort}`)
  expect([...partsOf(fullOf(small)).keys()].slice(0, 5)).toEqual(five)

  const merged = project({ ...quick, session: { way: 'quick', isBranchOurs: true } })
  expect((await merged.end()).text).toContain(handbackTexts.gone('shop-1'))

  // What nobody proved or did is said too, and what has a heading of its own keeps it.
  const bare = { ...quick, plan: {}, log: [{ kind: 'noted', number: 1, note: 'unasked', text: 'The readme was mended' }] }
  expect((await project(bare).end('person')).text).toBe(
    `The work \`shop\` has ended. ${handbackTexts.nothingDone} ${handbackTexts.noneShown} ${handbackTexts.noGate} ` +
      `${handbackTexts.noReader} ${handbackTexts.nothingYours} ${change}\n\n## ${headings.unasked}\n\n- The readme was mended.\n\n${handbackTexts.isShort}`,
  )

  // The first one on this computer says behind it how updates come by themselves.
  const first = project({ ...quick, files: {}, surfaces: ['terminal'] })
  expect((await first.end('person')).text).toBe(`${paragraph}\n\n${updates.terminal.slice('- '.length)}\n\n${handbackTexts.isShort}`)

  const finding = entry('L-1', 'finding', 'The total rounds down', 'coordinator')
  const [plain] = recorded.sessions
  const own = { ...plain, ...cutAt('0a1b2c3', { isBranchOurs: false }), conversations: [{ id: me, title: null, since: at }], way: 'quick' }
  const before = { ...own, name: 'shop-0', branch: null, base: null, end: at }
  const theirs = entry('L-1', 'step', 'Switch the DNS record', 'person')
  const wholes: readonly (readonly [string, State])[] = [
    ['a session follows', { ...quick, plan: { ...quick.plan, sessions: [next] } }],
    // Its paragraph would not say where the design is.
    ['it only plans', { ...quick, kind: 'plan', plan: {}, log: [], session: { name: 'shop-plan', way: 'quick', branch: null, base: null } }],
    // The paragraph names the work, and would leave out what the session before it did.
    ['a session came before', { ...quick, files: { ...quick.files, [`${shop}/work.json`]: JSON.stringify({ ...recorded, sessions: [before, own] }) } }],
    ['the person has a step', { ...quick, files: { ...quick.files, [`${shop}/ledger/0001.jsonl`]: jsonLines([theirs]) } }],
    ['something is left', { ...quick, files: { ...quick.files, [`${shop}/ledger/0001.jsonl`]: jsonLines([finding]) } }],
  ]
  for (const [name, state] of wholes) {
    const { text } = await project(state).end()
    expect([name, [...partsOf(text).keys()].slice(0, 5)]).toEqual([name, five])
    expect([name, text.includes(change)]).toEqual([name, name !== 'a session follows'])
    expect([name, partsOf(text).get(headings.checked)?.includes(handbackTexts.noReader)]).toEqual([name, true])
  }
  expect([...partsOf(await project(quick).stop()).keys()]).toEqual(five)
})

test('what an ended work leaves is named once, with who has it, where it stands and where it is answered', async () => {
  const report = (name: string, notVerified: readonly string[], round = 1) => {
    const lists = { done: [], requirements: [], findings: [], questions: [], notVerified, wrongInBrief: [], besides: [] }
    const filed = { name, round, at, status: 'done', summary: 'Done.', ...lists }
    return { [`${shop}/reports/${name}.${String(round)}.json`]: JSON.stringify(filed) }
  }
  const judged = (agent: string, verdict = 'accepted', round = 1) => ({ kind: 'judged', agent, round, verdict, reason: null })
  const one = project({
    plan: { sessions: [next] },
    // A report that was sent back after all, and one of another session. The earlier rounds of S5 and S7 were taken in with
    // the last, the first of S6 was sent back, and both of S8 were accepted.
    log: [
      ...[judged('S1-BUILD'), judged('S1-BUILD'), judged('S2-BUILD'), judged('S3-BUILD'), judged('S3-BUILD', 'sent-back')],
      { ...judged('S4-BUILD'), session: 'shop-0' },
      ...[judged('S5-BUILD', 'accepted', 2), judged('S6-BUILD', 'sent-back'), judged('S6-BUILD', 'accepted', 2)],
      ...[judged('S7-BUILD', 'accepted', 3), judged('S8-BUILD'), judged('S8-BUILD', 'accepted', 2)],
    ],
    files: {
      [`${data}/barn/work.json`]: earlier,
      ...{ ...report('S1-BUILD', ['A phone', 'A Mac']), ...report('S2-BUILD', []) },
      ...{ ...report('S3-BUILD', ['A phone']), ...report('S4-BUILD', ['A phone']) },
      ...{ ...report('S5-BUILD', ['A phone']), ...report('S5-BUILD', [], 2) },
      ...{ ...report('S6-BUILD', ['A phone']), ...report('S6-BUILD', [], 2) },
      ...{ ...report('S7-BUILD', ['A phone', 'A Mac']), ...report('S7-BUILD', ['A phone'], 2), ...report('S7-BUILD', [], 3) },
      ...{ ...report('S8-BUILD', ['A phone']), ...report('S8-BUILD', ['A phone'], 2) },
      [`${shop}/ledger/0001.jsonl`]: jsonLines([
        entry('L-1', 'question', 'Blue or red?', 'person'),
        entry('L-2', 'step', 'Call the bank', 'person'),
        // Orchestra's own ids say nothing to the person.
        entry('L-3', 'finding', `${judgeTexts.openAgain('L-9')}The total rounds down`, 'coordinator'),
        entry('L-4', 'step', settleTexts.step('REQ-4', 'The bank opens the account'), 'the bank', { requirement: 'REQ-4' }),
        entry('L-5', 'step', 'The colours are to be picked', 'shop-2'),
        // Two savings, for a plan that is over.
        entry('L-10', 'finding', 'Act, then tell: one writer for both', 'coordinator', saving),
        entry('L-11', 'question', 'Land the sign first?', 'person', saving),
        entry('L-8', 'upstream', 'The library rounds down', 'https://example.org/issues/7'),
        // Both waited for agents of this work.
        entry('L-6', 'question', 'Which currency is meant?', 'coordinator', { agent: 'S1-BUILD' }),
        entry('L-7', 'action', 'Measure again', 'coordinator', { trigger: 'reset' }),
      ]),
    },
  })
  const text = await one.stop()
  const parts = partsOf(text)
  expect(parts.get(headings.yours)?.split('\n')).toEqual([
    '- Blue or red? Tell Claude your answer here, or in a new conversation type `/orchestra:start` and say it. ' +
      "It is in this project's list as `shop-L-1`.",
    "- Call the bank. It is in this project's list as `shop-L-2`.",
  ])
  const left = (untried: readonly string[]): readonly string[] => [
    "- Found again after it had been settled: The total rounds down. It is in this project's list as `shop-L-3`.",
    '- Still to do, since this work did not build it: The bank opens the account. The bank has this. ' +
      "It is in this project's list as `shop-L-4`.",
    "- The colours are to be picked. It is in this project's list as `shop-L-5`.",
    "- The library rounds down. It is reported at https://example.org/issues/7. It is in this project's list as `shop-L-8`.",
    ...untried,
  ]
  // Claude alone gets the pages, since the person reads the answer to their own command as it stands.
  const pages = ['S1-BUILD.1', 'S5-BUILD.1', 'S5-BUILD.2', 'S7-BUILD.1', 'S7-BUILD.2', 'S7-BUILD.3'].map((name) => `\`${shop}/reports/${name}.md\``)
  expect(parts.get(headings.left)?.split('\n')).toEqual(left([
    '- 4 agents could not check everything. Claude: in place of this line, say in plain words what that was, each thing once, and leave out ' +
      `what was checked since. It stands under "Not verified" in ${pages.join(', ')} and \`${shop}/reports/S8-BUILD.2.md\`.`,
  ]))
  expect(partsOf((await one.end('person')).text).get(headings.left)?.split('\n')).toEqual(left(['- 4 agents could not check everything.']))
  expect(partsOf(fullOf(one)).get(headings.left)?.split('\n')).toEqual(left([
    handbackTexts.untried('S1-BUILD', 2, `${shop}/reports/S1-BUILD.1.md`),
    // What the last report does not name may have been checked since, and what several name stands once.
    handbackTexts.untriedBefore('S5-BUILD', 1, [1, 2].map((round) => `${shop}/reports/S5-BUILD.${String(round)}.md`)),
    handbackTexts.untriedBefore('S7-BUILD', 2, [1, 2, 3].map((round) => `${shop}/reports/S7-BUILD.${String(round)}.md`)),
    handbackTexts.untried('S8-BUILD', 1, `${shop}/reports/S8-BUILD.2.md`),
  ]))
  expect(text).toStartWith('6 things are still open. When you have taken care of one yourself, tell Claude here, ')
  for (const id of [1, 2, 3, 4, 5, 8]) expect(text.split(`shop-L-${String(id)}`)).toHaveLength(2)
})

test('of a long list the person gets what is theirs to do, the first important findings and the way to the rest', async () => {
  const place = '(src/a.ts :: total)'
  const found = (id: number, holder: string, more: object = {}) =>
    entry(`L-${String(id)}`, 'finding', `A member of the club who comes too late finds fault ${String(id)} at the desk ${place}`, holder, more)
  const theirs = [
    entry('L-1', 'step', 'Call the bank', 'person'),
    // 60 of 142 are important, and none of the first two is.
    ...Array.from({ length: 142 }, (_, at) => found(at + 2, 'person', { class: at < 2 || at >= 62 ? 'minor' : 'important' })),
    entry('L-144', 'question', 'Blue or red?', 'person'),
  ]
  const reader = (agent: string) => ({
    [`${shop}/reports/${agent}.1.json`]: JSON.stringify({
      ...{ name: agent, round: 1, at, status: 'done', summary: 'Done.', done: [], requirements: [], findings: [], questions: [] },
      ...{ notVerified: ['A phone', 'A Mac'], wrongInBrief: [], besides: [] },
    }),
  })
  const readers = Array.from({ length: 6 }, (_, at) => `S1-REVIEW-CODE-${String(at + 2)}`)
  const long = `It shows ${'a page with its place in the line and what comes next '.repeat(4)}`
  const state: State = {
    plan: { requirements: [requirement('REQ-1', long, shown(null))], items: [item('S1', 'The review', ['REQ-1'])] },
    session: { branch: null, base: null },
    log: readers.map((agent) => ({ kind: 'judged', agent, round: 1, verdict: 'accepted', reason: null })),
    files: { [`${data}/barn/work.json`]: earlier, ...Object.assign({}, ...readers.map(reader)) as object },
  }
  const engineOf = (entries: readonly object[], more: State = {}) =>
    project({ ...state, ...more, files: { ...state.files, [`${shop}/ledger/0001.jsonl`]: jsonLines(entries) } })
  const ended = async (entries: readonly object[], more: State = {}): Promise<string> => (await engineOf(entries, more).end()).text

  const whole = engineOf(theirs)
  const { text } = await whole.end()
  for (const { id } of theirs) expect(fullOf(whole)).toContain(`\`shop-${id}\`.`)
  expect(fullOf(whole)).toContain(`- ${long.trim()}.`)
  expect([...partsOf(text).keys()]).toEqual(five)
  expect(text.length).toBeLessThan(3000)
  const named = (id: number): string => `  - A member of the club who comes too late finds fault ${String(id)} at the desk.`
  expect(partsOf(text).get(headings.yours)?.split('\n')).toEqual([
    "- Call the bank. It is in this project's list as `shop-L-1`.",
    expect.stringContaining('- Blue or red? Tell Claude your answer here'),
    '- 142 findings of agents are still open, and some may be about the same fault. Nobody works on them now: if you want some ' +
      'repaired, type `/orchestra:start` and say which. 60 of them are rated important, and all of these matter equally. Here are the 5 that were found first:',
    ...[4, 5, 6, 7, 8].map(named),
    '  The remaining 82 are not rated important.',
  ])
  expect(partsOf(text).get(headings.checked)).toBe('Shown to hold: 1 by a test.')
  expect(partsOf(text).get(headings.left)).toStartWith('- 6 agents could not check everything. Claude: in place of this line, say ')

  // Few are named as ever, and Claude's own are told by the same rule, also where the work goes on.
  expect(partsOf(await ended(theirs.slice(1, 4))).get(headings.yours)?.split('\n')).toEqual(
    [2, 3, 4].map((id) => `- A member of the club who comes too late finds fault ${String(id)} at the desk ${place}. It is in this project's list as \`shop-L-${String(id)}\`.`),
  )
  const claudes = Array.from({ length: 6 }, (_, at) => found(at + 1, 'coordinator', { class: at === 5 ? 'important' : 'minor' }))
  const back = { ...claudes[5], text: `${judgeTexts.openAgain('L-4')}The desk is shut` }
  const going = await ended([...claudes.slice(0, 5), back], { plan: { ...state.plan, sessions: [next] }, log: [] })
  expect(partsOf(going).get(headings.left)?.split('\n')).toEqual([
    '- 6 findings of agents are still open, and some may be about the same fault. Claude has them. 1 of them is rated important:',
    '  - Found again after it had been settled: The desk is shut.',
    '  The remaining 5 are not rated important.',
  ])
  // What nobody has weighed may matter, so it stands by itself and is not called unimportant with the others.
  const unweighed = found(7, 'coordinator', { from: 'S1-BUILD 1 B1' })
  const beside = await ended([...claudes.slice(0, 5), back, unweighed], { plan: { ...state.plan, sessions: [next] }, log: [] })
  expect(partsOf(beside).get(headings.left)?.split('\n')).toEqual([
    `- A member of the club who comes too late finds fault 7 at the desk ${place}. Claude has this.`,
    ...(partsOf(going).get(headings.left)?.split('\n') ?? []),
  ])
  // Nor does it make five others many.
  expect(await ended([...claudes.slice(0, 5), unweighed], { plan: { ...state.plan, sessions: [next] }, log: [] })).not.toContain('findings of agents')
  // Once the work has ended nobody has them, also not the session that was to come.
  const important = claudes.map((one, at) => ({ ...one, class: 'important', holder: at === 0 ? next.name : 'coordinator' }))
  const over = partsOf(await engineOf(important, { plan: { ...state.plan, sessions: [next] }, log: [] }).stop())
  expect(over.get(headings.left)?.split('\n')[0]).toBe(
    '- 6 findings of agents are still open, and some may be about the same fault. Nobody works on them now: if you want some ' +
      'repaired, type `/orchestra:start` and say which. 6 of them are rated important, and all of these matter equally. Here are the 5 ' +
      'that were found first:',
  )

  // What the person let stand is nobody's work, and what is wrong with orchestra is nothing of the project's.
  const stand = (count: number) => Array.from({ length: count }, (_, at) => found(at + 10, 'person', { ruling: 3 }))
  const own = [
    found(1, 'coordinator'),
    found(2, 'coordinator', { class: 'important' }),
    entry('L-3', 'finding', "One to report, faults of orchestra's own: the picture is grey (L-1), as beside (L-2)", 'coordinator'),
  ]
  const said = await ended([...stand(2), ...own], { log: [] })
  const quiet = partsOf(said)
  expect(said).toStartWith("One thing is still open. It stands below with its name in this project's list")
  expect(await ended([...stand(2), ...own.slice(2)], { log: [] })).toStartWith(`## ${headings.outcome}`)
  expect(quiet.get(headings.yours)).toBe(handbackTexts.nothingYours)
  expect(quiet.get(headings.left)?.split('\n')).toEqual([
    expect.stringMatching(/fault 2 at the desk .*`shop-L-2`\.$/),
    '- By what you said, these stay as they are:',
    ...[10, 11].map((id) => expect.stringMatching(new RegExp(`^ {2}- A member .* fault ${String(id)} .*shop-L-${String(id)}`)) as unknown),
    handbackTexts.ownFaults(2, []),
  ])
  expect(partsOf(await ended(stand(6), { log: [] })).get(headings.left)).toBe(
    '- By what you said, 6 things stay as they are.',
  )
  // What Claude left without a question stands by itself however much it is, so that the person can still say otherwise.
  const aside = Array.from({ length: 7 }, (_, at) => found(at + 20, 'nobody', { from: `S1-REVIEW-CODE 1 B${String(at + 1)}` }))
  const both = await ended([...stand(6), ...aside], { log: [] })
  expect(both).toStartWith(`## ${headings.outcome}`)
  expect(partsOf(both).get(headings.yours)).toBe(handbackTexts.nothingYours)
  expect(partsOf(both).get(headings.left)?.split('\n')).toEqual([
    '- By what you said, 6 things stay as they are.',
    '- Claude left these as they are, since they lie outside what you asked for. If you want one mended, type `/orchestra:start` and say so:',
    ...aside.map((_, at) => expect.stringMatching(new RegExp(`^ {2}- A member .* fault ${String(at + 20)} .*shop-L-${String(at + 20)}`)) as unknown),
  ])
  const goesOn = await ended(aside.slice(0, 1), { plan: { ...state.plan, sessions: [next] }, log: [] })
  expect(partsOf(goesOn).get(headings.left)?.split('\n')[0]).toBe(
    '- Claude left this as it is, since it lies outside what you asked for. If you want it mended, tell Claude:',
  )
})

test('a work of several sessions says behind its outcome what became of each wish, and nothing of it twice', async () => {
  const [plain] = recorded.sessions
  const now = { ...plain, ...cutAt('0a1b2c3', { isBranchOurs: false }), number: 2, name: 'shop-2', conversations: [{ id: me, title: null, since: at }] }
  const stage = { item: 'S9', stage: 'final', number: 1, commit: null, base: null, tree: null, readers: ['S9-A', 'S9-B'], endedAt: at }
  const read = (agent: string) => ({
    [`${shop}/reports/${agent}.1.json`]: JSON.stringify({
      ...{ name: agent, round: 1, at, status: 'done', summary: 'Done.', done: [], requirements: [], findings: [], questions: [] },
      ...{ notVerified: [], wrongInBrief: [], besides: [] },
    }),
  })
  const change = (requirement: string, statement: string) => ({ requirement, planned: { statement, proof: 'A test' }, built: null, dropped: true })
  const amendment = (id: string, changes: readonly object[], decidedBy: string) => ({
    ...{ id, at, changes, reason: 'They know it so', evidence: 'Seen.', decidedBy },
    ...{ ruling: 1, specificationLines: [], costOfReversal: 'None' },
  })
  const files = {
    [`${data}/barn/work.json`]: earlier,
    [`${shop}/work.json`]: JSON.stringify({ ...recorded, sessions: [{ ...plain, end: at }, { ...now, stages: [stage] }] }),
    [`${shop}/request.md`]: '1. We are a club.\n2. Sort the boats.\n3. Print the week.\n',
    [`${shop}/amendments.jsonl`]: jsonLines([
      amendment('AM-1', [change('REQ-1', 'The boats are sorted.')], 'person'),
      amendment('AM-2', [change('REQ-3', 'It is blue.')], 'person'),
    ]),
    ...{ ...read('S9-A'), ...read('S9-B') },
    ...Object.fromEntries(
      ['S9-A', 'S9-B'].map((agent) => [`${shop}/briefs/${agent}.md`, `Agent: ${agent}\nJob: review-code\nItem: S9 · The whole\n`]),
    ),
  }
  const state: State = {
    plan: {
      context: [1],
      requirements: [
        { ...requirement('REQ-1', 'The boats are sorted.', { source: 'sentence 2', dropped: { ruling: 1 } }), session: 'shop-2' },
        { ...requirement('REQ-2', 'It prints.', { source: 'sentence 3', ...shown('b1') }), session: 'shop-2' },
        // No sentence of theirs asked for it, so the list does not tell of it.
        { ...requirement('REQ-3', 'It is blue.', { source: 'derived: the look', dropped: { ruling: 1 } }), session: 'shop-2' },
      ],
    },
    log: ['S9-A', 'S9-B'].map((agent) => ({ kind: 'judged', agent, round: 1, verdict: 'accepted', reason: null, session: 'shop-2' })),
    files,
  }
  const both = project(state)
  const { text: given } = await both.end()
  const parts = partsOf(given)
  const [outcome = '', ...others] = five
  expect([...parts.keys()]).toEqual([outcome, 'Everything you asked for', ...others, headings.amended])
  expect(parts.get('Everything you asked for')).toStartWith('1. "Sort the boats.": left out')
  expect(parts.get(outcome)).not.toContain('What it had to meet')
  expect(parts.get(headings.amended)).toBe('- Given up: It is blue. You decided it: They know it so.')
  expect(parts.get(headings.checked)).toEndWith(handbackTexts.readAtLast(2))
  expect(partsOf(fullOf(both, 'shop-2')).get(headings.amended)).toContain('The boats are sorted.')

  // Claude's own line in the message is none of the file's.
  expect([given, fullOf(both, 'shop-2')].map((text) => text.includes('Claude: write behind'))).toEqual([true, false])
  // One that is given again, as after the merge, is kept as it is given then.
  const path = `${shop}/handbacks/shop-2.md`
  both.files.set(path, 'as it was')
  await both.end()
  expect(partsOf(both.files.get(path) ?? '').has(outcome)).toBe(true)
  // Where it cannot be kept, the short version says so.
  both.holdFile(path, 'EPERM', 1000)
  expect((await both.end('person')).text).toMatch(/This is the short version, and the full one could not be kept\. .*\/orchestra:do end`\.$/)
  // Neither where one of the two has not reported.
  const half = partsOf((await project({ ...state, log: (state.log ?? []).slice(1) }).end()).text)
  expect(half.get(headings.checked)).not.toContain('At the end')
  // The one that did has read it all the same.
  expect(half.get(headings.checked)).toEndWith(handbackTexts.readBy(1))
  // Orchestra itself may take the last session as a quick one, and the whole is read all the same.
  const sessions = [{ ...plain, end: at }, { ...now, stages: [stage], way: 'quick' }]
  const quick = { ...files, [`${shop}/work.json`]: JSON.stringify({ ...recorded, sessions }) }
  const changed = partsOf((await project({ ...state, files: quick }).end()).text).get(headings.checked)
  expect(changed).toEndWith(handbackTexts.readAtLast(2))
  expect(changed).not.toContain(handbackTexts.noReader)
})

test('the closing message says how many read a work of one session, and that nobody did only where that is so', async () => {
  const filed = { round: 1, at, status: 'done', summary: 'Done.', done: [], requirements: [], findings: [], questions: [], notVerified: [], wrongInBrief: [], besides: [] }
  const given = { commit: null, base: null, tree: null, endedAt: at }
  const stages: Session['stages'] = [
    { ...given, item: 'S1', stage: 'slice', number: 1, readers: ['S1-A'] },
    { ...given, item: 'S2', stage: 'slice', number: 2, readers: ['S2-A', 'S2-B'] },
    { ...given, item: 'S2', stage: 'exercise', number: 1, readers: ['S2-USE'] },
  ]
  const names = stages.flatMap(({ readers }) => readers)
  const files = {
    [`${data}/barn/work.json`]: earlier,
    ...Object.fromEntries(names.map((name) => [`${shop}/reports/${name}.1.json`, JSON.stringify({ name, ...filed })])),
    ...Object.fromEntries(names.map((name) => [`${shop}/briefs/${name}.md`, `Agent: ${name}\nJob: review-code\nItem: ${name.slice(0, 2)} · A part\n`])),
  }
  const cases: readonly (readonly [Session['way'], number, readonly string[], string | null])[] = [
    ['normal', 1, names, handbackTexts.readBy(1)],
    ['thorough', 3, names, handbackTexts.readBy(4)],
    // A report that was not accepted counts for nobody.
    ['thorough', 3, names.slice(1), handbackTexts.readBy(3)],
    ['normal', 0, [], null],
    ['quick', 0, [], handbackTexts.noReader],
    // The level was lowered once the first part was read, and nothing else says that nobody read the others.
    ['quick', 1, names, handbackTexts.readBy(1, true)],
    // The same once three had.
    ['quick', 3, names.slice(1), handbackTexts.readBy(3, true)],
  ]
  for (const [way, count, accepted, says] of cases) {
    const log = accepted.map((agent) => ({ kind: 'judged', agent, round: 1, verdict: 'accepted', reason: null }))
    // What is left keeps the end of a quick one in its parts.
    const left = { [`${shop}/ledger/0001.jsonl`]: jsonLines([entry('L-1', 'finding', 'The total rounds down', 'coordinator')]) }
    const one = project({ session: { way, stages: stages.slice(0, count) }, log, files: { ...files, ...left } })
    const checked = partsOf((await one.end()).text).get(headings.checked) ?? ''
    const said = [1, 3, 4].flatMap((number) => [handbackTexts.readBy(number), handbackTexts.readBy(number, true)]).concat(handbackTexts.noReader).filter((text) => checked.includes(text))
    expect([way, count, said]).toEqual([way, count, says === null ? [] : [says]])
  }
})

test('what was closed on the word of the person is counted with what is left, and the weightiest is named', async () => {
  const close = (id: string, how: string, given: object = {}) => ({ id, at, event: 'close', how, evidence: 'ruling 1', ...given })
  const found = (id: string, text: string, given: object = {}) => entry(id, 'finding', text, 'coordinator', given)
  const ledger = [
    found('L-1', 'The table is sorted by the day', { class: 'optional' }),
    found('L-2', 'A space in a kind is counted twice', { class: 'minor' }),
    found('L-3', 'The fee stands behind the total', { class: 'minor' }),
    found('L-4', 'The door code stands on the page (src/a.ts :: code)', { class: 'important' }),
    // Nobody weighed it.
    found('L-5', 'The old test cannot fail', { from: 'S1-BUILD 1 B1' }),
    // None of these: what was mended, an answer to a question about the finding itself, what an earlier session closed, a
    // saving, and what was found of the plan.
    ...[found('L-6', 'It rounds up'), close('L-6', 'fixed')],
    ...[found('L-7', 'It is blue', { class: 'minor' }), { id: 'L-7', at, event: 'change', kind: 'question', holder: 'person' }, close('L-7', 'ruled')],
    ...[found('L-8', 'It is long'), close('L-8', 'ruled', { at: '2026-01-01T00:00:00+00:00' })],
    ...[found('L-9', 'One writer for both', saving), close('L-9', 'ruled')],
    ...[found('L-10', 'REQ-1 says two things', { class: 'minor', from: 'shop-1-REQUIREMENTS-REVIEW-INTENT 1 F1' }), close('L-10', 'ruled')],
  ]
  /** What is left once these were closed on their word, and the others because their place is gone. */
  const leftOf = async (...ruled: readonly string[]) => {
    const closed = ['L-1', 'L-2', 'L-3', 'L-4', 'L-5'].map((id) => close(id, ruled.includes(id) ? 'ruled' : 'moot'))
    const one = project({ files: { [`${data}/barn/work.json`]: earlier, [`${shop}/ledger/0001.jsonl`]: jsonLines([...ledger, ...closed]) } })
    const { text } = await one.end()
    return [text, fullOf(one)].map((said) => partsOf(said).get(headings.left)?.split('\n'))
  }
  expect(await leftOf('L-1', 'L-2', 'L-3', 'L-4', 'L-5')).toEqual([
    ['- By what you said, 5 findings were closed and stay as they are. None of them was rated as more important than this one: The door code stands on the page.'],
    [
      '- By what you said, these were closed and stay as they are:',
      ...['The door code stands on the page (src/a.ts :: code)', 'The old test cannot fail', 'A space in a kind is counted twice', 'The fee stands behind the total', 'The table is sorted by the day'].map((said) => `  - ${said}.`),
    ],
  ])
  expect(await leftOf('L-1')).toEqual([
    ['- By what you said, 1 finding was closed and stays as it is: The table is sorted by the day.'],
    ['- By what you said, this was closed and stays as it is:', '  - The table is sorted by the day.'],
  ])
  expect(await leftOf()).toEqual([[handbackTexts.nothingLeft], [handbackTexts.nothingLeft]])
})

test('what Claude turned down of what agents found in its own work is named, with nothing that somebody else looked at', async () => {
  const found = (id: string, text: string, given: object = {}) => entry(id, 'finding', text, 'coordinator', { class: 'minor', from: 'S1-READER 1 F1', stage: 'slice', ...given })
  const close = (id: string, given: object = {}) => ({ id, at, event: 'close', how: 'not a defect', evidence: 'It is meant so.', ...given })
  const ids = ['L-1', 'L-2', 'L-3', 'L-4', 'L-5', 'L-6', 'L-7', 'L-8', 'L-9']
  const ledger = [
    found('L-1', 'The total rounds down (src/a.ts :: total)'),
    // Whoever read the whole found it.
    found('L-2', 'The help lacks a word', { from: 'ALL-READER 1 F1', stage: 'whole' }),
    // None of these: an agent built that part, one checked it, a suggestion, what Claude opened itself, what was mended, a
    // saving, and what an earlier session closed.
    found('L-3', 'The list is long', { from: 'S2-READER 1 F1' }),
    found('L-4', 'The price is wrong', { class: 'important' }),
    found('L-5', 'Rename it', { class: 'optional' }),
    found('L-6', 'It is slow', { from: undefined, stage: undefined }),
    found('L-7', 'It is blue'),
    found('L-8', 'One writer for both', saving),
    found('L-9', 'It is old'),
    ...ids.map((id) => close(id, id === 'L-7' ? { how: 'fixed' } : id === 'L-9' ? { at: '2026-01-01T00:00:00+00:00' } : {})),
  ]
  const readers = [['a1', 'S1-READER', 'S1'], ['a2', 'S2-READER', 'S2'], ['a3', 'ALL-READER', 'S3']] as const
  const filed = { round: 1, at, status: 'done', summary: 'Done.', done: [], requirements: [], findings: [], questions: [], notVerified: [], wrongInBrief: [], besides: [] }
  const verdicts = [{ entry: 'L-4', verdict: 'refuted', proof: 'node price.js' }]
  const files = {
    [`${data}/barn/work.json`]: earlier,
    [`${shop}/ledger/0001.jsonl`]: jsonLines(ledger),
    [`${shop}/reports/CHECK.1.json`]: JSON.stringify({ name: 'CHECK', ...filed, verdicts }),
    ...Object.fromEntries(readers.flatMap(([id, name, of]) => Object.entries(agentFiles(id, name, { job: 'review-code', item: of, session: 'shop-1', type: 'orchestra:reviewer', state: 'reported' })))),
  }
  const items = [item('S1', 'The till', [], 'c1'), item('S2', 'The list', [], 'c2'), { ...item('S3', 'The whole', []), stage: 'whole' as const }]
  const own = { ...landing('S1', 'c1', 'src/a.ts'), agent: null }
  for (const [name, first, expected] of [
    ['one part is its own', own, ['The total rounds down (src/a.ts :: total)', 'The help lacks a word']],
    ['agents built all of it', landing('S1', 'c1', 'src/a.ts'), []],
  ] as const) {
    const log = [first, landing('S2', 'c2', 'src/b.ts'), { kind: 'judged', agent: 'CHECK', round: 1, verdict: 'accepted', reason: null }]
    const one = project({ plan: { items }, log, files })
    const { text } = await one.end()
    const left = partsOf(text).get(headings.left)
    expect([name, left]).toEqual([name, expected.length === 0 ? handbackTexts.nothingLeft : handbackTexts.turnedDown(expected, true)])
    if (expected.length > 0) expect(left).toContain('turned down 2 findings')
  }
})

test('a saving that Claude applied by itself stands with what was done unasked, and one it refused does not', async () => {
  const close = (id: string, evidence: string, given: object = {}) => ({ id, at, event: 'close', how: 'not a defect', evidence, ...given })
  const ids = ['L-1', 'L-2', 'L-3', 'L-4', 'L-5']
  const ledger = [
    ...ids.map((id) => entry(id, 'finding', 'Act, then tell: S2 goes out with S1', 'coordinator', id === 'L-5' ? { class: 'minor', from: 'S1-REVIEW-CODE 1 F1' } : saving)),
    close('L-1', 'applied: The page and its mail were built side by side'),
    close('L-2', 'refused: it is a check'),
    // Two with nothing to tell in this session, and one that is no proposal.
    ...[close('L-3', 'applied'), close('L-4', 'applied: The shelf went first', { at: '2026-01-01T00:00:00+00:00' }), close('L-5', 'applied: The total is right')],
  ]
  const log = [{ kind: 'noted', number: 1, note: 'unasked', text: 'The readme was mended' }]
  const text = (await project({ log, files: { [`${data}/barn/work.json`]: earlier, [`${shop}/ledger/0001.jsonl`]: jsonLines(ledger) } }).end()).text
  expect(partsOf(text).get(headings.unasked)).toBe('- The readme was mended.\n- The page and its mail were built side by side.')
})

test('the playback has a heading in front of how the next one begins, for Claude and where the person has read no reply yet', async () => {
  const files = { [`${data}/barn/work.json`]: earlier }
  const plan = { sessions: [next] }
  const [plain] = recorded.sessions
  const own = { ...plain, ...cutAt('0a1b2c3', { isBranchOurs: false }), conversations: [{ id: me, title: null, since: at }] }
  const cases: readonly (readonly [string, State, Caller, boolean])[] = [
    ['no turn had ended', { hadReplied: false }, 'coordinator', true],
    ['nothing says whether one had', { hadReplied: null }, 'coordinator', true],
    ['one had ended', { hadReplied: true }, 'coordinator', false],
    ['the person typed it', { hadReplied: false }, 'person', false],
    ['a session of the same conversation came before', { hadReplied: false, files: { [`${shop}/work.json`]: JSON.stringify({ ...recorded, sessions: [{ ...own, name: 'shop-0', end: at }, own] }) } }, 'coordinator', false],
    ['another conversation took the session up', { hadReplied: false, session: { conversations: [{ id: 'the-first', title: null, since: at }, { id: me, title: null, since: at }] } }, 'coordinator', false],
  ]
  for (const [name, state, caller, isAsked] of cases) {
    const one = project({ plan, ...state, files: { ...files, ...state.files } })
    const parts = partsOf((await one.end(caller)).text)
    expect([name, [...parts.keys()].slice(five.length)]).toEqual([name, [...(isAsked ? [headings.playback] : []), headings.next]])
    expect([name, parts.get(headings.playback)]).toEqual([name, isAsked ? handbackTexts.playback(false) : undefined])
    // The work is over, so nothing changes its level any more.
    expect([name, parts.get(headings.playback)?.includes('without the words that change the level') === true]).toEqual([name, isAsked])
    // The kept version is the person's to open.
    expect([name, partsOf(fullOf(one)).has(headings.playback)]).toEqual([name, false])
  }
})

test('the turns that end while a work is open take the playback from nobody, whoever typed the start', async () => {
  // The coordinator ends such a turn as soon as an agent is out, with a reply that names the agent alone.
  const waits = { answer: 'An agent is reading the change.', durationMs: 1, isAborted: false, turnId: 'one', reason: 'answer' } as const
  const cases = [
    ['typed', 'composer', 0, workTexts.sayPlayback, handbackTexts.playback(false)],
    ['by a script, whose reader gets the last reply alone', 'sdk', 0, workTexts.playbackLast, handbackTexts.playback(true)],
    ['typed, and the playback waited for a yes', 'composer', 1, workTexts.sayPlayback, undefined],
    ['by a script, and a turn had ended before', 'sdk', 1, workTexts.sayPlayback, undefined],
  ] as const
  for (const [name, kind, before, says, asks] of cases) {
    const engine = makeCaller({ files: { [`${data}/barn/work.json`]: earlier, '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}' } })
    const $ = {
      ...engine.$,
      plugin: { name: 'orchestra', root: '/plugin' },
      agent: { list: () => Promise.resolve([]) },
      session: { ...engine.$.session, surfaces: () => Promise.resolve([]), usage: () => Promise.resolve({ rateLimits: [] }) },
      prompt: { submit: ({ text }: { readonly text: string }) => Promise.resolve({ text }) },
    } as unknown as EngineInterface
    const typed = { command: 'orchestra:start', args: '', origin: { kind }, presentation: { isFullscreen: false, columns: 80 } } as const
    await answerCommand($, typed, run)
    for (let turn = 0; turn < before; turn++) await noteTurnEnd($, waits, run)
    const opened = await answerCall($, makeRegistry($), callOf('open', 'coordinator', { work: 'shop', kind: 'research', request: ['Which tea sells?'], way: 'normal' }), run)
    expect([name, opened]).toEqual([name, { exitCode: 0, text: expect.stringContaining(says) }])
    for (const turnId of ['two', 'three']) await noteTurnEnd($, { ...waits, turnId }, run)
    const { text } = await answerCall($, { operations: [end($, handbackParts($))] }, callOf('end', 'coordinator'), run)
    expect([name, partsOf(text).get(headings.playback)]).toEqual([name, asks])
  }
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
    expect(parts.get(headings.yours)).toStartWith('- Blue or red?')
    expect(parts.get(headings.left)).toStartWith('- The total rounds down.')
  }
  const silent = project({
    listed: () => Promise.resolve({ exitCode: 128, stdout: '', stderr: 'fatal: planted' }),
    files: agentFiles('a7', 'S1-BUILD', { state: 'reported' }),
  })
  expect(partsOf(await silent.stop()).get(headings.left)).toStartWith(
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
        // What landed was built to its old words.
        requirement('REQ-5', 'It rounds up.'),
      ],
      items: [item('S1', 'The till', ['REQ-1', 'REQ-2', 'REQ-5'], 'b1')],
    },
    files: {
      [`${shop}/amendments.jsonl`]: jsonLines([
        {
          ...{ id: 'AM-1', at, reason: 'The tax asks for it', evidence: 'Seen.', decidedBy: 'coordinator', ruling: null },
          changes: [
            {
              requirement: 'REQ-5',
              planned: { statement: 'It rounds down.', proof: 'A test' },
              built: { statement: 'It rounds up.', proof: 'A test' },
            },
          ],
          ...{ specificationLines: [], costOfReversal: 'None' },
        },
      ]),
    },
  })
  const tree = '/shop/.claude/worktrees/agent-a7'
  one.made.run('/shop', ['worktree', 'add', '-b', 'worktree-agent-a7', tree])
  one.files.set(`${tree}/own.ts`, 'new\n')
  one.made.run(tree, ['add', '-A'])
  one.made.run(tree, ['commit', '-m', "The agent's own"])
  for (const [path, text] of Object.entries(agentFiles('a7', 'S1-BUILD', { state: 'reported', item: null }))) one.files.set(path, text)
  const parts = partsOf(await one.stop())
  expect(parts.get(headings.outcome)).toContain(handbackTexts.workStopped('shop'))
  expect(parts.get(headings.outcome)).toEndWith(`${handbackTexts.unmet}\n- It exports.\n- It counts stock.\n- It rounds up.`)
  expect(parts.get(headings.checked)).toContain(`${handbackTexts.unshown}\n- It prints.\n`)
  expect(partsOf(fullOf(one)).get(headings.checked)).toContain(`${handbackTexts.unshown}\n- It prints.\n`)
  expect(parts.get(headings.left)).toContain(handbackTexts.branch('worktree-agent-a7', true))
  const commit = one.made.commitOf('worktree-agent-a7')?.slice(0, 7) ?? ''
  expect(parts.get(headings.left)).toContain(`- The agent S1-BUILD left work that is not merged (Git commit ${commit}, ${tree}). `)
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
  const later = project({ files: { [`${data}/barn/work.json`]: earlier } })
  expect(partsOf((await later.end()).text).get(headings.yours)).toBe(handbackTexts.nothingYours)
  // The person ends the work between two sessions, so the last one had its handback already.
  const between = partsOf(await project({ session: { end: at } }).stop())
  expect(between.get(headings.yours)).toBe(handbackTexts.nothingYours)
})

test('a finding that is open once more says why, without the id it had before', () => {
  const plain = (text: string) => plainText({ text })
  expect(plain(`${workTexts.openAgain('L-9')}The total rounds down`)).toBe(`${statusTexts.undone}The total rounds down`)
  expect(plain(`${workTexts.openAgain('L-12')}${judgeTexts.openAgain('L-9')}The total rounds down`)).toBe(`${statusTexts.undone}The total rounds down`)
  expect(plain(`${judgeTexts.openAgain('L-12')}${workTexts.openAgain('L-9')}The total rounds down`)).toBe(`${statusTexts.foundAgain}The total rounds down`)
})
