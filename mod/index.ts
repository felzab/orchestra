// Wires each event to its handler, and decides nothing itself.
//
// Each handler runs through `guard`, and each registration has a `.catch` that lets the action go on, so that no fault of
// orchestra's stops anybody. Three refuse instead: that of a shell a call that publishes, which nobody could look through,
// and two the start of an agent while the person's stop stands. Where nothing stands beneath, at a command and at a tool of
// orchestra's own, the `.catch` answers with the sentence on the fault. Once a hook has called `next`, a failure of what
// lies beneath is Claude Code's own: a `.catch` that finds `next` called leaves the hook absent, so that Claude Code's
// outcome stands, nothing beneath runs again and nothing is recorded (`Caught`, `CatchHandler` and `StreamHook` in Claude
// Code's declarations). Where a handler goes on by itself, as at an agent's hooks, `onward` marks such a failure for
// `guard` too. `tool.offer` alone leaves it out, since orchestra's own code runs there after `next`.
import type { Register } from 'claude-code'
import type { FaultPlace } from './core/fault.ts'
import { holdPrompt } from './events/away.ts'
import { drawButton } from './events/away-button.ts'
import { answerCheck } from './events/check.ts'
import { answerCommand, isAnswered, operationTyped } from './events/command.ts'
import { answerAgentCall, answerSpawn, noteStep } from './events/dispatch.ts'
import { answerFileCall } from './events/edits.ts'
import { answerReport } from './events/end.ts'
import { isolatePastFault } from './events/isolate-fault.ts'
import { answerIsolate } from './events/isolate.ts'
import { answerMessage } from './events/messages.ts'
import { answerToolOffer } from './events/offer.ts'
import { publishedIn, refuseUnread } from './events/push-check.ts'
import { answerAsk } from './events/questions.ts'
import { isReminderLeftOut } from './events/reminder.ts'
import { answerCompact } from './events/seam.ts'
import { answerLoad, lookUpWork, registerTools, takeUp } from './events/session.ts'
import { answerShellCall } from './events/shell.ts'
import { titleOf } from './events/title.ts'
import { answerTool } from './events/tool.ts'
import { noteTurnEnd } from './events/turn-end.ts'
import { beginTurn, takePrompt } from './events/turn.ts'
import { noteUsage } from './events/usage.ts'
import { stopBuilding } from './events/week-stop.ts'
import { checkType } from './core/model.ts'
import { ownPlugin } from './core/names.ts'
import { mayBeCheck } from './io/agents.ts'
import { afterFault, FailedBeneath, guard } from './io/fault.ts'
import { noteEnd } from './io/holder.ts'
import { isOffered, setOffered } from './io/offered.ts'
import { makeScope } from './io/scope.ts'
import { readWeek } from './io/usage.ts'
import { breakOff } from './ops/do.ts'
import { exitCodes, makeRegistry } from './ops/registry.ts'
import { operationOf } from './ops/sections.ts'
import { refusalWhileStopped } from './ops/stop.ts'
import { pushTexts } from './text/push-check.ts'
import { stopTexts } from './text/stop.ts'

const placeAt = (event: string, agentId?: string): FaultPlace => ({
  event,
  operation: null,
  tool: null,
  agentId: agentId ?? null,
})

/** Where the program answers the command itself, the sentence on a fault is the answer and is not shown beside it. */
const placeOfCommand = (e: { readonly command: string }, operation: string | null): FaultPlace => ({
  ...placeAt('command.run'),
  operation,
  isAnswered: isAnswered(e.command),
})

const placeOfTool = (e: { readonly tool: string; readonly agentId?: string }): FaultPlace => ({
  event: 'tool.call',
  operation: operationOf(e.tool),
  tool: e.tool,
  agentId: e.agentId ?? null,
})

/** A call of one of Claude Code's own tools, which is no operation. */
const placeOfCall = (e: { readonly tool: string; readonly agentId?: string }): FaultPlace => ({
  ...placeAt('tool.call', e.agentId),
  tool: e.tool,
})

/** Where the call publishes, a fault is told as one of the look, which stops it, and not as a step left out. */
const placeOfShell = (e: { readonly tool: string; readonly agentId?: string }): FaultPlace => ({
  ...placeOfCall(e),
  operation: publishedIn(e) !== null ? pushTexts.check : null,
})

/** The rest of the chain for a handler that goes on by itself, whose failure is marked as Claude Code's own. */
const onward =
  <E, R>(next: (e: E) => Promise<R>) =>
  async (e: E): Promise<R> => {
    try {
      return await next(e)
    } catch (error) {
      throw new FailedBeneath(error)
    }
  }

const own = { plugin: ownPlugin }

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    await guard($, placeAt('session.start'), next.signal, async (know) => {
      await registerTools($)
      await lookUpWork($, { signal: next.signal, budget: next.budget, know })
    })
    return next(e)
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('session.start'), next.error)
    return next(e)
  })

  // Claude Code itself writes the value where it gives back what the transcript held: ahead of `session.start` in a new
  // process, and within one once the conversation has its new id.
  on('state.set', { plugin: 'orchestra', key: 'heldWork' }, async ($, e, next) => {
    if (next.origin.plugin !== 'engine') return next(e)
    const value = await guard($, placeAt('state.set'), next.signal, async (know) => {
      const scope = await makeScope($, next)
      know(scope)
      return takeUp($, scope, e.value)
    })
    return next({ ...e, value })
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('state.set'), next.error)
    return next(e)
  })

  on('session.load', async ($, e, next) =>
    guard($, placeAt('session.load'), next.signal, (know) =>
      answerLoad($, e, { signal: next.signal, budget: next.budget, know, goOn: onward(next) }),
    ),
  ).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('session.load'), next.error)
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    const changed = await guard($, placeAt('prompt.submit'), next.signal, (know) =>
      takePrompt($, e, { signal: next.signal, budget: next.budget, know }),
    )
    return changed === null ? next(e) : next({ ...e, ...changed })
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('prompt.submit'), next.error)
    return next(e)
  })

  on('classic.UserPromptSubmit', async ($, e, next) => {
    const sessionTitle = await guard($, placeAt('classic.UserPromptSubmit'), next.signal, (know) =>
      titleOf($, e, { signal: next.signal, budget: next.budget, know }),
    )
    return sessionTitle === null ? next(e) : { ...(await next(e)), sessionTitle }
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('classic.UserPromptSubmit'), next.error)
    return next(e)
  })

  on('prompt.attachment', { type: 'silent_turn_reminder' }, async ($, e, next) => {
    const isLeftOut = await guard($, placeAt('prompt.attachment', e.agentId), next.signal, () =>
      isReminderLeftOut($, e),
    )
    return isLeftOut ? { text: null } : next(e)
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('prompt.attachment', e.agentId), next.error)
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    await guard($, placeAt('turn.start', e.agentId), next.signal, (know) =>
      beginTurn($, e, { signal: next.signal, budget: next.budget, know }),
    )
    return next(e)
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('turn.start', e.agentId), next.error)
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    await guard($, placeAt('turn.complete', e.agentId), next.signal, (know) =>
      noteTurnEnd($, e, { signal: next.signal, budget: next.budget, know }),
    )
    return next(e)
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('turn.complete', e.agentId), next.error)
    return next(e)
  })

  on('session.compact', async ($, e, next) =>
    guard($, placeAt('session.compact', e.agentId), next.signal, (know) =>
      answerCompact($, e, { signal: next.signal, budget: next.budget, know, goOn: onward(next) }),
    ),
  ).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('session.compact', e.agentId), next.error)
    return next(e)
  })

  on('command.run', { command: /^orchestra:/ }, async ($, e, next) => {
    const answer = await guard($, placeOfCommand(e, operationTyped($, e)), next.signal, (know) =>
      answerCommand($, e, { signal: next.signal, budget: next.budget, know }),
    )
    return answer ?? next(e)
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    const operation = operationTyped($, e)
    const told = await afterFault($, placeOfCommand(e, operation), next.error)
    if (!isAnswered(e.command)) return next(e)
    return { text: breakOff($, operation, told) ?? told, exitCode: exitCodes.failed }
  })

  on('tool.call', { tool: /^mcp__orchestra__/ }, async ($, e, next) => {
    const answer = await guard($, placeOfTool(e), next.signal, (know) =>
      answerTool($, e, { signal: next.signal, budget: next.budget, know }),
    )
    return answer ?? next(e)
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    const deny = breakOff($, operationOf(e.tool), await afterFault($, placeOfTool(e), next.error))
    if (deny === null) return next(e)
    return { deny }
  })

  on('tool.offer', { provider: own }, async ($, e, next) => {
    // An agent gets none, since no operation is for one: whoever checks the work answers by their last message.
    const offered = e.agentId === undefined && (await guard($, placeAt('tool.offer', e.agentId), next.signal, () => isOffered($)))
    return answerToolOffer(offered, () => next(e))
  }).catch(async ($, e, next) => {
    await afterFault($, placeAt('tool.offer', e.agentId), next.error)
    return next(e)
  })

  on('session.measure', { changed: 'rateLimits' }, async ($, e, next) => {
    await guard($, placeAt('session.measure'), next.signal, async (know) => {
      if (!(await isOffered($))) return
      const scope = await makeScope($, next)
      know(scope)
      await noteUsage($, readWeek(e), scope)
      await stopBuilding($, scope)
    })
    return next(e)
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('session.measure'), next.error)
    return next(e)
  })

  on('tool.call', { tool: 'Agent' }, async ($, e, next) =>
    guard($, placeOfCall(e), next.signal, (know) =>
      answerAgentCall(
        $,
        e,
        { signal: next.signal, budget: next.budget, know, goOn: onward(next) },
        makeRegistry($).dispatchHolds,
      ),
    ),
  ).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeOfCall(e), next.error)
    // While the person's stop stands, nobody goes out to check where the hold may have broken.
    const { subagent_type: type, name } = e as { readonly subagent_type?: unknown; readonly name?: unknown }
    const stopped = await refusalWhileStopped($, mayBeCheck(type, name), next, stopTexts.unheldDispatch)
    if (stopped !== null) return { deny: stopped }
    return next(e)
  })

  on('agent.spawn', async ($, e, next) =>
    guard($, placeAt('agent.spawn', e.parentAgentId), next.signal, (know) =>
      answerSpawn(
        $,
        e,
        { signal: next.signal, budget: next.budget, know, goOn: onward(next) },
        makeRegistry($).dispatchHolds,
      ),
    ),
  ).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('agent.spawn', e.parentAgentId), next.error)
    // As at the dispatch, also for a message that would start an ended one again, whose spawn names its type alone.
    const isAgain = e.resume !== undefined
    const mayBeOurs = isAgain ? e.subagentType === checkType : mayBeCheck(e.subagentType, e.name)
    const stopped = await refusalWhileStopped($, mayBeOurs, next, isAgain ? stopTexts.unheldMessage : stopTexts.unheldDispatch)
    if (stopped !== null) return { deny: stopped }
    // A start that broke before it went on goes on as made, with no file in `started/` and no id in a record.
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    await guard($, placeAt('turn.step', e.agentId), next.signal, (know) =>
      noteStep($, e, { signal: next.signal, budget: next.budget, know }),
    )
    return yield* next(e)
  }).catch(async function* ($, e, next) {
    if (next.called) throw new FailedBeneath(next.error.message)
    await afterFault($, placeAt('turn.step', e.agentId), next.error)
    return yield* next(e)
  })

  on('agent.report', async ($, e, next) =>
    guard($, placeAt('agent.report', e.agentId), next.signal, (know) =>
      answerReport($, e, { signal: next.signal, budget: next.budget, know, goOn: onward(next) }),
    ),
  ).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('agent.report', e.agentId), next.error)
    return next(e)
  })

  on('tool.call', { tool: 'SendMessage' }, async ($, e, next) =>
    guard($, placeOfCall(e), next.signal, (know) =>
      answerMessage($, e, { signal: next.signal, budget: next.budget, know, goOn: onward(next) }),
    ),
  ).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeOfCall(e), next.error)
    return next(e)
  })

  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) =>
    guard($, placeOfCall(e), next.signal, (know) =>
      answerAsk($, e, { signal: next.signal, budget: next.budget, know, goOn: onward(next) }, next.origin),
    ),
  ).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeOfCall(e), next.error)
    return next(e)
  })

  on('classic.PermissionRequest', async ($, e, next) => {
    const message = await guard($, placeAt('classic.PermissionRequest', e.agent_id), next.signal, (know) =>
      holdPrompt($, e, { signal: next.signal, budget: next.budget, know }),
    )
    return message === null ? next(e) : { decision: { behavior: 'deny', message } }
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('classic.PermissionRequest', e.agent_id), next.error)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const drawn = await guard($, placeAt('ui.render'), next.signal, (know) =>
      drawButton($, e, { signal: next.signal, budget: next.budget, know }),
    )
    return drawn ?? next(e)
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('ui.render'), next.error)
    return next(e)
  })

  on('tool.check', async ($, e, next) =>
    guard($, placeAt('tool.check', e.agentId), next.signal, (know) =>
      answerCheck($, e, { signal: next.signal, budget: next.budget, know, goOn: onward(next) }),
    ),
  ).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('tool.check', e.agentId), next.error)
    return next(e)
  })

  on('tool.call', { tool: /^(Bash|PowerShell)$/ }, async ($, e, next) =>
    guard($, placeOfShell(e), next.signal, (know) =>
      answerShellCall($, e, { signal: next.signal, budget: next.budget, know, goOn: onward(next) }),
    ),
  ).catch(async ($, e, next) => {
    if (next.called) return undefined
    const recorded = afterFault($, placeOfShell(e), next.error)
    const unread = await refuseUnread($, e, recorded, next.error)
    if (unread !== null) return { deny: unread }
    await recorded
    return next(e)
  })

  on('tool.call', { tool: /^(Edit|Write|NotebookEdit|Read|Grep)$/ }, async ($, e, next) =>
    guard($, placeOfCall(e), next.signal, (know) =>
      answerFileCall($, e, { signal: next.signal, budget: next.budget, know, goOn: onward(next) }),
    ),
  ).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeOfCall(e), next.error)
    return next(e)
  })

  on('vcs.isolate', async ($, e, next) =>
    guard($, placeAt('vcs.isolate', e.agentId), next.signal, (know) =>
      answerIsolate($, e, { signal: next.signal, budget: next.budget, know, goOn: onward(next) }),
    ),
  ).catch(async ($, e, next) => {
    // A tree made past a fault of orchestra's is the agent's, whether or not the handler had gone on before it broke.
    const made = await isolatePastFault($, e)
    if (made === null && next.called) return undefined
    await afterFault($, placeAt('vcs.isolate', e.agentId), next.error)
    if (made !== null) return made
    return next(e)
  })

  on('session.end', async ($, e, next) => {
    await guard($, placeAt('session.end'), next.signal, () => {
      noteEnd(e.sessionId, e.reason)
      return setOffered($, false)
    })
    return next(e)
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('session.end'), next.error)
    return next(e)
  })
}
