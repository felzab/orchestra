// A change of a file that the coordinator makes itself, which is refused once another conversation has taken the folder.
import type { EngineInterface, ToolCallInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/records.ts'
import { answerFileCall } from '../mod/events/edits.ts'
import { takePrompt } from '../mod/events/turn.ts'
import { takeoverStrings } from '../mod/text/takeover.ts'
import {
  data,
  faultsIn,
  held,
  inProject,
  makeCaller,
  me,
  recorded,
  run,
  shownIn,
  worked
} from './caller.ts'

const shop = `${data}/shop`

/** A project with git in which this conversation holds the work `shop`. */
function holding() {
  const one = inProject(makeCaller(worked(me)))
  one.state.set('offered', true)
  one.state.set('heldWork', 'shop')
  const toModel: unknown[] = []
  const append = (given: unknown) => Promise.resolve(toModel.push(given))
  const $ = {
    ...one.$,
    agent: { list: () => Promise.resolve([]) },
    session: { ...one.$.session, append },
  } as unknown as EngineInterface
  const takeOver = () =>
    one.files.set(held, JSON.stringify({ conversation: 'other', title: 'Booking 2', work: 'shop' }))
  return { ...one, $, toModel, takeOver }
}

type Holding = ReturnType<typeof holding>

/** Changes the file as the coordinator, and gives the refusal, or `null` where the file changed. */
async function change({ $ }: Holding, path: string): Promise<string | null> {
  const e = { tool: 'Edit', tool_use_id: 'u1', file_path: path }
  const goOn = async () => {
    await $.fs.write(path, 'changed')
    return { result: 'done' }
  }
  const { deny = null } = await answerFileCall($, e as unknown as ToolCallInput, { ...run, goOn })
  return deny
}

test('once another conversation has taken the folder, the change under way is refused with where the work goes on, and no later one', async () => {
  for (const moment of ['before the change', 'while it is judged'] as const) {
    const one = holding()
    if (moment === 'before the change') {
      one.takeOver()
      // A file that is not the project's is no change of the work.
      expect([await change(one, '/tmp/scratch.md'), shownIn(one)]).toEqual([null, []])
    } else {
      const { stat } = one.$.fs
      one.$.fs.stat = async (path) => {
        if (path === '/shop/a.txt') one.takeOver()
        return stat(path)
      }
    }
    const sentence = takeoverStrings.goesOn('Booking 2')
    expect([moment, await change(one, '/shop/a.txt')]).toEqual([moment, `Orchestra refused "Edit". ${sentence}`])
    expect([one.files.get('/shop/a.txt'), shownIn(one), one.toModel.length]).toEqual(['', [sentence], 1])

    expect([moment, await change(one, '/shop/a.txt')]).toEqual([moment, null])
    expect([one.files.get('/shop/a.txt'), shownIn(one)]).toEqual(['changed', [sentence]])
    expect(faultsIn(one)).toEqual([])
  }
})

test('a conversation whose work or session has ended, or that never held one, takes a prompt and changes a file without a word', async () => {
  const at = recorded.createdAt
  const sessions = recorded.sessions.map((session) => ({ ...session, end: at }))
  for (const [label, record, isTaken] of [
    ['its session ended', { sessions }, false],
    ['its work ended, and another conversation works here', { sessions, end: { at, how: 'done' } }, true],
    ['no work', null, true],
  ] as const) {
    const one = holding()
    if (record === null) one.state.clear()
    else one.files.set(`${shop}/work.json`, JSON.stringify({ ...recorded, ...record } satisfies Work))
    if (isTaken) one.takeOver()
    await takePrompt(one.$, { text: 'go on', wait: false, origin: { kind: 'composer' } }, run)
    expect([label, await change(one, '/shop/a.txt')]).toEqual([label, null])
    expect([label, shownIn(one), one.toModel]).toEqual([label, [], []])
  }
})
