import type { PromptOrigin } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { beginTurn, type Facts, goOnWith, isTypedCall, judge, typePage } from '../mod/core/holder.ts'
import type { Session, Work } from '../mod/core/records.ts'

const now = Date.UTC(2026, 0, 2, 3, 4, 5)
const minutesAgo = (minutes: number): number => now - minutes * 60_000

const session: Session = {
  number: 1,
  name: 'shop-1',
  branch: null,
  base: null,
  conversations: [{ id: 'old', title: null, since: '2026-01-02T02:00:00+00:00' }],
  start: '2026-01-02T02:00:00+00:00',
  end: null,
  account: null,
  way: 'full',
  wayReason: null,
  changedLinesAtOpen: null,
  unchecked: false,
}
const shop: Work = {
  format: 1,
  name: 'shop',
  kind: 'build',
  workspace: '/shop',
  remote: null,
  capabilities: { git: null, remote: null, publish: null, browser: null, gh: null, ci: null },
  pluginVersion: '1.0.0',
  createdAt: '2026-01-02T02:00:00+00:00',
  confirmed: '2026-01-02T02:00:00+00:00',
  copiedFrom: null,
  sentOn: null,
  end: null,
  sessions: [session],
}

// Who typed a call

test('only the prompt and the phone count as the person, whatever else an event comes from', () => {
  const expected: Record<PromptOrigin['kind'], boolean> = {
    composer: true,
    bridge: true,
    sdk: false,
    'task-notification': false,
    'scheduled-trigger': false,
    peer: false,
    'peer-send-message': false,
    'projects-relay': false,
    channel: false,
    coordinator: false,
    observer: false,
    'observer-activity': false,
    'auto-continuation': false,
    unclassified: false,
    'slack-ping': false,
    plugin: false,
  }
  const start = typePage(null, 'start', false)
  for (const [kind, isTyped] of Object.entries(expected)) {
    expect([kind, isTypedCall(kind, start, 'open')]).toEqual([kind, isTyped])
  }
})

test("the model's calls count as typed two turns after a typed start, and never without one", () => {
  let typed = beginTurn(typePage(null, 'start', false), 'one')
  for (const turn of ['two', 'three']) typed = typed && beginTurn(typed, turn)
  expect(isTypedCall(null, typed, 'open')).toBe(true)
  expect(isTypedCall(null, null, 'open')).toBe(false)
})

test('a start typed where the conversation is named already counts in its own turn alone', () => {
  const typed = beginTurn(typePage(null, 'start', true), 'one')
  expect(isTypedCall(null, typed, 'open')).toBe(true)
  expect(typed && beginTurn(typed, 'one')).toEqual(typed)
  expect(typed && beginTurn(typed, 'two')).toBe(null)
})

test('a typed setup counts for config, in its own turn alone', () => {
  const typed = beginTurn(typePage(null, 'setup', false), 'one')
  expect(isTypedCall(null, typed, 'config')).toBe(true)
  expect(isTypedCall(null, typed, 'open')).toBe(false)
  expect(typed && beginTurn(typed, 'two')).toBe(null)
})

test('a typed setup does not end a start that still counts', () => {
  const start = beginTurn(typePage(null, 'start', false), 'one')
  expect(typePage(start, 'setup', false)).toEqual(start)
  expect(typePage(typePage(null, 'start', true), 'setup', true).page).toBe('setup')
})

// Going on beside another conversation

const atWork: Facts = {
  now,
  isTyped: true,
  hasHeld: false,
  clearedFrom: null,
  yesFor: null,
  named: 'old',
  isOpen: true,
  sentOn: null,
  lastLineAt: minutesAgo(1),
  running: [],
  isShut: false,
}

test('the person is asked while the log is under five minutes old, with a helper at work under an hour', () => {
  expect(judge(atWork)).toBe('asks')
  expect(judge({ ...atWork, lastLineAt: minutesAgo(5) })).toBe('goesOn')
  expect(judge({ ...atWork, lastLineAt: minutesAgo(6), running: ['A'] })).toBe('asks')
  expect(judge({ ...atWork, lastLineAt: minutesAgo(60), running: ['A'] })).toBe('goesOn')
  expect(judge({ ...atWork, lastLineAt: null, running: ['A'] })).toBe('goesOn')
})

test('the person is not asked where the end is recorded, or where orchestra or they themselves moved on', () => {
  expect(judge({ ...atWork, isOpen: false })).toBe('goesOn')
  expect(judge({ ...atWork, clearedFrom: 'old' })).toBe('goesOn')
  expect(judge({ ...atWork, clearedFrom: 'another' })).toBe('asks')
  expect(judge({ ...atWork, yesFor: 'old' })).toBe('goesOn')
  expect(judge({ ...atWork, yesFor: 'another' })).toBe('asks')
  for (const reason of ['copy', 'git', 'outerRepository', 'account'] as const) {
    expect(judge({ ...atWork, sentOn: { reason, at: shop.createdAt } })).toBe('goesOn')
  }
})

test('a file another program holds is no old one, where the answer rests on it', () => {
  expect(judge({ ...atWork, lastLineAt: null, isShut: true })).toBe('unknown')
  expect(judge({ ...atWork, lastLineAt: null, isShut: true, isOpen: false })).toBe('goesOn')
})

test('a call nobody typed goes on beside an ended session alone, and never in a replaced conversation', () => {
  const unasked = { ...atWork, isTyped: false }
  expect(judge(unasked)).toBe('declined')
  expect(judge({ ...unasked, lastLineAt: minutesAgo(50_000) })).toBe('declined')
  expect(judge({ ...unasked, isOpen: false })).toBe('goesOn')
  expect(judge({ ...unasked, isOpen: false, hasHeld: true })).toBe('declined')
})

test('a conversation that goes on with a work joins its open session once, and what sent the person on is over', () => {
  const me = { id: 'me', title: null, since: shop.createdAt }
  const ended: Session = { ...session, end: shop.createdAt }
  const open: Session = { ...session, number: 2, name: 'shop-2' }
  const joined = { ...open, conversations: [...open.conversations, me] }
  const sentOn = { reason: 'copy', at: shop.createdAt } as const

  expect(goOnWith({ ...shop, sentOn, sessions: [ended, open] }, me)).toEqual({
    sentOn: null,
    sessions: [ended, joined],
  })
  expect(goOnWith({ ...shop, sessions: [ended, joined] }, me)).toBe(null)
  expect(goOnWith({ ...shop, sentOn, sessions: [joined] }, me)).toEqual({ sentOn: null, sessions: [joined] })
  expect(goOnWith({ ...shop, sessions: [ended] }, me)).toBe(null)
})
