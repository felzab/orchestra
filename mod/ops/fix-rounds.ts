// The last round of fixes, after which only the person grants another.
import type { EngineInterface } from 'claude-code'
import { countRounds, findingsOn } from '../core/covered.ts'
import { findJob } from '../core/jobs.ts'
import { asOneLine } from '../core/order.ts'
import { rulingsFile, workFile } from '../core/paths.ts'
import { isSameQuestion, matchQuestion } from '../core/questions.ts'
import { asRuling, asWork, type LedgerEntry, type PlannedItem, type Ruling } from '../core/records.ts'
import { standingRulings } from '../core/sources.ts'
import type { BriefRefusal, DispatchHold, Scope } from '../core/types.ts'
import { readSettings } from '../io/config.ts'
import { findLiveSession } from '../io/holder.ts'
import { asDialogRuling } from '../io/kept-answers.ts'
import { holdForPerson, leaveUnanswered } from '../io/questions.ts'
import { enter } from '../io/ledger.ts'
import { askWhole } from '../io/long-question.ts'
import { FileShut, readStand, type Stand } from '../io/readings.ts'
import { recordRulings } from '../io/rulings.ts'
import { inTurn, readJson, readLines } from '../io/store.ts'
import { orderOf } from '../io/week-held.ts'
import { endUnwritten, nameFile } from '../io/work.ts'
import { coveredTexts as texts } from '../text/covered.ts'

export function fixRefusal($: EngineInterface): BriefRefusal {
  return {
    name: 'fix rounds',
    // Only the person's answer grants another round.
    isPassable: false,
    ask: ({ job, item, folder, scope }) => (isWriter(job) ? whyNoFix($, scope, folder, item.id) : Promise.resolve(null)),
  }
}

/** The same, for the message that would start a writer on another fix, and once more for the start of one. */
export function roundsHold($: EngineInterface): DispatchHold {
  return {
    name: 'fix rounds',
    ask: async (scope, agent) => {
      const live = agent === '' ? null : await findLiveSession($, scope)
      const order = live === null ? null : await orderOf($, live, agent)
      if (live === null || order === null || order.item === null || !isWriter(order.job)) return null
      const sentence = await whyNoFix($, scope, live.folder, order.item)
      return sentence === null ? null : { trigger: 'rounds', sentence }
    },
  }
}

function isWriter(job: string): boolean {
  const found = findJob(job)
  return found.kind === 'job' && found.type === 'writer'
}

/**
 * Why no further fix begins on an item, or `null`. The person is asked once for each item and round, whichever way the fix
 * would begin, and their answer is found again in the record. A question that waits for them is not put a second time.
 */
function whyNoFix($: EngineInterface, scope: Scope, folder: string, id: string): Promise<string | null> {
  // The call of an agent and its start ask one behind the other, and two calls can come at once.
  return inTurn(`${folder}: the rounds of ${id}`, async () => {
    try {
      // `review` counts here each fix it has a reader read, so with none no round is over, and no other file is asked.
      const work = await readJson($, workFile(folder), asWork)
      if (work.kind === 'found' && work.value.sessions.every(({ stages = [] }) => stages.every(({ fixes = 0 }) => fixes === 0))) {
        return null
      }
      const stand = await readStand($, folder)
      const item = stand.plan.items?.find((one) => one.id === id)
      const rounds = countRounds(id, stand)
      if (item === undefined || rounds === 0) return null
      const { inForce } = await readSettings($, scope)
      if (rounds < Number(inForce.reviewFixRounds.value)) return null
      const answer = answerTo(texts.asks(id, item.title, rounds), await readRulings($, folder))
      if (answer !== null) return await follow($, scope, stand, id, answer)
      const open = findingsOn(id, stand)
      return open.length === 0 ? null : await askPerson($, scope, stand, { item, rounds, open })
    } catch (error) {
      if (error instanceof FileShut) return nameFile(error.file)
      throw error
    }
  })
}

async function readRulings($: EngineInterface, folder: string): Promise<readonly Ruling[]> {
  const { items, unreadable } = await readLines($, rulingsFile(folder), asRuling)
  // A damaged line passes. Without the file the person would be asked what they have answered.
  const shut = unreadable.find(({ line }) => line === null)
  if (shut !== undefined) throw new FileShut(shut)
  return standingRulings(items).map(({ ruling }) => ruling)
}

/** The newest answer to the question that opens with this line. */
const answerTo = (head: string, rulings: readonly Ruling[]): Ruling | null =>
  rulings.findLast(({ question }) => question !== null && isSameQuestion(question, head)) ?? null

/** Whether an answer is this option, also where Claude put the question itself and marked one as recommended. */
const isOption = (answer: string, option: string): boolean => answer.replace(/ \([^)]*\)$/, '').trim() === option

async function follow(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
  id: string,
  { answer, number }: Pick<Ruling, 'answer' | 'number'>,
): Promise<string | null> {
  if (isOption(answer, texts.another)) return null
  if (!isOption(answer, texts.accept)) return texts.ownWords(id, number, answer)
  await letStand($, scope, stand)
  return texts.accepted(id, number)
}

/** What is open on an item once its last round is over. */
interface Left {
  readonly item: PlannedItem
  readonly rounds: number
  readonly open: readonly LedgerEntry[]
}

async function askPerson($: EngineInterface, scope: Scope, stand: Stand, { item, rounds, open }: Left): Promise<string | null> {
  const { id, title } = item
  const head = texts.asks(id, title, rounds)
  const waiting = matchQuestion(stand.entries, head)
  if (waiting !== null) return texts.unanswered(id, waiting.id)
  const lines = open.map(({ text }) => `- ${asOneLine(text)}`)
  const whole = [head, texts.still, ...lines].join('\n')
  const short = (shown: number): string =>
    [head, texts.still, ...lines.slice(0, shown), texts.above(lines.length - shown)].join('\n')
  const options = [texts.another, texts.accept]
  const asked = await askWhole($, { whole, list: lines.join('\n'), count: lines.length, short }, options)
  const question = { question: whole, options, recommended: null, note: null }
  const words = asked.kind === 'answered' ? asked.words.trim() : ''
  if (words === '') {
    // One that never opened, as while the person is away, is put to them later.
    const left = { ...question, meanings: texts.means }
    const kept = asked.kind === 'notOpened' ? await holdForPerson($, scope, left) : await leaveUnanswered($, scope, left)
    return texts.unanswered(id, kept?.kind === 'opened' ? kept.id : null)
  }
  const recorded = await recordRulings($, scope, [asDialogRuling({ ...question, answer: words })])
  if (recorded?.kind !== 'recorded') {
    return texts.unrecorded(id, endUnwritten(recorded ?? { kind: 'stopped' })?.text ?? '')
  }
  const [number = 0] = recorded.numbers
  return follow($, scope, stand, id, { answer: words, number })
}

/**
 * Notes on each finding that the person lets stand by the answer "Accept what is left" that they hold it, with the ruling,
 * whoever put the question to them. What was found or taken up since the answer is not among it. It gives the work as it
 * stands then.
 */
export async function letStand($: EngineInterface, scope: Scope, stand: Stand): Promise<Stand> {
  const mended = (stand.plan.items ?? []).map((item) => ({ item, rounds: countRounds(item.id, stand) }))
  if (mended.every(({ rounds }) => rounds === 0)) return stand
  const rulings = await readRulings($, stand.folder)
  const change = mended.flatMap(({ item, rounds }) =>
    Array.from({ length: rounds }, (_, index) => answerTo(texts.asks(item.id, item.title, index + 1), rulings)).flatMap(
      (ruling) => {
        if (ruling === null || !isOption(ruling.answer, texts.accept)) return []
        const isSince = (at: string): boolean => Date.parse(at) > Date.parse(ruling.at)
        return findingsOn(item.id, stand)
          .filter(({ id }) => !stand.ledger.some((line) => line.id === id && isSince(line.at)))
          .map(({ id }) => ({ id, fields: { holder: 'person', ruling: ruling.number, item: null } }))
      },
    ),
  )
  if (change.length === 0) return stand
  const written = await enter($, scope, { change }, stand.work.name)
  if (written?.kind !== 'entered') throw new Error('what the person lets stand could not be written down')
  return readStand($, stand.folder)
}
