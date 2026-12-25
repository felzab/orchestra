// The look for agents that give no sign. No turn of the coordinator's ends while it waits for its agents, so a timer looks.
//
// A long life of an agent or of a command says nothing, since sound ones run for hours. How long an agent gave no sign
// says it: Claude Code moves the commands of an agent at work to the background, so that one soon sends its next request,
// and only one that waits for such a command may rest for longer.
import type { AgentInfo, EngineInterface } from 'claude-code'
import { workFolder } from '../core/paths.ts'
import { findRunning, hasEnded, isOwnType } from '../io/agents.ts'
import { findRoots } from '../io/store.ts'
import { waitsFor } from '../ops/agents-section.ts'
import { opening } from '../text/due.ts'
import { watchTexts } from '../text/watch.ts'
import { workToLose } from './holder.ts'
import { askPart } from './turn.ts'

const minute = 60_000
const pause = 5 * minute
/**
 * How long an agent may give no sign. Of 9,843 agents no sound one was silent for longer than 16 minutes at work, and none
 * for longer than 81 while it waited for a command of its own.
 */
const longest = { atWork: 20 * minute, waiting: 90 * minute }

let timer: { readonly cancel: () => void } | null = null
let lookedAt = 0

/** One silence of an agent, from its last request on. */
interface Silence {
  readonly last: number
  /** How much of it the computer was awake. */
  awake: number
  isNamed: boolean
}
const silences = new Map<string, Silence>()

/** Run at each sign of an agent. The timer goes on while one runs and ends with the last. */
export function watchAgents($: EngineInterface): void {
  timer ??= $.clock.every(pause, () => {
    void askPart($, { event: 'clock.every', signal: new AbortController().signal }, watchTexts.step, () => look($))
  })
}

/** Names each silence that is too long once to the coordinator, who alone can judge it. It ends nothing. */
async function look($: EngineInterface): Promise<void> {
  const listed = await $.agent.list()
  if (!listed.some(({ type, status }) => isOwnType(type) && !hasEnded(status))) {
    timer?.cancel()
    timer = null
    silences.clear()
    return
  }
  const now = await $.clock.now()
  // No look is made while the computer sleeps, so the time between two of them counts for hardly more than the pause.
  const passed = Math.min(now - lookedAt, 2 * pause)
  lookedAt = now
  for (const agent of listed) measure(agent, now, passed)

  const work = await workToLose($)
  if (work === null) return
  const { agents } = await findRunning($, work, workFolder(await findRoots($), work))
  const found = agents.flatMap(({ agentId, name }) => {
    const silence = silences.get(agentId)
    const awaited = waitsFor(listed, agentId)
    // The agent it waits for is looked at itself.
    if (silence === undefined || silence.isNamed || awaited === 'agent') return []
    if (silence.awake < (awaited === null ? longest.atWork : longest.waiting)) return []
    return [{ silence, sentence: watchTexts.silent(name, Math.floor(silence.awake / minute), awaited !== null) }]
  })
  if (found.length === 0) return
  for (const { silence } of found) silence.isNamed = true
  const text = [opening, ...found.map(({ sentence }) => sentence)].join(' ')
  // A coordinator that is in a turn reads it there, after its calls under way.
  const { drop } = await $.prompt.submit({ text, wait: false })
  if (drop !== undefined) for (const { silence } of found) silence.isNamed = false
}

/** Adds what has passed to the agent's silence, or begins a new one where it has sent a request since the last look. */
function measure({ id, lastRequest, startTime }: AgentInfo, now: number, passed: number): void {
  const last = lastRequest?.at ?? startTime
  const silence = silences.get(id)
  if (silence?.last === last) silence.awake += passed
  else silences.set(id, { last, awake: Math.min(now - last, pause), isNamed: false })
}
