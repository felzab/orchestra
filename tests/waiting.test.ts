// The list of what ended works left: which folder it stands in, who still answers where git cannot say, what a work that
// ends puts there, and how an entry leaves it.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { EndFacts, JsonObject } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { answerCall } from '../mod/ops/do.ts'
import { leaveForProject } from '../mod/ops/end-waiting.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { endWaitingTexts } from '../mod/text/end-waiting.ts'
import { judgeTexts } from '../mod/text/judge.ts'
import { settleTexts } from '../mod/text/settle.ts'
import { callOf, data, faultsIn, inProject, makeCaller, me, recorded, run } from './caller.ts'

const left = {
  id: 'L-1',
  at: recorded.createdAt,
  kind: 'action',
  text: 'Ask for the logo',
  holder: 'person',
  trigger: null,
  work: 'old',
  movedAt: recorded.createdAt,
}

/** A conversation in `folder`, which is made a linked worktree of `main` where it is another one. */
async function conversationIn(folder: string, main: string, more: Readonly<Record<string, string>> = {}) {
  const list = `${data}/waiting/${await keyOf(main)}`
  const files = { [`${main}/a.txt`]: '', [`${list}/old-L-1.json`]: JSON.stringify(left), [`${list}/cut.json`]: '{"cut', ...more }
  const engine = inProject(makeCaller({ files }), main)
  const { $, made, files: standing } = engine
  if (folder !== main) made.run(main, ['worktree', 'add', '-b', 'till', folder])
  const session = { ...$.session, root: () => Promise.resolve(folder), surfaces: () => Promise.resolve([]) }
  const own = { ...$, session, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface
  const call = (operation: string, $ = own, input: JsonObject = {}) =>
    answerCall($, makeRegistry($), callOf(operation, 'coordinator', input), { ...run })
  const listed = () =>
    [...standing.keys()].filter((path) => path.startsWith(`${list}/`)).map((path) => path.slice(list.length + 1))
  return { ...engine, $: own, call, list, listed, damaged: `${list}/cut.json` }
}

const open = (id: string, kind: string, holder: string, more: object = {}) => ({
  ...{ id, at: left.at, event: 'open', kind, text: `The ${kind} of ${holder}.`, holder, ...more },
})
const ledger = `${data}/shop/ledger/0001.jsonl`
const session = { ...recorded.sessions[0], conversations: [{ id: me, title: null, since: left.at }] }

/** The files of the work `shop`, which this conversation has at work in `folder`, with these entries open. */
const shopIn = async (folder: string, entries: readonly object[]): Promise<Record<string, string>> => ({
  [`${data}/held/${await keyOf(folder)}.json`]: JSON.stringify({ conversation: me, title: null, work: 'shop' }),
  [`${data}/shop/work.json`]: JSON.stringify({ ...recorded, workspace: folder, sessions: [session] }),
  [`${data}/shop/request.md`]: '',
  [ledger]: entries.map((entry) => `${JSON.stringify(entry)}\n`).join(''),
})

test('a linked worktree and its main checkout have one list, for the status and for what cannot be read', async () => {
  for (const folder of ['/one', '/trees/till']) {
    const { call, damaged } = await conversationIn(folder, '/one')
    const { text } = await call('status')
    expect([folder, text]).toEqual([folder, expect.stringContaining('"Ask for the logo"')])
    expect([folder, text]).toEqual([folder, expect.stringContaining(`${damaged} cannot be read`)])
  }
})

test('where git refuses the folder, status shows all else that waits, and begin answers all the same', async () => {
  const entry = { event: 'open', id: 'L-1', at: left.at, kind: 'question', text: 'Which colour?', holder: 'person', trigger: null }
  // A folder no other case has, since a process keeps the main checkout of each.
  const { $, call, files } = await conversationIn('/shut', '/shut', {
    [`${data}/held/${await keyOf('/shut')}.json`]: JSON.stringify({ conversation: me, title: null, work: 'shop' }),
    [`${data}/shop/work.json`]: JSON.stringify({ ...recorded, workspace: '/shut' }),
    [`${data}/shop/ledger/0001.jsonl`]: `${JSON.stringify(entry)}\n`,
  })
  const refusal = { exitCode: 128, stdout: '', stderr: 'fatal: detected dubious ownership\nadd an exception\n' }
  const refused = { ...$, process: { run: () => Promise.resolve(refusal) } } as unknown as EngineInterface
  const status = await call('status', refused)
  expect(status.text).toContain('"Which colour?"')
  expect(status.text).toContain(
    '- Not known: what ended works left for this project (fatal: detected dubious ownership add an exception)',
  )
  expect(faultsIn({ files })).toEqual([])

  const { text, exitCode } = await call('begin', refused)
  expect(exitCode).toBe(0)
  expect(text).toContain('> fatal: detected dubious ownership')
})

test('what a work leaves is one file each, and any conversation of the project closes one there and in its ledger', async () => {
  const entries = [
    open('L-1', 'finding', 'coordinator', { class: 'minor' }),
    open('L-2', 'claim', 'S1-BUILD'),
    open('L-3', 'question', 'coordinator', { agent: 'S1-BUILD' }),
    open('L-4', 'question', 'person', { options: ['Red', 'Blue'], recommended: 'Red' }),
    open('L-5', 'step', 'person'),
    open('L-6', 'upstream', 'https://example.org/issues/7'),
    open('L-7', 'action', 'coordinator', { trigger: 'reset' }),
    open('L-8', 'dispatch', 'coordinator', { trigger: 'slot', agent: 'CART' }),
    // What a reader of the plan proposed is over with it, and what else it found is not.
    open('L-9', 'finding', 'coordinator', { class: 'optional', from: 'shop-1-SAVINGS-READ-PLAN 1 F1' }),
    open('L-10', 'finding', 'coordinator', { text: `${judgeTexts.openAgain('L-2')}A value is open.`, from: 'shop-1-SAVINGS-READ-PLAN 1 B1' }),
  ]
  const { $, call, list, listed, files, holdFile } = await conversationIn('/trees/left', '/kept', {
    ...(await shopIn('/trees/left', entries)),
    [`${data}/shop/plan.json`]: '{"format":1,"sessions":[]}',
    // Another conversation is at work on another work in the main checkout.
    [`${data}/held/${await keyOf('/kept')}.json`]: JSON.stringify({ conversation: 'other', title: null, work: 'cart' }),
    [`${data}/cart/work.json`]: JSON.stringify({ ...recorded, name: 'cart', workspace: '/kept' }),
  })
  // The person ends it before what is small was mended.
  const ended = await call('end', undefined, { endsWork: 'Stop here.' })
  // The message names no name of the list, which the full version does.
  expect([ended.exitCode, ended.text.match(/shop-L-\d+/g)]).toEqual([0, null])
  const whole = files.get(`${data}/shop/handbacks/shop-1.md`) ?? ''
  expect([...new Set(whole.match(/shop-L-\d+/g))].sort()).toEqual(['shop-L-1', 'shop-L-10', 'shop-L-4', 'shop-L-5', 'shop-L-6'])
  // Another work left an entry of the same id before.
  const all = ['cut.json', 'old-L-1.json', 'shop-L-1.json', 'shop-L-10.json', 'shop-L-4.json', 'shop-L-5.json', 'shop-L-6.json']
  expect(listed().sort()).toEqual(all)
  const question = { kind: 'question', work: 'shop', options: ['Red', 'Blue'] }
  expect(JSON.parse(files.get(`${list}/shop-L-4.json`) ?? '')).toMatchObject(question)

  // It held the work before, so its own look at the folder would bar every write into the folder of a work.
  const there = { ...$, session: { ...$.session, root: () => Promise.resolve('/kept') } }
  const close = (...closes: readonly string[]) =>
    call('settle', there, { close: closes.map((id) => ({ id, how: 'moot', evidence: 'It is gone.' })) })
  const before = files.get(ledger)
  const unknown = await close('shop-L-1', 'shop-L-9')
  expect([unknown.exitCode, unknown.text]).toEqual([1, expect.stringContaining(settleTexts.notLeft('shop-L-9'))])
  expect([listed().sort(), files.get(ledger)]).toEqual([all, before])
  const bare = await call('settle', there, { close: [{ id: 'shop-L-1', how: 'moot' }] })
  expect([bare.exitCode, listed().sort()]).toEqual([1, all])
  holdFile(ledger, 'EPERM', 1000)
  expect((await close('shop-L-1')).exitCode).toBe(1)
  expect(listed().sort()).toEqual(all)
  holdFile(ledger, 'EPERM', 0)

  // The record of the work `old` is gone, so its file alone goes.
  expect((await close('shop-L-1', 'old-L-1')).exitCode).toBe(0)
  expect(listed().sort()).toEqual(all.filter((name) => !name.endsWith('-L-1.json')))
  const line = JSON.parse((files.get(ledger) ?? '').trim().split('\n').at(-1) ?? '') as JsonObject
  expect(line).toMatchObject({ id: 'L-1', event: 'close', how: 'moot', evidence: 'It is gone.' })
  const { text } = await call('status', there)
  expect(text).toContain('- shop-L-5: "The step of person."')
  expect(text).not.toContain('"The finding of coordinator."')
  // A start words it for the person.
  expect((await call('begin')).text).toContain('- shop-L-10: "Found again after it had been settled: A value is open."')
})

test('a second end adds what a first one could not write, and nothing is left where a session comes next', async () => {
  const entries = [open('L-1', 'step', 'person'), open('L-2', 'step', 'person')]
  const { $, files, list, listed, holdFile } = await conversationIn('/again', '/again', await shopIn('/again', entries))
  const work = { ...recorded, workspace: '/again' }
  const leave = async (next: object | null) => {
    const call = { ...(await makeScope($, run)), notes: [] }
    return leaveForProject($, { call, work, next } as unknown as EndFacts)
  }
  expect(await leave({ name: 'shop-2' })).toEqual({ text: null, isWhole: true })
  expect(listed()).toEqual(['old-L-1.json', 'cut.json'])

  holdFile(`${list}/shop-L-1.json`, 'EPERM', 1000)
  const half = await leave(null)
  expect(half.isWhole).toBe(false)
  expect(half.text).toStartWith(endWaitingTexts.notLeft(['shop-L-1']))
  const second = files.get(`${list}/shop-L-2.json`)
  expect(second).toBeDefined()
  holdFile(`${list}/shop-L-1.json`, 'EPERM', 0)
  // The handback of a work with a plan names what is left.
  expect((await leave(null)).text).toBe(null)
  expect(files.get(`${list}/shop-L-2.json`)).toBe(second)
  expect(files.has(`${list}/shop-L-1.json`)).toBe(true)
})
