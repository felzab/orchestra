// The list of what ended works left: which folder it stands in, and who still answers where git cannot say.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { callOf, data, inProject, makeCaller, recorded, run } from './caller.ts'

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
async function conversationIn(folder: string, main: string) {
  const list = `${data}/waiting/${await keyOf(main)}`
  const files = { [`${main}/a.txt`]: '', [`${list}/old-L-1.json`]: JSON.stringify(left), [`${list}/cut.json`]: '{"cut' }
  const { $, made } = inProject(makeCaller({ files }), main)
  if (folder !== main) made.run(main, ['worktree', 'add', '-b', 'till', folder])
  const session = { ...$.session, root: () => Promise.resolve(folder) }
  const own = { ...$, session, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface
  const call = (operation: string, $ = own) =>
    answerCall($, makeRegistry($), callOf(operation, 'coordinator'), { ...run })
  return { $: own, call, damaged: `${list}/cut.json` }
}

test('a linked worktree and its main checkout have one list, for the status and for what cannot be read', async () => {
  for (const folder of ['/one', '/trees/till']) {
    const { call, damaged } = await conversationIn(folder, '/one')
    const { text } = await call('status')
    expect([folder, text]).toEqual([folder, expect.stringContaining('"Ask for the logo"')])
    expect([folder, text]).toEqual([folder, expect.stringContaining(`${damaged} cannot be read`)])
  }
})

test('where git refuses the folder, begin answers all the same', async () => {
  // A folder no other case has, since a process keeps the main checkout of each.
  const { $, call } = await conversationIn('/shut', '/shut')
  const refusal = { exitCode: 128, stdout: '', stderr: 'fatal: detected dubious ownership' }
  const refused = { ...$, process: { run: () => Promise.resolve(refusal) } } as unknown as EngineInterface
  const { text, exitCode } = await call('begin', refused)
  expect(exitCode).toBe(0)
  expect(text).toContain('> fatal: detected dubious ownership')
})
