// What a session's page asked, in `asked/`: one file for each page, with all its rounds.
import type { EngineInterface } from 'claude-code'
import { askedFile, askedFolder } from '../core/paths.ts'
import { asAsked, type LedgerEntry } from '../core/records.ts'
import { randomHex, timeAt } from '../core/time.ts'
import type { Gathered, JsonObject, Scope, Unreadable, Written } from '../core/types.ts'
import { answersTexts } from '../text/answers.ts'
import type { Live } from './holder.ts'
import { readOpen } from './ledger.ts'
import { changeJson, readEntries, readJson } from './store.ts'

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
  readonly link: string | null
  readonly items: readonly JsonObject[]
}

/** The pages of these sessions that wait, in their order, with each file that cannot be read and may be the page of one. */
export async function findWaiting(
  $: EngineInterface,
  folder: string,
  sessions: readonly string[],
): Promise<Gathered<WaitingPage>> {
  const { items, unreadable } = await readEntries($, askedFolder(folder), asAsked)
  const own = sessions.flatMap((session) => items.find(({ value }) => value.session === session)?.value ?? [])
  return {
    items: own.flatMap(({ page, session, link, rounds }) => {
      const waiting = rounds.find(({ state }) => state === 'waiting')
      return waiting === undefined ? [] : [{ page, session, round: waiting.round, link, items: waiting.items }]
    }),
    // A session has one page alone.
    unreadable: own.length === sessions.length ? [] : unreadable,
  }
}

/**
 * The questions of a page that still wait, by the open entries of the ledger. One that was answered elsewhere since, as in
 * the chat, waits no more, though the round itself stands as waiting until the next.
 */
export const stillOpen = (
  { items }: WaitingPage,
  { items: open, unreadable }: Gathered<LedgerEntry>,
): readonly JsonObject[] =>
  items.filter(
    // What could not be read may hold an entry that is open.
    ({ entry }) => typeof entry !== 'string' || unreadable.length > 0 || open.some(({ id }) => id === entry),
  )

/** What is said of the session's page that waits for the person's answers, or `null` where none does. */
export async function tellWaiting(
  $: EngineInterface,
  scope: Scope,
  { work, folder, session }: Pick<Live, 'work' | 'folder' | 'session'>,
): Promise<string | null> {
  const [own] = (await findWaiting($, folder, [session.name])).items
  if (own === undefined) return null
  const { page, round, link } = own
  const count = stillOpen(own, await readOpen($, scope, work)).length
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
      { round, at, state: 'waiting' as const, items },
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
