// Says what waits in the folder and what a new work has to settle first. It takes nothing over: `open` does.
import type { EngineInterface } from 'claude-code'
import { unreadShares, wholeLooks } from '../core/check.ts'
import type { Answer, ToolForm } from '../core/types.ts'
import { answersFile, holderOf, type Work, worksIn } from '../core/work.ts'
import { findChecking } from '../io/agents.ts'
import { findWaitingPage } from '../io/asked.ts'
import { sayStanding } from '../io/branches.ts'
import { judgeFolder, wordGitSetUp } from '../io/folder.ts'
import { looseFiles } from '../io/git.ts'
import { settleLooks } from '../io/looks.ts'
import { readTier } from '../io/plan-tier.ts'
import { findFolder } from '../io/scope.ts'
import { readSettings } from '../io/settings.ts'
import { changeWork, readWorks, wasClearedHere, workFolder } from '../io/store.ts'
import { readWeek } from '../io/usage.ts'
import { checkTexts } from '../text/check.ts'
import { workTexts } from '../text/work.ts'
import { offerSetUp } from './setup.ts'

export const beginForm: ToolForm = {
  name: 'begin',
  summary: 'Says what waits in this folder, and what is to be settled before a new work',
  input: {
    type: 'object',
    properties: {
      work: { type: 'string', description: 'The work to go on with, where several wait.' },
      new: { type: 'boolean', description: 'True for a new work.' },
    },
    additionalProperties: false,
  },
}

export interface BeginInput {
  readonly work?: string
  readonly new?: boolean
}

/** Within so many milliseconds of its last call another conversation counts as at work. */
const isAtWorkFor = 5 * 60_000

export async function begin($: EngineInterface, { work: name, new: isNew = false }: BeginInput): Promise<Answer> {
  const folder = await findFolder($)
  const { works, unreadable } = await readWorks($)
  const here = worksIn(works, folder)
  const waiting = here.filter(({ endedAt }) => endedAt === null)
  const stages = here.filter(({ endedAt, nextStage }) => endedAt !== null && nextStage !== null)
  const names = [...waiting, ...stages].map((work) => work.name)
  if (name !== undefined && !names.includes(name)) return { isDone: false, text: workTexts.notWaiting(name, names) }

  // With nothing that waits, what they answer to "What shall I make?" is a new work.
  const isFirst = isNew || names.length === 0
  const said: (string | null)[] = []
  if ((await $.state.get({ plugin: 'orchestra', key: 'isScripted' })).value === true) said.push(workTexts.nobodyThere)
  if (isFirst) {
    const stand = await judgeFolder($, folder)
    if (stand.kind === 'refused') return { isDone: false, text: stand.why }
    if (stand.kind !== 'ready') said.push(stand.kind === 'needsGit' ? await wordGitSetUp($, folder) : stand.why)
  }
  said.push(await offerSetUp($), ...(await sayLeft($, here)))
  if (names.length === 0 && !isNew) said.push(workTexts.noneWaits, ...(await sayGone($, works, folder)))
  if (isFirst) said.push(...(await sayBeforeNew($, folder, here, waiting)))
  else {
    const chosen = waiting.filter((work) => name === undefined || work.name === name)
    const [one] = chosen
    if (chosen.length > 1) said.push(workTexts.severalWait(chosen.map((work) => work.name)))
    else if (one !== undefined) said.push(await sayOther($, one, false), await sayWaiting($, await settleLooks($, one)))
  }
  for (const stage of stages) {
    if (name === undefined || stage.name === name) said.push(workTexts.nextStage(stage, answersFile(await workFolder($, stage.name))))
  }
  said.push(...unreadable.map(workTexts.unreadable))
  const text = said.filter((one) => one !== null).join('\n')
  return { isDone: true, text: text === '' ? workTexts.nothingFirst : text }
}

/** What earlier works left for the person, once: the first `begin` behind each says it. */
async function sayLeft($: EngineInterface, here: readonly Work[]): Promise<readonly string[]> {
  const said: string[] = []
  for (const { name, endedAt, leftToDo } of here) {
    if (endedAt === null || leftToDo === null) continue
    said.push(workTexts.leftToDo(name, leftToDo))
    await changeWork($, name, () => ({ leftToDo: null }))
  }
  return said
}

async function sayWaiting($: EngineInterface, work: Work): Promise<string> {
  const checking = await findChecking($, work.checks)
  // Once somebody has looked at all of it later, nobody goes out for one that was cut off.
  const answered = wholeLooks(work).at(-1)?.askedAt ?? ''
  const isCutOff = work.kind === 'build' && work.checks.some((check) => {
    const { answeredAt = '', askedAt = '' } = check.looks.at(-1) ?? {}
    return answeredAt === null && askedAt > answered && !checking.includes(check)
  })
  const unread = unreadShares(work, checking)
  const page = await findWaitingPage($, work.name)
  const loose = await looseFiles($, work.folder)
  return [
    workTexts.waits(work, answersFile(await workFolder($, work.name)), isCutOff),
    ...(unread.length === 0 ? [] : [checkTexts.unreadShares(unread), workTexts.givesCall]),
    ...(loose.length === 0 ? [] : [workTexts.leftLoose(loose)]),
    ...(page === null ? [] : [workTexts.pageWaits(page)]),
  ].join('\n')
}

/** The question or the sentence on another conversation that worked on this work, or `null`. */
async function sayOther($: EngineInterface, work: Work, isNew: boolean): Promise<string | null> {
  const { conversations, stoppedAt, workedAt } = work
  if (conversations.at(-1) === (await $.session.id()) || wasClearedHere(work.name)) return null
  // Who changes nothing goes on beside a new work.
  if (isNew && work.kind === 'question') return null
  const isHeld = holderOf(work) !== undefined && stoppedAt === null
  const isAtWork = isHeld && (await $.clock.now()) - Date.parse(workedAt) < isAtWorkFor
  return isAtWork ? workTexts.atWork(work, isNew) : isNew ? null : workTexts.lastWorkedOn(work)
}

async function sayBeforeNew(
  $: EngineInterface,
  folder: string,
  here: readonly Work[],
  waiting: readonly Work[],
): Promise<readonly (string | null)[]> {
  const own = await $.session.id()
  const isOpenHere = (work: Work): boolean => holderOf(work) === own
  const others = waiting.filter((work) => !isOpenHere(work))
  const last = here.find(({ endedAt }) => endedAt !== null)
  const loose = await looseFiles($, folder)
  const { values, person, project } = await readSettings($, folder, null)
  const wrong = [...person.wrong, ...project.wrong]
  const week = await readWeek($)
  return [
    ...(await Promise.all(others.map((work) => sayOther($, work, true)))),
    ...waiting.filter(isOpenHere).map(({ name }) => workTexts.isOpenHere(name)),
    others.length === 0 ? null : workTexts.goesOnWaiting(others.map(({ name }) => name)),
    await sayStanding($, folder, last ?? null),
    loose.length === 0 ? null : workTexts.loose(loose),
    wrong.length === 0 ? null : workTexts.wrongSettings(wrong),
    values.thoroughness === 'auto' ? null : workTexts.levelSet(values.thoroughness),
    workTexts.figures(await readTier($)),
    week.kind === 'read' ? workTexts.leftOfWeek(week.percent, values.usageStopPercent) : null,
  ]
}

/** The unfinished works whose folder is gone, of which this one may be the folder under another name. */
async function sayGone($: EngineInterface, works: readonly Work[], folder: string): Promise<readonly string[]> {
  const said: string[] = []
  for (const work of works) {
    if (work.endedAt !== null || work.folder === folder || (await $.fs.exists(work.folder))) continue
    said.push(workTexts.folderGone(work, answersFile(await workFolder($, work.name))))
  }
  return said
}
