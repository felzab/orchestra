// The operation `remove`: what it lists, what it deletes on each answer, and when it deletes nothing.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { cacheFiles, dataFiles, ownFolders } from '../mod/core/files.ts'
import type { Helper, Work } from '../mod/core/records.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { outsideTexts } from '../mod/text/remove-outside.ts'
import { removeTexts } from '../mod/text/remove.ts'
import { callOf, data, held, inProject, makeCaller, recorded, run, shownIn } from './caller.ts'

type Files = Readonly<Record<string, string>>

const { answers } = removeTexts
const cache = '/home/ada/.cache/orchestra'
const now = Date.UTC(2026, 0, 2, 3, 4, 5)
const minutesAgo = (minutes: number): string =>
  new Date(now - minutes * 60_000).toISOString().replace('.000Z', '+00:00')

const workOf = (name: string, change: Partial<Work> = {}): Files => ({
  [`${data}/${name}/work.json`]: JSON.stringify({ ...recorded, name, ...change }),
  [`${data}/${name}/request.md`]: '1. A till.',
  [`${cache}/${name}/${name}-1/scratch/S1-BUILD/notes.txt`]: 'notes',
})
const holding = (work: string): string => JSON.stringify({ conversation: 'other', title: null, work })
const agentOf = (work: string, state: Helper['state'], agentId = 'a7'): Files => ({
  [`${data}/${work}/agents/S1-BUILD.json`]: JSON.stringify({
    name: 'S1-BUILD',
    session: `${work}-1`,
    state,
    report: null,
    agentId,
  }),
})
const lineAt = (work: string, minutes: number): Files => ({
  [`${data}/${work}/log/0001.jsonl`]: `${JSON.stringify({ at: minutesAgo(minutes), kind: 'opened', session: `${work}-1`, conversation: 'other' })}\n`,
})

interface Computer {
  readonly files?: Files
  readonly links?: Readonly<Record<string, string>>
  readonly answers?: readonly string[]
  /** Claude Code's words where the person closes the dialog. */
  readonly closed?: string
  readonly listed?: readonly { readonly id: string; readonly status: string }[]
  /** What happens while the question stands open. */
  readonly meanwhile?: Files
}

/** A computer with these files. `refusing` holds each path that another program holds, so that no call reaches it. */
function computer({ files = {}, links = {}, answers: given = [], closed, listed = [], meanwhile = {} }: Computer) {
  const engine = makeCaller({ files, links, answers: given, now })
  const refusing = new Set<string>()
  const { fs, ui } = engine.$
  const orHeld = <T>(call: (path: string) => Promise<T>) => {
    return (path: string): Promise<T> =>
      refusing.has(path) ? Promise.reject(new Error(`EBUSY: busy, '${path}' failed: EBUSY`)) : call(path)
  }
  const $ = {
    ...engine.$,
    agent: { list: () => Promise.resolve(listed) },
    fs: { ...fs, list: orHeld((path) => fs.list(path)), remove: orHeld((path) => fs.remove(path)) },
    ui: {
      ...ui,
      ask: (...asked: Parameters<typeof ui.ask>) => {
        for (const [path, text] of Object.entries(meanwhile)) engine.files.set(path, text)
        return closed === undefined ? ui.ask(...asked) : Promise.reject(new Error(closed))
      },
    },
  } as unknown as EngineInterface
  return { ...engine, $, refusing }
}

const remove = ({ $ }: { readonly $: EngineInterface }, input: JsonObject = {}): Promise<Answer> =>
  answerCall($, makeRegistry($), callOf('remove', 'person', input), run)

/** One file for each name the program knows under its two roots, in the work `shop`. */
function everything(): Files {
  const contents: Files = {
    'my-settings.json': '{}',
    'held/<workspace>.json': holding('shop'),
    'started/<agentId>.json': JSON.stringify({
      work: 'shop',
      name: 'S1-BUILD',
      type: 'orchestra:writer',
      session: 'shop-1',
      conversation: 'other',
    }),
    '<work>/work.json': workOf('shop')[`${data}/shop/work.json`] ?? '',
    '<work>/agents/<NAME>.json': Object.values(agentOf('shop', 'reported'))[0] ?? '',
    '<work>/log/<k>.jsonl': Object.values(lineAt('shop', 1))[0] ?? '',
  }
  const place = (root: string, name: string): [string, string] => [
    `${root}/${name}${name.endsWith('/') ? 'a.txt' : ''}`
      .replace('<file>', 'my-settings.json')
      .replace('.tmp-<id>', '.tmp-0a1b2c3d')
      .replace('<work>', 'shop')
      .replace('<k>', '0001')
      .replaceAll(/<(\w+)>/g, '$1'),
    contents[name] ?? '{}',
  ]
  return Object.fromEntries([
    ...dataFiles.map((name) => place(data, name)),
    ...cacheFiles.map((name) => place(cache, name)),
    ...ownFolders.map((name) => place(data, `${name}/other.txt`)),
    place(data, 'policies/<id>.json.tmp-<id>'),
  ])
}

/** The line orchestra wrote into git's file for the work `shop`, and its note of it. */
const line = '.claude/worktrees/'
const exclude = '/shop/.git/info/exclude'
const noted = `${data}/written/id.json`
const lineNoted: Files = {
  [noted]: JSON.stringify({
    kind: 'excludeLine',
    target: exclude,
    value: line,
    work: 'shop',
    session: 'shop-1',
    at: recorded.createdAt,
    takenBack: null,
  }),
}

test('each name orchestra keeps is on the list, and each answer deletes what it says and nothing else', async () => {
  const files = {
    ...everything(),
    ...workOf('till', { workspace: '/till', end: { at: recorded.createdAt, how: 'done' } }),
    [`${data}/held/till.json`]: holding('till'),
    ...lineNoted,
    '/mine/b.txt': 'mine',
  }
  const settings = [`${data}/my-settings.json`, `${data}/policies/id.json`, `${data}/policies/other.txt`]
  const isOfShop = (path: string): boolean =>
    path.includes('/orchestra/shop/') || [`${data}/held/workspace.json`, `${data}/started/agentId.json`].includes(path)
  const cases = [
    [{}, answers.works, (path: string) => settings.includes(path)],
    [{}, answers.worksAndSettings, () => false],
    [{ work: 'shop' }, answers.work, (path: string) => !isOfShop(path) && path !== noted],
  ] as const
  for (const [input, answer, stays] of cases) {
    const made = computer({
      files,
      links: { [`${cache}/shop/session/scratch/NAME/out`]: '/mine' },
      answers: [answer],
    })
    // This conversation lost the folder to another one, which bars no word of the person's.
    made.state.set('heldWork', 'shop')
    const { $, asked } = inProject(made)
    made.files.set(exclude, `${line}\n`)
    const before = new Map(made.files)
    const { text, exitCode } = await remove({ $ }, input)
    const isAll = !('work' in input)

    expect([answer, exitCode, asked.length]).toEqual([answer, 0, 1])
    const listed = (asked[0] ?? '').split('\n').flatMap((row) => /^- (\/.+) \(.+B\)$/.exec(row)?.[1] ?? [])
    const isListed = (path: string): boolean => listed.some((one) => path === one || path.startsWith(`${one}/`))
    const own = Object.keys(files).filter((path) => path.startsWith(data) || path.startsWith(cache))
    expect(own.filter(isListed)).toEqual(own.filter((path) => isAll || isOfShop(path)))
    // The link counts as nothing: each of the six files in the work's cache folder holds two bytes.
    if (!isAll) expect(asked[0]).toContain(`- ${cache}/shop (12 B)`)
    expect(asked[0]?.includes('my-settings.json')).toBe(isAll)

    const isLeft = (path: string): boolean => made.files.get(path) === before.get(path)
    expect(own.filter(isLeft)).toEqual(own.filter(stays))
    expect(made.files.get('/mine/b.txt')).toBe('mine')
    for (const said of [asked[0], text]) expect(said).toContain(outsideTexts.onlineStays)
    // What was noted of the line says now that it is gone, but where the note itself went.
    expect([made.files.get(exclude), text.includes(`${line} was taken out`)]).toEqual(['', true])
    expect(made.files.has(noted)).toBe(!isAll)
  }
})

test('the line that is noted for a work somebody deleted by hand goes with the rest', async () => {
  const engine = computer({ files: lineNoted, answers: [answers.works] })
  const { $, asked, files } = inProject(engine)
  files.set(exclude, `${line}\n`)
  expect((await remove({ $ })).exitCode).toBe(0)
  expect(asked[0]).toContain(`- the line ${line} in ${exclude}`)
  expect([files.get(exclude), files.has(noted)]).toEqual(['', false])
})

test('what is no work this version can read is named and stays, and no name leads to anything but a work', async () => {
  const strange: Files = {
    [`${data}/old/session.json`]: '{}',
    [`${data}/old/log.jsonl`]: '{}',
    [`${data}/copy/work.json`]: workOf('shop')[`${data}/shop/work.json`] ?? '',
    [`${data}/torn/work.json`]: '{"format": 1, "na',
    [`${data}/later/work.json`]: '{"format": 99, "pluginVersion": "9.0.0"}',
    [`${data}/notes.txt`]: 'mine',
    [`${cache}/gone/gone-1/pages/a.html`]: 'a page',
    '/mine/work.json': workOf('out')[`${data}/out/work.json`] ?? '',
  }
  const files = { ...strange, ...workOf('shop'), [`${data}/my-settings.json`]: '{}' }
  const links = { [`${data}/out`]: '/mine' }
  for (const answer of [answers.works, answers.worksAndSettings]) {
    const engine = computer({ files, links, answers: [answer] })
    const { text, exitCode } = await remove(engine)
    expect(exitCode).toBe(0)
    // What is too long for the question stands in the conversation above it.
    for (const said of [shownIn(engine).join('\n'), text]) {
      const rows = said.slice(said.indexOf('This stays:')).split('\n')
      for (const [path, why] of [
        [`${data}/old`, 'belongs to no work'],
        [`${data}/copy`, 'it holds the work "shop"'],
        [`${data}/torn`, 'says how a damaged file is repaired'],
        [`${data}/later`, 'orchestra 9.0.0'],
        [`${data}/out`, 'a link to /mine'],
        [`${data}/notes.txt`, 'belongs to no work'],
        [`${cache}/gone`, 'belongs to no work'],
      ] as const) {
        expect(rows.find((row) => row.startsWith(`- ${path}: `))).toContain(why)
      }
    }
    expect(Object.keys(strange).filter((path) => engine.files.get(path) !== strange[path])).toEqual([])
    expect([engine.links.size, engine.files.has(`${data}/shop/work.json`)]).toEqual([1, false])
  }

  for (const [work, said] of [
    ['policies', 'no work named "policies"'],
    ['..', 'no work named ".."'],
    ['../../mine', 'no work named'],
    ['Shop', 'no work named "Shop"'],
    ['old', 'no work named "old"'],
    ['torn', `${data}/torn/work.json cannot be read`],
    ['out', `${data}/out cannot be read`],
  ] as const) {
    const engine = computer({ files, links, answers: [answers.work] })
    const { text, exitCode } = await remove(engine, { work })
    expect([work, exitCode, engine.asked, engine.steps]).toEqual([work, 1, [], []])
    expect(text).toContain(said)
  }
})

test('where a folder cannot be listed nothing is asked or deleted, and where there is nothing that is said', async () => {
  for (const path of [data, `${cache}/shop/shop-1`]) {
    const engine = computer({ files: workOf('shop'), answers: [answers.works] })
    engine.refusing.add(path)
    const { text, exitCode } = await remove(engine)
    expect([exitCode, engine.asked, engine.steps]).toEqual([1, [], []])
    expect(text).toContain(path)
  }
  const empty = computer({ answers: [answers.works] })
  const { text, exitCode } = await remove(empty)
  expect([exitCode, empty.asked]).toEqual([0, []])
  expect(text).toContain(removeTexts.nothingKept)
})

test('beside an agent at work nothing is asked or deleted, and what helps is said', async () => {
  const running = agentOf('shop', 'running')
  const torn = { [`${data}/shop/agents/S1-BUILD.json`]: '{"name": "S1' }
  const noLog = { [`${data}/shop/log/0001.jsonl`]: '{"at": ' }
  const agent = 'S1-BUILD, of the work "shop"'
  const cases: readonly (readonly [string, Computer, string | null, JsonObject?])[] = [
    [
      'one of this conversation',
      { files: { ...running, ...lineAt('shop', 90) }, listed: [{ id: 'a7', status: 'running' }] },
      agent,
    ],
    ['one of another conversation', { files: { ...running, ...lineAt('shop', 1) } }, agent],
    ['one that was only sent out', { files: { ...agentOf('shop', 'dispatched'), ...lineAt('shop', 59) } }, agent],
    ['one that a crash left', { files: { ...running, ...lineAt('shop', 60) } }, null],
    ['one that has reported', { files: { ...agentOf('shop', 'reported'), ...lineAt('shop', 1) } }, null],
    ['a damaged record', { files: { ...torn, ...lineAt('shop', 90) } }, `${data}/shop/agents/S1-BUILD.json`],
    ['a damaged log', { files: { ...running, ...noLog } }, `${data}/shop/log/0001.jsonl`],
    ['one of another work', { files: { ...running, ...lineAt('shop', 1) } }, null, { work: 'till' }],
  ]
  for (const [name, { files, ...given }, said, input = {}] of cases) {
    const all = { ...workOf('shop'), ...workOf('till'), [held]: holding('shop'), ...files }
    const engine = computer({ ...given, files: all, answers: [answers.nothing] })
    const { text, exitCode } = await remove(engine, input)
    expect([name, exitCode, engine.asked.length]).toEqual([name, said === null ? 0 : 1, said === null ? 1 : 0])
    expect([name, engine.steps]).toEqual([name, []])
    if (said === null) continue
    expect(text).toContain(said)
    expect([name, text.includes('/orchestra:stop'), text.includes('repaired first')]).toEqual([
      name,
      said === agent,
      said !== agent,
    ])
  }
})

test('every answer but an offered one that deletes leaves each file as it was', async () => {
  const files = { ...workOf('shop'), [held]: holding('shop'), [`${data}/my-settings.json`]: '{}' }
  for (const [given, code] of [
    [[answers.nothing], 0],
    [['yes, delete the works'], 1],
    [[''], 1],
    // Of the other question.
    [[answers.work], 1],
    // Nobody can answer.
    [[], 1],
  ] as const) {
    const engine = computer({ files, answers: given })
    const { text, exitCode } = await remove(engine)
    expect([given, exitCode, engine.steps]).toEqual([given, code, []])
    // Without a dialog the person has not seen the list.
    expect([given, text.includes(`${data}/shop`)]).toEqual([given, code === 1])
  }
})

test('a dialog the person closed is told from one that Claude Code did not open', async () => {
  const files = workOf('shop')
  const closed = "$.ui.ask: no answer (The user doesn't want to proceed with this tool use.)"
  for (const [given, said] of [
    [{ closed }, removeTexts.noAnswer],
    [{ closed: '$.tool.call: no tool named "AskUserQuestion" in this session' }, 'It said: no tool named'],
  ] as const) {
    const engine = computer({ files, ...given })
    const { text, exitCode } = await remove(engine)
    expect([exitCode, engine.steps]).toEqual([1, []])
    expect(text).toContain(said)
  }
})

test('a list that is too long for a question stands above it, and the question holds as much as fits', async () => {
  const names = Array.from({ length: 40 }, (_, index) => `work-${String(index)}`)
  const files = {
    ...Object.assign({}, ...names.map((name) => workOf(name))),
    [`${data}/my-settings.json`]: '{}',
  } as Files
  const engine = computer({ files, answers: [answers.nothing] })
  expect((await remove(engine)).exitCode).toBe(0)
  const rowsOf = (text: string): readonly string[] => text.split('\n').filter((row) => /\([\d.]+ K?B\)$/.test(row))
  const shown = shownIn(engine)
  expect(shown.filter((row) => row === '' || row.includes('\n') || row.length > 2000)).toEqual([])
  // A work's folder and its cache folder, and the settings.
  const all = shown.flatMap(rowsOf)
  expect(all.length).toBe(81)
  const question = engine.asked[0] ?? ''
  const some = rowsOf(question)
  expect(all).toEqual(expect.arrayContaining([...some]))
  expect([some.length > 10, some.at(-1)]).toEqual([true, `- ${data}/my-settings.json (2 B)`])
  expect(question).toContain(`and ${String(all.length - some.length)} more, listed above`)
  expect(question).toContain('What stays: 1 in number')
})

test('what began while the question stood open is not deleted, and an agent that began in a listed work bars all', async () => {
  const files = { ...workOf('shop'), [held]: holding('shop'), [`${data}/issues/a.json`]: '{}', ...lineNoted }
  const begun = {
    ...workOf('fresh'),
    ...agentOf('fresh', 'running', 'a8'),
    ...lineAt('fresh', 0),
    [held]: holding('fresh'),
    [`${data}/issues/b.json`]: '{}',
  }
  const engine = computer({ files, answers: [answers.works], meanwhile: begun })
  const { $ } = inProject(engine)
  engine.files.set(exclude, `${line}\n`)
  const { text, exitCode } = await remove({ $ })
  expect(exitCode).toBe(1)
  for (const folder of ['held', 'issues']) expect(text).toContain(`- ${data}/${folder}: ${removeTexts.notEmpty}`)
  // The new work is in the same project, which still needs the line.
  expect(engine.files.get(exclude)).toBe(`${line}\n`)
  const left = [...engine.files].filter(([path]) => path.includes('/orchestra/'))
  expect(Object.fromEntries(left)).toEqual(begun)

  const barred = computer({
    files,
    answers: [answers.works],
    meanwhile: { ...agentOf('shop', 'dispatched'), ...lineAt('shop', 0) },
  })
  expect((await remove(barred)).exitCode).toBe(1)
  expect(barred.steps).toEqual([])
})

test('a removal that a held file cut short keeps the record of the work, and the same call finishes it', async () => {
  const files = {
    ...workOf('shop'),
    ...workOf('till'),
    [`${data}/shop/plan.md`]: 'plan',
    [`${data}/issues/a.json`]: '{}',
    [held]: holding('shop'),
  }
  // The path held, and what stands afterwards.
  const cases: readonly (readonly [string, readonly string[]])[] = [
    [`${data}/shop/plan.md`, [`${data}/shop/plan.md`, `${data}/shop/work.json`]],
    [
      `${cache}/shop/shop-1/scratch/S1-BUILD/notes.txt`,
      [`${cache}/shop/shop-1/scratch/S1-BUILD/notes.txt`, `${data}/shop/work.json`],
    ],
    // Without this one the folder would name a work that is half gone.
    [held, Object.keys(files)],
  ]
  for (const [path, stands] of cases) {
    const engine = computer({ files, answers: [answers.works, answers.works] })
    engine.refusing.add(path)
    const { text, exitCode } = await remove(engine)
    expect([path, exitCode, text.includes(path)]).toEqual([path, 1, true])
    const left = () => [...engine.files.keys()].filter((one) => one !== '/shop/a.txt').sort()
    expect(left()).toEqual([...stands].sort())
    engine.refusing.clear()
    expect([(await remove(engine)).exitCode, left()]).toEqual([0, []])
  }
})
