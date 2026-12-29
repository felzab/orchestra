// The title of a conversation: which one it gets, that it is set once, and what is kept of it.
import { expect, test } from 'claude-code/testing'
import type { Held, Work } from '../mod/core/records.ts'
import type { Call } from '../mod/core/types.ts'
import { takeUp } from '../mod/events/session.ts'
import { titleOf } from '../mod/events/title.ts'
import { settleFolder, takeFolder } from '../mod/io/holder.ts'
import { makeScope } from '../mod/io/scope.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { answerFrom, at, data, faultsIn, held, makeCaller, me, run, sessionRecord, started, worked, workRecord } from './caller.ts'
import { loadLimit, standIn } from './engine.ts'

const shop = `${data}/shop/work.json`

/** One window of Claude Code, which hands each prompt the title that stands and keeps the one the answer sets. */
function openWindow() {
  const engine = makeCaller()
  let conversation = 'one'
  let title: string | undefined
  const $ = standIn(engine.$, { session: { id: () => Promise.resolve(conversation) } })
  const join = async (): Promise<void> => {
    await takeFolder($, await makeScope($, run), 'shop')
  }
  const steps: Readonly<Record<string, (word: string) => unknown>> = {
    /** Begins the next session of the work, as `open` does. */
    open: async () => {
      const text = engine.files.get(shop)
      const { sessions } = text === undefined ? { sessions: [] } : (JSON.parse(text) as Work)
      const number = sessions.length + 1
      const added = sessionRecord({ number, name: `shop-${String(number)}`, conversations: [{ id: conversation, title: null, since: at }] })
      engine.files.set(shop, JSON.stringify(workRecord({ sessions: [...sessions.map((one) => ({ ...one, end: at })), added] })))
      await join()
    },
    join,
    prompt: async () => {
      title = (await titleOf($, title === undefined ? {} : { session_title: title }, run)) ?? title
    },
    type: (word) => (title = word),
    clear: (id) => {
      conversation = id
      engine.state.clear()
    },
    /** The same conversation in a new process, to which its transcript gives the work back. */
    restart: async () => {
      engine.state.clear()
      engine.state.set('heldWork', await takeUp($, await makeScope($, run), 'shop'))
    },
  }
  const go = async (path: string): Promise<string | undefined> => {
    for (const step of path.split(', ')) {
      const [name = '', word = ''] = step.split(' ')
      const take = steps[name]
      if (take === undefined) throw new Error(`no such step: ${name}`)
      await take(word)
    }
    return title
  }
  return { ...engine, $, go }
}

test('a conversation gets the name of its session at its first prompt there, and none after it', async () => {
  const cases: readonly (readonly [string, string | undefined])[] = [
    ['prompt', undefined],
    ['open, prompt', 'shop-1'],
    // Whatever stood there, since the desktop app's own title looks like one the person typed
    ['type mine, open, prompt', 'shop-1'],
    ['open, prompt, type mine, prompt, prompt', 'mine'],
    ['open, prompt, type mine, join, prompt', 'mine'],
    ['open, restart, prompt', 'shop-1'],
    ['open, prompt, type mine, restart, prompt', 'mine'],
    // Each further conversation of the session, and the first one come back
    ['open, prompt, clear two, prompt', 'shop-1'],
    ['open, prompt, clear two, join, prompt', 'shop-1 (c)'],
    ['open, prompt, clear two, join, prompt, clear three, join, prompt', 'shop-1 (c2)'],
    ['open, prompt, clear two, join, prompt, type mine, clear one, join, prompt', 'mine'],
    // The next session of the work
    ['open, prompt, open, prompt', 'shop-2'],
  ]
  for (const [path, title] of cases) expect([path, await openWindow().go(path)]).toEqual([path, title])
})

test('a title is set only once both files hold it, and a later prompt writes nothing', async () => {
  const window = openWindow()
  await window.go('open')
  const { $, files, steps, holdFile } = window
  for (const path of [held, shop]) {
    holdFile(path, 'EPERM', 1000)
    await expect(titleOf($, {}, run)).rejects.toThrow('held')
    holdFile(path, 'EPERM', 0)
  }
  expect(await titleOf($, {}, run)).toBe('shop-1')
  expect((JSON.parse(files.get(shop) ?? '') as Work).sessions[0]?.conversations).toEqual([{ id: 'one', title: 'shop-1', since: at }])

  steps.length = 0
  expect(await titleOf($, { session_title: 'shop-1' }, run)).toBeNull()
  expect(steps).toEqual([])
})

test('that prompts reach this event is noted for `away`, in a chat without a work too, and an agent gets no title', async () => {
  const { $, state } = openWindow()
  await titleOf($, { agent_id: 'a1' }, run)
  expect(state.get('hearsClassic')).toBeUndefined()
  await titleOf($, {}, run)
  expect(state.get('hearsClassic')).toBe(true)
})

test('the title in force is kept without its secrets, and another conversation is told it', async () => {
  const window = openWindow()
  const { $, files } = window
  const title = (): string | null => (JSON.parse(files.get(held) ?? '') as Held).title
  await window.go('open, prompt')
  expect(title()).toBe('shop-1')

  const place = { ...(await makeScope($, run)).place, conversation: 'another' }
  const call = { ...(await makeScope($, run)), place, isTyped: true } as unknown as Call
  expect(await settleFolder($, call, { kind: 'here' })).toMatchObject({
    note: expect.stringContaining("'shop' was last worked on in the conversation 'shop-1'") as unknown,
  })

  const key = `ghp_${'a1'.repeat(18)}`
  await window.go(`type deploy:${key}, prompt`)
  expect(title()).toBe(`deploy:${secretStrings.removed}`)
  expect([...files.values()].filter((text) => text.includes(key))).toEqual([])

  const other = JSON.stringify({ conversation: 'another', title: null, work: 'shop' })
  files.set(held, other)
  await window.go('type mine, prompt')
  expect(files.get(held)).toBe(other)
})

test('the mod gives the title with the answer to the first prompt alone', { timeoutMs: loadLimit }, async ($, on) => {
  const engine = makeCaller(worked(me))
  answerFrom(engine, on)
  on('classic.UserPromptSubmit', () => ({ additionalContext: ['from beneath'] }))
  await $.session.start(started)
  const beneath = { additionalContext: ['from beneath'] }
  expect(await $.classic.UserPromptSubmit({ prompt: 'go on' })).toEqual({ ...beneath, sessionTitle: 'shop-1' })
  expect(await $.classic.UserPromptSubmit({ prompt: 'go on', session_title: 'mine' })).toEqual(beneath)
  expect(faultsIn(engine)).toEqual([])
})
