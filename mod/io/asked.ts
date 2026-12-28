// What a session's page asked, in `asked/`: one file for each page, with all its rounds.
import type { EngineInterface } from 'claude-code'
import { askedFile, askedFolder, ledgerFolder, rulingsFile, sessionCacheFolder } from '../core/paths.ts'
import { asAsked, asLedgerLine, asRuling, type LedgerEntry } from '../core/records.ts'
import { standingRulings } from '../core/sources.ts'
import { quotesQuestion } from '../core/standing-answers.ts'
import { randomHex, timeAt } from '../core/time.ts'
import type { Gathered, JsonObject, Scope, Unreadable, Written } from '../core/types.ts'
import { answersTexts } from '../text/answers.ts'
import type { Live } from './at-hand.ts'
import { readOpen } from './ledger.ts'
import { findPagesFolder } from './page-file.ts'
import { changeJson, readEntries, readJson, readLines } from './store.ts'
import { type WorkFiles, workFiles } from './work-files.ts'

/** The session's one page, as its next round finds it. */
interface NextRound {
  readonly kind: 'next'
  readonly page: string
  /** The number of the next round. */
  readonly round: number
  readonly link: string | null
  /**
   * The entries of every round behind the last answered one. That one waits, or was replaced: a call that broke off after
   * it replaced a round has not taken the time off that round's entries.
   */
  readonly unanswered: readonly string[]
}

/**
 * The page of the session with the number of its next round. A session without one gets an id that no page of the work
 * has. Where a file cannot be read that may be the session's own, that file.
 */
export async function findPage(
  $: EngineInterface,
  { folder, session }: Live,
): Promise<NextRound | { readonly kind: 'unreadable'; readonly file: Unreadable }> {
  const { items, unreadable } = await readEntries($, askedFolder(folder), asAsked)
  const own = items.find(({ value }) => value.session === session.name)
  if (own !== undefined) {
    const { link, rounds } = own.value
    const unanswered = rounds
      .slice(rounds.findLastIndex(({ state }) => state === 'answered') + 1)
      .flatMap((round) => round.items.flatMap(({ entry }) => (typeof entry === 'string' ? [entry] : [])))
    return { kind: 'next', page: own.id, round: (rounds.at(-1)?.round ?? 0) + 1, link, unanswered: [...new Set(unanswered)] }
  }
  const [file] = unreadable
  if (file !== undefined) return { kind: 'unreadable', file }
  let page: string
  do page = randomHex().slice(0, 4)
  while (items.some(({ id }) => id === page))
  return { kind: 'next', page, round: 1, link: null, unanswered: [] }
}

/** A session's page that waits for the person's answers. */
export interface WaitingPage {
  readonly page: string
  readonly session: string
  readonly round: number
  /** When the round was put to the person. */
  readonly at: string
  readonly link: string | null
  readonly items: readonly JsonObject[]
}

/** The pages of these sessions that wait, in their order, with each file that cannot be read and may be the page of one. */
export async function findWaiting({ asked }: WorkFiles, sessions: readonly string[]): Promise<Gathered<WaitingPage>> {
  const { items, unreadable } = await asked()
  const own = sessions.flatMap((session) => items.find(({ value }) => value.session === session)?.value ?? [])
  return {
    items: own.flatMap(({ page, session, link, rounds }) => {
      const waiting = rounds.find(({ state }) => state === 'waiting')
      return waiting === undefined ? [] : [{ page, session, round: waiting.round, at: waiting.at, link, items: waiting.items }]
    }),
    // A session has one page alone.
    unreadable: own.length === sessions.length ? [] : unreadable,
  }
}

/**
 * The questions of a page that still wait, by the open entries of the ledger. One that was answered elsewhere since, as in
 * the chat, waits no more, though the round itself stands as waiting until the next. One without an entry, as whether a
 * page looks right, waits until the person's own words on that very question are on record.
 */
export async function stillOpen(
  $: EngineInterface,
  folder: string,
  page: WaitingPage,
  { items: open, unreadable }: Gathered<LedgerEntry>,
): Promise<readonly JsonObject[]> {
  const isAnswered = page.items.some(({ entry }) => typeof entry !== 'string') ? await findAnswered($, folder, page) : () => false
  return page.items.filter((item) =>
    typeof item.entry === 'string'
      ? // What could not be read may hold an entry that is open.
        unreadable.length > 0 || open.some(({ id }) => id === item.entry)
      : !isAnswered(item),
  )
}

/**
 * Whether the person answered an item of the page in the chat since its round was put to them. Either a question of the
 * ledger that asks the same was closed by their ruling, or a ruling's question holds it, and no other item of the round: of
 * several, nothing says which of them the answer speaks of. A line that cannot be read answers nothing, since a
 * question that is named once too often costs a glance, and one that is not named costs a decision.
 */
async function findAnswered(
  $: EngineInterface,
  folder: string,
  { page, at, items }: WaitingPage,
): Promise<(item: JsonObject) => boolean> {
  const [ledger, rulings] = await Promise.all([
    readLines($, ledgerFolder(folder), asLedgerLine),
    readLines($, rulingsFile(folder), asRuling),
  ])
  const isSince = (time: string): boolean => Date.parse(time) > Date.parse(at)
  const texts = new Map(
    ledger.items.flatMap((line) => (line.event !== 'close' && line.text !== undefined ? [[line.id, line.text] as const] : [])),
  )
  const ruled = ledger.items.flatMap((line) =>
    line.event === 'close' && line.how === 'ruled' && isSince(line.at) ? [texts.get(line.id) ?? ''] : [],
  )
  const asked = standingRulings(rulings.items).flatMap(({ ruling }) =>
    ruling.question !== null && isSince(ruling.at) ? [ruling.question] : [],
  )
  const holds = (text: string, item: JsonObject, named: string | null): boolean =>
    typeof item.question === 'string' && quotesQuestion(text, item.question, named)
  const isHeld = (text: string, item: JsonObject, named: string | null): boolean =>
    holds(text, item, named) && items.every((other) => other === item || !holds(text, other, named))
  return (item) => ruled.some((text) => isHeld(text, item, null)) || asked.some((text) => isHeld(text, item, page))
}

/**
 * Lets the round of a page that waits count as answered, for a person who answered it in the chat by this ruling. `missing`
 * where the work has no such page or no round of it waits, and then nothing is written.
 */
export async function endRound(
  $: EngineInterface,
  scope: Scope,
  folder: string,
  page: string,
  ruling: number,
): Promise<Written | { readonly kind: 'missing' }> {
  const path = askedFile(folder, page)
  const found = await readJson($, path, asAsked)
  if (found.kind === 'unreadable') return found
  if (found.kind === 'missing' || found.value.rounds.every(({ state }) => state !== 'waiting')) return { kind: 'missing' }
  return changeJson($, scope, path, asAsked, (old) =>
    old === null ? null : { rounds: old.rounds.map((one) => (one.state === 'waiting' ? { ...one, state: 'answered' as const, ruling } : one)) },
  )
}

/** The file of a page, or `null` where it is gone or another conversation built it in a folder of its own. */
export async function findPageFile($: EngineInterface, { roots }: Scope['place'], work: string, { page, session, round }: WaitingPage): Promise<string | null> {
  const path = `${await findPagesFolder($, sessionCacheFolder(roots, work, session))}/${page}-${String(round)}.html`
  return (await $.fs.exists(path)) ? path : null
}

/** What is said of the session's page that waits for the person's answers, or `null` where none does. */
export async function tellWaiting(
  $: EngineInterface,
  scope: Scope,
  { work, folder, session }: Pick<Live, 'work' | 'folder' | 'session'>,
): Promise<string | null> {
  const [own] = (await findWaiting(workFiles($, folder), [session.name])).items
  if (own === undefined) return null
  const { page, round, link } = own
  const count = (await stillOpen($, folder, own, await readOpen($, scope, work))).length
  return count === 0 ? null : answersTexts.waits({ page, round, count, link, path: askedFile(folder, page) })
}

/** Adds the round that waits from now on. One that waited until now is `replaced`. */
export async function addRound(
  $: EngineInterface,
  scope: Scope,
  { folder, session }: Live,
  { page, round }: NextRound,
  items: readonly JsonObject[],
): Promise<Written> {
  const at = timeAt(await $.clock.now())
  return changeJson($, scope, askedFile(folder, page), asAsked, (old) => ({
    format: 1 as const,
    page,
    session: session.name,
    link: old?.link ?? null,
    rounds: [
      ...(old?.rounds ?? []).map((one) => (one.state === 'waiting' ? { ...one, state: 'replaced' as const } : one)),
      { round, at, state: 'waiting' as const, ruling: null, items },
    ],
  }))
}

/** Keeps the address the session's page was published at. `null` where the session has no page of this id. */
export async function keepLink(
  $: EngineInterface,
  scope: Scope,
  { folder, session }: Live,
  page: string,
  link: string,
): Promise<Written | null> {
  const path = askedFile(folder, page)
  const found = await readJson($, path, asAsked)
  if (found.kind === 'unreadable') return found
  if (found.kind === 'missing' || found.value.session !== session.name) return null
  return changeJson($, scope, path, asAsked, () => ({ link }))
}
