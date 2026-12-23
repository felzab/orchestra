// A change of a file the coordinator makes itself: the line it leaves in the log beforehand, and its refusal once another
// conversation has taken the folder.
import type { EngineInterface, ToolCallInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/records.ts'
import { answerFileCall } from '../mod/events/edits.ts'
import { makeScope } from '../mod/events/session.ts'
import { takePrompt } from '../mod/events/turn.ts'
import { nameChanges, noteListing } from '../mod/io/outside-changes.ts'
import { takeoverStrings } from '../mod/text/takeover.ts'
import {
  agentFiles,
  data,
  faultsIn,
  held,
  inProject,
  makeCaller,
  me,
  recorded,
  run,
  shownIn,
  worked,
} from './caller.ts'

const shop = `${data}/shop`
const log = `${shop}/log/0001.jsonl`

/**
 * A project with git in which this conversation holds the work `shop`, and the agent `a1` of it is S1-BUILD. The home
 * folder `/home/ada` lies at `home`, to which it is a link where that is another.
 */
function holding(home = '/home/ada') {
  const files = Object.entries({ ...worked(me).files, ...agentFiles('a1', 'S1-BUILD') })
  const links: Record<string, string> = home === '/home/ada' ? {} : { '/home/ada': home }
  const placed = Object.fromEntries(files.map(([path, text]) => [path.replace('/home/ada', home), text]))
  const one = inProject(makeCaller({ files: placed, links }))
  one.state.set('offered', true)
  one.state.set('heldWork', 'shop')
  const toModel: unknown[] = []
  const append = (given: unknown) => Promise.resolve(toModel.push(given))
  const $ = {
    ...one.$,
    agent: { list: () => Promise.resolve([]) },
    session: { ...one.$.session, append },
  } as unknown as EngineInterface
  /** The path of each change the log holds. */
  const noted = (): string[] =>
    (one.files.get(log.replace('/home/ada', home)) ?? '')
      .split('\n')
      .filter((line) => line.includes('"ownEdit"'))
      .map((line) => (JSON.parse(line) as { path: string }).path)
  const takeOver = () =>
    one.files.set(held, JSON.stringify({ conversation: 'other', title: 'Booking 2', work: 'shop' }))
  return { ...one, $, toModel, noted, takeOver }
}

type Holding = ReturnType<typeof holding>

/** Changes the file as the coordinator, and gives the refusal, or what the log held at the moment the file changed. */
async function change({ $, noted }: Holding, path: string): Promise<string | readonly string[]> {
  const e = { tool: 'Edit', tool_use_id: 'u1', file_path: path }
  let before: readonly string[] = []
  const goOn = async () => {
    before = noted()
    await $.fs.write(path.startsWith('/') ? path : `/shop/${path}`, 'changed')
    return { result: 'done' }
  }
  const { deny } = await answerFileCall($, e as unknown as ToolCallInput, { ...run, goOn })
  return deny ?? before
}

test("a change of the project or of the work's own documents stands in the log before the file changes, so that no agent's end names it", async () => {
  for (const home of ['/home/ada', '/disk/ada']) {
    const one = holding(home)
    const scope = await makeScope(one.$, run)
    await noteListing(one.$, scope, 'a1')
    const expected: string[] = []
    for (const path of ['a.txt', '/shop/src/new.ts', `${shop}/design/till.md`, `${shop}/specs/shop-2.md`]) {
      expected.push(path === 'a.txt' ? '/shop/a.txt' : path.replace('/home/ada', home))
      expect([home, path, await change(one, path)]).toEqual([home, path, expected])
    }
    expect([home, await nameChanges(one.$, scope, 'a1')]).toEqual([home, null])

    for (const path of ['/tmp/scratch.md', '/shop-2/a.txt', `${shop}/byhand.md`, `${data}/till/design/till.md`]) {
      expect([home, path, await change(one, path)]).toEqual([home, path, expected])
    }
    expect(faultsIn(one)).toEqual([])
  }
})

test('once another conversation has taken the folder, the change under way is refused with where the work goes on, and no later one', async () => {
  for (const moment of ['before the change', 'while it is judged'] as const) {
    const one = holding()
    if (moment === 'before the change') {
      one.takeOver()
      // A file that is not the project's is no change of the work.
      expect([await change(one, '/tmp/scratch.md'), shownIn(one)]).toEqual([[], []])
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

    expect([moment, await change(one, '/shop/a.txt')]).toEqual([moment, []])
    expect([one.files.get('/shop/a.txt'), shownIn(one)]).toEqual(['changed', [sentence]])
    expect(faultsIn(one)).toEqual([])
  }
})

test('a conversation whose work or session has ended, or that never held one, takes a prompt and changes a file without a line and without a word', async () => {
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
    expect([label, await change(one, '/shop/a.txt')]).toEqual([label, []])
    expect([label, one.noted(), shownIn(one), one.toModel]).toEqual([label, [], [], []])
  }
})

test('where the line cannot be written the file changes all the same, and the fault is told', async () => {
  const one = holding()
  one.holdFile(log, 'EPERM', 1000)
  expect(await change(one, '/shop/a.txt')).toEqual([])
  expect(one.files.get('/shop/a.txt')).toBe('changed')
  expect([faultsIn(one).length, shownIn(one).length]).toEqual([1, 1])
})
