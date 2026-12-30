// Takes in what the person answered on a page: from a block they pasted, or from the page's own database, where its button
// puts them. The handler of a prompt calls `takeAnswers` by itself, and Claude calls the tool where no message came.
import type { EngineInterface } from 'claude-code'
import type { Said } from '../../types/index.d.ts'
import { type AskedItem, type Block, decisionOn, findBlock, type Given, judgeBlock, recommendedFor } from '../core/block.ts'
import type { Answer, JsonObject, ToolForm } from '../core/types.ts'
import { answersFile, type Work } from '../core/work.ts'
import { type AskedPage, changePage, findPage, findWaitingPage, type Round } from '../io/asked.ts'
import { readDrafts, readSent, ruleOn, sentCall } from '../io/publish.ts'
import { inTime, readTime } from '../io/scope.ts'
import { addLines, findLastWork, findOwnWork, workFolder } from '../io/store.ts'
import { maskValue } from '../io/words.ts'
import { answersTexts } from '../text/pages.ts'
import { secretStrings } from '../text/secrets.ts'
import { toolTexts } from '../text/tools.ts'

export const answersForm: ToolForm = {
  name: 'answers',
  summary: answersTexts.summary,
  input: {
    type: 'object',
    properties: {
      block: { type: 'string', minLength: 1, description: answersTexts.block },
      inConversation: { type: 'boolean', description: answersTexts.inConversation },
    },
    additionalProperties: false,
  },
}

export interface AnswersInput {
  readonly block?: string
  readonly inConversation?: boolean
}

const refuse = (text: string): Answer => ({ isDone: false, text })

/** Records what the person answered on a page. */
export async function answers($: EngineInterface, { block: text, inConversation = false }: AnswersInput): Promise<Answer> {
  if (inConversation) return text === undefined ? settlePage($) : refuse(toolTexts.malformed(answersForm.name, answersTexts.oneAlone))
  const block = text === undefined ? null : findBlock(text)
  return text !== undefined && block === null
    ? refuse(toolTexts.malformed(answersForm.name, answersTexts.noBlock))
    : takeAnswers($, block)
}

async function settlePage($: EngineInterface): Promise<Answer> {
  const work = await findLastWork($)
  const asked = work === null ? null : await findPage($, work.name)
  const last = asked?.rounds.at(-1)
  if (work === null || asked === null || last === undefined) return refuse(answersTexts.noPage)
  await changeRound($, work, asked, last.round, { isSettled: true })
  return { isDone: true, text: answersTexts.settled }
}

function changeRound($: EngineInterface, work: Work, asked: AskedPage, round: number, change: Partial<Round>): Promise<void> {
  return changePage($, work.name, asked, ({ rounds }) => ({
    rounds: rounds.map((one) => (one.round === round ? { ...one, ...change } : one)),
  }))
}

/**
 * Records a block, or with `null` what was sent from the last round of this work's page, and says what became of each item, or
 * why nothing was recorded. The work may have ended meanwhile.
 */
export async function takeAnswers($: EngineInterface, block: Block | null): Promise<Answer> {
  const work = await findLastWork($)
  const asked = work === null ? null : await findPage($, work.name)
  if (work === null || asked === null) return refuse(block === null ? answersTexts.noPage : answersTexts.elsewhere)
  if (block !== null && block.page !== asked.page) return refuse(answersTexts.elsewhere)
  const own = block === null ? asked.rounds.at(-1) : asked.rounds.find(({ round }) => round === block.round)
  if (own === undefined) return refuse(answersTexts.noRound(asked.page, block?.round ?? 1))

  if (block !== null && block.lines.length > 0) {
    const { given, faults } = judgeBlock(block, own.items)
    if (faults.length > 0) return refuse(answersTexts.faulty(faults))
    return tell([(await record($, work, asked, own, given)) ?? answersTexts.again(asked.page, own.round)])
  }
  const { link } = asked
  if (link === null) return refuse(answersTexts.noLink)
  const sent = await readFromPage($, link, own)
  if (typeof sent === 'string') return refuse(sent)
  const drafts = await readDrafts($, link, own.round)
  const unsent = drafts.filter(({ changedAt }) => changedAt > (sent?.at ?? 0)).length
  if (sent === null) return refuse(answersTexts.notSent(unsent))
  return tell([
    (await record($, work, asked, own, sent.given)) ?? answersTexts.again(asked.page, own.round),
    unsent === 0 ? null : answersTexts.unsent(unsent),
  ])
}

/** The longest that a call of Claude's waits for the look at a page. */
const lookLimit = 3000
/** So long after a press the page is looked at for a further one, by which the person corrects it. */
const correctedFor = 60 * 60_000

/**
 * Gives what was sent from the page for Claude in the middle of its work, or `null`: from a round that waits, and for an hour from
 * one that was taken in.
 */
export async function findNews($: EngineInterface): Promise<string | null> {
  const work = await findOwnWork($)
  const asked = work === null ? null : await findPage($, work.name)
  const takenAt = asked?.rounds.at(-1)?.takenAt ?? null
  if (work === null || asked === null) return null
  const isJustTaken = takenAt !== null && (await $.clock.now()) - Date.parse(takenAt) < correctedFor
  if (!isJustTaken && (await findWaitingPage($, work.name)) === null) return null
  return takeSent($, work, asked, answersTexts.endingWithin)
}

/**
 * Records what was sent from the last round, and gives the text for Claude, or `null` where nothing is new. What this cannot read
 * is left to the notice that follows the turn.
 */
export async function takeSent($: EngineInterface, work: Work, asked: AskedPage, ending: string): Promise<string | null> {
  const own = asked.rounds.at(-1)
  if (asked.link === null || own === undefined) return null
  const sent = await inTime($, readFromPage($, asked.link, own), lookLimit, null)
  return sent === null || typeof sent === 'string' ? null : record($, work, asked, own, sent.given, ending)
}

/** What the button of a round sent, `null` where it was not pressed yet, or why it cannot be taken. */
async function readFromPage(
  $: EngineInterface,
  link: string,
  { round, items }: Round,
): Promise<{ readonly given: ReadonlyMap<number, Given>; readonly at: number } | string | null> {
  const unread = (why: string): string => answersTexts.unread(why, sentCall(link, round))
  const rule = await ruleOn($, 'db_get', 'db_list')
  if (rule === 'ask') return unread(answersTexts.ask)
  if (rule !== 'none') return answersTexts.unread(answersTexts[rule], null)
  const read = await readSent($, link, round)
  if (read.kind === 'failed') return unread(answersTexts.said(read.why))
  if (read.value === null) return null
  const block = findBlock(read.value.block)
  if (block === null) return unread(answersTexts.said(answersTexts.noBlock))
  const { given, faults } = judgeBlock(block, items)
  return faults.length > 0 ? answersTexts.faulty(faults) : { given, at: read.value.at }
}

/**
 * Writes down what is new of a round's answers, in the person's words first and then in the record of the page, and gives the
 * text for Claude, or `null` where nothing is new.
 */
async function record(
  $: EngineInterface,
  work: Work,
  asked: AskedPage,
  own: Round,
  given: ReadonlyMap<number, Given>,
  ending = work.endedAt === null ? answersTexts.ending : answersTexts.endingOver,
): Promise<string | null> {
  const { value, fields } = await maskValue($, Object.fromEntries(given) as unknown as JsonObject)
  // A paste that was cut off takes no earlier answer away.
  const kept = { ...own.answers, ...(value as unknown as Readonly<Record<string, Given>>) }
  const isNew = ({ number }: AskedItem): boolean => JSON.stringify(kept[number]) !== JSON.stringify(own.answers?.[number])
  const changed = own.answers === null ? own.items : own.items.filter(isNew)
  if (changed.length === 0) return null

  /** The later round that asks an item in the same words, whose answer counts, or `undefined`. */
  const laterOf = (item: AskedItem): number | undefined =>
    asked.rounds.findLast(({ round, items }) => round > own.round && items.some((one) => labelOf(one) === labelOf(item)))?.round
  const at = await readTime($)
  const lines = changed.flatMap((item): readonly Said[] => {
    const words = answersTexts.recorded(decisionOn(item, kept[item.number]), recommendedFor(item), kept[item.number]?.note ?? null)
    if (words === null || laterOf(item) !== undefined) return []
    return [{ at, by: 'page', key: keyOf(asked.page, own.items, item), question: item.question, words }]
  })
  const path = answersFile(await workFolder($, work.name))
  await addLines($, path, lines)
  await changeRound($, work, asked, own.round, { answers: kept, takenAt: at, isSettled: false })

  const rows = changed.map((item) => {
    const { number, question } = item
    const note = kept[number]?.note ?? null
    const decision = decisionOn(item, kept[number])
    const recommended = note === null ? null : recommendedFor(item)
    const said =
      decision !== null
        ? answersTexts.answered(decision.answer, decision.isMarked)
        : recommended === null
          ? answersTexts.open
          : answersTexts.openBeside(recommended)
    const later = laterOf(item)
    const isMasked = fields.some((field) => field.startsWith(`${String(number)}.`))
    return answersTexts.item(number, question, later === undefined ? said : answersTexts.anew(said, later), note, isMasked)
  })
  const last = asked.rounds.at(-1)?.round ?? own.round
  const standing = changed.filter((item) => laterOf(item) === undefined)
  const isUnmarked = standing.some((item) => decisionOn(item, kept[item.number])?.isMarked === false)
  return joined([
    (own.answers === null ? answersTexts.opening : answersTexts.openingAgain)(asked.page, own.round, path, standing.length === changed.length),
    rows.join('\n'),
    isUnmarked ? answersTexts.unmarked : null,
    last > own.round ? answersTexts.builtAfter(last) : null,
    fields.length === 0 ? null : secretStrings.notKept,
    ending,
  ])
}

const joined = (said: readonly (string | null)[]): string => said.filter((one) => one !== null).join('\n\n')
const tell = (said: readonly (string | null)[]): Answer => ({ isDone: true, text: joined(said) })

const labelOf = ({ short, question }: AskedItem): string => short ?? question

/** By this a later round that asks the same takes the place of this answer. Items of one round that ask alike keep apart. */
function keyOf(page: string, items: readonly AskedItem[], item: AskedItem): string {
  const isAlone = items.filter((one) => labelOf(one) === labelOf(item)).length === 1
  return `page ${page}: ${labelOf(item)}${isAlone ? '' : ` (${String(item.number)})`}`
}
