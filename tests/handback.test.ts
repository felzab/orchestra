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
import { coveredTexts } from '../mod/text/covered.ts'
import { endTexts } from '../mod/text/end.ts'
import { endWaitingTexts } from '../mod/text/end-waiting.ts'
import { finalTexts } from '../mod/text/final.ts'
import { handbackTexts } from '../mod/text/handback.ts'
import { judgeTexts } from '../mod/text/judge.ts'
import { settleTexts } from '../mod/text/settle.ts'
import { plainText, statusTexts } from '../mod/text/status.ts'
import { workTexts } from '../mod/text/work.ts'
import { agentFiles, callOf, cutAt, data, faultsIn, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'
import { loadLimit } from './engine.ts'
import { entryTexts } from '../mod/text/entries.ts'
import { simpleTexts } from '../mod/text/simple.ts'

const { headings, short } = handbackTexts
const { updates } = simpleTexts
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
  // As the set-up of Git leaves it.
  engine.files.set('/shop/.git/info/exclude', '.claude/worktrees/\n')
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
  const operations = [end($, handbackParts($))]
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

/** What nobody has read and the figures have their own fixtures, in end-review.test.ts and final.test.ts. */
const elsewhere: readonly string[] = [coveredTexts.heading, finalTexts.figures]
/** Each other part of the full version by its heading, in their order. */
const partsOf = (text: string): ReadonlyMap<string, string> =>
  new Map(
    text
      .split(/^## /m)
      .slice(1)
      .map((one): [string, string] => {
        const [heading = '', ...body] = one.trim().split('\n')
        return [heading, body.join('\n').trim()]
      })
      .filter(([heading]) => !elsewhere.includes(heading)),
  )
/** The short version by its headings, in their order, with what stands in front of them under `''`. */
const shortOf = (text: string): ReadonlyMap<string, string> => {
  const all = text.split('\n\n')
  const said = all.slice(0, all.findIndex((one) => one.endsWith(handbackTexts.isShort))).join('\n\n')
  const [opening = '', ...rest] = said.split(/\n\n(?=\*\*)/)
  return new Map([['', opening], ...rest.map((one): [string, string] => [one.split('\n')[0] ?? '', one.split('\n').slice(1).join('\n')])])
}

test('a commit nobody recorded is named as a change, with its branch and the merge that is left', async () => {
  for (const isCommitted of [true, false]) {
    const one = project({ session: { base: 'main' } })
    const began = one.made.run('/shop', ['rev-parse', 'HEAD']).stdout.trim()
    const path = `${shop}/work.json`
    one.files.set(path, (one.files.get(path) ?? '').replace('0a1b2c3', began))
    if (isCommitted) {
      one.files.set('/shop/own.txt', 'new\n')
      for (const args of [['add', 'own.txt'], ['commit', '-m', 'own']]) one.made.run('/shop', args)
    }
    const { exitCode, text } = await one.end()
    expect(exitCode).toBe(0)
    const parts = partsOf(fullOf(one))
    const [done = '', yours = ''] = [headings.done, headings.yours].map((heading) => parts.get(heading))
    expect(done).toStartWith(isCommitted ? `${handbackTexts.unrecorded(['own.txt'])}\n\n${handbackTexts.onBranch('shop-1')}` : handbackTexts.nothingDone)
    expect(yours.includes(handbackTexts.toMerge('shop-1', 'main', null))).toBe(isCommitted)
    const said = shortOf(text)
    expect(said.get('')).toEndWith(`\n\n${isCommitted ? short.unrecorded(['own.txt']) : handbackTexts.nothingDone}`)
    expect(said.get(short.needs)).toBe(isCommitted ? short.toMerge('shop-1', 'main', false) : short.nothing)
    // Without a change there was nothing to check.
    expect(said.get(short.know)?.includes("- The project's own checks did not run.") ?? false).toBe(isCommitted)
  }
})

test('files that are in no commit are named, but for those the person had changed before', async () => {
  for (const log of [[], [landing('S1', 'b1', 'src/a.ts')]]) {
    const one = project({ session: { carried: ['theirs.txt'] }, plan: { items: [item('S1', 'The till', [], 'b1')] }, log })
    for (const path of ['theirs.txt', 'new.txt']) one.files.set(`/shop/${path}`, 'new\n')
    const says = handbackTexts.inNoCommit(['new.txt'])
    const { text } = await one.end()
    expect(shortOf(text).get('')).toEndWith(log.length === 0 ? `${short.workEnded('shop', null)}\n\n${says}` : `\n\n- The till.\n\n${says}`)
    const done = partsOf(fullOf(one)).get(headings.done)
    expect(done).toStartWith(log.length === 0 ? `${says}\n\n` : `- The till: \`src/a.ts\`\n\n${handbackTexts.onBranch('shop-1')}\n\n${says}\n\n`)
  }
})

const requirement = (id: string, statement: string, more: object = {}) => ({
  id,
  statement,
  source: 'sentence 1',
  proof: 'A test',
  kind: 'test' as const,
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
  // First what is true, then what is theirs, then what is good to know: nothing of the plan's own words, and no path of it.
  expect([...shortOf(typed[0] ?? '')]).toEqual([
    [
      '',
      'This session of the work `shop` has ended.\n\n- The till.\n- A change outside the planned work: `src/direct.ts`\n- Taken back: The shelf.',
    ],
    [
      short.needs,
      [
        '- Blue or red?',
        '- If the work on the Git branch `shop-1` is not in `main` yet, tell Claude to merge it before the next session begins.',
        '- Begin the next session, `shop-2`. What it builds: the back office. Open a new conversation in this folder and type `/orchestra:start`. 1 more session is planned after it.',
      ].join('\n'),
    ],
    [
      short.know,
      [
        "- Of the project's own checks `pnpm lint` and `pnpm e2e` did not pass.",
        '- `pnpm audit` did not run, since you have not said yes to it.',
        "- 7 changes came after the project's own checks last ran.",
        '- The till. Nobody but whoever made it has looked at it.',
        '- Nobody has looked at everything together.',
        '- Nobody has tried out the result as a whole.',
        '- Done without being asked: The readme was mended.',
        '- The bank opens the account. The bank has this.',
        '- Claude goes on with 2 things that are still open.',
        '- Work that agents left on "The till", "The drawer" and "The rack" is not merged. The next `/orchestra:start` asks what is to become of it.',
        '- 2 copies of the project that agents worked in are still on this computer. If you need nothing from them, tell Claude to remove them.',
        `- ${handbackTexts.fromPhone('shop')}`,
      ].join('\n'),
    ],
  ])

  const parts = partsOf(wholes[0] ?? '')
  const more = [headings.amended, headings.unasked, headings.byHand, headings.next]
  expect([...parts.keys()]).toEqual([...five, ...more])
  const under = (heading: string): string => parts.get(heading) ?? ''
  expect(wholes[0]?.match(/has ended/g)).toHaveLength(1)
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
  expect(under(headings.checked)).toStartWith('Shown to hold: 1 by a test.\n- It adds up.\n\n')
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
  expect([...shortOf((await one.end()).text)]).toEqual([
    ['', `${short.workEnded('shop', null)}\n\n${handbackTexts.nothingDone}`],
    [short.needs, short.nothing],
  ])
  const text = fullOf(one)
  expect([...partsOf(text).keys()]).toEqual(five)
  expect(partsOf(text).get(headings.yours)).toBe(handbackTexts.nothingYours)
  expect(partsOf(text).get(headings.left)).toBe(handbackTexts.nothingLeft)
  expect(text).toContain(handbackTexts.workDone('shop'))

  const plan = {
    requirements: [requirement('REQ-1', 'It says which till fits.', shown(null))],
    items: [item('S1', 'The comparison', ['REQ-1'])],
  }
  const answered = project({ files, plan, session: { branch: null, base: null } })
  expect((await answered.end()).text).toStartWith(`${short.workEnded('shop', null)}\n\n- The comparison.\n\n`)
  const reads = partsOf(fullOf(answered))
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
    const one = project({ ...state, plan: unshown, session: { branch: null, base: null } })
    const said = shortOf((await one.end()).text)
    // Where nothing was made, nothing lacks a proof.
    expect([name, said.get(short.know)?.includes(short.noneShown) ?? false]).toEqual([name, name === 'made'])
    const built = partsOf(fullOf(one))
    expect([name, built.get(headings.done)]).toEqual([name, expect.stringMatching(new RegExp(`^${says}`))])
  }

  // The sweep deletes the session's branch once it is merged, and the next session's plan need not say what it builds.
  const merged = project({
    files,
    plan: { ...plan, sessions: [next] },
    session: { isBranchOurs: true },
    log: [landing('S1', 'b1', 'src/a.ts')],
  })
  expect((await merged.end()).text).not.toContain('The result is in')
  const last = partsOf(fullOf(merged))
  expect(last.get(headings.done)).toContain('Its Git branch `shop-1` is gone. Orchestra deletes it only once')
  expect(last.get(headings.yours)).toBe(handbackTexts.nothingYours)
  expect(last.get(headings.left)).toBe(handbackTexts.nothingBeside)
  expect(last.get(headings.next)).toStartWith('Next is `shop-2`. Open a new conversation')

  // Where Git finds it in the branch it was cut from, the short version says so.
  const known = project({ files, plan, session: { isBranchOurs: true }, log: [landing('S1', 'b1', 'src/a.ts')] })
  const landed = `${shop}/log/0001.jsonl`
  known.files.set(landed, (known.files.get(landed) ?? '').replace('"b1"', JSON.stringify(known.made.commitOf('main'))))
  expect(shortOf((await known.end()).text).get('')).toEndWith(`${short.workEnded('shop', null)} The result is in \`main\`.\n\n- The comparison.`)

  // A file nobody can read may hold what is theirs to do.
  const cut = { ...files, [`${shop}/ledger/0001.jsonl`]: '{\n', [`${shop}/amendments.jsonl`]: '{\n' }
  const shut = project({ files: cut, plan: { sessions: [next] } })
  const { text: once } = await shut.end()
  expect(once.split('\n').filter((line) => line.includes('0001.jsonl'))).toHaveLength(1)
  const readable = shortOf(once)
  for (const one of [short.needs, short.know]) expect([one, readable.get(one)]).toEqual([one, expect.stringContaining('cannot be read')])
  const torn = partsOf(fullOf(shut))
  for (const one of [headings.yours, headings.left, headings.amended]) expect([one, torn.get(one)]).toEqual([one, expect.stringContaining('cannot be read')])

  const plans: State = {
    kind: 'plan',
    files,
    plan: {
      sessions: [{ ...next, builds: 'The page.', specification: 'specs/shop-2.md' }, { ...next, name: 'shop-3', builds: 'The app' }],
    },
    session: { name: 'shop-plan', branch: null, base: null },
  }
  const planning = project(plans)
  const brief = shortOf((await planning.end()).text)
  expect(brief.get('')).toBe(`${short.sessionEnded('shop', null)} ${short.planned(2)}`)
  // Once they have ended the work there, no session of the plan comes any more.
  expect(shortOf(await project(plans).stop()).get('')).toBe(handbackTexts.workStopped('shop'))
  // Nothing is built yet, so no line says that a proof or a reader of the result is missing.
  expect(brief.get(short.know)).toBe(`${short.noReader}\n- ${handbackTexts.fromPhone('shop')}`)
  const planned = partsOf(fullOf(planning, 'shop-plan'))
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
    const checked = project({ ...plans, files: more })
    await checked.end()
    const read = partsOf(fullOf(checked, 'shop-plan'))
    expect([item, read.get(headings.checked)]).toEqual([item, `${handbackTexts.nothingBuilt}\n${says}`])
    expect([item, read.has(headings.amended)]).toEqual([item, false])
  }
  // The person had it build after all, so it is handed back like any other.
  const after = project({ ...plans, kind: 'build' })
  await after.end()
  const turned = partsOf(fullOf(after, 'shop-plan'))
  expect(turned.get(headings.done)).toStartWith(handbackTexts.nothingDone)
  expect(turned.get(headings.checked)).toBe(handbackTexts.noneShown)
})

test('a review says how many of its questions are answered, and not that something holds', async () => {
  const requirements = ['Is the tea right?', 'Is the till right?'].map((statement, index) => requirement(`REQ-${String(index + 1)}`, statement, index === 0 ? shown(null) : {}))
  const one = project({ kind: 'review', plan: { requirements, sessions: [next] }, session: { branch: null, base: null } })
  const said = shortOf((await one.end('coordinator', { endsWork: 'Enough.' })).text)
  expect(said.get('')).toStartWith(`${handbackTexts.workStopped('shop')} 1 of 2 questions are answered.`)
  expect(said.get(short.know)).toContain('- Not finished:\n  - Is the till right?')
  expect(partsOf(fullOf(one)).get(headings.outcome)).toContain('What it had to answer: 1 answered, 1 still open.')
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
    const { text } = await one.end()
    const full = fullOf(one)
    expect(partsOf(full).get(headings.outcome)).toContain(`What it had to meet: ${met}.`)
    expect(partsOf(full).get(headings.yours)).toBe(steps.slice(0, waiting).map((step) => `- ${step}`).join('\n'))
    expect(shortOf(text).get(short.needs)).toStartWith(`${steps.slice(0, waiting).map((step) => `- ${step}`).join('\n')}\n`)
    for (const said of [text, full]) for (const step of steps.slice(0, waiting)) expect(said.split(step)).toHaveLength(2)
    const [held, waits] = listed
    const inFull = checked.replace('.\n\n', `.\n${held}\n\n`)
    expect(partsOf(full).get(headings.checked)).toBe(`${inFull}:\n${waits}`)
  }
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
  const said = [await one.stop(), (await one.end('person')).text].map(shortOf)
  const parts = partsOf(fullOf(one))
  expect(parts.get(headings.yours)?.split('\n')).toEqual([
    '- Blue or red? Tell Claude your answer here, or in a new conversation type `/orchestra:start` and say it. ' +
      "It is in this project's list as `shop-L-1`.",
    "- Call the bank. It is in this project's list as `shop-L-2`.",
  ])
  expect(parts.get(headings.left)?.split('\n')).toEqual([
    "- Found again after it had been settled: The total rounds down. It is in this project's list as `shop-L-3`.",
    '- Still to do, since this work did not build it: The bank opens the account. The bank has this. ' +
      "It is in this project's list as `shop-L-4`.",
    "- The colours are to be picked. It is in this project's list as `shop-L-5`.",
    "- The library rounds down. It is reported at https://example.org/issues/7. It is in this project's list as `shop-L-8`.",
    handbackTexts.untried('S1-BUILD', 2, `${shop}/reports/S1-BUILD.1.md`),
    // What the last report does not name may have been checked since, and what several name stands once.
    handbackTexts.untriedBefore('S5-BUILD', 1, [1, 2].map((round) => `${shop}/reports/S5-BUILD.${String(round)}.md`)),
    handbackTexts.untriedBefore('S7-BUILD', 2, [1, 2, 3].map((round) => `${shop}/reports/S7-BUILD.${String(round)}.md`)),
    handbackTexts.untried('S8-BUILD', 1, `${shop}/reports/S8-BUILD.2.md`),
  ])
  // Claude alone gets the pages, since the person reads the answer to their own command as it stands. No name of the list
  // stands in either, since a start shows it.
  const pages = ['S1-BUILD.1', 'S5-BUILD.1', 'S5-BUILD.2', 'S7-BUILD.1', 'S7-BUILD.2', 'S7-BUILD.3'].map((name) => `\`${shop}/reports/${name}.md\``)
  const untried = [
    '- 4 agents could not check everything. Claude: in place of this line, say in plain words what that was, each thing once, and leave out ' +
      `what was checked since. It stands under "Not verified" in ${pages.join(', ')} and \`${shop}/reports/S8-BUILD.2.md\`.`,
    '- 4 agents could not check everything. To hear what, ask Claude.',
  ]
  for (const [index, line] of untried.entries()) {
    expect(said[index]?.get(short.needs)?.split('\n')).toEqual([
      '- Blue or red? Tell Claude your answer here, or in a new conversation type `/orchestra:start` and say it.',
      '- Call the bank.',
      '',
      'When you have taken care of it yourself, tell Claude here, or in a new conversation type `/orchestra:start` and say so.',
    ])
    expect(said[index]?.get(short.know)?.split('\n')).toEqual([
      line,
      '- Still open: Found again after it had been settled: The total rounds down.',
      '- Still to do, since this work did not build it: The bank opens the account. The bank has this.',
      '- The colours are to be picked.',
      '- Still open: The library rounds down. It is reported at https://example.org/issues/7.',
    ])
  }
})

test("what was closed since an end that broke off leaves the project's list with the next one", async () => {
  const ledger = `${shop}/ledger/0001.jsonl`
  const open = jsonLines([entry('L-1', 'step', 'Call the bank', 'person'), entry('L-2', 'step', 'Paint the sign', 'person')])
  const one = project({ files: { [ledger]: open } })
  const listed = () => [...one.files.keys()].filter((path) => path.includes('/waiting/')).map((path) => path.split('/').at(-1))
  one.holdFile(`${shop}/work.json`, 'EBUSY', Infinity)
  expect([(await one.end()).exitCode, listed()]).toEqual([1, ['shop-L-1.json', 'shop-L-2.json']])
  one.holdFile(`${shop}/work.json`, 'EBUSY', 0)
  one.files.set(ledger, open + jsonLines([{ id: 'L-1', at, event: 'close', how: 'moot', evidence: 'They called.' }]))
  expect([(await one.end()).exitCode, listed()]).toEqual([0, ['shop-L-2.json']])
})

test('a page that still waits is named with each question that stands in no list, and one that was answered is not', async () => {
  const round = (state: 'waiting' | 'answered' | 'replaced', number = 1) => ({
    ...{ round: number, at, state, ruling: null },
    items: [{ number: 1, kind: 'approve', question: `Is header ${String(number)} right?` }, { number: 2, kind: 'choose', question: 'Blue or red?', entry: 'L-1' }],
  })
  const askedOn = (link: string | null, ...rounds: readonly ReturnType<typeof round>[]) => ({
    [`${shop}/asked/aaaa.json`]: JSON.stringify({ format: 1, page: 'aaaa', session: 'shop-1', link, rounds }),
  })
  const question = entry('L-1', 'question', 'Blue or red?', 'person')
  const link = 'https://claude.ai/header'
  const file = '/home/ada/.cache/orchestra/shop/shop-1/pages/aaaa-2.html'
  const unless = 'unless you have already answered it in the chat'
  const said = { ...{ number: 1, at: '2026-01-05T03:04:05+00:00', session: 'shop-1', question: 'Is header 1 right?', options: [], recommended: null }, ...{ answer: 'Yes', reach: 'question', source: 'chat', withdraws: null, sets: null } }
  for (const [name, files, waits] of [
    ['published', askedOn(link, round('waiting')), [`- 1 question waits for you on this page, ${unless}: ${link}`]],
    ['a file alone', { ...askedOn(null, round('replaced'), round('waiting', 2)), [file]: 'A page' }, [`- 1 question waits for you on this page, ${unless}: ${file}`]],
    ['a file that is gone', askedOn(null, round('waiting')), [`- 1 question waits for you on a page, ${unless}. If you no longer find it, ask Claude for it.`]],
    ['answered', askedOn(link, round('answered')), null],
    ['answered in the chat', { ...askedOn(link, round('waiting')), [`${shop}/rulings.jsonl`]: jsonLines([said]) }, null],
  ] as const) {
    for (const isOver of [false, true]) {
      const one = project({
        plan: { sessions: isOver ? [] : [next] },
        files: { [`${data}/barn/work.json`]: earlier, [`${shop}/ledger/0001.jsonl`]: jsonLines([question]), ...files },
        session: { branch: null, base: null },
      })
      const text = isOver ? await one.stop() : (await one.end()).text
      const asked = `  - Is header ${name === 'a file alone' ? '2' : '1'} right?`
      const expected = waits === null ? [] : [...waits, ...(isOver ? [`  ${endWaitingTexts.answer}`] : []), asked]
      for (const [version, part] of [['short', shortOf(text).get(short.needs)], ['full', partsOf(fullOf(one)).get(headings.yours)]] as const) {
        const lines = part?.split('\n') ?? []
        expect([name, isOver, version, lines.slice(1, 1 + expected.length)]).toEqual([name, isOver, version, expected])
        // The question that is an entry stands in the list of those, and nowhere twice.
        expect([name, version, part?.split('Blue or red?').length, part?.includes('right?')]).toEqual([name, version, 2, waits !== null])
      }
    }
  }
})

test('of a long list the person gets what is theirs to do, the first important findings and the way to the rest', { timeoutMs: loadLimit }, async () => {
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
  expect(partsOf(fullOf(whole)).get(headings.checked)).toBe(`Shown to hold: 1 by a test.\n- ${long.trim()}.`)
  expect([...shortOf(text).keys()]).toEqual(['', short.needs, short.know])
  expect(text.length).toBeLessThan(3000)
  const named = (id: number): string => `  - A member of the club who comes too late finds fault ${String(id)} at the desk.`
  const once = (count: number) => ['', endWaitingTexts.once(count)]
  expect(shortOf(text).get(short.needs)?.split('\n')).toEqual([
    '- Call the bank.',
    expect.stringContaining('- Blue or red? Tell Claude your answer here'),
    '- 142 findings of agents are still open, and some may be about the same fault. Nobody works on them now: if you want some ' +
      'repaired, type `/orchestra:start` and say which. 60 of them are rated important, and all of these matter equally. Here are the 5 that were found first:',
    ...[4, 5, 6, 7, 8].map(named),
    '  The remaining 82 are not rated important.',
    ...once(143),
  ])
  expect(shortOf(text).get(short.know)).toContain('- 6 agents could not check everything. Claude: in place of this line, say ')

  // Few are named as ever, and Claude's own are told by the same rule. While the work goes on it has them, and their number says so.
  expect(shortOf(await ended(theirs.slice(1, 4))).get(short.needs)?.split('\n')).toEqual([...[2, 3, 4].map((id) => short.toDecide(named(id).slice(4))), ...once(3)])
  const claudes = Array.from({ length: 6 }, (_, at) => found(at + 1, 'coordinator', { class: at === 5 ? 'important' : 'minor' }))
  const back = { ...claudes[5], text: `${judgeTexts.openAgain('L-4')}The desk is shut` }
  // What nobody has weighed may matter, so it stands by itself and is not called unimportant with the others.
  const unweighed = found(7, 'coordinator', { from: 'S1-BUILD 1 B1' })
  const many = [...claudes.slice(0, 5), back, unweighed]
  expect(shortOf(await ended(many, { log: [] })).get(short.know)?.split('\n')).toEqual([
    `- Still open: ${named(7).slice(4)}`,
    '- 6 findings of agents are still open, and some may be about the same fault. Nobody works on them now: if you want some ' +
      'repaired, type `/orchestra:start` and say which. 1 of them is rated important:',
    '  - Found again after it had been settled: The desk is shut.',
    '  The remaining 5 are not rated important.',
  ])
  expect(shortOf(await ended(many, { plan: { ...state.plan, sessions: [next] }, log: [] })).get(short.know)).toStartWith(`${short.withClaude(7)}\n`)
  // Nor does it make five others many.
  expect(await ended([...claudes.slice(0, 5), unweighed], { log: [] })).not.toContain('findings of agents')
  // Once the work has ended nobody has them, also not the session that was to come.
  const important = claudes.map((one, at) => ({ ...one, class: 'important', holder: at === 0 ? next.name : 'coordinator' }))
  const over = shortOf(await engineOf(important, { plan: { ...state.plan, sessions: [next] }, log: [] }).stop())
  expect(over.get(short.know)).toStartWith('- 6 findings of agents are still open, and some may be about the same fault. Nobody works on them now: ')

  // What the person let stand is nobody's work, and what is wrong with orchestra is nothing of the project's.
  const stand = (count: number) => Array.from({ length: count }, (_, at) => found(at + 10, 'person', { ruling: 3 }))
  const own = [
    found(1, 'coordinator'),
    found(2, 'coordinator', { class: 'important' }),
    entry('L-3', 'finding', "One to report, faults of orchestra's own: the picture is grey (L-1), as beside (L-2)", 'coordinator'),
  ]
  const stays = engineOf([...stand(2), ...own], { log: [] })
  const quiet = shortOf((await stays.end()).text)
  expect(quiet.get(short.needs)).toBe(short.nothing)
  expect(quiet.get(short.know)?.split('\n')).toEqual([`- Still open: ${named(2).slice(4)}`, '- By what you said, these stay as they are:', named(10), named(11), entryTexts.ownFaults(2, [])])
  const kept = partsOf(fullOf(stays))
  expect(kept.get(headings.yours)).toBe(handbackTexts.nothingYours)
  expect(kept.get(headings.left)?.split('\n').slice(0, 4)).toEqual([
    expect.stringMatching(/fault 2 at the desk .*`shop-L-2`\.$/),
    '- By what you said, these stay as they are:',
    ...[10, 11].map((id) => expect.stringMatching(new RegExp(`^ {2}- A member .* fault ${String(id)} .*shop-L-${String(id)}`)) as unknown),
  ])
  // What Claude left without a question stands by itself however much it is, so that the person can still say otherwise.
  const aside = Array.from({ length: 7 }, (_, at) => found(at + 20, 'nobody', { from: `S1-REVIEW-CODE 1 B${String(at + 1)}` }))
  const both = shortOf(await ended([...stand(6), ...aside], { log: [] }))
  expect(both.get(short.needs)).toBe(short.nothing)
  expect(both.get(short.know)?.split('\n')).toEqual([
    '- Claude left these as they are, since they lie outside what you asked for. If you want one mended, type `/orchestra:start` and say so:',
    ...aside.map((_, at) => `  - ${named(at + 20).slice(4)}`),
    '- By what you said, these stay as they are:',
    ...[10, 11, 12, 13, 14].map(named),
    '  - And 1 more, which the full version names.',
  ])
  const goesOn = await ended(aside.slice(0, 1), { plan: { ...state.plan, sessions: [next] }, log: [] })
  expect(shortOf(goesOn).get(short.know)?.split('\n')[0]).toBe(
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
  const said = shortOf(given)
  expect([...said.keys()]).toEqual(['', short.needs, short.know])
  expect(said.get('')).toBe(`${short.workEnded('shop', null)}\n\n${short.lastNothing}`)
  expect(said.get(short.know)?.split('\n').slice(0, 2)).toEqual([short.readBy(2), '- "Sort the boats": left out, since the work ended before it was built.'])
  // Once each is settled one sentence says so, and none is named.
  const settled = project({ ...state, plan: { ...state.plan, requirements: [requirement('REQ-2', 'It prints.', { source: 'sentence 3', ...shown(null), session: 'shop-2' })] }, files: { ...files, [`${shop}/request.md`]: '1. We are a club.\n3. Print the week.\n' } })
  const all = (await settled.end()).text
  expect([all.includes(`${short.workEnded('shop', null)} ${short.allDone}`), all.includes('Print the week')]).toEqual([true, false])
  const parts = partsOf(fullOf(both, 'shop-2'))
  const [outcome = '', ...others] = five
  expect([...parts.keys()]).toEqual([outcome, 'Everything you asked for', ...others, headings.amended])
  expect(parts.get('Everything you asked for')).toStartWith('1. "Sort the boats.": left out')
  expect(parts.get(headings.checked)).toEndWith(handbackTexts.readAtLast(2))
  expect(parts.get(headings.amended)).toContain('The boats are sorted.')

  // One that is given again, as after the merge, is kept as it is given then.
  const path = `${shop}/handbacks/shop-2.md`
  both.files.set(path, 'as it was')
  await both.end()
  expect(partsOf(both.files.get(path) ?? '').has(outcome)).toBe(true)
  // Where it cannot be kept, the short version says so.
  both.holdFile(path, 'EPERM', 1000)
  expect((await both.end('person')).text).toMatch(/This is the short version, and the full one could not be kept\. .*\/orchestra:do end`\.$/)
  // Neither where one of the two has not reported.
  const alone = project({ ...state, log: (state.log ?? []).slice(1) })
  expect((await alone.end()).text).toContain(short.readBy(1))
  const half = partsOf(fullOf(alone, 'shop-2'))
  expect(half.get(headings.checked)).not.toContain('At the end')
  // The one that did has read it all the same.
  expect(half.get(headings.checked)).toEndWith(handbackTexts.readBy(1))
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
    ['simple', 1, names, handbackTexts.readBy(1)],
    ['thorough', 3, names, handbackTexts.readBy(4)],
    // A report that was not accepted counts for nobody.
    ['thorough', 3, names.slice(1), handbackTexts.readBy(3)],
    ['simple', 0, [], null],
  ]
  for (const [way, count, accepted, says] of cases) {
    const log = accepted.map((agent) => ({ kind: 'judged', agent, round: 1, verdict: 'accepted', reason: null }))
    const one = project({ session: { way, stages: stages.slice(0, count) }, log, files })
    await one.end()
    const checked = partsOf(fullOf(one)).get(headings.checked) ?? ''
    const said = [1, 3, 4].flatMap((number) => [handbackTexts.readBy(number)]).concat(handbackTexts.noReader).filter((text) => checked.includes(text))
    expect([way, count, said]).toEqual([way, count, says === null ? [] : [says]])
  }
})

test('what was closed on the word of the person is named with what is left, the weightiest first', async () => {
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
    return [shortOf(text).get(short.know), partsOf(fullOf(one)).get(headings.left)].map((said) => said?.split('\n'))
  }
  expect(await leftOf('L-1', 'L-2', 'L-3', 'L-4', 'L-5')).toEqual([
    [
      '- By what you said, these stay as they are:',
      ...['The door code stands on the page', 'The old test cannot fail', 'A space in a kind is counted twice', 'The fee stands behind the total', 'The table is sorted by the day'].map((said) => `  - ${said}.`),
    ],
    [
      '- By what you said, these were closed and stay as they are:',
      ...['The door code stands on the page (src/a.ts :: code)', 'The old test cannot fail', 'A space in a kind is counted twice', 'The fee stands behind the total', 'The table is sorted by the day'].map((said) => `  - ${said}.`),
    ],
  ])
  expect(await leftOf('L-1')).toEqual([
    ['- By what you said, this stays as it is:', '  - The table is sorted by the day.'],
    ['- By what you said, this was closed and stays as it is:', '  - The table is sorted by the day.'],
  ])
  expect(await leftOf()).toEqual([undefined, [handbackTexts.nothingLeft]])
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
    ['one part is its own', own, ['The total rounds down (src/a.ts :: total)', 'The help lacks a word'].map((text) => ({ text, reason: 'It is meant so.' }))],
    ['agents built all of it', landing('S1', 'c1', 'src/a.ts'), []],
  ] as const) {
    const log = [first, landing('S2', 'c2', 'src/b.ts'), { kind: 'judged', agent: 'CHECK', round: 1, verdict: 'accepted', reason: null }]
    const one = project({ plan: { items }, log, files })
    const { text } = await one.end()
    const left = partsOf(fullOf(one)).get(headings.left)
    expect([name, left]).toEqual([name, expect.stringContaining(expected.length === 0 ? handbackTexts.nothingLeft : handbackTexts.turnedDown(expected, true))])
    // The person can do nothing with each of them, so the short version says how many they are.
    expect([name, shortOf(text).get(short.know)?.split('\n').filter((line) => /turned down|rounds down|lacks a word/.test(line))]).toEqual([
      name,
      expected.length === 0 ? [] : ['- Claude turned down 2 findings of agents on what it built itself, by its own look alone, and names them if you ask.'],
    ])
    if (expected.length > 0) for (const said of ['turned down 2 findings', '- The total rounds down. Why: It is meant so.']) expect(left).toContain(said)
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
  const one = project({ log, files: { [`${data}/barn/work.json`]: earlier, [`${shop}/ledger/0001.jsonl`]: jsonLines(ledger) } })
  await one.end()
  expect(partsOf(fullOf(one)).get(headings.unasked)).toBe('- The readme was mended.\n- The page and its mail were built side by side.')
})

test('the playback has a heading of its own behind the others, for Claude and where the person has read no reply yet', async () => {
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
    const said = shortOf((await one.end(caller)).text)
    expect([name, [...said.keys()].slice(1).filter((heading) => heading !== short.know)]).toEqual([name, [short.needs, ...(isAsked ? [short.playback] : [])]])
    expect([name, said.get(short.playback)]).toEqual([name, isAsked ? handbackTexts.playback(false) : undefined])
    // The work is over, so nothing changes its level any more.
    expect([name, said.get(short.playback)?.includes('without the words that change the level') === true]).toEqual([name, isAsked])
    // The kept version is the person's to open.
    expect([name, fullOf(one).includes(short.playback)]).toEqual([name, false])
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
    const opened = await answerCall($, makeRegistry($), callOf('open', 'coordinator', { work: 'shop', kind: 'review', request: ['Is the tea right?'] }), run)
    expect([name, opened]).toEqual([name, { exitCode: 0, text: expect.stringContaining(says) }])
    for (const turnId of ['two', 'three']) await noteTurnEnd($, { ...waits, turnId }, run)
    const { text } = await answerCall($, { operations: [end($, handbackParts($))] }, callOf('end', 'coordinator'), run)
    expect([name, shortOf(text).get(short.playback)]).toEqual([name, asks])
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
    const said = shortOf(await one.stop())
    expect(said.get('')).not.toContain('Git')
    expect(said.get(short.needs)).toStartWith('- Blue or red?')
    expect(said.get(short.know)).toContain('- Still open: The total rounds down.')
    const parts = partsOf(fullOf(one))
    expect(parts.get(headings.done)).not.toContain('Git')
    expect(parts.get(headings.yours)).toStartWith('- Blue or red?')
    expect(parts.get(headings.left)).toStartWith('- The total rounds down.')
  }
  const silent = project({
    listed: () => Promise.resolve({ exitCode: 128, stdout: '', stderr: 'fatal: planted' }),
    files: agentFiles('a7', 'S1-BUILD', { state: 'reported' }),
  })
  expect(shortOf(await silent.stop()).get(short.know)).toContain(handbackTexts.unknownWork)
  expect(partsOf(fullOf(silent)).get(headings.left)).toStartWith("- Git could not say whether an agent's work is still unmerged.")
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
  const said = shortOf(await one.stop())
  expect(said.get('')).toContain(`${handbackTexts.workStopped('shop')}\n\n`)
  expect(said.get(short.know)).toContain(`${short.some(handbackTexts.unshown, ['It prints.'])}\n${short.some(handbackTexts.unmet, ['It exports.', 'It counts stock.', 'It rounds up.'])}\n- Not as planned: It rounds up. Why: The tax asks for it.`)
  expect(said.get(short.know)).toContain(short.unmerged([], true))
  expect(said.get(short.needs)).not.toContain(next.name)
  const parts = partsOf(fullOf(one))
  expect(parts.get(headings.outcome)).toContain(handbackTexts.workStopped('shop'))
  expect(parts.get(headings.outcome)).toEndWith(`${handbackTexts.unmet}\n- It exports.\n- It counts stock.\n- It rounds up.`)
  expect(parts.get(headings.checked)).toContain(`${handbackTexts.unshown}\n- It prints.\n`)
  expect(parts.get(headings.left)).toContain(handbackTexts.branch('worktree-agent-a7', true))
  const commit = one.made.commitOf('worktree-agent-a7')?.slice(0, 7) ?? ''
  expect(parts.get(headings.left)).toContain(`- The agent S1-BUILD left work that is not merged (Git commit ${commit}, ${tree}). `)
  expect(parts.get(headings.left)).not.toContain('shop-2')
  expect(parts.has(headings.next)).toBe(false)
})

test('a person who ends a work of one session early is told each wish that was never begun, and the end it comes to itself needs no such list', async () => {
  const state: State = {
    plan: { requirements: [requirement('REQ-1', 'It adds up.', shown('b1'))], items: [item('S1', 'The till', ['REQ-1'], 'b1')] },
    files: { [`${shop}/request.md`]: '1. It adds up.\n2. It mails me.\n' },
  }
  const one = project(state)
  expect(shortOf(await one.stop()).get(short.know)).toContain(short.wish('It mails me.', [finalTexts.unbuilt]))
  expect(partsOf(fullOf(one)).get(finalTexts.wishes)).toContain(finalTexts.wish(2, 'It mails me.', [finalTexts.unbuilt]))
  const done = project(state)
  await done.end()
  expect(partsOf(fullOf(done)).has(finalTexts.wishes)).toBe(false)
})

test('the first handback on a computer alone says how updates come by themselves, in the words of where it is read', async () => {
  for (const [surfaces, says] of [
    [['desktop', 'mobile'], updates.app],
    [['terminal'], updates.terminal],
    [[], updates.either],
  ] as const) {
    const first = project({ surfaces })
    // It is theirs to choose and nothing they have to do.
    const said = shortOf((await first.end()).text)
    expect([surfaces, said.get(short.needs), said.get(short.know)?.endsWith(says)]).toEqual([surfaces, short.nothing, true])
    expect([surfaces, partsOf(fullOf(first)).get(headings.yours)]).toEqual([surfaces, says])
    expect([...first.files.keys()].filter((path) => path.includes('settings'))).toEqual([])
  }
  const later = project({ files: { [`${data}/barn/work.json`]: earlier } })
  expect((await later.end()).text).not.toContain('new versions of orchestra')
  // The person ends the work between two sessions, so the last one had its handback already.
  const between = shortOf(await project({ session: { end: at } }).stop())
  expect([between.get(''), between.get(short.needs)]).toEqual([handbackTexts.workStopped('shop'), short.nothing])
  expect(between.get(short.know) ?? '').not.toContain('new versions of orchestra')
})

test('a finding that is open once more says why, without the id it had before', () => {
  const plain = (text: string) => plainText({ text })
  expect(plain(`${workTexts.openAgain('L-9')}The total rounds down`)).toBe(`${statusTexts.undone}The total rounds down`)
  expect(plain(`${workTexts.openAgain('L-12')}${judgeTexts.openAgain('L-9')}The total rounds down`)).toBe(`${statusTexts.undone}The total rounds down`)
  expect(plain(`${judgeTexts.openAgain('L-12')}${workTexts.openAgain('L-9')}The total rounds down`)).toBe(`${statusTexts.foundAgain}The total rounds down`)
})
