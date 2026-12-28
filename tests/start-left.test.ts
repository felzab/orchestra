// What a start says of what was left behind: the project's waiting list, and the lines that stand
// for an operation that broke.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { startViewTexts } from '../mod/text/start-view.ts'
import { statusTexts } from '../mod/text/status.ts'
import { noteByHand } from '../mod/text/work.ts'
import { callOf, data, inProject, makeCaller, recorded, run } from './caller.ts'

const begins =
  ($: EngineInterface) =>
  (input: JsonObject = {}, operation = 'begin'): Promise<Answer> =>
    answerCall($, makeRegistry($), callOf(operation, 'person', input), { ...run })

test('a start lists what ended works left open in the project, in a linked worktree too, and says nothing of an empty list', async () => {
  const entry = { id: 'L-1', at: recorded.createdAt, work: 'old', movedAt: recorded.createdAt }
  const step = { ...entry, kind: 'step', text: 'Ask for the logo', holder: 'person' }
  const fault = { ...entry, id: 'L-2', kind: 'upstream', text: 'It drops a row', holder: 'https://example.com/lib/issues/3' }
  const cases: readonly (readonly [string, string, JsonObject])[] = [
    ['/left', '/left', {}],
    ['/left', '/trees/left', { new: true }],
  ]
  for (const [main, folder, input] of cases) {
    const list = `${data}/waiting/${await keyOf(main)}`
    const files = {
      [`${main}/a.txt`]: '',
      [`${list}/old-L-1.json`]: JSON.stringify(step),
      [`${list}/old-L-2.json`]: JSON.stringify(fault),
      [`${list}/cut.json`]: '{"cut',
    }
    const { $, made, files: standing } = inProject(makeCaller({ root: folder, files }), main)
    if (folder !== main) made.run(main, ['worktree', 'add', '-b', 'till', folder])
    const call = begins({ ...$, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface)
    const { text } = await call(input)
    const [, block = ''] = text.split(`${startViewTexts.leftWaits}\n`)
    expect([folder, block.split('\n\n')[0]?.split('\n')]).toEqual([
      folder,
      [...[step, fault].map(statusTexts.leftEntry), statusTexts.isShort, statusTexts.forPerson],
    ])
    expect([folder, text]).toEqual([folder, expect.stringContaining(`- ${list}/cut.json`)])

    for (const path of [...standing.keys()]) if (path.startsWith(list)) standing.delete(path)
    expect((await call(input)).text).not.toContain(startViewTexts.leftWaits)
  }
})

test('the recipe of each operation that enters a ruling, a ledger entry or a note closes with its line for byhand.md', () => {
  // They enter no ruling, no entry of the ledger and no note.
  const others = ['override']
  const without = makeRegistry(makeCaller().$)
    .operations.filter(({ name, changes }) => changes === 'the work' && !others.includes(name))
    .filter(({ byHand }) => byHand.at(-1) !== noteByHand)
  expect(without.map(({ name }) => name)).toEqual([])
})
