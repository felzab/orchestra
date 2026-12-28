// Ends the session: what it no longer needs goes, and its record says when it ended.
//
// The order is: what keeps the session open, the trees, what a work leaves for its project, the recorded end, the sweep,
// and last what came of it, which reads all as it stands then. The trees go first, while the session is open, since
// whether one may go is asked of the open session's branch. The session's own branch and the working files go behind the
// recorded end, since both stay for as long as the record names none. Each step does nothing twice, so a call that was cut
// off is taken up by the next one.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { agentsFolder, logFolder, workFile, workFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asWork } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Call, EndFacts, Operation, Outcome } from '../core/types.ts'
import { findRunning } from '../io/agents.ts'
import { tellWhileAway } from '../io/away.ts'
import { look, readHeld, takeFolder } from '../io/holder.ts'
import { logLine } from '../io/log.ts'
import { takeBranch } from '../io/own-changes.ts'
import { changeJson, readEntries, readJson, readLines } from '../io/store.ts'
import { sweep } from '../io/sweep.ts'
import { noteWeek } from '../io/week-log.ts'
import { takeWindowBack } from '../io/window.ts'
import { endUntaken, endUnwritten, nameFile, ran, step } from '../io/work.ts'
import { maskWords } from '../io/words.ts'
import { findBothWorks } from '../io/works.ts'
import { endWaitingStep } from '../text/end-waiting.ts'
import { endSteps, endTexts } from '../text/end.ts'
import { estimateSteps } from '../text/estimate.ts'
import { secretStrings } from '../text/secrets.ts'
import { noteByHand, workSteps } from '../text/work.ts'
import { stagesOf } from './begin.ts'
import { askCheck, sayUnchecked, sayStage, sayPages, sayUpdates } from './end-simple.ts'
import { askAboutAgents } from './end-agents.ts'
import { clearTrees, type Open, tried } from './end-trees.ts'
import { leaveForProject } from './end-waiting.ts'
import { simpleSteps } from '../text/simple.ts'
import { askAgentsStep } from '../text/end-agents.ts'

export function end($: EngineInterface): Operation {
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
            "The person's own words that the whole work ends here, though something of it is not done or not read. Once all of it is built, \"good enough\" says so too. Between two stages it takes the next one away. Only where they said so.",
        },
        nextStage: {
          type: 'string',
          minLength: 1,
          description:
            'Of a work that goes in stages, what the next one builds, in a sentence or two and in the words of the list they agreed to. Only where one is still to be built. A start in a new conversation then names it, and `open` begins it under the same name.',
        },
      },
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runEnd($, call),
    byHand: [
      'Go on only where no agent runs, or once the person said to stop those that do and you stopped each with TaskStop.',
      'Go on only once somebody who did not build it has checked what stands, or where the person said that the work ends here.',
      "Name each agent's tree that git worktree list prints, and leave it.",
      "Name each step, fault of a dependency and question to the person that the ledger holds open, and say that no later start shows them.",
      "In work.json write the time into the session's end, in the form 2026-01-02T03:04:05+01:00.",
      'Write into the end of the work itself in work.json the same time as "at", and as "how" "done", or "stopped" where the person ended it.',
      "Where a further stage of the work is still to be built, write what it builds into the session's nextStage in work.json. Where the person no longer wants it, take that field out.",
      "Leave the working files in place, and name their folder for the person: the session's, below the work's in the cache root.",
      "Tell the person what came of it, what was done and where, how it was checked, what is theirs to do and what is left, each open entry of the ledger and each agent's tree among it.",
      noteByHand,
    ],
  }
}

const failed = (text: string): Outcome => ({ kind: 'failed', text })

async function runEnd($: EngineInterface, call: Call): Promise<Outcome> {
  const { endsWork: given, nextStage } = call.input as { readonly endsWork?: string; readonly nextStage?: string }
  const standing = await look($, call)
  const atHand = standing.kind === 'holds' ? standing.held.work : null
  // Of a work at hand that has not ended the words end that one.
  if (given !== undefined && nextStage === undefined && (atHand === null || (await isOver($, call, atHand)))) {
    const dropped = await dropStage($, call, given)
    if (dropped !== null) return dropped
  }
  const name = atHand ?? (await takeFinished($, call))
  if (name === null) return failed(endTexts.noSession)
  const folder = workFolder(call.place.roots, name)
  // Before the record is read, by which the project's own check, the closing message and the merge go.
  await step(workSteps.seeToBranch, () => takeBranch($, call, workFile(folder)))
  const record = await readJson($, workFile(folder), asWork)
  if (record.kind === 'unreadable') return failed(nameFile(record.file))
  const work = record.kind === 'found' ? record.value : null
  const session = work === null ? undefined : (findOpenSession(work) ?? work.sessions.at(-1))
  if (work === null || session === undefined) return failed(endTexts.noSession)
  const open: Open = { work: name, session: session.name, folder }

  const [lines, agents, running] = await Promise.all([
    readLines($, logFolder(folder), asLogLine),
    readEntries($, agentsFolder(folder), asHelper),
    findRunning($, name, folder),
  ])
  // A work that has ended keeps the end it has.
  const words =
    given === undefined || work.end !== null ? null : await step(endSteps.maskWords, () => maskWords($, call, given))
  const stage = nextStage === undefined ? null : await step(endSteps.maskWords, () => maskWords($, call, nextStage))
  const facts: EndFacts = {
    call,
    folder,
    work,
    session,
    lines: lines.items,
    endsWork: words?.text ?? null,
    isAgain: work.end !== null,
  }
  const { isAgain } = facts

  /** What stands in front of what came of it. */
  const isMasked = words?.isMasked === true || stage?.isMasked === true
  const said: (string | null)[] = [isMasked ? secretStrings.notKept : null, words?.fault ?? stage?.fault ?? null]
  const unlogged: string[] = []
  /** Writes down what the person said. */
  const note = async (name: string, words: string): Promise<void> => {
    // A file that another program holds is waited for, so it is not tried for each answer.
    if (unlogged.length > 0) return
    const told = await tried($, call, endSteps.note, async () => [
      endUnwritten(await logLine($, call, 'ending', { step: name, words }, open.work))?.text ?? null,
    ])
    unlogged.push(...told.filter((one) => one !== null))
  }

  /** Why the session stays open. The person's words that the work ends here are noted first, and pass the check. */
  const findBars = async (): Promise<readonly string[]> => {
    const files = new Set([...agents.unreadable, ...running.unreadable].map(nameFile))
    if (files.size > 0) return [...files].map((told) => endTexts.notKnown(session.name, told))
    if (words !== null) await note(endSteps.endsWork, words.text)
    // One that breaks ends the call and so keeps the session open too, on purpose.
    const { why, answer } = await step(askAgentsStep, () => askAboutAgents($, facts))
    if (answer !== undefined) await note(askAgentsStep, answer)
    if (why !== null) return [why]
    const unchecked = words === null ? await step(simpleSteps.askCheck, () => askCheck($, facts)) : null
    return unchecked === null ? [] : [unchecked]
  }
  const bars = isAgain ? [] : await findBars()
  if (bars.length > 0) return failed(ran([...bars, ...said, ...unlogged]).text)

  // Read again, since the person may have answered, and agents may have ended, since this call began.
  const [records, { items: told }] = await Promise.all([
    readEntries($, agentsFolder(folder), asHelper),
    readLines($, logFolder(folder), asLogLine),
  ])
  // A tree that such a file names may stand unseen.
  said.push(...[...lines.unreadable, ...records.unreadable].map(nameFile))
  const cleared = await clearTrees($, call, open, { records: records.items.map(({ value }) => value), lines: told })
  const { stays } = cleared
  /** The answer where the end is not recorded after all. */
  const stop = (why: string): Outcome =>
    failed(ran([...said, why, ...stays.map(({ text }) => text), ...unlogged]).text)
  said.push(...cleared.said)

  // Before the end of the work is recorded, since nobody would call again for what is missing in the list.
  const list = { isWhole: false }
  const leave = async (): Promise<readonly (string | null)[]> => {
    const { text, isWhole } = await leaveForProject($, facts)
    list.isWhole = isWhole
    return [text]
  }
  said.push(...(await tried($, call, endWaitingStep, leave)))
  if (!list.isWhole) {
    if (!isAgain) return stop(endTexts.listNotWhole(session.name))
    said.push(endTexts.listStillNotWhole)
  }
  const named = stage === null ? {} : { nextStage: stage.text }
  if (!isAgain) {
    const at = timeAt(await $.clock.now())
    const ending = { at, how: words === null ? ('done' as const) : ('stopped' as const) }
    const unended = endUnwritten(
      await changeJson($, call, workFile(folder), asWork, (old) =>
        old === null
          ? null
          : {
              sessions: old.sessions.map((one) => (one.name === session.name ? { ...one, ...named, end: one.end ?? at } : one)),
              end: old.end ?? ending,
            },
      ),
    )
    if (unended !== null) return stop(endTexts.notEnded(session.name, unended.text))
  } else if (stage !== null) {
    const unnamed = endUnwritten(
      await changeJson($, call, workFile(folder), asWork, (old) =>
        old === null ? null : { sessions: old.sessions.map((one) => (one.name === session.name ? { ...one, ...named } : one)) },
      ),
    )
    if (unnamed !== null) return stop(endTexts.stageNotKept(unnamed.text))
  }

  const isStopped = words !== null || work.end?.how === 'stopped'
  // It deletes the session's own branch too, where that is merged.
  said.push(...(await tried($, call, endSteps.sweep, () => sweep($, call))))
  const ended = isStopped || stage === null ? endTexts.workEnded(name) : endTexts.ended(session.name)
  const tell = async (): Promise<readonly string[]> => {
    await tellWhileAway($, call, 'ended', `${ended} ${endTexts.readReply}`)
    return []
  }
  said.push(...(await tried($, call, endSteps.tell, tell)))

  const outcome = { isTold: false }
  const sayOutcome = async (): Promise<readonly string[]> => {
    const text = await sayUnchecked($, { ...facts, stays })
    // It says itself that the work has ended.
    outcome.isTold = true
    return [text]
  }
  const closing = [
    ...(await tried($, call, simpleSteps.sayOutcome, sayOutcome)),
    ...(await tried($, call, simpleSteps.nameStage, async () => [await sayStage($, facts)])),
    ...(await tried($, call, simpleSteps.namePages, async () => [(await sayPages($, facts)).join('\n')])),
    ...(await tried($, call, simpleSteps.sayUpdates, async () => [await sayUpdates($, facts)])),
  ]
  const share = async (): Promise<readonly string[]> => {
    await noteWeek($, call, 'end')
    return []
  }
  const unset = async (): Promise<readonly string[]> => {
    await takeWindowBack($)
    return []
  }
  // At a later call the week has gone on without the session.
  if (session.end === null) closing.push(...(await tried($, call, estimateSteps.noteWeek, share)))
  closing.push(...(await tried($, call, endSteps.unsetWindow, unset)))
  return { kind: 'ran', text: ran([outcome.isTold ? null : ended, ...said, ...unlogged, ...closing]).text }
}

/**
 * Takes the folder for the finished work whose outcome the person asks for by a typed `end` in another conversation than
 * the one that ended it, and gives the work's name. `null` where there is none. As in that one, nothing else then finds
 * an open session.
 */
async function takeFinished($: EngineInterface, call: Call): Promise<string | null> {
  if (call.caller !== 'person') return null
  const held = await readHeld($, call)
  if (held.kind !== 'found') return null
  const { work } = held.value
  if (!(await isOver($, call, work))) return null
  return (await takeFolder($, call, work)).kind === 'written' ? work : null
}

/** Whether the record of this work says that it has ended. */
async function isOver($: EngineInterface, { place }: Call, work: string): Promise<boolean> {
  const record = await readJson($, workFile(workFolder(place.roots, work)), asWork)
  return record.kind === 'found' && record.value.end !== null
}

/**
 * Takes away the stage that is still to be built in this folder, whichever conversation named it, and keeps the person's
 * words in the log of its work. `null` where there is none.
 */
async function dropStage($: EngineInterface, call: Call, given: string): Promise<Outcome | null> {
  const { all } = await step(workSteps.findWorks, () => findBothWorks($, call))
  const stages = stagesOf(all.items, call.place.workspace)
  const [first] = stages
  if (first === undefined) return null
  if (stages.length > 1) return failed(endTexts.whichStage(stages.map(({ name }) => name)))
  const { name, last, stage } = first
  const words = await step(endSteps.maskWords, () => maskWords($, call, given))
  const untaken = endUntaken(await step(workSteps.takeFolder, () => takeFolder($, call, name)))
  if (untaken !== null) return untaken
  const unlogged = endUnwritten(await step(endSteps.note, () => logLine($, call, 'ending', { step: endSteps.endsWork, words: words.text }, name)))
  const kept = endUnwritten(
    await changeJson($, call, workFile(workFolder(call.place.roots, name)), asWork, (old) =>
      // JSON leaves out a field that is `undefined`.
      old === null || old.end === null ? null : { sessions: old.sessions.map((one) => (one.name === last.name ? { ...one, nextStage: undefined } : one)) },
    ),
  )
  const beside = [words.isMasked ? secretStrings.notKept : null, words.fault, unlogged?.text ?? null]
  return kept === null ? ran([endTexts.stageDropped(name, stage), ...beside]) : failed(ran([endTexts.stageNotDropped(name, kept.text), ...beside]).text)
}
