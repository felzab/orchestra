// Ends the session: what it no longer needs goes, and its record says when it ended.
//
// The order is: what keeps the session open, the trees, what a work leaves for its project, the recorded end, the plan,
// the sweep, and last the handback, which reads all as it stands then. The trees go first, while the session is open,
// since whether one may go is asked of the open session's branch. The session's own branch and the working files go
// behind the recorded end, since both stay for as long as the record names none. Each step does nothing twice, so a call
// that was cut off is taken up by the next one.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { agentsFolder, logFolder, planFile, workFile, workFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asPlan, asWork, type Work } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Call, EndFacts, EndPart, EndStep, Operation, Outcome } from '../core/types.ts'
import { setOffered } from '../events/offer.ts'
import { findRunning } from '../io/agents.ts'
import { tellWhileAway } from '../io/away.ts'
import { look } from '../io/holder.ts'
import { logLine } from '../io/log.ts'
import { changeJson, readEntries, readJson, readLines } from '../io/store.ts'
import { sweep } from '../io/sweep.ts'
import { endUnwritten, nameFile, ran, readState, step } from '../io/work.ts'
import { maskWords } from '../io/words.ts'
import { endSteps, endTexts } from '../text/end.ts'
import { secretStrings } from '../text/secrets.ts'
import { noteByHand } from '../text/work.ts'
import { clearTrees, type Open, tried } from './end-trees.ts'
import { waitingSteps } from './end-waiting.ts'

/** `parts` are asked and printed, and `steps` run, in their order. */
export function end($: EngineInterface, parts: readonly EndPart[], steps: readonly EndStep[]): Operation {
  return {
    name: 'end',
    summary: 'Ends the session, and with the last one the work, and says what came of it and what is left',
    input: {
      type: 'object',
      properties: {
        endsWork: {
          type: 'string',
          minLength: 1,
          description:
            "The person's own words that the whole work ends here, though something of it is not done. Only where they said so.",
        },
      },
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runEnd($, call, parts, steps),
    byHand: [
      'Go on only where no agent runs, or once the person said to stop those that do and you stopped each with TaskStop.',
      'Name each requirement in plan.json that has no evidence and was neither carried, dropped nor amended as not built. Go on only where there is none, or where the person said that the work ends here.',
      "Name each agent's tree that git worktree list prints, and leave it.",
      "In work.json write the time into the session's end, in the form 2026-01-02T03:04:05+01:00.",
      'Where plan.json names the session, set its state there to "ended". Where the person ended the work, set each session that is still "planned" to "dropped".',
      'Where no planned session is left, write into the end of the work itself in work.json the same time as "at", and as "how" "done", or "stopped" where the person ended it.',
      "Leave the working files in place, and name their folder for the person: the session's, below the work's in the cache root.",
      "Tell the person what came of it, what was done and where, how it was checked, what is theirs to do and what is left, each open entry of the ledger and each agent's tree among it, and which session comes next.",
      noteByHand,
    ],
  }
}

const failed = (text: string): Outcome => ({ kind: 'failed', text })

async function runEnd(
  $: EngineInterface,
  call: Call,
  parts: readonly EndPart[],
  steps: readonly EndStep[],
): Promise<Outcome> {
  const standing = await look($, call)
  if (standing.kind !== 'holds') return failed(endTexts.noSession)
  const { work: name } = standing.held
  const folder = workFolder(call.place.roots, name)
  const record = await readJson($, workFile(folder), asWork)
  if (record.kind === 'unreadable') return failed(nameFile(record.file))
  const work = record.kind === 'found' ? record.value : null
  const session = work === null ? undefined : (findOpenSession(work) ?? work.sessions.at(-1))
  if (work === null || session === undefined) return failed(endTexts.noSession)
  const open: Open = { work: name, session: session.name, folder }

  const [state, plan, lines, agents, running] = await Promise.all([
    readState($, call, work),
    readJson($, planFile(folder), asPlan),
    readLines($, logFolder(folder), asLogLine),
    readEntries($, agentsFolder(folder), asHelper),
    findRunning($, name, folder),
  ])
  const { endsWork: given } = call.input as { readonly endsWork?: string }
  // A work that has ended keeps the end it has.
  const words =
    given === undefined || work.end !== null ? null : await step(endSteps.maskWords, () => maskWords($, call, given))
  const next = words !== null || work.end !== null ? null : state.next
  const facts: EndFacts = {
    call,
    folder,
    work,
    session,
    plan: plan.kind === 'found' ? plan.value : null,
    next,
    lines: lines.items,
    endsWork: words?.text ?? null,
    // Where the last planned session fell away since, the end of the work is still to be recorded.
    isAgain: session.end !== null && words === null && (work.end !== null || next !== null),
  }
  const { isAgain } = facts

  /** What stands in front of the handback. */
  const said: (string | null)[] = [words?.isMasked === true ? secretStrings.notKept : null, words?.fault ?? null]
  const unlogged: string[] = []
  const note = async (name: string, words?: string): Promise<void> => {
    // A file that another program holds is waited for, so it is not tried at each step.
    if (unlogged.length > 0) return
    const fields = { step: name, ...(words === undefined ? {} : { words }) }
    const told = await tried($, call, endSteps.note, async () => [
      endUnwritten(await logLine($, call, 'ending', fields, open.work))?.text ?? null,
    ])
    unlogged.push(...told.filter((one) => one !== null))
  }

  const bars: string[] = []
  if (!isAgain) {
    const files = new Set([...agents.unreadable, ...running.unreadable].map(nameFile))
    bars.push(...[...files].map((told) => endTexts.notKnown(session.name, told)))
    // The note for the next session would lack what stands there.
    if (next !== null) bars.push(...lines.unreadable.map(nameFile))
  }
  if (plan.kind === 'unreadable') bars.push(nameFile(plan.file))
  if (bars.length === 0 && words !== null) await note(endSteps.endsWork, words.text)
  // None is asked once anything keeps the session open, since a later one may write, as the note is written for a reader
  // who goes out once. One that breaks ends the call and so keeps the session open too, on purpose.
  for (const part of isAgain ? [] : parts) {
    if (bars.length > 0) break
    if (part.kind === 'section' || (part.kind === 'bar' && words !== null)) continue
    const { why, answer } = await step(part.name, () => ask($, part, facts))
    if (why === null) await note(part.name, answer)
    else bars.push(why)
  }
  if (bars.length > 0) return failed(ran([...bars, ...said, ...unlogged]).text)

  // A tree that such a file names may stand unseen.
  said.push(...lines.unreadable.map(nameFile))
  const stays: string[] = []
  if (!isAgain) {
    // Each that ran as this call began was stopped by the person's answer.
    const stopped = new Set(running.agents.map(({ agentId }) => agentId))
    const cleared = await clearTrees($, call, open, {
      records: agents.items.map(({ value }) => value),
      lines: lines.items,
      stopped,
    })
    said.push(...cleared.said)
    stays.push(...cleared.stays)
    await note(endSteps.clear)
  }
  // Before the end of the work is recorded, since nobody would call again for a list that a cut-off call left out.
  for (const { name, run } of next === null ? waitingSteps($) : []) {
    said.push(...(await tried($, call, name, async () => [await run(facts)])))
    await note(name)
  }
  if (!isAgain) {
    const at = timeAt(await $.clock.now())
    const ending = { at, how: words === null ? ('done' as const) : ('stopped' as const) }
    const unended = endUnwritten(
      await changeJson($, call, workFile(folder), asWork, (old) =>
        old === null
          ? null
          : {
              sessions: old.sessions.map((one) => (one.name === session.name ? { ...one, end: one.end ?? at } : one)),
              end: old.end ?? (next === null ? ending : null),
            },
      ),
    )
    if (unended !== null) {
      return failed(ran([endTexts.notEnded(session.name, unended.text), ...said, ...stays, ...unlogged]).text)
    }
    await note(endSteps.record)
  }
  await setOffered($, false)

  const isStopped = words !== null || work.end?.how === 'stopped'
  const why = await endInPlan($, call, open, work, isStopped)
  if (why !== null) said.push(endTexts.notInPlan(why))
  // It deletes the session's own branch too, where that is merged.
  said.push(...(await tried($, call, endSteps.sweep, () => sweep($, call))))
  await note(endSteps.sweep)
  const ended = isStopped ? endTexts.workEnded(name) : endTexts.ended(session.name)
  const tell = async (): Promise<readonly string[]> => {
    await tellWhileAway($, call, 'ended', `${ended} ${endTexts.readReply}`)
    return []
  }
  said.push(...(await tried($, call, endSteps.tell, tell)))

  const handback: (string | null)[] = []
  for (const part of parts) {
    if (part.kind !== 'section') continue
    handback.push(...(await tried($, call, part.name, async () => [await part.text({ ...facts, stays })])))
  }
  await note(endSteps.handback)
  // One after another, since a step may rest on what the one before it wrote.
  for (const { name, run } of steps) {
    handback.push(...(await tried($, call, name, async () => [await run(facts)])))
    await note(name)
  }
  return { kind: why === null ? 'ran' : 'failed', text: ran([ended, ...said, ...unlogged, ...handback]).text }
}

/**
 * Asks a bar, or puts a question to the person: why the session stays open, or `null`, and the answer where one was given.
 * No answer, as after Esc, in a headless run and while the person is away, reaches `settle` as an empty text.
 */
async function ask(
  $: EngineInterface,
  part: Exclude<EndPart, { readonly kind: 'section' }>,
  facts: EndFacts,
): Promise<{ readonly why: string | null; readonly answer?: string }> {
  if (part.kind === 'bar') return { why: await part.ask(facts) }
  const asked = await part.ask(facts)
  if (asked === null) return { why: null }
  const words = await $.ui.ask(asked.question, [...asked.options]).catch(() => '')
  return { why: await asked.settle(words), answer: (await maskWords($, facts.call, words)).text }
}

/**
 * Sets the state of each session that has ended to `ended` and, where the person ended the work, of each that never began
 * to `dropped`. It gives why the plan could not be written, or `null`.
 */
async function endInPlan(
  $: EngineInterface,
  call: Call,
  { folder }: Open,
  { sessions: opened }: Work,
  isStopped: boolean,
): Promise<string | null> {
  const written = await changeJson($, call, planFile(folder), asPlan, (old) => {
    if (old === null) return null
    const sessions = old.sessions.map((one) => {
      if (opened.some(({ name }) => name === one.name)) return { ...one, state: 'ended' as const }
      return isStopped && one.state === 'planned' ? { ...one, state: 'dropped' as const } : one
    })
    return sessions.every(({ state }, at) => state === old.sessions[at]?.state) ? null : { sessions }
  })
  return endUnwritten(written)?.text ?? null
}
