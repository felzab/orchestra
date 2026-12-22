// The list of what ended works left: which folder it stands in, and who still answers where git cannot say.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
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
  const { $, made, files: standing } = inProject(makeCaller({ files }), main)
  if (folder !== main) made.run(main, ['worktree', 'add', '-b', 'till', folder])
  const session = { ...$.session, root: () => Promise.resolve(folder) }
  const own = { ...$, session, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface
  const call = (operation: string, $ = own) =>
    answerCall($, makeRegistry($), callOf(operation, 'coordinator'), { ...run })
  return { $: own, call, damaged: `${list}/cut.json`, files: standing }
}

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
