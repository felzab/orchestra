// `land` for a change the coordinator made and committed itself, and what a landing does to the findings of its item.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { LedgerEntry, PlannedItem } from '../mod/core/records.ts'
import type { Answer, JsonObject, LandingCheck } from '../mod/core/types.ts'
import { readOpen } from '../mod/io/ledger.ts'
import { makeScope } from '../mod/events/session.ts'
import { answerCall } from '../mod/ops/do.ts'
import { land } from '../mod/ops/land.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { mostLines } from '../mod/text/land-direct.ts'
import { agentFiles, callOf, cutAt, data, inProject, makeCaller, me, run, worked } from './caller.ts'

const plan = `${data}/shop/plan.json`
const log = `${data}/shop/log/0001.jsonl`
const ledger = `${data}/shop/ledger/0001.jsonl`
const settings = '/shop/.claude/orchestra/config.json'
const about = { session: 'shop-1', conversation: me }
/** A time of the day the commits are made on, which each are made at 03:04:05 unless a test says otherwise. */
const at = (time: string): string => `2026-01-02T${time}+00:00`

type Files = Readonly<Record<string, string>>
/** What a step of the project does, and the code it ends with, 0 where it gives none. */
type Step = readonly [paths: string, does?: () => number | undefined]

/** The folder /shop on the session's branch, with the items S1 and S2 in the plan and these steps in the project's file. */
function shop({ steps = {}, answers = ['Run them'] }: { steps?: Record<string, Step>; answers?: string[] } = {}) {
  const given = worked(me, cutAt('-', { way: 'quick' }))
  const commands = Object.entries(steps).map(([command, [paths]]) => ({ command, paths: [paths] }))
  const engine = inProject(
    makeCaller({
      ...given,
      answers,
      files: {
        ...given.files,
        '/shop/a.txt': 'a\n',
        '/shop/own.txt': 'own\n',
        ...(commands.length === 0 ? {} : { [settings]: JSON.stringify({ 'land.steps': commands }) }),
      },
    }),
  )
  const { files, made } = engine
  const git = (...args: string[]): string => {
    const { exitCode, stdout } = made.run('/shop', args)
    expect([args, exitCode]).toEqual([args, 0])
    return stdout.trim()
  }
  const tip = (): string => git('rev-parse', 'HEAD')
  const work = `${data}/shop/work.json`
  files.set(work, (files.get(work) ?? '').replace('"beganAt":"-"', `"beganAt":"${tip()}"`))
  git('switch', '-c', 'shop-1')
  const item = (id: string): PlannedItem => ({ id, title: 'The till', paths: [], requirements: [], premises: [] })
  files.set(plan, JSON.stringify({ format: 1, sessions: [], items: [item('S1'), item('S2')] }))
  const add = (path: string, line: JsonObject): void => {
    files.set(path, `${files.get(path) ?? ''}${JSON.stringify(line)}\n`)
  }
  const commit = (changes: Files, message = 'Work'): string => {
    for (const [path, text] of Object.entries(changes)) files.set(`/shop/${path}`, text)
    git('add', '--', ...Object.keys(changes))
    git('commit', '-m', message)
    return tip()
  }
  /** Merges a branch with these changes, and logs it as an agent's landing where one is named. */
  const merge = (changes: Files, agent?: string): string => {
    git('switch', '-c', 'side')
    commit(changes, 'On the side')
    git('switch', 'shop-1')
    git('merge', '--no-ff', '--no-edit', 'side')
    git('branch', '-d', 'side')
    const landing = tip()
    const line = { kind: 'landed', commit: landing, item: 'S1', paths: Object.keys(changes), steps: [] }
    if (agent !== undefined) add(log, { at: at('03:00:00'), ...about, ...line, agent })
    return landing
  }
  const ran: string[] = []
  const spawn = async function* ({ argv }: { readonly argv: readonly string[] }) {
    const command = argv.at(-1) ?? ''
    ran.push(command)
    yield { stream: 'stdout', text: await Promise.resolve(`output of ${command}\n`) }
    return { code: steps[command]?.[1]?.() ?? 0, signal: null }
  }
  const $ = {
    ...engine.$,
    settings: { read: () => Promise.resolve({}) },
    process: { ...engine.$.process, spawn },
    agent: { list: () => Promise.resolve([]) },
  } as unknown as EngineInterface
  return {
    ...engine,
    $,
    git,
    tip,
    commit,
    merge,
    add,
    ran,
    land: (input: JsonObject): Promise<Answer> =>
      answerCall($, makeRegistry($), callOf('land', 'coordinator', input), run),
    /** The call for a change of the coordinator's own. */
    own: (id: string, item = 'S1'): Promise<Answer> =>
      answerCall($, makeRegistry($), callOf('land', 'coordinator', { item, commit: id }), run),
    lines: (): readonly JsonObject[] =>
      (files.get(log) ?? '')
        .split('\n')
        .filter((line) => line.includes('"kind":"landed"'))
        .map((line) => JSON.parse(line) as JsonObject),
    landedOf: (id: string) =>
      (JSON.parse(files.get(plan) ?? '') as { items: PlannedItem[] }).items.find((one) => one.id === id)?.landed,
    find: (id: string, given: string): void => {
      const text = `Finding ${id}`
      add(ledger, { id, at: at(given), event: 'open', kind: 'finding', text, holder: 'coordinator', item: 'S1' })
    },
    findings: async (): Promise<readonly string[]> =>
      (await readOpen($, await makeScope($, run))).items.map((entry: LedgerEntry) => entry.id),
  }
}

test('of two commits the second is recorded, the first is named and then recorded too, and no commit is made', async () => {
  const made = shop()
  const { git, commit, merge, own, lines, landedOf, files, tip, $ } = made
  const first = commit({ 'src/till.ts': 'till\n' }, 'Till: Open')
  merge({ 'b.txt': 'b\n' }, 'S2-BUILD')
  merge({ 'c.txt': 'c\n' })
  const saved = commit({ '.claude/orchestra/config.json': '{}\n' }, 'Settings')
  const theirs = commit({ 'own.txt': 'theirs\n' }, 'By the person')
  const second = commit({ 'src/till.ts': 'till\nopen\n' }, 'Till: Close')
  made.find('L-1', '03:00:00')
  made.find('L-2', '03:30:00')

  // A reason for which a writer's landing is refused is not asked.
  const planted: LandingCheck = { name: 'planted', isPassable: false, ask: () => Promise.resolve('planted') }
  const registry = { operations: [land($, [planted])] }
  const call = callOf('land', 'coordinator', { item: 'S1', commit: second.slice(0, 7) })
  const { exitCode, text } = await answerCall($, registry, call, run)
  expect(exitCode).toBe(0)
  for (const words of [second, `- ${first} Till: Open\n`, `- ${theirs} By the person\n`]) expect(text).toContain(words)
  expect([text.includes(saved), text.includes('On the side'), text.includes('- and')]).toEqual([false, false, false])
  expect(text).not.toContain(`- ${second}`)
  expect(lines().slice(1)).toMatchObject([
    { agent: null, commit: second, item: 'S1', paths: ['src/till.ts'], steps: [], session: 'shop-1' },
  ])
  // What was given to the item after the commit was made is not mended by it.
  expect([landedOf('S1'), await made.findings(), tip()]).toEqual([second, ['L-2'], second])

  const later = await own(first)
  expect([later.exitCode, later.text.includes(second), later.text.includes(theirs)]).toEqual([0, false, true])
  // The item keeps the newer one, by git and not by the order of the calls.
  expect([lines().length, landedOf('S1')]).toEqual([3, second])

  // The same call again after a kill between the two writes.
  files.set(plan, (files.get(plan) ?? '').replace(/,\s*"landed": *"\w+"/, ''))
  expect(landedOf('S1')).toBe(undefined)
  expect((await own(second)).exitCode).toBe(0)
  expect([lines().length, landedOf('S1'), git('log', '-1', '--format=%s')]).toEqual([3, second, 'Till: Close'])
})

test('a landing names each requirement of its item that was shown to hold before it, whoever made the change', async () => {
  const { git, made, files, commit, own, land: call } = shop()
  const requirement = (id: string, evidence: readonly object[], more: object = {}) => ({ id, statement: 'It opens.', source: 'sentence 1', proof: 'A test', kind: 'test', evidence, ...more })
  const shown = (landing: string, kind = 'test') => ({ at: at('03:00:00'), kind, what: 'pnpm test', result: '0', commit: landing, landing })
  const proveAll = (landing: string): void => {
    const old = JSON.parse(files.get(plan) ?? '') as { readonly items: readonly PlannedItem[] }
    const requirements = [
      ...[requirement('REQ-1', [shown(landing)]), requirement('REQ-2', []), requirement('REQ-3', [shown(landing), shown(landing)])],
      // One of another item, one the person gave up, and one that nothing of the planned kind ever showed.
      ...[requirement('REQ-4', [shown('b2')]), requirement('REQ-5', [shown(landing)], { dropped: { ruling: 1 } }), requirement('REQ-6', [shown(landing, 'reading')])],
    ]
    const items = old.items.map((one) => ({ ...one, requirements: one.id === 'S1' ? ['REQ-1', 'REQ-2', 'REQ-3', 'REQ-5', 'REQ-6'] : ['REQ-4'], ...(one.id === 'S2' ? { landed: 'c3' } : {}) }))
    files.set(plan, JSON.stringify({ ...old, items, requirements }))
  }
  const again = 'Once nothing more of S1 is to be mended, prove these again with `prove`, before you call `end`: REQ-1, REQ-3.'
  const first = commit({ 'src/till.ts': 'till\n' })
  expect((await own(first)).text).not.toContain('`prove`')
  proveAll(first)
  // The same call once more moves no landing.
  expect((await own(first)).text).not.toContain('`prove`')
  const second = commit({ 'src/till.ts': 'mended\n' })
  expect((await own(second)).text).toContain(again)

  // An agent's repair does the same.
  const tree = '/shop/.claude/worktrees/agent-a1'
  files.set('/shop/.git/info/exclude', '/.claude/worktrees/\n')
  proveAll(second)
  git('worktree', 'add', '-b', 'worktree-agent-a1', tree)
  for (const [path, text] of Object.entries(agentFiles('a1', 'S1-BUILD', { state: 'reported' }))) files.set(path, text)
  files.set(`${tree}/src/till.ts`, 'mended again\n')
  for (const args of [['add', '-A'], ['commit', '-m', 'Till']]) expect([args, made.run(tree, args).exitCode]).toEqual([args, 0])
  expect(await call({ agent: 'S1-BUILD' })).toEqual({ exitCode: 0, text: expect.stringContaining(again) })
})

test('what is no commit of a change made here is refused with what it is, and neither log nor plan changes', async () => {
  const { git, commit, merge, land: call, own, add, files, tip, $ } = shop()
  const began = tip()
  const change = commit({ 'src/till.ts': 'till\n' })
  const landing = merge({ 'b.txt': 'b\n' }, 'S1-BUILD')
  const merged = merge({ 'c.txt': 'c\n' })
  git('switch', '-c', 'other')
  const elsewhere = commit({ 'd.txt': 'd\n' })
  git('switch', 'shop-1')
  const undone = commit({ 'src/till.ts': 'till\n2\n' })
  expect((await own(undone)).exitCode).toBe(0)
  expect((await answerCall($, makeRegistry($), callOf('undo', 'coordinator'), run)).exitCode).toBe(0)
  const undo = tip()
  const taken = commit({ 'src/till.ts': 'till\n3\n' })
  add(log, { at: at('03:00:00'), ...about, kind: 'landed', agent: null, commit: taken, item: 'S2', paths: [], steps: [] })
  const cases: readonly (readonly [JsonObject, string, number])[] = [
    [{ item: 'S1', commit: elsewhere }, 'is not on the Git branch "shop-1"', 1],
    [{ item: 'S1', commit: began }, 'before this session began', 1],
    [{ item: 'S1', commit: '0123456789' }, 'no single commit', 1],
    [{ item: 'S1', commit: landing }, 'the landing of S1-BUILD', 1],
    [{ item: 'S1', commit: merged }, 'is a merge', 1],
    [{ item: 'S1', commit: git('rev-parse', `${merged}^2`) }, 'came onto the branch with a merge', 1],
    [{ item: 'S1', commit: undo }, 'is an undo', 1],
    [{ item: 'S1', commit: undone }, 'taken back again', 1],
    [{ item: 'S1', commit: taken }, 'recorded for S2', 1],
    [{ item: 'S9', commit: change }, '/orchestra:do plan-show shows those there are, each with its id.', 1],
    [{ commit: change }, '`item` and `commit` together', 2],
    [{ item: 'S1', commit: change, agent: 'S1-BUILD' }, 'either `agent` alone', 2],
    [{}, 'either `agent` alone', 2],
  ]
  const before = [files.get(log), files.get(plan)]
  for (const [input, says, exitCode] of cases) {
    expect([input, await call(input)]).toEqual([input, { exitCode, text: expect.stringContaining(says) }])
    expect([files.get(log), files.get(plan)]).toEqual(before)
  }
})

test("the project's steps run here on the paths of all its commits, up to one that changes a file, fails or may not run", async () => {
  const get = (): ReturnType<typeof shop> => made
  let does = (): number | undefined => undefined
  const steps: Record<string, Step> = { list: ['src/**', () => does()], last: ['src/**'], none: ['docs/**'] }
  const made = shop({ steps })
  const { files, commit, own, ran, landedOf, tip } = made
  await own(commit({ 'src/till.ts': 'till\n' }))
  expect(ran.splice(0)).toEqual(['list', 'last'])

  // A step formats the change's file, one that holds a change of the person's and one that is new.
  files.set('/shop/own.txt', 'unsaved\n')
  files.set('/shop/kept.txt', 'unsaved\n')
  does = () => {
    for (const path of ['src/till.ts', 'own.txt', 'list.txt']) get().files.set(`/shop/${path}`, 'made\n')
    return undefined
  }
  const repair = commit({ 'a.txt': 'A\n' })
  const changed = await own(repair)
  expect(changed.exitCode).toBe(1)
  for (const words of ['`list`', 'exit code 0', '> output of list', '`src/till.ts`, `list.txt`']) {
    expect(changed.text).toContain(words)
  }
  // The person's file that it wrote over is told beside them, and the one it left alone is not.
  expect(changed.text).toMatch(/they hold something else or are gone: `own\.txt`\. /)
  expect(changed.text).not.toContain('kept.txt')
  // Nothing is committed or put back for the coordinator.
  expect([ran.splice(0), landedOf('S1'), tip(), files.get('/shop/list.txt')]).toEqual([['list'], repair, repair, 'made\n'])

  // Once a further commit holds what the step made, it changes nothing any more.
  const { exitCode, text } = await own(commit({ 'src/till.ts': 'made\n', 'list.txt': 'made\n' }))
  expect([exitCode, ran.splice(0)]).toEqual([0, ['list', 'last']])
  expect(text).toContain('list: exit code 0')
  // It holds what the step makes by now, so the step takes nothing away.
  expect(text).not.toContain('own.txt')

  // Files of the person's that a step wrote over or took away end no landing, and are told all the same.
  files.set('/shop/own.txt', 'unsaved again\n')
  files.set('/shop/new.txt', 'unsaved\n')
  does = () => {
    get().files.set('/shop/own.txt', 'made\n')
    get().files.delete('/shop/new.txt')
    return undefined
  }
  const over = await own(tip())
  expect([over.exitCode, ran.splice(0)]).toEqual([0, ['list', 'last']])
  expect(over.text).toMatch(/they hold something else or are gone: `own\.txt`, `new\.txt`\. /)
  expect(over.text).not.toContain('kept.txt')
  does = () => undefined
  // A file of the change itself that is in no commit is named, whoever changed it, and the steps have passed all the same.
  files.set('/shop/a.txt', 'left\n')
  const left = await own(tip())
  expect([left.exitCode, ran.splice(0)]).toEqual([0, ['list', 'last']])
  expect(left.text).toMatch(/in no Git commit.*: `a\.txt`\./)
  files.set('/shop/a.txt', 'A\n')

  does = () => 3
  const failed = await own(tip())
  expect([failed.exitCode, ran.splice(0)]).toEqual([1, ['list']])
  expect(failed.text).toContain('The step `list` of the project\'s `land.steps` ended with exit code 3.')

  const shut = shop({ steps, answers: ['Do not run them'] })
  const refused = await shut.own(shut.commit({ 'src/till.ts': 'till\n' }))
  expect([refused.exitCode, shut.ran, shut.landedOf('S1')]).toEqual([1, [], shut.tip()])
  expect(refused.text).toContain('The step `list` of the project\'s `land.steps` was not allowed to run')
})

test('once the lines of one change pass the bound the answer says so, once, and the lines of writers are none of its', async () => {
  const lines = (count: number, text = 'line'): string => `${text}\n`.repeat(count)
  const cases: readonly (readonly [string, readonly Files[], readonly boolean[]])[] = [
    ['as many as are allowed in a new file', [{ 'new.txt': lines(mostLines) }], [false]],
    ['one more in a new file', [{ 'new.txt': lines(mostLines + 1) }], [true]],
    ['one more in one git knows', [{ 'a.txt': `a\n${lines(mostLines + 1)}` }], [true]],
    [
      'a repair passes them, and the next one is behind them',
      [{ 'new.txt': lines(mostLines - 50) }, { 'more.txt': lines(51) }, { 'a.txt': 'A\n' }],
      [false, true, false],
    ],
  ]
  for (const [name, commits, expected] of cases) {
    const { merge, commit, own, add } = shop()
    merge({ 'b.txt': lines(9000) }, 'S1-BUILD')
    // Nor are those of a change made in an earlier session.
    const earlier = { agent: null, commit: commit({ 'old.txt': lines(9000) }), item: 'S1', paths: [], steps: [] }
    add(log, { at: at('02:00:00'), ...about, session: 'shop-0', kind: 'landed', ...earlier })
    const said: boolean[] = []
    for (const changes of commits) {
      const id = commit(changes)
      said.push((await own(id)).text.includes(`more than ${String(mostLines)}`))
      // The same call again says nothing new.
      expect((await own(id)).text).not.toContain(`more than ${String(mostLines)}`)
    }
    expect([name, said]).toEqual([name, expected])
  }
  // It is said by a call that could not write everything too, since the next one finds the commit in the log.
  const { commit, own, holdFile } = shop()
  const id = commit({ 'new.txt': lines(mostLines + 1) })
  holdFile(plan, 'EPERM', 1000)
  expect(await own(id)).toEqual({ exitCode: 1, text: expect.stringContaining(`more than ${String(mostLines)}`) })
})

test('a commit that takes a recorded one back is an undo and no change, and the whole change goes by one undo', async () => {
  const one = 'one\n2\n3\n'
  const made = shop()
  const { $, git, tip, commit, own, lines, files } = made
  const before = commit({ 'a.txt': '1\n2\n3\n' }, 'By the person')
  const undo = (): Promise<Answer> => answerCall($, makeRegistry($), callOf('undo', 'coordinator'), run)
  await own(commit({ 'a.txt': one, 'new.txt': 'new\n' }))
  git('revert', '--no-edit', 'HEAD')
  const reverting = tip()
  expect(await own(reverting)).toEqual({ exitCode: 1, text: expect.stringContaining('is an undo') })
  const third = commit({ 'a.txt': '1\n2\nthree\n' })
  const { text } = await own(third)
  expect([text.includes(before), text.includes(reverting)]).toEqual([true, false])
  expect((await undo()).exitCode).toBe(0)
  expect([git('diff', '--name-only', before, 'HEAD'), lines().length]).toEqual(['', 2])

  // The last commit alone was taken back by hand, and the first still stands.
  const first = commit({ 'a.txt': one })
  await own(first)
  await own(commit({ 'a.txt': 'one\n2\nthree\n' }))
  git('revert', '--no-edit', 'HEAD')
  expect((await undo()).text).toContain(`landed as ${first}, was taken back`)
  expect(files.get('/shop/a.txt')).toBe('1\n2\n3\n')

  // One that takes another back can be recorded before that one is.
  const other = shop()
  // A change to another item stays.
  await other.own(other.commit({ 'b.txt': 'b\n' }), 'S2')
  const start = other.commit({ 'a.txt': '1\n2\n3\n' })
  const ids = [other.commit({ 'a.txt': one }), other.commit({ 'a.txt': 'one\n2\nthree\n' })]
  other.git('revert', '--no-edit', 'HEAD')
  const [oldest = '', undone = ''] = ids
  for (const id of [oldest, other.tip(), undone]) expect((await other.own(id)).exitCode).toBe(0)
  await answerCall(other.$, makeRegistry(other.$), callOf('undo', 'coordinator'), run)
  expect(other.git('diff', '--name-only', start, 'HEAD')).toBe('')
})

test('a landing that stands closes no finding that its item got since, though the agent has a new round', async () => {
  const { git, made, files, add, find, findings, tip, land: call } = shop()
  const tree = '/shop/.claude/worktrees/agent-a1'
  files.set('/shop/.git/info/exclude', '/.claude/worktrees/\n')
  git('worktree', 'add', '-b', 'worktree-agent-a1', tree)
  files.set(`${tree}/src/till.ts`, 'till\n')
  for (const args of [
    ['add', '-A'],
    ['commit', '-m', 'Till'],
  ]) {
    expect([args, made.run(tree, args).exitCode]).toEqual([args, 0])
  }
  git('merge', '--no-ff', '--no-edit', 'worktree-agent-a1')
  const change = { state: 'reported' as const, rounds: 2, dispatchedAt: at('02:00:00') }
  for (const [path, text] of Object.entries(agentFiles('a1', 'S1-BUILD', change))) files.set(path, text)
  const landing = { agent: 'S1-BUILD', commit: tip(), item: 'S1', paths: ['src/till.ts'], steps: [] }
  add(log, { at: at('02:20:00'), ...about, kind: 'landed', ...landing })
  find('L-1', '02:30:00')
  add(log, { at: at('02:40:00'), ...about, kind: 'messaged', agent: 'S1-BUILD', round: 2 })
  expect(await call({ agent: 'S1-BUILD' })).toEqual({ exitCode: 0, text: expect.stringContaining('was not merged again') })
  expect(await findings()).toEqual(['L-1'])
})

test("a landing closes the findings its item got before the agent's last round began, and its undo opens them again", async () => {
  const { git, made, files, add, find, findings, holdFile, land: call, $ } = shop()
  const tree = '/shop/.claude/worktrees/agent-a1'
  files.set('/shop/.git/info/exclude', '/.claude/worktrees/\n')
  git('worktree', 'add', '-b', 'worktree-agent-a1', tree)
  const change = { state: 'reported' as const, rounds: 2, dispatchedAt: at('02:00:00') }
  for (const [path, text] of Object.entries(agentFiles('a1', 'S1-BUILD', change))) files.set(path, text)
  files.set(`${tree}/src/till.ts`, 'till\n')
  for (const args of [
    ['add', '-A'],
    ['commit', '-m', 'Till'],
  ]) {
    expect([args, made.run(tree, args).exitCode]).toEqual([args, 0])
  }
  // The second is given between the rounds, and the third while the agent works on it.
  find('L-1', '01:00:00')
  find('L-2', '02:30:00')
  find('L-3', '02:50:00')
  add(log, { at: at('02:40:00'), ...about, kind: 'messaged', agent: 'S1-BUILD', round: 2 })
  add(log, { at: at('02:55:00'), ...about, kind: 'messaged', agent: 'S2-BUILD', round: 2 })
  expect(await call({ agent: 'S1-BUILD' })).toMatchObject({ exitCode: 0 })
  expect(await findings()).toEqual(['L-3'])

  // The ledger is held as the first call opens them, and the next one makes good what is missing.
  const undo = callOf('undo', 'coordinator')
  holdFile(ledger, 'EPERM', 1000)
  expect((await answerCall($, makeRegistry($), undo, run)).exitCode).toBe(1)
  holdFile(ledger, 'EPERM', 0)
  expect(await findings()).toEqual(['L-3'])
  expect((await answerCall($, makeRegistry($), undo, run)).exitCode).toBe(0)
  expect(await findings()).toEqual(['L-3', 'L-4', 'L-5'])
})
