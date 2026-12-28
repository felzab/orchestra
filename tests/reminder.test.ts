// Claude Code's reminder to write a word to the person: it stays away from the conversation that holds a work alone.
import { expect, test } from 'claude-code/testing'
import { answerFrom, at, makeCaller, me, started, worked } from './caller.ts'
import { loadLimit } from './engine.ts'

const type = 'silent_turn_reminder'
const text = "The user hasn't heard from you in a while."
const origin = { kind: 'engine' } as const

for (const { what, isHeld = true, isBroken = false, given = {}, reaches = true } of [
  { what: 'the reminder in the conversation that holds a work', reaches: false },
  { what: 'the reminder in a plain chat', isHeld: false },
  { what: 'the reminder to an agent', given: { agentId: 'a1' } },
  { what: 'another message of Claude Code', given: { type: 'todo_reminder' } },
  { what: 'the reminder where the look for the work breaks', isBroken: true },
]) {
  test(`${what} ${reaches ? 'reaches the model as it came' : 'is left out'}`, { timeoutMs: loadLimit }, async ($, on) => {
    const engine = makeCaller(isHeld ? worked(me, { conversations: [{ id: me, title: null, since: at }] }) : {})
    answerFrom(engine, on)
    let isStarted = false
    on('state.get', { key: 'heldWork' }, (_$, e, next) => (isBroken && isStarted ? { deny: 'planted' } : next(e)))
    on('prompt.attachment', (_$, e) => ({ text: e.text }))
    await $.session.start(started)
    isStarted = true
    expect(await $.prompt.attachment({ type, text, origin, ...given })).toEqual({ text: reaches ? text : null })
  })
}
