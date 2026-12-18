// Wires each event to its handler, and decides nothing itself.
//
// Each handler runs through `guard`, and each registration has a `.catch` that lets the action go on, so that no fault of
// orchestra's stops anybody. Where nothing stands beneath, at a command and at a tool of orchestra's own, the `.catch`
// answers with the sentence on the fault.
import type { Register } from 'claude-code'
import type { FaultPlace } from './core/fault.ts'
import { answerCommand, isAnswered } from './events/command.ts'
import { answerToolOffer, isOffered, setOffered } from './events/offer.ts'
import { findHeldWork, makeScope, registerTools } from './events/session.ts'
import { answerTool } from './events/tool.ts'
import { beginTurn } from './events/turn.ts'
import { noteUsage } from './events/usage.ts'
import { afterFault, guard } from './io/fault.ts'
import { noteEnd } from './io/holder.ts'
import { readWeek } from './io/usage.ts'
import { exitCodes } from './ops/registry.ts'
import { operationOf } from './ops/sections.ts'

const placeAt = (event: string, payload: object, agentId?: string): FaultPlace => ({
  event,
  operation: null,
  tool: null,
  agentId: agentId ?? null,
  payload,
})

/** Where the program answers the command itself, the sentence on a fault is the answer and is not shown beside it. */
const placeOfCommand = (e: { readonly command: string }): FaultPlace => ({
  ...placeAt('command.run', e),
  isAnswered: isAnswered(e.command),
})

const placeOfTool = (e: { readonly tool: string; readonly agentId?: string }): FaultPlace => ({
  event: 'tool.call',
  operation: operationOf(e.tool),
  tool: e.tool,
  agentId: e.agentId ?? null,
  payload: e,
})

/** The plugin's name as Claude Code gives it: with where it came from, as `orchestra@inline`. */
const own = { plugin: /^orchestra(@|$)/ }

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    await guard($, placeAt('session.start', e), async (know) => {
      await registerTools($)
      const scope = await makeScope($, next.signal)
      know(scope)
      await findHeldWork($, scope)
    })
    return next(e)
  }).catch(async ($, e, next) => {
    await afterFault($, placeAt('session.start', e), next.error)
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    await guard($, placeAt('turn.start', e, e.agentId), (know) => beginTurn($, e, { signal: next.signal, know }))
    return next(e)
  }).catch(async ($, e, next) => {
    await afterFault($, placeAt('turn.start', e, e.agentId), next.error)
    return next(e)
  })

  on('command.run', { command: /^orchestra:/ }, async ($, e, next) => {
    const answer = await guard($, placeOfCommand(e), (know) =>
      answerCommand($, e, { signal: next.signal, know }),
    )
    return answer ?? next(e)
  }).catch(async ($, e, next) => {
    const text = await afterFault($, placeOfCommand(e), next.error)
    return isAnswered(e.command) ? { text, exitCode: exitCodes.failed } : next(e)
  })

  on('tool.call', { tool: /^mcp__orchestra__/ }, ($, e, next) =>
    guard($, placeOfTool(e), (know) => answerTool($, e, { signal: next.signal, know })),
  ).catch(async ($, e, next) => ({
    deny: await afterFault($, placeOfTool(e), next.error),
  }))

  on('tool.offer', { provider: own }, async ($, e, next) => {
    const offered = await guard($, placeAt('tool.offer', e, e.agentId), () => isOffered($))
    return answerToolOffer(offered, () => next(e))
  }).catch(async ($, e, next) => {
    await afterFault($, placeAt('tool.offer', e, e.agentId), next.error)
    return next(e)
  })

  on('agent.offer', { provider: own }, async ($, e, next) => {
    const offered = await guard($, placeAt('agent.offer', e, e.agentId), () => isOffered($))
    return offered ? next(e) : { isOffered: false }
  }).catch(async ($, e, next) => {
    await afterFault($, placeAt('agent.offer', e, e.agentId), next.error)
    return next(e)
  })

  on('session.measure', { changed: 'rateLimits' }, async ($, e, next) => {
    await guard($, placeAt('session.measure', e), async (know) => {
      // A plain chat is measured too. All that is kept of it is that a week was seen, since a page may be typed later.
      const week = await readWeek($, e)
      if (!(await isOffered($))) return
      const scope = await makeScope($, next.signal)
      know(scope)
      await noteUsage($, week, scope)
    })
    return next(e)
  }).catch(async ($, e, next) => {
    await afterFault($, placeAt('session.measure', e), next.error)
    return next(e)
  })

  on('session.end', async ($, e, next) => {
    await guard($, placeAt('session.end', e), () => {
      noteEnd(e.sessionId, e.reason)
      return setOffered($, false)
    })
    return next(e)
  }).catch(async ($, e, next) => {
    await afterFault($, placeAt('session.end', e), next.error)
    return next(e)
  })
}
