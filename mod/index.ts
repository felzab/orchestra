// Wires each event to its handler, and decides hardly anything itself.
//
// Of several hooks on one event the first stands outermost: it is asked first, and what it answers for good keeps the event
// from the others.
//
// Each handler runs through `guard`, and each registration has a `.catch`, so that no fault of orchestra's stops anybody: where
// that returns nothing, Claude Code goes on as if the hook were absent, and runs nothing beneath it twice (`CatchHandler` in
// its declarations). Three refuse instead: that of a shell command which may publish and which nobody could look through, that
// of the start of an agent while the person's stop stands, and that of an agent's copy while a work is open. Where nothing
// stands beneath, at a command and at a tool of orchestra's own, the `.catch` answers with the sentence on the fault. Once a
// hook has called `next`, none of these five answers. A failure of what lies beneath is Claude Code's own and recorded nowhere:
// where a handler goes on by itself, `onward` marks it for `guard`.
import type { Caught, EngineInterface, Register } from 'claude-code'
import { ownPlugin } from './core/names.ts'
import { allowOwn, refuseDenied } from './events/allow.ts'
import { takeDialog } from './events/answers.ts'
import { refusePermission, tellNothingRuns } from './events/away.ts'
import { drawButton } from './events/button.ts'
import { refuseCall, sendAgent, takeReport } from './events/checks.ts'
import { answerCommand, isAnswered } from './events/command.ts'
import { answerIsolate } from './events/isolate.ts'
import { answerToolOffer } from './events/offer.ts'
import { bringAnswers, countBound, goOnBehind, runBesidePage } from './events/page-answers.ts'
import { takePrompt } from './events/prompt.ts'
import { refusePush, refuseUnread } from './events/push.ts'
import { isReminderLeftOut } from './events/reminder.ts'
import { limitSearch } from './events/search-limit.ts'
import { beginTurn, keepWork, nameFiles, noteWorking, takeUp } from './events/session.ts'
import { judgeCommand } from './events/shell.ts'
import { noteTitle } from './events/title.ts'
import { answerTool, nameOf, registerTools } from './events/tools.ts'
import { noteTurn } from './events/turn.ts'
import { noteWeek, waitForReset } from './events/week.ts'
import { afterFault, type FaultPlace, guard, onward, orFault } from './io/fault.ts'
import { isOffered, setOffered } from './io/offered.ts'
import { findOwnWork } from './io/store.ts'
import { closeTaken } from './ops/answers.ts'
import { refusalWhileStopped } from './ops/stop.ts'
import { faultTexts } from './text/fault.ts'
import { copyTexts } from './text/folder.ts'
import { toolTexts } from './text/tools.ts'

const shells = /^(?:Bash|PowerShell)$/

/** Where a handler runs, for the fault that breaks it. */
const placeOf = (e: object, { event }: { readonly event: string }): FaultPlace => ({
  event,
  agentId: 'agentId' in e && typeof e.agentId === 'string' ? e.agentId : undefined,
})

/** The `.catch` of each hook that is passed over where it breaks. */
async function noted($: EngineInterface, e: object, next: Caught & { readonly event: string }): Promise<undefined> {
  await afterFault($, placeOf(e, next), next.error)
}

export const register: Register = (on) => {
  // The conversation

  on('session.start', async ($, e, next) => {
    await guard($, placeOf(e, next), next.signal, async () => {
      await registerTools($)
      const { value: kept = null } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
      await takeUp($, kept)
    })
    return next(e)
  }).catch(noted)

  // Claude Code itself writes the value where it gives back what the transcript held: ahead of `session.start` in a new
  // process, and within one once the conversation has its new id.
  on('state.set', { plugin: 'orchestra', key: 'heldWork' }, async ($, e, next) => {
    if (next.origin.plugin !== 'engine') return next(e)
    const set = await next(e)
    await guard($, placeOf(e, next), next.signal, () => takeUp($, e.value))
    return set
  }).catch(noted)

  on('session.load', async ($, e, next) => {
    const loaded = await next(e)
    await guard($, placeOf(e, next), next.signal, () => keepWork($, e))
    return loaded
  }).catch(noted)

  on('session.compact', async ($, e, next) => {
    const compacted = await next(e)
    await guard($, placeOf(e, next), next.signal, () => nameFiles($, e))
    return compacted
  }).catch(noted)

  on('session.end', async ($, e, next) => {
    await guard($, placeOf(e, next), next.signal, () => setOffered($, false))
    return next(e)
  }).catch(noted)

  // What the person types

  on('command.run', { command: /^orchestra:/ }, async ($, e, next) => {
    const place = { ...placeOf(e, next), isAnswered: isAnswered(e.command) }
    return (await guard($, place, next.signal, () => answerCommand($, e))) ?? next(e)
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, { ...placeOf(e, next), isAnswered: isAnswered(e.command) }, next.error)
    return isAnswered(e.command) ? { text: faultTexts.noAnswer, exitCode: 1 } : undefined
  })

  on('prompt.submit', async ($, e, next) =>
    next(await guard($, placeOf(e, next), next.signal, () => takePrompt($, e))),
  ).catch(noted)

  on('classic.UserPromptSubmit', async ($, e, next) => {
    await guard($, placeOf(e, next), next.signal, () => noteTitle($, e))
    return next(e)
  }).catch(noted)

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    return (await guard($, placeOf(e, next), next.signal, () => drawButton($, e))) ?? next(e)
  }).catch(noted)

  // A turn

  on('turn.start', async ($, e, next) => {
    noteTurn(e)
    await guard($, placeOf(e, next), next.signal, () => beginTurn($))
    return next(e)
  }).catch(noted)

  on('prompt.attachment', { type: 'silent_turn_reminder' }, async ($, e, next) => {
    const isLeftOut = await guard($, placeOf(e, next), next.signal, () => isReminderLeftOut($, e))
    return isLeftOut ? { text: null } : next(e)
  }).catch(noted)

  on('session.measure', { changed: 'rateLimits' }, async ($, e, next) => {
    await guard($, placeOf(e, next), next.signal, () => noteWeek($, e))
    return next(e)
  }).catch(noted)

  on('turn.complete', async ($, e, next) => {
    const place = placeOf(e, next)
    await guard($, place, next.signal, async () => {
      goOnBehind($, e)
      if (e.agentId === undefined) await closeTaken($)
      await orFault($, place, () => waitForReset($, e))
      await tellNothingRuns($, e)
    })
    return next(e)
  }).catch(noted)

  // Orchestra's own tools and its agent

  on('tool.offer', { provider: { plugin: ownPlugin } }, async ($, e, next) => {
    return guard($, placeOf(e, next), next.signal, () => answerToolOffer($, e, onward(next)))
  }).catch(noted)

  on('agent.offer', { provider: { plugin: ownPlugin } }, async ($, e, next) => {
    return (await guard($, placeOf(e, next), next.signal, () => isOffered($))) ? next(e) : { isOffered: false }
  }).catch(noted)

  on('tool.call', { tool: /^mcp__orchestra__/ }, async ($, e, next) => {
    const place = { ...placeOf(e, next), tool: nameOf(e.tool) }
    return (await guard($, place, next.signal, () => answerTool($, e, next.signal))) ?? next(e)
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    const told = await afterFault($, { ...placeOf(e, next), tool: nameOf(e.tool) }, next.error)
    return { deny: toolTexts.broke(nameOf(e.tool), told) }
  })

  // A call of any other tool

  on('tool.call', async ($, e, next) => {
    const place = placeOf(e, next)
    await guard($, place, next.signal, () => noteWorking($))
    // What came goes to Claude alone: with a call of a mod's own, such as the one that reads the page, it would be lost.
    if (e.agentId !== undefined || next.origin.plugin !== 'engine') return next(e)
    const done = await countBound(() => next(e))
    // In a turn that was stopped nobody reads it either.
    if (done.deny !== undefined || next.signal.aborted) return done
    const answers = await guard($, place, next.signal, () => bringAnswers($))
    return answers === null ? done : { ...done, context: [...(done.context ?? []), answers] }
  }).catch(noted)

  // Only here the command has begun: a stop of the turn would close the question whether it may run.
  on('tool.run', { tool: shells }, async ($, e, next) => {
    if (e.agentId !== undefined || next.origin.plugin !== 'engine') return next(e)
    return guard($, placeOf(e, next), next.signal, () => runBesidePage($, () => onward(next)(e)))
  }).catch(noted)

  on('tool.check', { tool: shells }, async ($, e, next) => {
    return (await guard($, placeOf(e, next), next.signal, () => judgeCommand($, e))) ?? next(e)
  }).catch(noted)

  on('tool.check', async ($, e, next) => {
    return (await guard($, placeOf(e, next), next.signal, () => refuseDenied($, e))) ?? next(e)
  }).catch(noted)

  on('tool.check', { tool: /^(?:Read|Grep|Glob|Bash|PowerShell)$/ }, async ($, e, next) => {
    return guard($, placeOf(e, next), next.signal, () => allowOwn($, e, onward(next)))
  }).catch(noted)

  on('tool.call', { tool: shells }, async ($, e, next) => {
    const deny = await guard($, placeOf(e, next), next.signal, () => refusePush($, e))
    if (deny !== null) return { deny }
    return guard($, placeOf(e, next), next.signal, () => limitSearch($, e, onward(next)))
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeOf(e, next), next.error)
    const deny = refuseUnread(e)
    return deny === null ? undefined : { deny }
  })

  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    return guard($, placeOf(e, next), next.signal, () => takeDialog($, e, onward(next), next.origin.plugin))
  }).catch(noted)

  on('classic.PermissionRequest', async ($, e, next) => {
    const message = await guard($, { event: next.event, agentId: e.agent_id }, next.signal, () => refusePermission($, e))
    return message === null ? next(e) : { decision: { behavior: 'deny', message } }
  }).catch(async ($, e, next) => {
    await afterFault($, { event: next.event, agentId: e.agent_id }, next.error)
  })

  // An agent

  on('tool.call', { tool: 'Agent' }, async ($, e, next) => {
    const deny = await guard($, placeOf(e, next), next.signal, () => refuseCall($, e))
    return deny === null ? next(e) : { deny }
  }).catch(noted)

  on('agent.spawn', async ($, e, next) => {
    return guard($, { event: next.event, agentId: e.parentAgentId }, next.signal, () => sendAgent($, e, onward(next)))
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, { event: next.event, agentId: e.parentAgentId }, next.error)
    const deny = await refusalWhileStopped($)
    return deny === null ? undefined : { deny }
  })

  on('vcs.isolate', async ($, e, next) => {
    return guard($, placeOf(e, next), next.signal, () => answerIsolate($, e, onward(next)))
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeOf(e, next), next.error)
    // Claude Code's own copy would begin at the remote's state, and a check of that would pass for one of the work.
    const isOpen = await findOwnWork($).then(
      (work) => work !== null,
      () => true,
    )
    return e.for === 'agent' && isOpen ? { deny: copyTexts.broke } : undefined
  })

  on('agent.report', async ($, e, next) => {
    await guard($, placeOf(e, next), next.signal, () => takeReport($, e))
    return next(e)
  }).catch(noted)
}
