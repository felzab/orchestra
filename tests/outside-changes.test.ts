// What changed outside the agents' places while they worked: what is compared, what is left out, and with whose names.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { asWork } from '../mod/core/records.ts'
import type { Caller } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { logLine } from '../mod/io/log.ts'
import { nameChanges, noteListing, runBetweenLooks } from '../mod/io/outside-changes.ts'
import { readEntries, removeFile, writeText } from '../mod/io/store.ts'
import { changedSection } from '../mod/ops/changed-section.ts'
import { agentFiles, callOf, data, faultsIn, makeCaller, me, recorded, run, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const shop = `${data}/shop`
const log = `${shop}/log/0001.jsonl`
const plan = `${shop}/plan.json`

/** One comparison, as the log's line holds it. */
interface Named {
  readonly agents: readonly string[]
  readonly paths: readonly string[]
}

/**
 * The session's folder, with git but where `hasGit` is false. In it `a.txt` is committed, and `mine.txt` was changed by
 * the person and not committed. The agents `a1` and `a2` are S1-BUILD and S2-BUILD, and no index names `a3`.
 */
async function shopOf({ hasGit = true, holder = me }: { hasGit?: boolean; holder?: string } = {}) {
  const engine = makeCaller({
    files: {
      ...worked(holder).files,
      ...agentFiles('a1', 'S1-BUILD'),
      ...agentFiles('a2', 'S2-BUILD'),
      [plan]: 'the plan',
      [`${shop}/request.md`]: 'the request',
      '/shop/mine.txt': 'committed',
      '/shop/gone.txt': '',
    },
  })
  const git = makeGit(engine.files, engine.links)
  if (hasGit)
    for (const args of [
      ['init', '-b', 'main'],
      ['add', '-A'],
      ['commit', '-m', 'one'],
    ])
      git.run('/shop', args)
  engine.files.set('/shop/mine.txt', "the person's own")
  const running = new Set<string>()
  const agent = {
    list: () => Promise.resolve([...running].map((id) => ({ id, type: 'orchestra:writer', status: 'running' }))),
  }
  const base = hasGit ? withGit(engine, git).$ : engine.$
  const $ = { ...base, agent } as unknown as EngineInterface
  const scope = await makeScope($, run)
  const lines = (): Named[] =>
    (engine.files.get(log) ?? '')
      .split('\n')
      .filter((line) => line.includes('"changedOutside"'))
      .map((line) => JSON.parse(line) as Named)
  return {
    ...engine,
    $,
    git,
    scope,
    lines,
    start: async (id: string) => {
      running.add(id)
      await noteListing($, scope, id)
    },
    /** What the agent's end names, as the coordinator is told it. */
    end: (id: string, by = $) => {
      running.delete(id)
      return nameChanges(by, scope, id)
    },
    /** Changes a file behind the program's back, a second later. */
    script: async (path: string, text = 'by a script') => {
      await $.clock.sleep(1000)
      await $.fs.write(path, text)
    },
  }
}

const named = (agents: string, list: string): string =>
  `These files changed while ${agents} worked, or are new or gone since then: ${list}. Orchestra did not do this itself ` +
  'and cannot tell who did. It can have been an agent, a command you ran yourself, another program or the person.'
const told = (agents: string, ...paths: readonly string[]): string =>
  named(agents, paths.map((path) => `\`${path}\``).join(', '))

test("what a script changes, adds and deletes in the work's folder and in the checkout is named after the report, told and logged alike", async () => {
  const one = await shopOf()
  await one.start('a1')
  await one.script('/shop/a.txt')
  await one.script('/shop/new folder/Größe "1".txt')
  await one.$.fs.remove('/shop/gone.txt')
  one.links.set('/shop/loop', '/shop')
  await one.script(plan)
  await one.script(`${shop}/notes/new.md`)
  await one.$.fs.remove(`${shop}/request.md`)
  one.links.set(`${shop}/loop`, shop)
  const paths = [
    `${shop}/loop`,
    `${shop}/notes/new.md`,
    plan,
    `${shop}/request.md`,
    '/shop/a.txt',
    '/shop/gone.txt',
    '/shop/loop',
    '/shop/new folder/Größe "1".txt',
  ]
  expect(await one.end('a1')).toBe(told('S1-BUILD', ...paths))
  expect(one.lines()).toMatchObject([{ agents: ['S1-BUILD'], paths }])
  expect(faultsIn(one)).toEqual([])
})

test("the person's own change that no commit holds is named where a script writes over it or puts the file back", async () => {
  for (const text of ['by a script', 'committed']) {
    const one = await shopOf()
    await one.start('a1')
    await one.script('/shop/mine.txt', text)
    expect(await one.end('a1')).toBe(told('S1-BUILD', '/shop/mine.txt'))
  }
})

test('a file in a submodule is named at each change, and the folder of one that moved to another commit', async () => {
  const one = await shopOf()
  one.files.set('/shop/lib/.git', 'gitdir: elsewhere')
  one.files.set('/shop/lib/changed.txt', '')
  // On a disk a folder has a time of its own.
  const stat = async (path: string) => {
    const found = await one.$.fs.stat(path)
    return found.kind === 'dir' ? { ...found, mtimeMs: 5 } : found
  }
  const $ = { ...one.$, fs: { ...one.$.fs, stat } }
  for (const [was, is, named] of [
    ['clean', 'changed', '/shop/lib/changed.txt'],
    // Git reports of the folder what it reported before.
    ['changed', 'changed', '/shop/lib/changed.txt'],
    ['clean', 'moved', '/shop/lib'],
    // The new commit of the submodule was committed.
    ['moved', 'clean', null],
  ] as const) {
    one.git.submodules.set('/shop/lib', was)
    await one.start('a1')
    if (is === 'changed') await one.script('/shop/lib/changed.txt')
    one.git.submodules.set('/shop/lib', is)
    expect([was, is, await one.end('a1', $)]).toEqual([was, is, named === null ? null : told('S1-BUILD', named)])
  }
})

test('where nothing changed, or no listing was taken, nothing is named and no line is logged', async () => {
  const one = await shopOf()
  await one.start('a1')
  expect(await one.end('a1')).toBeNull()
  // The listing went with the end.
  await one.script('/shop/a.txt')
  expect(await one.end('a1')).toBeNull()
  expect(one.lines()).toEqual([])
})

test('what orchestra wrote and removed itself is not named, until a script changes it too', async () => {
  const one = await shopOf()
  await one.start('a1')
  await one.$.clock.sleep(1000)
  await writeText(one.$, one.scope, plan, 'a new plan')
  await writeText(one.$, one.scope, `${shop}/briefs/S3-BUILD.md`, 'an order')
  await removeFile(one.$, one.scope, `${shop}/request.md`)
  await logLine(one.$, one.scope, 'reported', {})
  // A file that is about to be put in place.
  await one.script(`${plan}.tmp-0a1b2c3d`)
  expect(await one.end('a1')).toBeNull()

  await one.start('a1')
  await one.script(plan)
  expect(await one.end('a1')).toBe(told('S1-BUILD', plan))
})

test("a file that orchestra writes at the moment of the look is not taken for somebody else's", async () => {
  for (const write of ['a file', 'the log'] as const) {
    const one = await shopOf()
    await one.start('a1')
    await one.$.clock.sleep(1000)
    // The new file stands in its place, and the program has not heard of it yet.
    let heard = (): void => undefined
    const { rename } = one.$.fs
    one.$.fs.rename = async (from, to) => {
      await rename(from, to)
      await new Promise<void>((resolve) => (heard = resolve))
    }
    const written =
      write === 'a file' ? writeText(one.$, one.scope, plan, 'a new plan') : logLine(one.$, one.scope, 'reported', {})
    for (let turn = 0; turn < 500; turn += 1) await Promise.resolve()
    one.$.fs.rename = rename
    const ended = one.end('a1')
    for (let turn = 0; turn < 5000; turn += 1) await Promise.resolve()
    heard()
    await written
    expect([write, await ended]).toEqual([write, null])
  }
})

test("a file that the log holds as the coordinator's own edit is left out where it was edited after the agent's start", async () => {
  const one = await shopOf()
  await one.start('a1')
  await logLine(one.$, one.scope, 'ownEdit', { path: '/shop/a.txt' })
  // One that leads nowhere by now costs the look nothing.
  one.links.set('/shop/nowhere', null)
  await logLine(one.$, one.scope, 'ownEdit', { path: '/shop/nowhere' })
  await one.script('/shop/a.txt')
  await one.script('/shop/other.txt')
  expect(await one.end('a1')).toBe(told('S1-BUILD', '/shop/other.txt'))

  await one.$.clock.sleep(1000)
  await one.start('a1')
  await one.script('/shop/a.txt', 'by a script again')
  expect(await one.end('a1')).toBe(told('S1-BUILD', '/shop/a.txt'))
})

test("without git the work's folder alone is compared", async () => {
  const one = await shopOf({ hasGit: false })
  await one.start('a1')
  await one.script('/shop/a.txt')
  await one.script(plan)
  expect(await one.end('a1')).toBe(told('S1-BUILD', plan))
  expect(faultsIn(one)).toEqual([])
})

test("where git refuses the folder, the start says so and the work's folder alone is compared", async () => {
  const one = await shopOf()
  const refusal = { exitCode: 128, stdout: '', stderr: 'fatal: detected dubious ownership' }
  const refused = { ...one.$, process: { run: () => Promise.resolve(refusal) } } as unknown as typeof one.$
  await expect(noteListing(refused, one.scope, 'a1')).rejects.toThrow('dubious ownership')
  await one.script(plan)
  expect(await one.end('a1')).toBe(told('S1-BUILD', plan))
})

test('a change is named once, with every agent that ran since the last comparison', async () => {
  const one = await shopOf()
  await one.start('a1')
  await one.start('a2')
  await one.script('/shop/a.txt')
  expect(await one.end('a1')).toBe(told('S1-BUILD, S2-BUILD', '/shop/a.txt'))
  // A new change of the same file is one more, and S1-BUILD ran no longer.
  await one.script('/shop/a.txt', 'by a script again')
  expect(await one.end('a2')).toBe(told('S2-BUILD', '/shop/a.txt'))

  // One whose end could not look is named at the next, and so is one that no index names, by its id.
  await one.start('a1')
  await one.start('a2')
  await one.start('a3')
  await one.script(plan)
  const broken = { ...one.$, fs: { ...one.$.fs, list: () => Promise.reject(new Error('planted')) } }
  await expect(one.end('a1', broken)).rejects.toThrow()
  expect(await one.end('a3')).toBeNull()
  expect(await one.end('a2')).toBe(told('S1-BUILD, S2-BUILD, a3', plan))
})

test('an agent that ended without a comparison is still named where an older listing first shows the change', async () => {
  const one = await shopOf()
  await one.start('a1')
  await one.start('a3')
  await one.script('/shop/a.txt')
  await one.start('a2')
  expect(await one.end('a3')).toBeNull()
  expect(await one.end('a2')).toBeNull()
  expect(await one.end('a1')).toBe(told('S1-BUILD, a3', '/shop/a.txt'))
})

test("neither a commit of the person's changes nor a step of orchestra's own in the checkout is a change of a file", async () => {
  const one = await shopOf()
  await one.$.fs.remove('/shop/gone.txt')
  one.links.set('/shop/link', '/shop/a.txt')
  await one.start('a1')
  one.git.run('/shop', ['add', '-A'])
  one.git.run('/shop', ['commit', '-m', "the person's"])
  expect(await one.end('a1')).toBeNull()

  // A file that git reported as deleted, and a link, are not taken for committed where a script undid them.
  await one.$.fs.remove('/shop/a.txt')
  one.links.set('/shop/new link', '/shop/mine.txt')
  await one.start('a1')
  await one.script('/shop/a.txt', '')
  one.links.delete('/shop/new link')
  expect(await one.end('a1')).toBe(told('S1-BUILD', '/shop/a.txt', '/shop/new link'))

  await one.start('a1')
  const ended = await runBetweenLooks(one.$, one.scope, async () => {
    // As a merge stands until git commits it. An agent starts and another ends within it.
    await one.script('/shop/landed.txt')
    one.git.run('/shop', ['add', '-A'])
    await one.start('a2')
    const text = await one.end('a1')
    one.git.run('/shop', ['commit', '-m', 'landed'])
    return text
  })
  expect([ended, await one.end('a2')]).toEqual([null, null])
  // The step changes what the person committed after the agent began, and somebody else what they committed besides.
  await one.script('/shop/mine.txt', 'mine')
  await one.script('/shop/a.txt', 'mine too')
  await one.start('a1')
  one.git.run('/shop', ['add', '-A'])
  one.git.run('/shop', ['commit', '-m', "the person's"])
  await one.script('/shop/a.txt', "somebody's")
  one.git.run('/shop', ['add', '-A'])
  one.git.run('/shop', ['commit', '-m', "somebody's"])
  await runBetweenLooks(one.$, one.scope, async () => {
    await one.script('/shop/mine.txt', 'landed')
    one.git.run('/shop', ['add', '-A'])
    one.git.run('/shop', ['commit', '-m', 'landed'])
  })
  expect(await one.end('a1')).toBe(told('S1-BUILD', '/shop/a.txt'))

  // Once the step is over, however it ended, a look sees the checkout again.
  await one.start('a1')
  await expect(runBetweenLooks(one.$, one.scope, () => Promise.reject(new Error('planted')))).rejects.toThrow('planted')
  await one.script('/shop/a.txt')
  expect(await one.end('a1')).toBe(told('S1-BUILD', '/shop/a.txt'))
})

test('of many files the coordinator is told twenty, and the log holds each', async () => {
  const one = await shopOf()
  await one.start('a1')
  const paths = Array.from({ length: 22 }, (_none, index) => `/shop/out/${String(index + 10)}.txt`)
  for (const path of paths) await one.script(path)
  const first = paths.slice(0, 20).map((path) => `\`${path}\``)
  expect(await one.end('a1')).toBe(named('S1-BUILD', `${first.join(', ')}, and 2 more, which \`status\` lists`))
  expect(one.lines()).toMatchObject([{ paths }])
})

test('after a clear the end of an agent that the cleared conversation sent out is compared and logged', async () => {
  const one = await shopOf()
  await one.start('a1')
  await one.script('/shop/a.txt')
  const after = { ...one.scope, place: { ...one.scope.place, conversation: 'after-the-clear' } }
  const $ = { ...one.$, session: { ...one.$.session, id: () => Promise.resolve('after-the-clear') } }
  expect(await nameChanges($, after, 'a1')).toBe(told('S1-BUILD', '/shop/a.txt'))
  expect(one.lines()).toHaveLength(1)
})

test("a change from before another agent's start is named by the end of the one that ran then", async () => {
  for (const isLaterFirst of [false, true]) {
    const one = await shopOf()
    await one.start('a1')
    await one.script('/shop/a.txt')
    await one.start('a2')
    if (isLaterFirst) {
      expect(await one.end('a2')).toBeNull()
      expect(await one.end('a1')).toBe(told('S1-BUILD', '/shop/a.txt'))
    } else {
      expect(await one.end('a1')).toBe(told('S1-BUILD, S2-BUILD', '/shop/a.txt'))
      expect(await one.end('a2')).toBeNull()
    }
  }
})

test('an agent that goes on is compared with its last start', async () => {
  const one = await shopOf()
  await one.start('a1')
  await one.script('/shop/before.txt')
  await one.start('a1')
  await one.script('/shop/after.txt')
  expect(await one.end('a1')).toBe(told('S1-BUILD', '/shop/after.txt'))
})

test('two ends at the same moment name one change once', async () => {
  const one = await shopOf()
  await one.start('a1')
  await one.start('a2')
  await one.script('/shop/a.txt')
  const both = await Promise.all([one.end('a1'), one.end('a2')])
  expect(both.filter((text) => text !== null)).toHaveLength(1)
  expect(one.lines()).toHaveLength(1)
})

test('status names each change of the last session, past a damaged line, and nothing without one', async () => {
  const one = await shopOf()
  const item = { id: 'S1', title: 'The receipt', paths: [], requirements: [], premises: [] }
  one.files.set(plan, JSON.stringify({ format: 1, sessions: [], items: [item] }))
  const reads = { job: 'review-code', item: undefined }
  for (const [path, text] of Object.entries(agentFiles('a2', 'S2-READ', reads))) one.files.set(path, text)
  const section = async (caller: Caller) => {
    const works = readEntries(one.$, `${data}/none`, asWork).then((none) => ({ ...none, items: [recorded] }))
    const call = { ...one.scope, ...callOf('status', caller), isTyped: caller === 'person', notes: [] }
    return changedSection(one.$, works).lines(call)
  }
  expect(await section('person')).toEqual([])
  const line = { at: recorded.createdAt, kind: 'changedOutside', session: 'shop-1', conversation: me }
  const lines = [
    { ...line, session: 'shop-0', agents: ['S0-BUILD'], paths: ['/shop/old.txt'] },
    { ...line, agents: ['S1-BUILD', 'S2-READ'], paths: ['/shop/a.txt', plan] },
    { ...line, agents: 'damaged' },
    { ...line, agents: ['S2-READ'], paths: ['/shop/b.txt'] },
  ]
  one.files.set(log, lines.map((each) => `${JSON.stringify(each)}\n`).join(''))
  const heading =
    'Files that are changed, new or gone, and not by orchestra. It cannot tell who did it, and it may have been you:'
  expect(await section('coordinator')).toEqual([
    heading,
    `- changed while S1-BUILD, S2-READ worked: \`/shop/a.txt\`, \`${plan}\``,
    '- changed while S2-READ worked: `/shop/b.txt`',
  ])
  // The person reads what each agent does, and no name.
  expect(await section('person')).toEqual([
    heading,
    `- changed while an agent that builds, for "The receipt", and an agent that reads the code worked: \`/shop/a.txt\`, \`${plan}\``,
    '- changed while an agent that reads the code worked: `/shop/b.txt`',
  ])
})

test('where the log cannot be written, the coordinator is told all the same, and one fault is kept', async () => {
  for (const isHeld of [true, false]) {
    const one = await shopOf()
    await one.start('a1')
    await one.script('/shop/a.txt')
    const { write } = one.$.fs
    const full = (path: string, text: string) =>
      path.startsWith(log) ? Promise.reject(new Error('ENOSPC: no space left failed: ENOSPC')) : write(path, text)
    if (isHeld) one.holdFile(log, 'EBUSY', Infinity)
    const $ = isHeld ? one.$ : ({ ...one.$, fs: { ...one.$.fs, write: full } } as typeof one.$)
    expect(await one.end('a1', $)).toBe(told('S1-BUILD', '/shop/a.txt'))
    expect(faultsIn(one)).toHaveLength(1)
  }
})
