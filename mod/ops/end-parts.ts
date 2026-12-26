// What `end` asks, prints and does beside its own work. A later session fills a file of its own that stands here already.
import type { EngineInterface } from 'claude-code'
import { agentsFolder } from '../core/paths.ts'
import { asHelper } from '../core/records.ts'
import type { EndFacts, EndPart } from '../core/types.ts'
import { findRunning, stopRunning } from '../io/agents.ts'
import { readEntries } from '../io/store.ts'
import { nameFile, ran } from '../io/work.ts'
import { askAboutAgents, askAboutReports, endPartTexts } from '../text/end-parts.ts'
import { endTexts } from '../text/end.ts'
import { stopTexts } from '../text/stop.ts'
import { finalParts } from './end-final.ts'
import { noteParts } from './end-note.ts'
import { planParts } from './end-plan.ts'
import { readingParts } from './end-reading.ts'
import { isReviewLeft, reviewParts } from './end-review.ts'
import { askCheck, isSimpleEnd, simpleParts } from './end-simple.ts'
import { stageParts } from './end-stages.ts'
import { findUnread } from './end-waiting.ts'
import { weekStopParts } from './end-week-stop.ts'
import { handbackParts } from './handback.ts'

/**
 * Bars and questions are asked in this order. The agents come behind what only reads the plan and the session's record, so
 * that none is stopped for an end that is declined anyway, as a reader of a stage that is still open, and before the note and its reader, who is an agent too. The reports come behind the agents,
 * since one may be filed while the person thinks about the question, and what is still to be read behind them, since a report
 * may have said that it was.
 */
export function endParts($: EngineInterface): readonly EndPart[] {
  return [
    ...withPlan([...planParts($), ...stageParts($)]),
    ...agentParts($),
    ...withPlan([
      { kind: 'bar', name: askAboutReports, ask: (facts) => askReports($, facts) },
      ...reviewParts($),
      ...finalParts($),
      ...noteParts($),
      ...readingParts($),
      ...handbackParts($),
    ]),
    ...only(isSimpleEnd, simpleParts($)),
    ...weekStopParts($),
  ]
}

/** The parts that say nothing of a session but of those that `isFor` takes. */
function only(isFor: (facts: EndFacts) => boolean, parts: readonly EndPart[]): readonly EndPart[] {
  const unless = <T>(ask: (facts: EndFacts) => Promise<T | null>) => (facts: EndFacts): Promise<T | null> => (isFor(facts) ? ask(facts) : Promise.resolve(null))
  return parts.map((part) => (part.kind === 'bar' ? { ...part, ask: unless(part.ask) } : part.kind === 'section' ? { ...part, text: unless(part.text) } : { ...part, ask: unless(part.ask) }))
}

const withPlan = (parts: readonly EndPart[]): readonly EndPart[] => only((facts) => !isSimpleEnd(facts), parts)

type Question = Extract<EndPart, { readonly kind: 'question' }>

/** What becomes of the agents that still run. */
function agentParts($: EngineInterface): readonly Question[] {
  return [{ kind: 'question', name: askAboutAgents, ask: (facts) => askAgents($, facts) }]
}

async function askAgents($: EngineInterface, facts: EndFacts): ReturnType<Question['ask']> {
  const { folder, work, session, endsWork } = facts
  const { agents } = await findRunning($, work.name, folder)
  if (agents.length === 0) return null
  const names = agents.map(({ name }) => name)
  // Without the writer of a repair its finding stays open, and without the reader of the note another has to go out, so the
  // session would not end. Where the person ends the whole work, neither keeps it open.
  const { items: helpers } = await readEntries($, agentsFolder(folder), asHelper)
  const isNeeded = helpers.some(({ value: { name, job, item } }) => names.includes(name) && (job === 'fix' || item === session.name))
  const hold = endsWork !== null ? null : isNeeded ? 'needed' : (await isHeldAnyway($, facts)) ? 'anyway' : null
  const { wait, stop, stay } = endPartTexts
  return {
    question: endPartTexts.question(session.name, endsWork === null ? null : work.name, names, hold),
    options: hold === null ? [wait, stop, stay] : [wait, stay],
    settle: async (words) => {
      if (words === stop) return stopAgents($, facts)
      if (words === stay) return endPartTexts.stays
      const isOwn = words !== '' && words !== wait
      return ran([endTexts.running(session.name, names), isOwn ? endPartTexts.answered(words) : null]).text
    },
  }
}

/** Whether one of the bars behind the question would keep the session open once every agent is stopped. Nothing is written. */
async function isHeldAnyway($: EngineInterface, facts: EndFacts): Promise<boolean> {
  if (isSimpleEnd(facts)) return (await askCheck($, facts)) !== null
  if ((await askReports($, facts)) !== null || (await isReviewLeft($, facts))) return true
  for (const part of finalParts($)) if (part.kind === 'bar' && (await part.ask(facts)) !== null) return true
  return false
}

/** Sets no stop of the person's, since the session ends anyway. */
async function stopAgents($: EngineInterface, { folder, work, session }: EndFacts): Promise<string | null> {
  const { unstopped, unreadable } = await stopRunning($, work.name, folder)
  if (unstopped.length === 0 && unreadable.length === 0) return null
  return ran([
    ...unstopped.map(({ name, reason }) => stopTexts.unstopped(name, reason)),
    ...unreadable.map(nameFile),
    endPartTexts.notAllStopped(session.name),
  ]).text
}

/** Behind a recorded end nobody can judge any more, so then it keeps nothing open. */
async function askReports($: EngineInterface, { folder, work, session }: EndFacts): Promise<string | null> {
  if (session.end !== null) return null
  const { items, unreadable } = await findUnread($, { folder, work: work.name, session })
  const [shut] = unreadable
  if (shut !== undefined) return nameFile(shut)
  return items.length === 0 ? null : endPartTexts.notJudged(session.name, items.map(({ name }) => name))
}
