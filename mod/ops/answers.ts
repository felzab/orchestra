// Takes in what the person answered on a page: from a block they pasted, or from the page's own database, where its button
// puts them. The handler of a prompt calls `takeAnswers` by itself, and Claude calls the tool where no message came.
import type { EngineInterface } from 'claude-code'
import type { Said } from '../../types/index.d.ts'
import { type AskedItem, type Block, decisionOn, findBlock, type Given, judgeBlock } from '../core/block.ts'
import type { Answer, JsonObject, ToolForm } from '../core/types.ts'
import { answersFile, type Work } from '../core/work.ts'
import { type AskedPage, changePage, findPage, type Round } from '../io/asked.ts'
import { readAnswers, ruleOn, sentCall } from '../io/publish.ts'
import { readTime } from '../io/scope.ts'
import { addLines, findLastWork, workFolder } from '../io/store.ts'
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
  if (work === null || (asked === null && block === null)) return refuse(block === null ? answersTexts.noPage : answersTexts.elsewhere)
  if (asked === null || (block !== null && block.page !== asked.page)) return refuse(answersTexts.elsewhere)
  const own = block === null ? asked.rounds.at(-1) : asked.rounds.find(({ round }) => round === block.round)
  if (own === undefined) return refuse(answersTexts.noRound(asked.page, block?.round ?? 1))

  const found = block === null || block.lines.length === 0 ? await readFromPage($, asked, own.round) : { block, unsent: 0 }
  if (typeof found === 'string') return refuse(found)
  const { given, faults } = judgeBlock(found.block, own.items)
  if (faults.length > 0) return refuse(answersTexts.faulty(faults))
  return record($, work, asked, own, given, found.unsent)
}

/** The block that the button of a round sent, with how much was changed since, or why there is none. */
async function readFromPage(
  $: EngineInterface,
  { link }: AskedPage,
  round: number,
): Promise<{ readonly block: Block; readonly unsent: number } | string> {
  if (link === null) return answersTexts.noLink
  const unread = (why: string): string => answersTexts.unread(why, sentCall(link, round))
  const rule = await ruleOn($, 'db_get', 'db_list')
  if (rule !== 'none') return unread(answersTexts[rule])
  const read = await readAnswers($, link, round)
  if (read.kind === 'failed') return unread(answersTexts.said(read.why))
  const { sent, unsent } = read.value
  if (sent === null) return answersTexts.notSent(unsent)
  const block = findBlock(sent)
  return block === null ? unread(answersTexts.said(answersTexts.noBlock)) : { block, unsent }
}

/** Writes down what is new of a round's answers, in the person's words first and then in the record of the page. */
async function record(
  $: EngineInterface,
  work: Work,
  asked: AskedPage,
  own: Round,
  given: ReadonlyMap<number, Given>,
  unsent: number,
): Promise<Answer> {
  const { value, fields } = await maskValue($, Object.fromEntries(given) as unknown as JsonObject)
  // A paste that was cut off takes no earlier answer away.
  const kept = { ...own.answers, ...(value as unknown as Readonly<Record<string, Given>>) }
  const isNew = ({ number }: AskedItem): boolean => JSON.stringify(kept[number]) !== JSON.stringify(own.answers?.[number])
  const changed = own.answers === null ? own.items : own.items.filter(isNew)
  const since = unsent === 0 ? null : answersTexts.unsent(unsent)
  if (changed.length === 0) return tell([answersTexts.again(asked.page, own.round), since])

  /** The later round that asks an item in the same words, whose answer counts, or `undefined`. */
  const laterOf = (item: AskedItem): number | undefined =>
    asked.rounds.findLast(({ round, items }) => round > own.round && items.some((one) => labelOf(one) === labelOf(item)))?.round
  const at = await readTime($)
  const lines = changed.flatMap((item): readonly Said[] => {
    const words = answersTexts.recorded(decisionOn(item, kept[item.number]), kept[item.number]?.note ?? null)
    if (words === null || laterOf(item) !== undefined) return []
    return [{ at, by: 'page', key: keyOf(asked.page, own.items, item), question: item.question, words }]
  })
  const path = answersFile(await workFolder($, work.name))
  await addLines($, path, lines)
  await changeRound($, work, asked, own.round, { answers: kept, isSettled: false })

  const rows = changed.map((item) => {
    const { number, question } = item
    const decision = decisionOn(item, kept[number])
    const later = laterOf(item)
    const said =
      later !== undefined
        ? answersTexts.anew(later)
        : decision === null
          ? answersTexts.open
          : answersTexts.answered(decision.answer, decision.isMarked)
    const isMasked = fields.some((field) => field.startsWith(`${String(number)}.`))
    return answersTexts.item(number, question, said, kept[number]?.note ?? null, isMasked)
  })
  const last = asked.rounds.at(-1)?.round ?? own.round
  const isUnmarked = changed.some((item) => decisionOn(item, kept[item.number])?.isMarked === false)
  return tell([
    (own.answers === null ? answersTexts.opening : answersTexts.openingAgain)(asked.page, own.round, path),
    rows.join('\n'),
    isUnmarked ? answersTexts.unmarked : null,
    last > own.round ? answersTexts.builtAfter(last) : null,
    since,
    fields.length === 0 ? null : secretStrings.notKept,
    work.endedAt === null ? answersTexts.ending : answersTexts.endingOver,
  ])
}

const tell = (said: readonly (string | null)[]): Answer => ({
  isDone: true,
  text: said.filter((one) => one !== null).join('\n\n'),
})

const labelOf = ({ short, question }: AskedItem): string => short ?? question

/** By this a later round that asks the same takes the place of this answer. Items of one round that ask alike keep apart. */
function keyOf(page: string, items: readonly AskedItem[], item: AskedItem): string {
  const isAlone = items.filter((one) => labelOf(one) === labelOf(item)).length === 1
  return `page ${page}: ${labelOf(item)}${isAlone ? '' : ` (${String(item.number)})`}`
}
