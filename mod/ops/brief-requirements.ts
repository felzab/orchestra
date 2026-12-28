// The order of the one agent who reads the requirements before anybody builds from them, written by the program whole.
import type { EngineInterface } from 'claude-code'
import { askedOf, askedPoints, findSteps } from '../core/due.ts'
import { StepFailed } from '../core/fault.ts'
import { isWriter } from '../core/jobs.ts'
import { asOneLine } from '../core/one-line.ts'
import { agentsFolder, ledgerFolder, planFile, requestFile, rulingsFile, workFile } from '../core/paths.ts'
import { requirementsItem } from '../core/plan-reading.ts'
import { isElsewhere } from '../core/ready.ts'
import { asHelper, asLedgerLine, asPlan, asRuling, asWork, type Session } from '../core/records.ts'
import { fenceOf } from '../core/report.ts'
import { partsOfSession } from '../core/savings.ts'
import { standingRulings } from '../core/sources.ts'
import type { BriefPart, BriefRefusal, OrderFacts } from '../core/types.ts'
import { readDue } from '../events/due.ts'
import { findLiveSession } from '../io/holder.ts'
import { readEntries, readJson, readLines, readText } from '../io/store.ts'
import { briefTexts } from '../text/brief.ts'
import { planReadingSteps, planReadingTexts, requirementsOrder as texts } from '../text/plan-reading.ts'
import { describePart, describeRequirement, type PlanReader } from './brief-savings.ts'

export function requirementsReader($: EngineInterface, session: Session): PlanReader {
  const part: BriefPart = { name: 'requirements', applies: () => true, text: (facts) => describe($, facts) }
  return {
    item: { id: requirementsItem(session.name), title: texts.title },
    ...{ checklists: ['conformance', 'words'], part, step: planReadingSteps.writeOrder },
    ...{ goesOut: planReadingTexts.goesOut, waits: planReadingTexts.waits },
  }
}

/**
 * Refuses an order to build while the reading of the requirements stands, since the first who builds ends it, and one to mend
 * while something that its reader found is still to be settled, which is put right in the plan. Behind it, one to build a part
 * while the person is asked about a requirement of it that the reader named.
 */
export function askedRefusal($: EngineInterface): BriefRefusal {
  return {
    name: 'asked',
    isPassable: true,
    ask: async ({ item, job, session, folder, scope }) => {
      if (!isWriter(job)) return null
      // At every other level nothing is to be read before the first agent builds.
      const live = session.way === 'thorough' ? await findLiveSession($, scope) : null
      const reading = live === null ? null : findSteps({ ...(await readDue($, scope, live)), isWeekHeld: false }).reading
      if (reading !== null && (job === 'build' || reading.names.length > 0)) return reading.sentence ?? planReadingTexts.notOver
      if (job !== 'build') return null
      const { items } = await readLines($, ledgerFolder(folder), asLedgerLine)
      const ids = askedOf(item, askedPoints(items))
      return ids.length === 0 ? null : planReadingTexts.notAnswered(item.id, ids)
    },
  }
}

/** What the reader reads: the person's words, what they decided since, and each part with its requirement lines. */
async function describe($: EngineInterface, { session, folder }: OrderFacts): Promise<string> {
  const [record, planned, agents, request, rulings] = await Promise.all([
    readJson($, workFile(folder), asWork),
    readJson($, planFile(folder), asPlan),
    readEntries($, agentsFolder(folder), asHelper),
    readText($, requestFile(folder)),
    readLines($, rulingsFile(folder), asRuling),
  ])
  if (record.kind !== 'found' || planned.kind !== 'found')
    throw new StepFailed(planReadingSteps.readPlan, new Error('not read'))
  const [work, plan] = [record.value, planned.value]
  const parts = partsOfSession(plan, work.kind, session.name)
  const facts = { plan, session, helpers: agents.items.map(({ value }) => value) }
  const unplaced = (plan.requirements ?? [])
    .filter((one) => (one.session ?? session.name) === session.name && !isElsewhere(one, [session.name]) && !parts.some(({ requirements }) => requirements.includes(one.id)))
    .map(describeRequirement)
  const answers = standingRulings(rulings.items).map(({ ruling: { number, question, answer, note } }) =>
    texts.answer(number, question === null ? null : asOneLine(question), asOneLine(answer), note === null ? null : asOneLine(note)),
  )
  // `plan-show` names the request and a ruling that cannot be read among what is missing, above this order's call.
  const words = request.kind === 'found' ? request.value.trimEnd() : ''
  const fence = fenceOf(words)
  // Where somebody has read it already, nobody goes out with this order.
  const specification = plan.sessions.find(({ name }) => name === session.name)?.specification ?? null
  const sections: readonly (readonly [string, readonly string[]])[] = [
    [texts.aim, [texts.questions]],
    [texts.specification, specification === null ? [] : [texts.unread(`${folder}/${specification}`, `${folder}/design`)]],
    [texts.words, words === '' ? [] : [texts.asSaid(requestFile(folder)), `${fence}\n${words}\n${fence}`]],
    [texts.answers, answers.length === 0 ? [] : [answers.join('\n')]],
    [
      texts.parts,
      [
        texts.asOf(planFile(folder)),
        ...parts.map((part) => {
          const premises = part.premises.map(({ claim, source }) => texts.premise(briefTexts.premise(asOneLine(claim), asOneLine(source))))
          return [describePart(part, facts), ...premises].join('\n')
        }),
        ...(unplaced.length === 0 ? [] : [[texts.unplaced, '', ...unplaced].join('\n')]),
      ],
    ],
  ]
  return sections
    .filter(([, blocks]) => blocks.length > 0)
    .map(([heading, blocks]) => [`## ${heading}`, ...blocks].join('\n\n'))
    .join('\n\n')
}
