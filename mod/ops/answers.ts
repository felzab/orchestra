// Takes in what the person answered on a page: from a block they pasted, or from the page's own database, where its button
// puts them. The handler of a prompt calls `takeAnswers` by itself, and Claude calls the tool where no message came.
import type { EngineInterface } from 'claude-code'
import type { Said } from '../../types/index.d.ts'
import { type AskedItem, type Block, decisionOn, findBlock, type Given, judgeBlock, recommendedFor } from '../core/block.ts'
import type { Answer, JsonObject, ToolForm } from '../core/types.ts'
import { answersFile, holderOf, type Work } from '../core/work.ts'
import { type AskedPage, changePage, findPage, type Round, waitingOn } from '../io/asked.ts'
import { closeThread, readDrafts, readSent, ruleOn, sentCall } from '../io/publish.ts'
import { orFault } from '../io/fault.ts'
import { inTime, readTime } from '../io/scope.ts'
import { addLines, findLastWork, findOwnWork, readWorks, workFolder } from '../io/store.ts'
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

const withRound = (page: AskedPage, round: number, change: Partial<Round>): AskedPage => ({
  ...page,
  rounds: page.rounds.map((one) => (one.round === round ? { ...one, ...change } : one)),
})

function changeRound($: EngineInterface, work: Work, asked: AskedPage, round: number, change: Partial<Round>): Promise<void> {
  return changePage($, work.name, asked, (page) => withRound(page, round, change))
}

/**
 * The page of this conversation's last work, or the one named, which can be that of an earlier work: a page goes on waiting
 * once its work has ended and the next one is open.
 */
async function findAsked($: EngineInterface, page: string | null): Promise<{ readonly work: Work; readonly asked: AskedPage } | null> {
  const last = await findLastWork($)
  const lastAsked = last === null ? null : await findPage($, last.name)
  if (last !== null && lastAsked !== null && (page === null || lastAsked.page === page)) return { work: last, asked: lastAsked }
  if (page === null) return null
  const own = await $.session.id()
  for (const work of (await readWorks($)).works) {
    const asked = holderOf(work) === own ? await findPage($, work.name) : null
    if (asked?.page === page) return { work, asked }
  }
  return null
}

/**
 * Records a block, or with `null` what was sent from this work's page, and says what became of each item, or why nothing was
 * recorded. The work may have ended meanwhile.
 */
export async function takeAnswers($: EngineInterface, block: Block | null): Promise<Answer> {
  const found = await findAsked($, block?.page ?? null)
  if (found === null) return refuse(block === null ? answersTexts.noPage : answersTexts.elsewhere)
  const { work, asked } = found
  const own = block === null ? asked.rounds.at(-1) : asked.rounds.find(({ round }) => round === block.round)
  if (own === undefined) return refuse(answersTexts.noRound(asked.page, block?.round ?? 1))

  if (block !== null && block.lines.length > 0) {
    const { given, faults } = judgeBlock(block, own.items)
    if (faults.length > 0) return refuse(answersTexts.faulty(faults))
    return tell([(await record($, work, asked, own, given, null)) ?? answersTexts.again(asked.page, own.round)])
  }
  const { link } = asked
  if (link === null) return refuse(answersTexts.noLink)
  // The press of an earlier round can have been missed, as where the page tools were slow, and a later round built since.
  const missed = asked.rounds.filter(({ round, answers }) => round !== own.round && answers === null)
  for (const one of [own, ...missed.toReversed()]) {
    const sent = await readFromPage($, link, one)
    if (typeof sent === 'string') return refuse(sent)
    if (sent === null) continue
    const drafts = await readDrafts($, link, one.round)
    const unsent = drafts.filter(({ changedAt }) => changedAt > sent.at).length
    return tell([
      (await record($, work, asked, one, sent.given, sent)) ?? answersTexts.again(asked.page, one.round),
      unsent === 0 ? null : answersTexts.unsent(unsent),
    ])
  }
  return refuse(answersTexts.notSent(own.round, (await readDrafts($, link, own.round)).filter(({ isMarked }) => isMarked).length))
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
  const awaited = await findAwaited($)
  return awaited === null ? null : takeSent($, awaited.work, awaited.asked, answersTexts.endingWithin)
}

/** When something was sent that is not written down yet, `null` where nothing was, or `undefined` where no page can bring anything. */
export async function findSentAt($: EngineInterface): Promise<number | null | undefined> {
  const asked = (await findAwaited($))?.asked
  const own = asked?.rounds.at(-1)
  if (!asked?.link || own === undefined) return undefined
  const sent = await inTime($, readFromPage($, asked.link, own), lookLimit, null)
  if (sent === null || typeof sent === 'string') return null
  return (await compare($, own, sent.given)).changed.length === 0 ? null : sent.at
}

/** A press whose answers were written down before the page had written the thread of its comment beside them. */
let taken: { readonly link: string; readonly round: number; readonly at: number } | null = null

/**
 * Closes that comment, whose notice would begin a turn of its own only to say that all is here. Run at the end of a turn. What
 * was sent since is not written down yet, so the notice of that has to come.
 */
export async function closeTaken($: EngineInterface): Promise<void> {
  if (taken === null) return
  const { link, round, at } = taken
  taken = null
  const close = async (): Promise<void> => {
    const sent = await readSent($, link, round)
    if (sent.kind === 'answered' && sent.value?.at === at && sent.value.thread !== null) await closeThread($, link, sent.value.thread)
  }
  await inTime($, orFault($, { event: 'turn.complete' }, close), lookLimit, null)
}

/** The page of this conversation's work from which answers can still come. */
async function findAwaited($: EngineInterface): Promise<{ readonly work: Work; readonly asked: AskedPage } | null> {
  const work = await findOwnWork($)
  const asked = work === null ? null : await findPage($, work.name)
  if (work === null || asked === null) return null
  const takenAt = asked.rounds.at(-1)?.takenAt ?? null
  const isJustTaken = takenAt !== null && (await $.clock.now()) - Date.parse(takenAt) < correctedFor
  return isJustTaken || waitingOn(asked) !== null ? { work, asked } : null
}

/**
 * Records what was sent from the last round, and gives the text for Claude, or `null` where nothing is new. What this cannot read
 * is left to the notice that follows the turn.
 */
export async function takeSent($: EngineInterface, work: Work, asked: AskedPage, ending: string): Promise<string | null> {
  const own = asked.rounds.at(-1)
  if (asked.link === null || own === undefined) return null
  const sent = await inTime($, readFromPage($, asked.link, own), lookLimit, null)
  return sent === null || typeof sent === 'string' ? null : record($, work, asked, own, sent.given, sent, ending)
}

interface Sent {
  readonly given: ReadonlyMap<number, Given>
  readonly at: number
  /** That of the comment which called Claude, or `null` where the page has not written it down yet. */
  readonly thread: string | null
}

/** What the button of a round sent, `null` where it was not pressed yet, or why it cannot be taken. */
async function readFromPage(
  $: EngineInterface,
  link: string,
  { round, items }: Round,
): Promise<Sent | string | null> {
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
  return faults.length > 0 ? answersTexts.faulty(faults) : { ...read.value, given }
}

/** What of a round's answers is new, beside all of them as they are kept, and which of their fields held a secret. */
async function compare($: EngineInterface, own: Round, given: ReadonlyMap<number, Given>) {
  const { value, fields } = await maskValue($, Object.fromEntries(given) as unknown as JsonObject)
  // A paste that was cut off takes no earlier answer away.
  const kept = { ...own.answers, ...(value as unknown as Readonly<Record<string, Given>>) }
  const isNew = ({ number }: AskedItem): boolean => JSON.stringify(kept[number]) !== JSON.stringify(own.answers?.[number])
  return { kept, fields, changed: own.answers === null ? own.items : own.items.filter(isNew) }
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
  /** What the page says of the press, or `null` for a paste. */
  sent: Sent | null,
  ending = work.endedAt === null ? answersTexts.ending : answersTexts.endingOver,
): Promise<string | null> {
  const { kept, fields, changed } = await compare($, own, given)
  if (changed.length === 0) return null

  /** The later round that asks an item in the same words, whose answer counts, or `undefined`. */
  const laterOf = (item: AskedItem): number | undefined =>
    asked.rounds.findLast(({ round, items }) => round > own.round && items.some((one) => labelOf(one) === labelOf(item)))?.round
  const news = changed.map((item) => {
    const given = kept[item.number]
    return { item, note: given?.note ?? null, decision: decisionOn(item, given), recommended: recommendedFor(item), later: laterOf(item) }
  })
  const standing = news.filter(({ later }) => later === undefined)

  const at = await readTime($)
  const written: Partial<Round> = { answers: kept, takenAt: at, isSettled: false }
  const lines = standing.flatMap(({ item, note, decision, recommended }): readonly Said[] => {
    const words = answersTexts.recorded(decision, recommended, note)
    return words === null ? [] : [{ at, by: 'page', key: keyOf(asked.page, own.items, item), question: item.question, words }]
  })
  const path = answersFile(await workFolder($, work.name))
  await addLines($, path, lines)
  await changeRound($, work, asked, own.round, written)
  if (asked.link !== null && sent !== null) {
    if (sent.thread === null) taken = { link: asked.link, round: own.round, at: sent.at }
    else await inTime($, orFault($, { event: 'tool.call' }, () => closeThread($, asked.link ?? '', sent.thread ?? '')), lookLimit, null)
  }

  const rows = news.map(({ item: { number, question }, note, decision, recommended, later }) => {
    const said = answersTexts.stands(decision, recommended, note)
    const isMasked = fields.some((field) => field.startsWith(`${String(number)}.`))
    return answersTexts.item(number, question, later === undefined ? said : answersTexts.anew(said, later), note, isMasked)
  })
  const last = asked.rounds.at(-1)?.round ?? own.round
  const isUnmarked = standing.some(({ decision }) => decision?.isMarked === false)
  return joined([
    (own.answers === null ? answersTexts.opening : answersTexts.openingAgain)(asked.page, own.round, path, standing.length === changed.length),
    rows.join('\n'),
    isUnmarked ? answersTexts.unmarked : null,
    last > own.round ? answersTexts.builtAfter(last) : null,
    waitingOn(withRound(asked, own.round, written)) === null ? answersTexts.waitsNoMore : null,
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
