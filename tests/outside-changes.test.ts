// What changed outside the agents' places while they worked: what is compared, what is left out, and with whose names.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { asWork } from '../mod/core/records.ts'
import { makeScope } from '../mod/events/session.ts'
import { logLine } from '../mod/io/log.ts'
import { nameChanges, noteListing } from '../mod/io/outside-changes.ts'
import { readEntries, removeFile, writeText } from '../mod/io/store.ts'
import { changedSection } from '../mod/ops/changed-section.ts'
import { agentFiles, data, faultsIn, held, makeCaller, me, recorded, run, withGit, worked } from './caller.ts'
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

const told = (agents: string, ...paths: readonly string[]): string =>
  'Orchestra did not change these files itself and cannot tell who did; they changed while ' +
  `${agents} worked: ${paths.map((path) => `\`${path}\``).join(', ')}`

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
  await logLine(one.$, one.scope, 'briefed', {})
  // A file that is about to be put in place.
  await one.script(`${plan}.tmp-0a1b2c3d`)
  expect(await one.end('a1')).toBeNull()

  await one.start('a1')
  await one.script(plan)
  expect(await one.end('a1')).toBe(told('S1-BUILD', plan))
})

test("a file that the log holds as the coordinator's own edit is left out where it was edited after the agent's start", async () => {
  const one = await shopOf()
  const edit = () => logLine(one.$, one.scope, 'ownEdit', { path: '/shop/a.txt' })
  await one.start('a1')
  await edit()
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

test('a change is named once, with every agent that ran since the last comparison', async () => {
  const one = await shopOf()
  await one.start('a1')
  await one.start('a2')
  await one.script('/shop/a.txt')
  expect(await one.end('a1')).toBe(told('S1-BUILD, S2-BUILD', '/shop/a.txt'))
  // A new change of the same file is one more, and S1-BUILD ran no longer.
  await one.script('/shop/a.txt', 'by a script again')
  expect(await one.end('a2')).toBe(told('S2-BUILD', '/shop/a.txt'))
  expect(await one.end('a2')).toBeNull()

  // One whose end could not look is named at the next, and so is one that no index names, by its id.
  await one.start('a1')
  await one.start('a2')
  await one.start('a3')
  await one.script(plan)
  const broken = { ...one.$, fs: { ...one.$.fs, list: () => Promise.reject(new Error('planted')) } }
  await expect(one.end('a1', broken)).rejects.toThrow()
  expect(await one.end('a3')).toBeNull()
  expect(await one.end('a2')).toBe(told('S1-BUILD, S2-BUILD, a3', plan))
  await one.start('a1')
  await one.script(plan, 'by a script again')
  expect(await one.end('a1')).toBe(told('S1-BUILD', plan))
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
  const section = async () => {
    const works = readEntries(one.$, `${data}/none`, asWork).then((none) => ({ ...none, items: [recorded] }))
    return changedSection(one.$, works).lines(one.scope)
  }
  expect(await section()).toEqual([])
  const line = { at: recorded.createdAt, kind: 'changedOutside', session: 'shop-1', conversation: me }
  const lines = [
    { ...line, session: 'shop-0', agents: ['S0-BUILD'], paths: ['/shop/old.txt'] },
    { ...line, agents: ['S1-BUILD', 'S2-BUILD'], paths: ['/shop/a.txt', plan] },
    { ...line, agents: 'damaged' },
    { ...line, agents: ['S2-BUILD'], paths: ['/shop/b.txt'] },
  ]
  one.files.set(log, lines.map((each) => `${JSON.stringify(each)}\n`).join(''))
  expect(await section()).toEqual([
    'Files that orchestra did not change itself, and it cannot tell who did:',
    `- changed while S1-BUILD, S2-BUILD worked: \`/shop/a.txt\`, \`${plan}\``,
    '- changed while S2-BUILD worked: `/shop/b.txt`',
  ])
})

test('where the log cannot be written, the coordinator is told all the same, and one fault is kept', async () => {
  const one = await shopOf()
  await one.start('a1')
  await one.script('/shop/a.txt')
  one.holdFile(log, 'EBUSY', Infinity)
  expect(await one.end('a1')).toBe(told('S1-BUILD', '/shop/a.txt'))
  expect(one.files.has(held)).toBe(true)
  expect(faultsIn(one)).toHaveLength(1)
})
