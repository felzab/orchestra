// Wires each event to its handler, and decides nothing itself.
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
import type { Register } from 'claude-code'
import { ownPlugin } from './core/names.ts'
import { allowOwn, refuseDenied } from './events/allow.ts'
import { takeDialog } from './events/answers.ts'
import { refusePermission, tellNothingRuns } from './events/away.ts'
import { drawButton } from './events/button.ts'
import { refuseCall, sendAgent, takeReport } from './events/checks.ts'
import { answerCommand, isAnswered } from './events/command.ts'
import { answerIsolate } from './events/isolate.ts'
import { answerToolOffer } from './events/offer.ts'
import { bringAnswers } from './events/page-answers.ts'
import { takePrompt } from './events/prompt.ts'
import { refusePush, refuseUnread } from './events/push.ts'
import { isReminderLeftOut } from './events/reminder.ts'
import { limitSearch } from './events/search-limit.ts'
import { beginTurn, keepWork, nameFiles, noteWorking, takeUp } from './events/session.ts'
import { judgeCommand } from './events/shell.ts'
import { titleOf } from './events/title.ts'
import { answerTool, nameOf, registerTools } from './events/tools.ts'
import { noteWeek, waitForReset } from './events/week.ts'
import { afterFault, guard, onward, orFault } from './io/fault.ts'
import { isOffered, setOffered } from './io/offered.ts'
import { findOwnWork } from './io/store.ts'
import { refusalWhileStopped } from './ops/stop.ts'
import { faultTexts } from './text/fault.ts'
import { copyTexts } from './text/folder.ts'
import { toolTexts } from './text/tools.ts'

const shells = /^(?:Bash|PowerShell)$/

export const register: Register = (on) => {
  // The conversation

  on('session.start', async ($, e, next) => {
    await guard($, { event: 'session.start' }, next.signal, async () => {
      await registerTools($)
      const { value: kept = null } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
      await takeUp($, kept)
    })
    return next(e)
  }).catch(async ($, _e, next) => {
    await afterFault($, { event: 'session.start' }, next.error)
  })

  // Claude Code itself writes the value where it gives back what the transcript held: ahead of `session.start` in a new
  // process, and within one once the conversation has its new id.
  on('state.set', { plugin: 'orchestra', key: 'heldWork' }, async ($, e, next) => {
    if (next.origin.plugin !== 'engine') return next(e)
    const set = await next(e)
    await guard($, { event: 'state.set' }, next.signal, () => takeUp($, e.value))
    return set
  }).catch(async ($, _e, next) => {
    await afterFault($, { event: 'state.set' }, next.error)
  })

  on('session.load', async ($, e, next) => {
    const loaded = await next(e)
    await guard($, { event: 'session.load' }, next.signal, () => keepWork($, e))
    return loaded
  }).catch(async ($, _e, next) => {
    await afterFault($, { event: 'session.load' }, next.error)
  })

  on('session.compact', async ($, e, next) => {
    const compacted = await next(e)
    await guard($, { event: 'session.compact', agentId: e.agentId }, next.signal, () => nameFiles($, e))
    return compacted
  }).catch(async ($, e, next) => {
    await afterFault($, { event: 'session.compact', agentId: e.agentId }, next.error)
  })

  on('session.end', async ($, e, next) => {
    await guard($, { event: 'session.end' }, next.signal, () => setOffered($, false))
    return next(e)
  }).catch(async ($, _e, next) => {
    await afterFault($, { event: 'session.end' }, next.error)
  })

  // What the person types

  on('command.run', { command: /^orchestra:/ }, async ($, e, next) => {
    const answer = await guard($, { event: 'command.run', isAnswered: isAnswered(e.command) }, next.signal, () =>
      answerCommand($, e),
    )
    return answer ?? next(e)
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, { event: 'command.run', isAnswered: isAnswered(e.command) }, next.error)
    return isAnswered(e.command) ? { text: faultTexts.noAnswer, exitCode: 1 } : undefined
  })

  on('prompt.submit', async ($, e, next) =>
    next(await guard($, { event: 'prompt.submit' }, next.signal, () => takePrompt($, e))),
  ).catch(async ($, _e, next) => {
    await afterFault($, { event: 'prompt.submit' }, next.error)
  })

  on('classic.UserPromptSubmit', async ($, e, next) => {
    const sessionTitle = await guard($, { event: 'classic.UserPromptSubmit' }, next.signal, () => titleOf($, e))
    return sessionTitle === null ? next(e) : { ...(await next(e)), sessionTitle }
  }).catch(async ($, _e, next) => {
    await afterFault($, { event: 'classic.UserPromptSubmit' }, next.error)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    return (await guard($, { event: 'ui.render' }, next.signal, () => drawButton($, e))) ?? next(e)
  }).catch(async ($, _e, next) => {
    await afterFault($, { event: 'ui.render' }, next.error)
  })

  // A turn

  on('turn.start', async ($, e, next) => {
    await guard($, { event: 'turn.start', agentId: e.agentId }, next.signal, () => beginTurn($))
    return next(e)
  }).catch(async ($, e, next) => {
    await afterFault($, { event: 'turn.start', agentId: e.agentId }, next.error)
  })

  on('prompt.attachment', { type: 'silent_turn_reminder' }, async ($, e, next) => {
    const isLeftOut = await guard($, { event: 'prompt.attachment', agentId: e.agentId }, next.signal, () =>
      isReminderLeftOut($, e),
    )
    return isLeftOut ? { text: null } : next(e)
  }).catch(async ($, e, next) => {
    await afterFault($, { event: 'prompt.attachment', agentId: e.agentId }, next.error)
  })

  on('session.measure', { changed: 'rateLimits' }, async ($, e, next) => {
    await guard($, { event: 'session.measure' }, next.signal, async () => {
      if (await isOffered($)) await noteWeek($, e)
    })
    return next(e)
  }).catch(async ($, _e, next) => {
    await afterFault($, { event: 'session.measure' }, next.error)
  })

  on('turn.complete', async ($, e, next) => {
    const place = { event: 'turn.complete', agentId: e.agentId }
    await guard($, place, next.signal, async () => {
      await orFault($, place, () => waitForReset($, e))
      await tellNothingRuns($, e)
    })
    return next(e)
  }).catch(async ($, e, next) => {
    await afterFault($, { event: 'turn.complete', agentId: e.agentId }, next.error)
  })

  // Orchestra's own tools and its agent

  on('tool.offer', { provider: { plugin: ownPlugin } }, async ($, e, next) => {
    return guard($, { event: 'tool.offer', agentId: e.agentId }, next.signal, () => answerToolOffer($, e, onward(next)))
  }).catch(async ($, e, next) => {
    await afterFault($, { event: 'tool.offer', agentId: e.agentId }, next.error)
  })

  on('agent.offer', { provider: { plugin: ownPlugin } }, async ($, e, next) => {
    return (await guard($, { event: 'agent.offer' }, next.signal, () => isOffered($))) ? next(e) : { isOffered: false }
  }).catch(async ($, _e, next) => {
    await afterFault($, { event: 'agent.offer' }, next.error)
  })

  on('tool.call', { tool: /^mcp__orchestra__/ }, async ($, e, next) => {
    return (
      (await guard($, { event: 'tool.call', tool: nameOf(e.tool), agentId: e.agentId }, next.signal, () =>
        answerTool($, e, next.signal),
      )) ?? next(e)
    )
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    const told = await afterFault($, { event: 'tool.call', tool: nameOf(e.tool), agentId: e.agentId }, next.error)
    return { deny: toolTexts.broke(nameOf(e.tool), told) }
  })

  // A call of any other tool

  on('tool.call', async ($, e, next) => {
    const place = { event: 'tool.call', agentId: e.agentId }
    await guard($, place, next.signal, () => noteWorking($))
    const done = await next(e)
    if (e.agentId !== undefined || done.deny !== undefined) return done
    const answers = await guard($, place, next.signal, () => bringAnswers($))
    return answers === null ? done : { ...done, context: [...(done.context ?? []), answers] }
  }).catch(async ($, e, next) => {
    await afterFault($, { event: 'tool.call', agentId: e.agentId }, next.error)
  })

  on('tool.check', { tool: shells }, async ($, e, next) => {
    return (await guard($, { event: 'tool.check', agentId: e.agentId }, next.signal, () => judgeCommand($, e))) ?? next(e)
  }).catch(async ($, e, next) => {
    await afterFault($, { event: 'tool.check', agentId: e.agentId }, next.error)
  })

  on('tool.check', async ($, e, next) => {
    return (await guard($, { event: 'tool.check', agentId: e.agentId }, next.signal, () => refuseDenied($, e))) ?? next(e)
  }).catch(async ($, e, next) => {
    await afterFault($, { event: 'tool.check', agentId: e.agentId }, next.error)
  })

  on('tool.check', { tool: /^(?:Read|Grep|Glob|Bash|PowerShell)$/ }, async ($, e, next) => {
    return guard($, { event: 'tool.check', agentId: e.agentId }, next.signal, () => allowOwn($, e, onward(next)))
  }).catch(async ($, e, next) => {
    await afterFault($, { event: 'tool.check', agentId: e.agentId }, next.error)
  })

  on('tool.call', { tool: shells }, async ($, e, next) => {
    const deny = await guard($, { event: 'tool.call', agentId: e.agentId }, next.signal, () => refusePush($, e))
    if (deny !== null) return { deny }
    return guard($, { event: 'tool.call', agentId: e.agentId }, next.signal, () => limitSearch($, e, onward(next)))
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, { event: 'tool.call', agentId: e.agentId }, next.error)
    const deny = refuseUnread(e)
    return deny === null ? undefined : { deny }
  })

  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    return guard($, { event: 'tool.call', agentId: e.agentId }, next.signal, () => takeDialog($, e, onward(next), next.origin.plugin))
  }).catch(async ($, e, next) => {
    await afterFault($, { event: 'tool.call', agentId: e.agentId }, next.error)
  })

  on('classic.PermissionRequest', async ($, e, next) => {
    const message = await guard($, { event: 'classic.PermissionRequest', agentId: e.agent_id }, next.signal, () =>
      refusePermission($, e),
    )
    return message === null ? next(e) : { decision: { behavior: 'deny', message } }
  }).catch(async ($, e, next) => {
    await afterFault($, { event: 'classic.PermissionRequest', agentId: e.agent_id }, next.error)
  })

  // An agent

  on('tool.call', { tool: 'Agent' }, async ($, e, next) => {
    const deny = await guard($, { event: 'tool.call', agentId: e.agentId }, next.signal, () => refuseCall($, e))
    return deny === null ? next(e) : { deny }
  }).catch(async ($, e, next) => {
    await afterFault($, { event: 'tool.call', agentId: e.agentId }, next.error)
  })

  on('agent.spawn', async ($, e, next) => {
    return guard($, { event: 'agent.spawn', agentId: e.parentAgentId }, next.signal, () => sendAgent($, e, onward(next)))
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, { event: 'agent.spawn', agentId: e.parentAgentId }, next.error)
    const deny = await refusalWhileStopped($)
    return deny === null ? undefined : { deny }
  })

  on('vcs.isolate', async ($, e, next) => {
    return guard($, { event: 'vcs.isolate', agentId: e.agentId }, next.signal, () => answerIsolate($, e, onward(next)))
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, { event: 'vcs.isolate', agentId: e.agentId }, next.error)
    // Claude Code's own copy would begin at the remote's state, and a check of that would pass for one of the work.
    const isOpen = await findOwnWork($).then(
      (work) => work !== null,
      () => true,
    )
    return e.for === 'agent' && isOpen ? { deny: copyTexts.broke } : undefined
  })

  on('agent.report', async ($, e, next) => {
    await guard($, { event: 'agent.report', agentId: e.agentId }, next.signal, () => takeReport($, e))
    return next(e)
  }).catch(async ($, e, next) => {
    await afterFault($, { event: 'agent.report', agentId: e.agentId }, next.error)
  })
}
