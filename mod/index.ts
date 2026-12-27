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
import { answerCheck } from './events/check.ts'
import { answerCommand, isAnswered, operationTyped } from './events/command.ts'
import { answerAgentCall, answerSpawn, noteStep } from './events/dispatch.ts'
import { answerFileCall } from './events/edits.ts'
import { answerReport } from './events/end.ts'
import { isolatePastFault } from './events/isolate-fault.ts'
import { answerIsolate } from './events/isolate.ts'
import { answerMessage, ownPlugin } from './events/messages.ts'
import { answerToolOffer, isOffered, setOffered } from './events/offer.ts'
import { noteOwnWindow } from './events/own-window.ts'
import { publishedIn, refuseUnread } from './events/push-check.ts'
import { answerAsk } from './events/questions.ts'
import { answerRelease } from './events/release.ts'
import { isReminderLeftOut } from './events/reminder.ts'
import { answerCompact } from './events/seam.ts'
import { findHeldWork, makeScope, registerTools } from './events/session.ts'
import { layBaseRef } from './events/settings.ts'
import { answerShellCall } from './events/shell.ts'
import { noteTitleEnd, titleOf } from './events/title.ts'
import { answerTool } from './events/tool.ts'
import { noteTurnEnd } from './events/turn-end.ts'
import { beginTurn, takePrompt } from './events/turn.ts'
import { noteUsage } from './events/usage.ts'
import { stopBuilding } from './events/week-stop.ts'
import { calledAs } from './core/jobs.ts'
import { isOwnType } from './io/agents.ts'
import { afterFault, FailedBeneath, guard } from './io/fault.ts'
import { noteEnd } from './io/holder.ts'
import { readWeek } from './io/usage.ts'
import { breakOff } from './ops/do.ts'
import { exitCodes, makeRegistry, startSteps } from './ops/registry.ts'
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
      const scope = await makeScope($, next)
      know(scope)
      await findHeldWork($, scope)
    })
    return next(e)
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('session.start'), next.error)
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

  on('command.run', { command: 'autocompact' }, async ($, e, next) => {
    await guard($, placeAt('command.run'), next.signal, (know) =>
      noteOwnWindow($, e.args, { signal: next.signal, budget: next.budget, know }),
    )
    return next(e)
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('command.run'), next.error)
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
    // An agent of orchestra's keeps its own tools to its end, since it outlives the conversation that sent it out: a clear
    // empties the flag while the agent works on, and it could not file its report.
    // Claude Code's own general agent gets none: whoever checks a work without a plan answers by their last message.
    const offered =
      isOwnType(e.subagentType) || (e.subagentType !== calledAs('check') && (await guard($, placeAt('tool.offer', e.agentId), next.signal, () => isOffered($))))
    return answerToolOffer(offered, () => next(e))
  }).catch(async ($, e, next) => {
    await afterFault($, placeAt('tool.offer', e.agentId), next.error)
    return next(e)
  })

  on('agent.offer', { provider: own }, async ($, e, next) => {
    const offered = await guard($, placeAt('agent.offer', e.agentId), next.signal, () => isOffered($))
    return offered ? next(e) : { isOffered: false }
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('agent.offer', e.agentId), next.error)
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
        startSteps($),
      ),
    ),
  ).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeOfCall(e), next.error)
    // While the person's stop stands, an agent of orchestra's does not start where its hold may have broken.
    const { subagent_type: type, name } = e as { readonly subagent_type?: unknown; readonly name?: unknown }
    const stopped = await refusalWhileStopped($, { type, name }, next, stopTexts.unheldDispatch)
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
        startSteps($),
      ),
    ),
  ).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('agent.spawn', e.parentAgentId), next.error)
    // As at the dispatch, for a new agent of orchestra's and for a message that would start an ended one again.
    const refusal = e.resume === undefined ? stopTexts.unheldDispatch : stopTexts.unheldMessage
    const stopped = await refusalWhileStopped($, { type: e.subagentType, name: e.name }, next, refusal)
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
      answerMessage($, e, { signal: next.signal, budget: next.budget, know, goOn: onward(next) }, next.origin),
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

  on('settings.read', async ($, e, next) =>
    guard($, placeAt('settings.read'), next.signal, (know) =>
      layBaseRef($, e, { signal: next.signal, budget: next.budget, know, goOn: onward(next) }),
    ),
  ).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('settings.read'), next.error)
    return next(e)
  })

  on('vcs.isolate', async ($, e, next) =>
    guard($, placeAt('vcs.isolate', e.agentId), next.signal, (know) =>
      answerIsolate($, e, { signal: next.signal, budget: next.budget, know, goOn: onward(next) }),
    ),
  ).catch(async ($, e, next) => {
    // A tree made past a fault of orchestra's is the agent's, whether or not the handler had gone on before it broke.
    const made = await isolatePastFault($, e, next)
    if (made === null && next.called) return undefined
    await afterFault($, placeAt('vcs.isolate', e.agentId), next.error)
    if (made !== null) return made
    return next(e)
  })

  on('vcs.release', async ($, e, next) =>
    guard($, placeAt('vcs.release', e.agentId), next.signal, (know) =>
      answerRelease($, e, { signal: next.signal, budget: next.budget, know, goOn: onward(next) }),
    ),
  ).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('vcs.release', e.agentId), next.error)
    return next(e)
  })

  on('session.end', async ($, e, next) => {
    await guard($, placeAt('session.end'), next.signal, () => {
      noteEnd(e.sessionId, e.reason)
      noteTitleEnd(e.sessionId, e.reason)
      return setOffered($, false)
    })
    return next(e)
  }).catch(async ($, e, next) => {
    if (next.called) return undefined
    await afterFault($, placeAt('session.end'), next.error)
    return next(e)
  })
}
