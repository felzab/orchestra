// What `begin` says of the work it goes on with, and of how it was started.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Session, Work } from '../mod/core/records.ts'
import { composeView, type ViewPart } from '../mod/core/start-view.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCommand } from '../mod/events/command.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { answersTexts } from '../mod/text/answers.ts'
import { awayTexts } from '../mod/text/away.ts'
import { folderTexts } from '../mod/text/folder.ts'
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

/** The ledger's lines, each an open entry with the next number. */
const ledgerOf = (entries: readonly { kind: string; text: string; holder: string; agent?: string; item?: string; trigger?: string; ruling?: number; from?: string }[]): string =>
  entries.map((entry, index) => `${JSON.stringify({ ...entry, id: `L-${String(index + 1)}`, at, event: 'open' })}\n`).join('')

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

test('a page that waits for answers is named behind the questions to the person', async () => {
  const items = [{ number: 1, question: 'Which colour?', kind: 'approve', entry: 'L-1' }]
  const asked = { format: 1, page: 'k3f2', session: 'shop-1', link: null, rounds: [{ round: 1, at, state: 'waiting', items }] }
  const path = `${shop}/asked/k3f2.json`
  const { text } = await begin(
    engineOf({
      [`${shop}/work.json`]: recordOf({ sessions: [session()] }),
      [`${shop}/ledger/0001.jsonl`]: ledgerOf([{ kind: 'question', text: 'Which colour?', holder: 'person' }]),
      [path]: JSON.stringify(asked),
    }),
  )
  expect(viewIn(text)).toContain(
    `- L-1 (question): "Which colour?"\n${answersTexts.waits({ page: 'k3f2', round: 1, count: 1, link: null, path })}`,
  )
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

test('of a session that stopped the view names what waits, who was cut off and what was left, each once and in its place', async () => {
  const finding = { kind: 'finding', text: 'The till is slow', holder: 'coordinator' }
  // Nothing the person has to do, since they decided on it.
  const stand = { kind: 'finding', text: 'The sign is grey', holder: 'person', ruling: 1 }
  const view = async (...more: readonly (typeof finding & { ruling?: number })[]) => {
    const { text } = await begin(
      engineOf({
        [`${shop}/work.json`]: recordOf({ sessions: [session()] }),
        [`${shop}/ledger/0001.jsonl`]: ledgerOf([
          { kind: 'claim', text: 'src/till.ts', holder: 'S1-BUILD' },
          { kind: 'step', text: 'Pay the invoice', holder: 'person' },
          { kind: 'question', text: 'Which colour?', holder: 'person' },
          { kind: 'dispatch', text: 'Send CHECK-3', holder: 'coordinator', agent: 'CHECK-3', trigger: 'reset' },
          { kind: 'message', text: 'Look again', holder: 'coordinator', agent: 'CHECK', trigger: 'go-on' },
          { kind: 'action', text: 'Turn on the lights', holder: 'coordinator' },
          ...more,
        ]),
        ...agentFiles('a1', 'CHECK', { job: 'check', state: 'reported', report: `${shop}/reports/CHECK.1.md` }),
        ...agentFiles('a2', 'CHECK-2', { job: 'check', state: 'running' }),
      }),
    )
    return viewIn(text)
  }
  const before = [
    startViewTexts.began(at),
    workTexts.helpers('shop', [{ name: 'CHECK-2', dispatchedAt: at }]),
    startViewTexts.persons,
    '- L-2 (step): "Pay the invoice"',
    '- L-3 (question): "Which colour?"',
  ]
  const held = 'These agents wait to go out: CHECK-3, CHECK. Where this answer says to make one of these calls again, make it now. Otherwise orchestra names each once it may go out.'
  expect((await view(finding, stand)).split('\n')).toEqual([
    ...before,
    startViewTexts.undecided,
    '- L-7 (finding, Claude has it): "The till is slow"',
    statusTexts.letStand,
    '- L-8 (finding): "The sign is grey"',
    held,
  ])
  // What would pass 2,000 bytes is a number, and so is much that the person let stand, however much room there is.
  const full = await view(...Array.from({ length: 40 }, () => finding), ...Array.from({ length: 6 }, () => stand))
  expect(bytes(full)).toBeLessThan(2001)
  expect(full.split('\n')).toEqual([
    ...before,
    `${startViewTexts.undecided} 40, named in ${shop}/ledger.`,
    `${statusTexts.letStand} 6, named in ${shop}/ledger.`,
    held,
  ])
})

test('what changed after the work began is told apart from what the person had changed before', async () => {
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
  commit('/shop/a.ts', 'two\n')
  for (const name of ['till.ts', 'sign.ts', 'new/one.ts', 'a.ts', 'old.ts']) files.set(`/shop/${name}`, 'three\n')
  const { text } = await begin(project)
  expect(text).toContain(folderTexts.halfMade(['a.ts', 'till.ts', 'new/', 'old.ts']))
  // Without `HEAD` it would hide what the person has staged, which a commit by the file's path takes along.
  expect(text).toContain('Look with `git diff HEAD`, ')
  expect(text).toContain('no Git commit yet: "sign.ts". "Shall I build this?" says')
  expect(text).toContain(folderTexts.mixed(['sign.ts']))
  // New work would carry them to its own branch, where they counted as the person's.
  const beside = (await begin(project, { new: true })).text
  expect(beside).toContain(folderTexts.halfMadeOf('shop', 'shop-1', ['a.ts', 'till.ts', 'new/', 'old.ts']))
  expect(beside).toContain('no Git commit yet: "sign.ts". "Shall I build this?" says')
})

test("where begin did not lift the person's stop the view opens with it, and where it did the view is silent", async () => {
  const files = {
    [held]: JSON.stringify({ conversation: me, title: null, work: 'shop' }),
    [`${shop}/work.json`]: recordOf({ sessions: [session({ stoppedAt: at })] }),
  }
  const view = viewIn((await begin(engineOf(files), {}, false)).text)
  expect(view).toStartWith(startViewTexts.stopStands)
  expect((await begin(engineOf(files))).text).not.toContain(startViewTexts.stopStands)
})

test('the set-up that a start puts first is not noted as one the person typed', async () => {
  const folder = engineOf({})
  expect((await begin(folder)).text).toContain(setUpTexts.due)
  expect(folder.state.get('typedStart')).toEqual({ page: 'start', turnId: 'one' })
})

test('begin says where the files of each work stand that waits and is not gone on with', async () => {
  const till = `${data}/till`
  const works = {
    [`${shop}/work.json`]: recordOf({ sessions: [session(inOther)] }),
    [`${till}/work.json`]: JSON.stringify({ ...recorded, name: 'till', sessions: [session({ ...inOther, name: 'till-1' })] }),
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
  const files = { [`${shop}/work.json`]: recordOf({ sessions: [session(inOther)] }) }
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
