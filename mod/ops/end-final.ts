// The final reading of a work, and what the person reads of the whole of it.
import type { EngineInterface } from 'claude-code'
import { findStage, isAccepted, type Ordered } from '../core/covered.ts'
import { saidIn } from '../core/likely.ts'
import { asOneLine } from '../core/order.ts'
import { agentsFolder, requestFile, workFile } from '../core/paths.ts'
import { asHelper, asWork } from '../core/records.ts'
import { hasToLand, type TableRow } from '../core/requirement-table.ts'
import { readSource } from '../core/sources.ts'
import { timeAt } from '../core/time.ts'
import type { EndFacts, EndPart } from '../core/types.ts'
import { FileShut, readStand } from '../io/readings.ts'
import { readEntries, readJson, readText } from '../io/store.ts'
import { readUsage } from '../io/usage.ts'
import { nameFile } from '../io/work.ts'
import { coveredTexts } from '../text/covered.ts'
import { askAboutFinal, finalTexts as texts } from '../text/final.ts'
import { judgePlan } from './plan-show.ts'
import { builtIn, holdsAll, whyNoFinal } from './review-final.ts'

export function finalParts($: EngineInterface): readonly EndPart[] {
  return [{ kind: 'bar', name: askAboutFinal, ask: (facts) => askFinal($, facts) }]
}

/** Behind a recorded end nobody can read any more, so then it keeps nothing open. */
async function askFinal($: EngineInterface, { call, folder, session, next }: EndFacts): Promise<string | null> {
  if (session.end !== null || next !== null) return null
  try {
    const stand = await readStand($, folder)
    if ((await whyNoFinal($, call, stand)) !== null) return null
    const ordered: Ordered[] = []
    for (const one of stand.ordered) {
      const isOwn = one.stage.stage === 'final' && stand.session.stages?.includes(one.stage) === true
      if (isOwn && (await holdsAll($, call, stand, one.stage.commit))) ordered.push(one)
    }
    const found = findStage('final', [], { readings: stand.readings, ordered })
    if ('read' in found) return null
    return coveredTexts.stays(session.name, [found.gap.kind === 'waits' ? coveredTexts.gap(found.gap, { by: '' }) : texts.unread])
  } catch (error) {
    if (error instanceof FileShut) return coveredTexts.stays(session.name, [nameFile(error.file)])
    throw error
  }
}

const part = (heading: string, lines: readonly string[]): string => [`## ${heading}`, '', ...lines].join('\n')

/** The part of the handback on everything the person asked for, or `null` where the work goes on. */
export async function describeWishes($: EngineInterface, { call, folder, work, plan, next, lines: log }: EndFacts): Promise<string | null> {
  if (next !== null || builtIn(work).length < 2) return null
  const request = await readText($, requestFile(folder))
  if (request.kind === 'unreadable') return part(texts.wishes, [nameFile(request.file)])
  if (request.kind === 'missing') return null
  const { rows, rulings, amendments } = await judgePlan($, folder, work, plan)

  const byRuling = (number: number | null | undefined): string | null => {
    const at = rulings.items.find((one) => one.number === number)?.at
    return at === undefined ? null : texts.leftOut(at)
  }
  const { items: helpers } = await readEntries($, agentsFolder(folder), asHelper)
  /** Whether it was made all the same: its words changed since it landed, or its result is one that never lands. */
  const isMade = ({ requirement, item: id }: TableRow): boolean => {
    const item = plan?.items?.find((one) => one.id === id)
    const isTaken = ({ value: { name, item: of, rounds = 1 } }: (typeof helpers)[number]): boolean => of === id && isAccepted(name, rounds, log)
    return item?.landed !== undefined || (item !== undefined && !hasToLand(requirement, item, work) && helpers.some(isTaken))
  }
  const endingOf = (row: TableRow): string => {
    const { carried, dropped, notBuilt } = row.requirement
    const amendment = amendments.items.find(({ id }) => id === notBuilt)
    switch (row.state) {
      case 'proven':
        return texts.done
      case 'built':
        return texts.unshown
      case 'dropped':
        return byRuling(dropped?.ruling) ?? texts.unbuilt
      case 'amended':
        return byRuling(amendment?.ruling) ?? (amendment === undefined ? texts.unbuilt : texts.leftOutFor(asOneLine(amendment.reason)))
      case 'carried':
        // No further session comes, so whoever put it off to one did not leave it out.
        return row.isToSession ? texts.unbuilt : (byRuling(carried?.ruling) ?? texts.passedOn(carried?.holder ?? ''))
      case 'open':
        return isMade(row) ? texts.unshown : texts.unbuilt
    }
  }
  const lines = [...request.value.matchAll(/^(\d+)\. (.*)$/gm)].flatMap(([, digits, sentence = '']) => {
    const number = Number(digits)
    if (plan?.context?.includes(number) === true) return []
    const own = rows.filter(({ requirement }) => readSource(requirement.source)?.sentences.includes(number) === true)
    const endings = [...new Set(own.map(endingOf))]
    const said = endings.map((ending) =>
      texts.ending(
        ending,
        endings.length === 1 ? [] : own.filter((one) => endingOf(one) === ending).map(({ requirement }) => asOneLine(requirement.statement)),
      ),
    )
    return [texts.wish(number, sentence.trim(), said.length === 0 ? [texts.unbuilt] : said)]
  })
  // Whoever typed it reads this answer as it stands.
  return lines.length === 0 ? null : part(texts.wishes, [...lines, ...(call.caller === 'coordinator' ? ['', texts.sayWhere] : [])])
}

/** The part of the handback with the figures of the work, or `null`. It is not asked for where one paragraph said it all. */
export async function describeFigures($: EngineInterface, facts: EndFacts): Promise<string | null> {
  const { call, folder, session, lines } = facts
  const told = saidIn(null, lines, session.name)
  // The facts stand as before this call, which has recorded the end by now.
  const work = session.end === null ? await readJson($, workFile(folder), asWork) : null
  const recorded = work?.kind === 'found' ? work.value.sessions.find(({ name }) => name === session.name)?.end : session.end
  const ended = recorded ?? timeAt(await $.clock.now())
  const usage = lines.filter((line) => line.kind === 'usage' && line.session === session.name)
  // At a later call the week has gone on without the session.
  const now = session.end === null ? await readUsage($) : null
  const share = shareOf(usage, now?.kind === 'read' ? now : undefined)
  call.signal.throwIfAborted()
  return part(texts.figures, [`${texts.share(share)} ${texts.end(told?.end ?? null, ended)}`])
}

/** The points of the week between the session's start and its end, which is noted only behind this part and is `now` till then. */
function shareOf(usage: EndFacts['lines'], now: { readonly percent: number; readonly resetsAt: string | null } | undefined): number | null {
  const [start, noted] = ['start', 'end'].map((when) => usage.find((line) => line.when === when))
  const end = noted ?? now
  if (typeof start?.percent !== 'number' || typeof end?.percent !== 'number') return null
  const isOneWeek = typeof start.resetsAt === 'string' && start.resetsAt === end.resetsAt && end.percent >= start.percent
  return isOneWeek ? Math.round(end.percent - start.percent) : null
}
