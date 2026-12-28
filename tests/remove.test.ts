// The operation `remove`: what it lists, what it deletes on each answer, and when it deletes nothing.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { cacheFiles, dataFiles, ownFolders } from '../mod/core/files.ts'
import type { Helper, Work } from '../mod/core/records.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { isHomeBranch } from '../mod/io/home-branch.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { outsideTexts } from '../mod/text/remove-outside.ts'
import { removeTexts } from '../mod/text/remove.ts'
import { callOf, cutAt, data, held, inProject, makeCaller, me, recorded, run, shownIn } from './caller.ts'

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

/** An entry that was open when this work ended. */
const leftBy = (work: string): string => {
  const entry = { id: 'L-1', at: recorded.createdAt, kind: 'step', text: 'Renew the certificate.', holder: 'person' }
  return JSON.stringify({ ...entry, work, movedAt: recorded.createdAt })
}

interface Computer {
  readonly files?: Files
  readonly links?: Readonly<Record<string, string>>
  readonly answers?: readonly string[]
  /** Claude Code's words where the person closes the dialog, or where it opens none. */
  readonly closed?: string
  readonly listed?: readonly { readonly id: string; readonly status: string }[]
  /** What happens while the question stands open. */
  readonly meanwhile?: Files
}

/** A computer with these files. `kept` holds each path that cannot be removed, and `shut` each that cannot be listed. */
function computer({ files = {}, links = {}, answers: given = [], closed, listed = [], meanwhile = {} }: Computer) {
  const engine = makeCaller({ files, links, answers: given, now })
  const kept = new Set<string>()
  const shut = new Set<string>()
  const { fs, ui } = engine.$
  const orHeld = <T>(refusing: ReadonlySet<string>, call: (path: string) => Promise<T>) => {
    return (path: string): Promise<T> =>
      refusing.has(path) ? Promise.reject(new Error(`EBUSY: busy, '${path}' failed: EBUSY`)) : call(path)
  }
  const $ = {
    ...engine.$,
    agent: { list: () => Promise.resolve(listed) },
    fs: { ...fs, list: orHeld(shut, (path) => fs.list(path)), remove: orHeld(kept, (path) => fs.remove(path)) },
    ui: {
      ...ui,
      ask: (...asked: Parameters<typeof ui.ask>) => {
        for (const [path, text] of Object.entries(meanwhile)) engine.files.set(path, text)
        return closed === undefined ? ui.ask(...asked) : Promise.reject(new Error(closed))
      },
    },
  } as unknown as EngineInterface
  return { ...engine, $, kept, shut }
}

const remove = ({ $ }: { readonly $: EngineInterface }, input: JsonObject = {}): Promise<Answer> =>
  answerCall($, makeRegistry($), callOf('remove', 'person', input), run)

/** The name of each thing in a list that has a size, beneath the folder of orchestra's that holds it. */
const namesIn = (list: string): readonly string[] =>
  list.split('\n').flatMap((row) => {
    const notes = /^- orchestra's own notes \([\d.]+ K?B\): (.+)$/.exec(row)?.[1]
    return notes?.split(', ') ?? /^- (?:the work \*\*)?(.+?)(?:\*\*)? \([\d.]+ K?B\)$/.exec(row)?.[1] ?? []
  })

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
    'waiting/<workspace>/<work>-<id>.json': leftBy('shop'),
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
    [`${data}/waiting/workspace/till-L-1.json`]: leftBy('till'),
    ...lineNoted,
    '/mine/b.txt': 'mine',
  }
  const settings = [`${data}/my-settings.json`, `${data}/policies/id.json`, `${data}/policies/other.txt`]
  const beside = ['held/workspace.json', 'started/agentId.json', 'waiting/workspace/shop-id.json']
  const isOfShop = (path: string): boolean =>
    path.includes('/orchestra/shop/') || beside.some((name) => path === `${data}/${name}`)
  const cases = [
    [{}, answers.works, (path: string) => settings.includes(path)],
    [{}, answers.everything, () => false],
    [{ work: 'shop' }, answers.work, (path: string) => !isOfShop(path) && path !== noted],
  ] as const
  for (const [input, answer, stays] of cases) {
    const made = computer({
      files,
      links: { [`${cache}/shop/session/scratch/NAME/out`]: '/mine' },
      answers: [answers.list, answer],
    })
    // This conversation lost the folder to another one, which bars no word of the person's.
    made.state.set('heldWork', 'shop')
    const { $, asked } = inProject(made)
    made.files.set(exclude, `${line}\n`)
    const before = new Map(made.files)
    const list = (await remove({ $ }, input)).text
    expect([made.files, shownIn(made)]).toEqual([before, []])
    const { text, exitCode } = await remove({ $ }, input)
    const isAll = !('work' in input)

    expect([answer, exitCode, asked.length]).toEqual([answer, 0, 2])
    const listed = [data, cache].flatMap((root) => namesIn(list).map((name) => `${root}/${name}`))
    const isListed = (path: string): boolean => listed.some((one) => path === one || path.startsWith(`${one}/`))
    const own = Object.keys(files).filter((path) => path.startsWith(data) || path.startsWith(cache))
    expect(own.filter(isListed)).toEqual(own.filter((path) => isAll || isOfShop(path)))
    // The link counts as nothing.
    const size = own.filter((path) => path.includes('/orchestra/shop/')).reduce((sum, path) => sum + (before.get(path) ?? '').length, 0)
    expect(list).toContain(`- the work **shop** (${size < 1000 ? `${String(size)} B` : `${(size / 1000).toFixed(1)} KB`})\n`)
    expect(list).toContain(`The files lie in \`${data}\` and \`${cache}\`.`)
    expect(list.includes('my-settings.json')).toBe(isAll)
    // Whoever wants to delete one work alone learns how.
    expect(list.endsWith('type `/orchestra:remove work=shop`, with its name.')).toBe(isAll)
    expect(asked[0]?.replace(/Together [\d.]+ K?B/, 'Together 1 B').split('\n\n')).toEqual([
      isAll ? 'Delete what orchestra has saved on this computer? Nothing brings it back.' : 'Delete what orchestra has saved about the work "shop"? Nothing brings it back.',
      [
        'This goes:',
        ...(isAll
          ? ['- 2 works, shop and till, with their requests, your answers and their reports', '- your settings for orchestra, with your yeses to project commands']
          : ['- the work shop, with its request, your answers and its reports']),
        `Together 1 B${isAll ? ', from all your projects' : ''}.`,
        // No other place holds these.
        'Your answers and the reports lie nowhere else, so first copy what you want to keep.',
      ].join('\n'),
      ['This stays:', '- your own files and Git commits', '- pages you have published, and what is on GitHub', ...(isAll ? [] : ['- your other works, and your settings for orchestra'])].join('\n'),
    ])

    const isLeft = (path: string): boolean => made.files.get(path) === before.get(path)
    expect(own.filter(isLeft)).toEqual(own.filter(stays))
    expect(made.files.get('/mine/b.txt')).toBe('mine')
    for (const said of [list, text]) expect(said).toContain(outsideTexts.onlineStays)
    // What was noted of the line says now that it is gone, but where the note itself went.
    expect([made.files.get(exclude), text.includes(outsideTexts.lineTaken(line, exclude))]).toEqual(['', true])
    if (isAll) expect(text).toContain(removeTexts.deletedAll(answer === answers.works ? 'left' : 'deleted'))
    expect(made.files.has(noted)).toBe(!isAll)
  }
})

test('a conversation whose own work is removed may write into an older one, and keeps a work that stays', async () => {
  for (const [work, holds] of [
    ['shop', null],
    ['till', 'shop'],
  ] as const) {
    const mine = JSON.stringify({ conversation: me, title: null, work: 'shop' })
    const files = { ...workOf('shop'), ...workOf('till'), [held]: mine }
    const engine = computer({ files, answers: [answers.work] })
    engine.state.set('heldWork', 'shop')
    expect((await remove(engine, { work })).exitCode).toBe(0)
    const { whatBars } = await makeScope(engine.$, run)
    expect([work, engine.state.get('heldWork'), await whatBars()]).toEqual([work, holds, null])
  }
})

test('the line that is noted for a work somebody deleted by hand goes with the rest', async () => {
  const engine = computer({ files: lineNoted, answers: [answers.list, answers.everything] })
  const { $, asked, files } = inProject(engine)
  files.set(exclude, `${line}\n`)
  expect((await remove({ $ })).text).toContain(`- ${outsideTexts.line(line, exclude)}`)
  const { text, exitCode } = await remove({ $ })
  expect(exitCode).toBe(0)
  expect(asked[0]).toContain("This goes:\n- orchestra's own notes\nTogether ")
  // Nothing is said of settings that nobody ever made.
  expect(text).not.toContain('settings')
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
    [`${data}/shelf-old/work.json`]: workOf('shelf')[`${data}/shelf/work.json`] ?? '',
  }
  // What a work that cannot be read may still need, since each of these can name it.
  const needed: Files = {
    [`${data}/held/0a.json`]: holding('torn'),
    [`${data}/started/a9.json`]: '{}',
    [`${data}/waiting/0a/torn-L-1.json`]: '{}',
    [`${data}/written/id.json`]: '{}',
  }
  const others = { ...workOf('shop'), [`${data}/issues/a.json`]: '{}', [`${data}/my-settings.json`]: '{}' }
  const files = { ...strange, ...needed, ...others }
  const links = { [`${data}/out`]: '/mine', [`${data}/shelf`]: `${data}/shelf-old` }
  for (const answer of [answers.works, answers.everything]) {
    const engine = computer({ files, links, answers: [answers.list, answer] })
    const list = (await remove(engine)).text
    const { text, exitCode } = await remove(engine)
    expect(exitCode).toBe(0)
    for (const said of [list, text]) {
      const rows = said.slice(said.indexOf('**This stays**')).split('\n')
      for (const [path, why] of [
        [`${data}/old`, 'belongs to no work'],
        [`${data}/copy`, 'it holds the work "shop"'],
        [`${data}/torn`, 'says how a damaged file is repaired'],
        [`${data}/later`, 'orchestra 9.0.0'],
        [`${data}/out`, 'a link to /mine'],
        [`${data}/shelf`, 'This is a link'],
        [`${data}/notes.txt`, 'belongs to no work'],
        [`${cache}/gone`, 'belongs to no work'],
      ] as const) {
        expect(rows.find((row) => row.startsWith(`- \`${path}\`: `))).toContain(why)
      }
    }
    expect(text).toContain(
      `${data}/held, ${data}/started, ${data}/waiting, ${data}/written\`: ${removeTexts.mayBeNeeded}`,
    )
    const stand = { ...strange, ...needed }
    expect(Object.keys(stand).filter((path) => engine.files.get(path) !== stand[path])).toEqual([])
    const gone = [`${data}/shop/work.json`, `${data}/issues/a.json`].filter((path) => !engine.files.has(path))
    expect([engine.links.size, gone.length]).toEqual([2, 2])
  }

  for (const [work, said] of [
    ['policies', 'no work named "policies"'],
    ['..', 'no work named ".."'],
    ['../../mine', 'no work named'],
    ['Shop', 'no work named "Shop"'],
    ['old', 'no work named "old"'],
    ['torn', `${data}/torn/work.json cannot be read`],
    ['out', `${data}/out cannot be read`],
    ['shelf', `${data}/shelf: This is a link`],
  ] as const) {
    const engine = computer({ files, links, answers: [answers.work] })
    const { text, exitCode } = await remove(engine, { work })
    expect([work, exitCode, engine.asked, engine.steps]).toEqual([work, 1, [], []])
    expect(text).toContain(said)
  }
})

test('the note that orchestra set up Git in a folder stays while that repository stands, and no other does', async () => {
  const noteOf = (repository: string) =>
    (lineNoted[noted] ?? '').replace('"excludeLine"', '"git"').replace(`"${exclude}"`, `"${repository}"`)
  const [here, gone] = [`${data}/written/here.json`, `${data}/written/gone.json`]
  const files = { ...workOf('shop'), ...lineNoted, [here]: noteOf('/shop/.git'), [gone]: noteOf('/gone/.git') }
  const made = computer({ files, answers: [answers.list, answers.everything] })
  const { $, asked } = inProject(made)
  const list = (await remove({ $ })).text
  const { text, exitCode } = await remove({ $ })
  expect([exitCode, [here, gone, noted].map((path) => made.files.has(path))]).toEqual([0, [true, false, false]])
  for (const said of [list, text]) expect(said).toContain(`\`${here}\`: ${removeTexts.setUpHere('/shop/.git')}`)
  expect(asked[0]).toContain(`\n- ${here}`)
  expect(await isHomeBranch($, await makeScope($, run))).toBe(true)

  // A work that cannot be read may need each of the others too.
  const torn = computer({ files: { ...files, [`${data}/torn/work.json`]: '{' }, answers: [answers.everything] })
  await remove(inProject(torn))
  expect([here, gone, noted].map((path) => torn.files.has(path))).toEqual([true, true, true])
})

test('an answer that would delete the same as another, or nothing of its own, is not offered', async () => {
  const settings = { [`${data}/my-settings.json`]: '{}' }
  for (const [files, input, offered] of [
    [{ ...workOf('shop'), ...settings }, {}, [answers.everything, answers.works, answers.list, answers.nothing]],
    [workOf('shop'), {}, [answers.everything, answers.list, answers.nothing]],
    [settings, {}, [answers.everything, answers.list, answers.nothing]],
    [{ ...workOf('shop'), ...settings }, { work: 'shop' }, [answers.work, answers.list, answers.nothing]],
  ] as const) {
    const engine = computer({ files, answers: [answers.nothing] })
    const given: unknown[] = []
    const { ask } = engine.$.ui
    const ui = { ...engine.$.ui, ask: (...asked: Parameters<typeof ask>) => (given.push(asked[1]), ask(...asked)) }
    await remove({ $: { ...engine.$, ui } }, input)
    expect(given).toEqual([[...offered]])
  }
  const engine = computer({ files: settings, answers: [answers.everything] })
  const { text, exitCode } = await remove(engine)
  expect([exitCode, engine.files.has(`${data}/my-settings.json`)]).toEqual([0, false])
  expect(text).toContain(removeTexts.deletedAll('deleted'))
  expect(engine.asked[0]).not.toContain('work')
})

test('where a folder cannot be listed nothing is asked or deleted, and where there is nothing that is said', async () => {
  for (const path of [data, `${cache}/shop/shop-1`]) {
    const engine = computer({ files: workOf('shop'), answers: [answers.everything] })
    engine.shut.add(path)
    const { text, exitCode } = await remove(engine)
    expect([exitCode, engine.asked, engine.steps]).toEqual([1, [], []])
    expect(text).toContain(path)
  }
  const empty = computer({ answers: [answers.everything] })
  const { text, exitCode } = await remove(empty)
  expect([exitCode, empty.asked]).toEqual([0, []])
  expect(text).toContain(removeTexts.nothingKept)
})

test('beside an agent at work nothing is asked or deleted, and what helps is said', async () => {
  const running = agentOf('shop', 'running')
  const torn = { [`${data}/shop/agents/S1-BUILD.json`]: '{"name": "S1' }
  const noLog = { [`${data}/shop/log/0001.jsonl`]: '{"at": ' }
  const agent = 'S1-BUILD, of the work "shop"'
  const unread = { [`${data}/torn/work.json`]: '{', ...agentOf('torn', 'running'), ...lineAt('torn', 1) }
  const cases: readonly (readonly [string, Computer, string | null, JsonObject?])[] = [
    [
      'one of this conversation',
      { files: { ...running, ...lineAt('shop', 90) }, listed: [{ id: 'a7', status: 'running' }] },
      agent,
    ],
    ['one of another conversation', { files: { ...running, ...lineAt('shop', 1) } }, agent],
    ['one that was only sent out', { files: { ...agentOf('shop', 'dispatched'), ...lineAt('shop', 59) } }, agent],
    ['one that a crash left, or that works on', { files: { ...running, ...lineAt('shop', 60) } }, null],
    ['one that has reported', { files: { ...agentOf('shop', 'reported'), ...lineAt('shop', 1) } }, null],
    ['a damaged record', { files: { ...torn, ...lineAt('shop', 90) } }, `${data}/shop/agents/S1-BUILD.json`],
    ['a damaged log', { files: { ...running, ...noLog } }, `${data}/shop/log/0001.jsonl`],
    ['one of a work that cannot be read', { files: unread }, 'S1-BUILD, of the work "torn"'],
    ['one of such a work beside the named one', { files: unread }, null, { work: 'till' }],
    ['one that a crash left in a work that stays', { files: { ...unread, ...lineAt('torn', 60) } }, null],
    ['one of another work', { files: { ...running, ...lineAt('shop', 1) } }, null, { work: 'till' }],
  ]
  for (const [name, { files, ...given }, said, input = {}] of cases) {
    const all = { ...workOf('shop'), ...workOf('till'), [held]: holding('shop'), ...files }
    const engine = computer({ ...given, files: all, answers: [answers.nothing] })
    const { text, exitCode } = await remove(engine, input)
    expect([name, exitCode, engine.asked.length]).toEqual([name, said === null ? 0 : 1, said === null ? 1 : 0])
    expect([name, engine.steps]).toEqual([name, []])
    // Its record alone does not tell a crash from an agent that works on, so the person is told.
    const isUnsure = name === 'one that a crash left, or that works on'
    const named = engine.asked[0]?.split('may still be at work:\n')[1]?.split('\n')[0]
    expect([name, named]).toEqual([name, isUnsure ? `- ${agent}` : undefined])
    if (said === null) continue
    expect(text).toContain(said)
    expect([name, text.includes('/orchestra:stop'), text.includes('Repair them first')]).toEqual([
      name,
      said.startsWith('S1-BUILD'),
      !said.startsWith('S1-BUILD'),
    ])
  }
})

test('every answer but an offered one that deletes leaves each file as it was', async () => {
  const files = { ...workOf('shop'), [held]: holding('shop'), [`${data}/my-settings.json`]: '{}' }
  const closed = "$.ui.ask: no answer (The user doesn't want to proceed with this tool use.)"
  for (const [given, code, said] of [
    [{ answers: [answers.nothing] }, 0, removeTexts.nothing],
    [{ answers: [answers.list] }, 0, removeTexts.listFirst],
    [{ answers: ['yes, delete the works'] }, 1, removeTexts.noAnswer],
    [{ answers: [''] }, 1, removeTexts.noAnswer],
    // Of the other question.
    [{ answers: [answers.work] }, 1, removeTexts.noAnswer],
    [{ closed }, 1, removeTexts.noAnswer],
    // Nobody can answer.
    [{ closed: '$.tool.call: no tool named "AskUserQuestion" in this session' }, 1, 'It said: no tool named'],
  ] as const) {
    const engine = computer({ files, ...given })
    const { text, exitCode } = await remove(engine)
    expect([given, exitCode, engine.steps, text.includes(said)]).toEqual([given, code, [], true])
    // The list comes where they ask for it, and where no dialog opens.
    expect([given, text.includes('\n- the work **shop** (')]).toEqual([given, 'closed' in given ? given.closed !== closed : given.answers[0] === answers.list])
  }
})

test('the whole list comes on an answer of its own, and the question names the first works and agents and what is to be done before a yes', async () => {
  const names = Array.from({ length: 100 }, (_, index) => `work-${String(index)}`)
  // The branch of a project that is no longer there, which nobody can name after the yes.
  const lost = workOf('work-0', { sessions: recorded.sessions.map((one) => ({ ...one, ...cutAt('0a1b2c3') })) })
  const works = Object.assign({}, ...names.map((name) => ({ ...workOf(name), ...agentOf(name, 'running') })), lost) as Files
  const engine = computer({ files: { ...works, [`${data}/my-settings.json`]: '{}' }, answers: [answers.list] })
  const { text, exitCode } = await remove(engine)
  expect(exitCode).toBe(0)
  const [rows, question] = [text.split('\n'), engine.asked[0] ?? '']
  const isAgent = (row: string): boolean => row.startsWith('- S1-BUILD, of the work ')
  // The works and the settings.
  expect([namesIn(text).length, rows.filter(isAgent).length]).toEqual([101, 100])
  expect(question).toContain('- 100 works, work-0, work-1, work-10, work-11, work-12 and 95 more, with their requests')
  const agents = question.split('\n').filter(isAgent).length
  expect(question).toContain(`\n- and ${String(100 - agents)} more\n`)
  // As many as Claude Code takes, of at most five.
  expect([agents > 0 && agents <= 5, question.length <= 2000]).toEqual([true, true])
  const first = "\n\nA project's folder is no longer where it was, so do this before you delete anything:\n- /shop: This folder is not there."
  expect(question).toContain(first)
  expect(question.indexOf(first)).toBeLessThan(question.indexOf('may still be at work:'))
})

test('what began while the question stood open is never deleted, and a work or an agent among it stops all', async () => {
  const files = { ...workOf('shop'), [held]: holding('shop'), [`${data}/issues/a.json`]: '{}' }
  const cases = [
    [{ ...workOf('fresh'), [held]: holding('fresh') }, removeTexts.newWork],
    [{ ...agentOf('shop', 'dispatched'), ...lineAt('shop', 0) }, 'S1-BUILD, of the work "shop"'],
  ] as const
  for (const [meanwhile, said] of cases) {
    const engine = computer({ files, answers: [answers.everything], meanwhile })
    const { text, exitCode } = await remove(engine)
    expect([exitCode, engine.steps]).toEqual([1, []])
    expect(text).toContain(said)
  }

  const issue = `${data}/issues/b.json`
  const engine = computer({ files, answers: [answers.everything], meanwhile: { [issue]: '{}' } })
  const { text, exitCode } = await remove(engine)
  expect(exitCode).toBe(1)
  expect(text).toContain(`- ${data}/issues: ${removeTexts.notEmpty}`)
  expect([...engine.files.keys()].filter((path) => path !== '/shop/a.txt')).toEqual([issue])
})

test('a removal that a held file cut short keeps the records of the work, and the same call finishes it', async () => {
  const ofAgents = { ...agentOf('shop', 'reported'), ...lineAt('shop', 90) }
  const files = {
    ...workOf('shop'),
    ...ofAgents,
    ...workOf('till'),
    [`${data}/shop/request.md`]: '1. Sell tea.',
    [`${data}/issues/a.json`]: '{}',
    [held]: holding('shop'),
  }
  // What names the work and what its agents left.
  const records = [`${data}/shop/work.json`, ...Object.keys(ofAgents)]
  // The path that cannot be removed, and the files that stand afterwards.
  const cases: readonly (readonly [string, readonly string[]])[] = [
    [`${data}/shop/request.md`, [`${data}/shop/request.md`, ...records]],
    [
      `${cache}/shop/shop-1/scratch/S1-BUILD/notes.txt`,
      [`${cache}/shop/shop-1/scratch/S1-BUILD/notes.txt`, ...records],
    ],
    // Without this one the folder would name a work that is half gone.
    [held, Object.keys(files)],
    [`${data}/shop`, []],
  ]
  for (const [path, stands] of cases) {
    const engine = computer({ files, answers: [answers.everything, answers.work] })
    engine.kept.add(path)
    const { text, exitCode } = await remove(engine)
    expect([path, exitCode, text.includes(path)]).toEqual([path, 1, true])
    expect([path, text.includes(removeTexts.noneYet)]).toEqual([path, path === held])
    const left = () => [...engine.files.keys()].filter((one) => one !== '/shop/a.txt').sort()
    expect(left()).toEqual([...stands].sort())
    engine.kept.clear()
    expect((await remove(engine, { work: 'shop' })).exitCode).toBe(0)
    expect([path, await engine.$.fs.exists(`${data}/shop`)]).toEqual([path, false])
    expect(left()).toEqual(stands.filter((one) => !one.includes('/shop/') && one !== held).sort())
  }
})
