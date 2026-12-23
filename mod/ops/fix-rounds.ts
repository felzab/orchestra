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
      const isAccepted = answer !== null && isOption(answer.answer, texts.accept)
      // Also behind an answer, since the writer has to be free to settle a conflict of the landing. A message that was held
      // until they answered is none of those: it asks for the very fix they decided against.
      if (findingsOn(id, stand).length === 0) {
        const isHeld = stand.entries.some(({ trigger, agent }) => trigger === 'rounds' && stand.helpers.some((one) => one.name === agent && one.item === id))
        return isAccepted && isHeld ? wordOn(id, answer) : null
      }
      if (answer !== null && !isAccepted) return wordOn(id, answer)
      // A yes holds for what the person had before them, so they are asked anew for what was found since.
      const now = isAccepted ? await letStand($, scope, stand) : stand
      const open = findingsOn(id, now)
      if (open.length > 0) return await askPerson($, scope, now, { item, rounds, open })
      return isAccepted ? wordOn(id, answer) : null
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

/** What an answer means for the next fix. */
function wordOn(id: string, { answer, number }: Pick<Ruling, 'answer' | 'number'>): string | null {
  if (isOption(answer, texts.another)) return null
  return isOption(answer, texts.accept) ? texts.accepted(id, number) : texts.ownWords(id, number, answer)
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
  // A long list is cut at its end.
  const sorted = [...open].sort((one, other) => Number(other.class === 'important') - Number(one.class === 'important'))
  const lines = sorted.map(({ text, harm, class: weight }) =>
    texts.left(asOneLine(text), harm === undefined ? null : asOneLine(harm), weight === 'important'),
  )
  const whole = [head, texts.still, ...lines, texts.means].join('\n')
  const short = (shown: number): string =>
    [head, texts.still, ...lines.slice(0, shown), texts.above(lines.length - shown), texts.means].join('\n')
  const options = [texts.another, texts.accept]
  const asked = await askWhole($, { whole, list: lines.join('\n'), count: lines.length, short }, options)
  const question = { question: whole, options, recommended: null, note: null }
  const words = asked.kind === 'answered' ? asked.words.trim() : ''
  if (words === '') {
    // One that never opened, as while the person is away, is put to them later.
    const kept = asked.kind === 'notOpened' ? await holdForPerson($, scope, question) : await leaveUnanswered($, scope, question)
    return texts.unanswered(id, kept?.kind === 'opened' ? kept.id : null)
  }
  const recorded = await recordRulings($, scope, [asDialogRuling({ ...question, answer: words })])
  if (recorded?.kind !== 'recorded') {
    return texts.unrecorded(id, endUnwritten(recorded ?? { kind: 'stopped' })?.text ?? '')
  }
  const [number = 0] = recorded.numbers
  if (isOption(words, texts.accept)) await noteStanding($, scope, stand, open.map((entry) => ({ entry, number })))
  return wordOn(id, { answer: words, number })
}

/**
 * Notes on each finding that the person lets stand by the answer "Accept what is left" that they hold it, with the ruling,
 * whoever put the question to them: each that the question named, unless it was taken up again since the answer. It gives
 * the work as it stands then.
 */
export async function letStand($: EngineInterface, scope: Scope, stand: Stand): Promise<Stand> {
  const mended = (stand.plan.items ?? []).map((item) => ({ item, rounds: countRounds(item.id, stand) }))
  if (mended.every(({ rounds }) => rounds === 0)) return stand
  const rulings = await readRulings($, stand.folder)
  const stays = mended.flatMap(({ item, rounds }) =>
    Array.from({ length: rounds }, (_, index) => answerTo(texts.asks(item.id, item.title, index + 1), rulings)).flatMap(
      (ruling) => {
        if (ruling === null || !isOption(ruling.answer, texts.accept)) return []
        const isSince = (at: string): boolean => Date.parse(at) > Date.parse(ruling.at)
        return findingsOn(item.id, stand)
          .filter(({ text }) => ruling.question?.includes(asOneLine(text)) === true)
          .filter(({ id }) => !stand.ledger.some((line) => line.id === id && isSince(line.at)))
          .map((entry) => ({ entry, number: ruling.number }))
      },
    ),
  )
  if (stays.length === 0) return stand
  await noteStanding($, scope, stand, stays)
  return readStand($, stand.folder)
}

async function noteStanding(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
  stays: readonly { readonly entry: LedgerEntry; readonly number: number }[],
): Promise<void> {
  const change = stays.map(({ entry: { id }, number }) => ({ id, fields: { holder: 'person', ruling: number, item: null } }))
  const written = await enter($, scope, { change }, stand.work.name)
  if (written?.kind !== 'entered') throw new Error('what the person lets stand could not be written down')
}
