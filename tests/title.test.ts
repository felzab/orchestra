// The title of a conversation: which one it gets, when it is set, and that one the person gave stays.
import { expect, mock, test } from 'claude-code/testing'
import type { Held, Work } from '../mod/core/records.ts'
import type { Call } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { noteTitleEnd, titleOf } from '../mod/events/title.ts'
import { settleFolder, takeFolder } from '../mod/io/holder.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { answerFrom, data, faultsIn, held, makeCaller, me, recorded, run, worked } from './caller.ts'
import { loadLimit } from './engine.ts'

const fileOf = (work: string): string => `${data}/${work}/work.json`

/** One window of Claude Code, which hands each prompt the title that stands and keeps the one the answer sets. */
function openWindow() {
  // Another test may have left the title of its last conversation.
  noteTitleEnd(me, 'other')
  const engine = makeCaller()
  let conversation = 'one'
  let ids = 1
  let title: string | undefined
  // The two files Claude Code keeps of a conversation, whose first prompt was sent at `sent`.
  const sent = Date.UTC(2026, 0, 2, 3, 0, 0)
  const transcript = (): string => `/home/ada/.claude/projects/shop/${conversation}.jsonl`
  const rows = (): string => engine.files.get(transcript()) ?? ''
  const titleRow = (word: string): string => `${JSON.stringify({ type: 'custom-title', customTitle: word })}\n`
  const promptRow = `${JSON.stringify({ type: 'user', timestamp: new Date(sent).toISOString() })}\n`
  /** Sets the title as the desktop app does, both its own and one the person types in it. */
  const setInApp = (word: string, seconds: number, by = 'host'): void => {
    title = word
    const at = new Date(sent + seconds * 1000).toISOString()
    engine.files.set(transcript(), (rows() === '' ? promptRow : rows()) + titleRow(word))
    engine.files.set(transcript().replace('.jsonl', '/custom-title.json'), JSON.stringify({ customTitle: word, by, at }))
  }
  const session = { ...engine.$.session, id: () => Promise.resolve(conversation) }
  const $ = { ...engine.$, session }

  const take = async (work: string): Promise<void> => {
    await takeFolder($, await makeScope($, run), work)
  }
  const next = (): void => {
    ids += 1
    conversation = `conversation-${String(ids)}`
    engine.state.clear()
  }
  /** Begins the next session of a work, as `open` does. */
  const open = async (name: string): Promise<void> => {
    const text = engine.files.get(fileOf(name))
    const work = text === undefined ? { ...recorded, name, sessions: [] } : (JSON.parse(text) as Work)
    const [first] = recorded.sessions
    const number = work.sessions.length + 1
    const since = recorded.createdAt
    const conversations = [{ id: conversation, title: null, since }]
    const added = { ...first, number, name: `${name}-${String(number)}`, conversations }
    const sessions = [...work.sessions.map((one) => ({ ...one, end: since })), added]
    engine.files.set(fileOf(name), JSON.stringify({ ...work, sessions }))
    await take(name)
  }
  const steps: Readonly<Record<string, (word: string) => unknown>> = {
    open,
    join: take,
    prompt: async () => {
      const shown = title === undefined ? {} : { session_title: title }
      title = (await titleOf($, { ...shown, transcript_path: transcript() }, run)) ?? title
    },
    type: (word) => (title = word),
    app: (word) => {
      setInApp(word, 0.7)
    },
    // Typed in the app as fast as anybody did, and within the first minute.
    typeAtOnce: (word) => {
      setInApp(word, 1.4)
    },
    // Where the app was slower than the person, or made none.
    typeFirst: (word) => {
      setInApp(word, 2.1)
    },
    typeSoon: (word) => {
      setInApp(word, 50)
    },
    // Set by something else than the app, as by a name given where the conversation was started.
    named: (word) => {
      setInApp(word, 0, 'remote')
    },
    clear: () => {
      noteTitleEnd(conversation, 'clear')
      next()
      if (title === undefined) return
      engine.files.set(transcript(), titleRow(title) + promptRow)
      setInApp(title, 0.7)
    },
    // The same title in a conversation nothing links to the last one.
    new: () => {
      noteTitleEnd(me, 'other')
      next()
    },
    // The same conversation in a new process. The start of the mod finds the work it holds.
    restart: () => {
      noteTitleEnd(me, 'other')
    },
    // Back in the first conversation, whose own title stands there.
    back: () => {
      noteTitleEnd(me, 'resume')
      conversation = 'one'
      title = 'shop-1'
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

test('a conversation bears the name of its session, and a title the person gave stays', async () => {
  const cases: readonly (readonly [string, string])[] = [
    // The name
    ['open shop, prompt', 'shop-1'],
    ['open shop, prompt, open shop, prompt', 'shop-2'],
    ['open shop, prompt, clear, join shop, prompt', 'shop-1 (c)'],
    ['open shop, prompt, clear, join shop, prompt, clear, join shop, prompt', 'shop-1 (c2)'],
    ['open shop, prompt, clear, join shop, prompt, back, join shop, prompt', 'shop-1'],
    // Orchestra's own title is replaced
    ['open shop, prompt, open cart, prompt', 'cart-1'],
    ['open shop, prompt, open cart, prompt, open toy, restart, prompt', 'toy-1'],
    ['open shop, prompt, clear, prompt, clear, open shop, prompt', 'shop-2'],
    ['open shop, prompt, open cart, prompt, join shop, prompt, restart, open toy, prompt', 'toy-1'],
    // Also where a new process was cleared before any prompt of its conversation
    ['open shop, prompt, restart, clear, clear, join shop, prompt', 'shop-1 (c)'],
    // The person's stays
    ['open shop, type mine, prompt, prompt', 'mine'],
    ['open shop, prompt, type mine, clear, join shop, prompt', 'mine'],
    ['open shop, prompt, type mine, prompt, clear, open shop, prompt', 'mine'],
    ['open shop, prompt, clear, join shop, prompt, type shop-1, prompt', 'shop-1'],
    ['open shop, prompt, new, open shop, prompt', 'shop-1'],
    // Also the old one, typed back after another was seen
    ['open shop, prompt, type mine, prompt, type shop-1, open shop, prompt', 'shop-1'],
    ['open shop, prompt, type mine, prompt, restart, type shop-1, open shop, prompt', 'shop-1'],
    ['open shop, prompt, open shop, prompt, type mine, prompt, restart, type shop-1, open shop, prompt', 'shop-1'],
    ['open shop, prompt, open cart, prompt, type mine, prompt, restart, type shop-1, open toy, prompt', 'shop-1'],
    ['open shop, prompt, clear, type mine, prompt, type shop-1, open shop, prompt', 'shop-1'],
    ['app start, typeSoon start, open shop, prompt', 'start'],
    // The one the desktop app made by itself gives way, also where the person typed the same in another conversation
    ['app start, prompt, open shop, prompt', 'shop-1'],
    ['app start, prompt, open shop, restart, prompt, open shop, prompt', 'shop-2'],
    // One the person typed in the app stays, however soon it came
    ['app start, typeAtOnce mine, open shop, prompt, prompt', 'mine'],
    ['app start, prompt, typeSoon mine, open shop, prompt', 'mine'],
    ['app start, open shop, prompt, typeSoon mine, prompt, restart, prompt', 'mine'],
    // Also where the app made none, and where a clear took it over
    ['typeFirst mine, open shop, prompt', 'mine'],
    ['typeSoon mine, open shop, prompt', 'mine'],
    ['named mine, open shop, prompt', 'mine'],
    ['app start, typeAtOnce mine, clear, open shop, prompt', 'mine'],
  ]
  for (const [path, title] of cases) expect([path, await openWindow().go(path)]).toEqual([path, title])
})

test('a title is set only once it is recorded, and a later prompt writes nothing', async () => {
  const window = openWindow()
  await window.go('open shop')
  const { $, files, steps, holdFile } = window
  const titles = (): unknown =>
    (JSON.parse(files.get(fileOf('shop')) ?? '') as Work).sessions[0]?.conversations.map(({ title }) => title)

  holdFile(fileOf('shop'), 'EPERM', 1000)
  expect([await titleOf($, {}, run), titles(), faultsIn(window).length]).toEqual([null, [null], 1])
  holdFile(fileOf('shop'), 'EPERM', 0)
  // The folder's file is of less weight: the title it could not take is set all the same.
  holdFile(held, 'EPERM', 1000)
  expect([await titleOf($, {}, run), titles(), faultsIn(window).length]).toEqual(['shop-1', ['shop-1'], 2])
  holdFile(held, 'EPERM', 0)
  await titleOf($, { session_title: 'shop-1' }, run)

  steps.length = 0
  expect(await titleOf($, { session_title: 'shop-1' }, run)).toBeNull()
  // A process that ended between the write and the answer leaves a record of a title nobody saw.
  expect(await titleOf($, {}, run)).toBe('shop-1')
  // A title is the conversation's and no agent's.
  expect(await titleOf($, { agent_id: 'a1' }, run)).toBeNull()
  expect(steps).toEqual([])
})

test('that prompts reach this event is noted for `away`, in a chat without a work too', async () => {
  const { $, state } = openWindow()
  await titleOf($, { agent_id: 'a1' }, run)
  expect(state.get('hearsClassic')).toBeUndefined()
  await titleOf($, {}, run)
  expect(state.get('hearsClassic')).toBe(true)
})

test("the folder's file bears the title in force without its secrets, and another conversation is told it", async () => {
  const window = openWindow()
  const { $, files } = window
  const title = (): string | null => (JSON.parse(files.get(held) ?? '') as Held).title
  await window.go('open shop, prompt')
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
  await window.go('prompt')
  expect(files.get(held)).toBe(other)
})

test('the mod gives the title with the answer to a prompt, and forgets it where another conversation is resumed', { timeoutMs: loadLimit }, async ($, on) => {
  noteTitleEnd(me, 'other')
  const since = recorded.createdAt
  const conversations = [{ id: me, title: null, since }]
  const engine = makeCaller(worked(me, { conversations }))
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now: Date.UTC(2026, 0, 2, 3, 4, 5) })
  on('classic.UserPromptSubmit', () => ({ additionalContext: ['from beneath'] }))
  await $.session.start({ cwd: '/shop', surface: null, isInteractive: true })
  expect(await $.classic.UserPromptSubmit({ prompt: 'go on' })).toEqual({
    additionalContext: ['from beneath'],
    sessionTitle: 'shop-1',
  })

  await $.session.end({ reason: 'resume', sessionId: me, resume: { id: me } })
  // The record as of a conversation in which orchestra has set no title yet.
  for (const [path, text] of Object.entries(worked(me, { name: 'shop-2', conversations }).files ?? {})) {
    engine.files.set(path, text)
  }
  expect(await $.classic.UserPromptSubmit({ prompt: 'go on', session_title: 'shop-1' })).toEqual({
    additionalContext: ['from beneath'],
  })
})
