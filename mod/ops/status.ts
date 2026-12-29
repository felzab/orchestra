// What stands: the work of this folder, who checked it, what waits for the person, the week and what is wrong with orchestra.
import type { EngineInterface } from 'claude-code'
import { isAnswered, looksAtWish } from '../core/check.ts'
import type { Answer } from '../core/types.ts'
import { holderOf, type Work } from '../core/work.ts'
import { runs } from '../io/agents.ts'
import { findWaitingPages } from '../io/asked.ts'
import { wordWaiting } from '../io/away.ts'
import { readUnchecked } from '../io/changed-count.ts'
import { type Fault, refusedCalls } from '../io/fault.ts'
import { findOpenQuestions } from '../io/said.ts'
import { findFolder } from '../io/scope.ts'
import { readSettings } from '../io/settings.ts'
import { dataFolder, FileTrouble, readLines, readWorks, wasClearedHere } from '../io/store.ts'
import { readWeek } from '../io/usage.ts'
import { faultTexts } from '../text/fault.ts'
import { statusTexts } from '../text/status.ts'

/** The answer to `/orchestra:status`. It changes nothing. */
export async function status($: EngineInterface): Promise<Answer> {
  const folder = await findFolder($)
  const own = await $.session.id()
  const { works, unreadable } = await readWorks($)
  const here = works.filter((work) => work.folder === folder).toSorted((one, other) => other.workedAt.localeCompare(one.workedAt))
  const open = here.filter(({ endedAt }) => endedAt === null)
  const work = open.find((one) => holderOf(one) === own) ?? open[0]
  const isHere = work !== undefined && (holderOf(work) === own || wasClearedHere(work.name))
  const others = open.filter((one) => one !== work)
  const { values, person, project } = await readSettings($, folder, work ?? null)
  const week = await readWeek($)

  const said = work === undefined ? [sayLast(here)] : [statusTexts.isOpen(work.name)]
  const checking = work === undefined ? 0 : await countChecking($, work)
  if (work !== undefined && work.kind === 'build') said.push(await sayChecked($, work, checking))
  if (others.length > 0) said.push(statusTexts.others(others.map(({ name }) => name)))
  for (const { name, endedAt, nextStage } of here) {
    if (endedAt !== null && nextStage !== null) said.push(statusTexts.nextStage(name, nextStage))
  }

  if (work !== undefined) {
    const needs = [...(await sayWaiting($, work)), ...(work.stoppedAt === null ? [] : [statusTexts.isStopped])]
    said.push('', statusTexts.needs, ...(needs.length === 0 ? [statusTexts.nothing] : needs.map(statusTexts.need)))
    said.push('', statusTexts.next)
    if (!isHere) said.push(statusTexts.elsewhere(work.title))
    else if (checking > 0) said.push(statusTexts.checking(checking), statusTexts.onceChecked)
    else said.push(needs.length === 0 ? statusTexts.goesOn : statusTexts.onceDone)
  }
  if (week.kind === 'read') said.push('', statusTexts.week(week.percent, values.usageStopPercent))

  const wrong = [
    ...unreadable.map(statusTexts.unreadable),
    ...person.wrong,
    ...project.wrong,
    ...refusedCalls().map(faultTexts.refused),
    ...(await sayFaults($, work?.name ?? null)),
  ]
  if (wrong.length > 0) said.push('', statusTexts.wrong, ...wrong.map((one) => `- ${one}`))
  return { isDone: true, text: said.join('\n') }
}

/** Where no work is open: the last one that ended, or that none is there. */
function sayLast(here: readonly Work[]): string {
  const last = here.find(({ endedAt }) => endedAt !== null)
  return last?.endedAt == null ? statusTexts.noWork : statusTexts.ended(last.name, last.endedAt)
}

async function countChecking($: EngineInterface, { checks }: Work): Promise<number> {
  const running = await Promise.all(checks.map(({ agentId }) => runs($, agentId)))
  return running.filter(Boolean).length
}

async function sayChecked($: EngineInterface, work: Work, checking: number): Promise<string> {
  const last = looksAtWish(work).at(-1)
  if (last === undefined) {
    if (checking > 0) return statusTexts.checking(checking)
    return work.level === 'unchecked' ? statusTexts.isUnchecked : statusTexts.nobodyYet
  }
  const { since } = await readUnchecked($, work)
  const agents = new Set(looksAtWish(work).filter(isAnswered).map(({ agentId }) => agentId)).size
  return statusTexts.checked(agents, last.answeredAt ?? last.askedAt, since?.hasUncounted === true ? null : (since?.lines ?? null), since?.files ?? null)
}

/** What waits for the person. Somebody who is away reads what `/orchestra:back` would say. */
async function sayWaiting($: EngineInterface, work: Work): Promise<readonly string[]> {
  const { awaySince } = work
  if (awaySince !== null) return wordWaiting($, { ...work, awaySince })
  const [pages, questions] = await Promise.all([findWaitingPages($, work.name), findOpenQuestions($, work.name)])
  return [
    ...pages.map(({ count, at }) => statusTexts.page(count, at)),
    ...questions.flatMap(({ question }) => (question === null ? [] : [statusTexts.question(question)])),
  ]
}

/** The faults of this conversation and of the work, in one line. */
async function sayFaults($: EngineInterface, name: string | null): Promise<readonly string[]> {
  const own = await $.session.id()
  try {
    const { lines } = await readLines($, `${await dataFolder($)}/faults.jsonl`)
    const faults = (lines as readonly Fault[]).filter(({ conversation, work }) => conversation === own || (name !== null && work === name))
    const last = faults.at(-1)
    return last === undefined ? [] : [statusTexts.fault(faults.length, last.at, last.report.signature)]
  } catch (error) {
    if (!(error instanceof FileTrouble)) throw error
    return [statusTexts.unreadable(error.message)]
  }
}
