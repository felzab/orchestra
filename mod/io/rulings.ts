// The person's answers in a work's record. Its lines are written here alone, and only here is a ruling given its number.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { rulingsFile, workFile, workFolder } from '../core/paths.ts'
import { asRuling, asWork, type Ruling } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { JsonObject, Scope, Unreadable, Written } from '../core/types.ts'
import { look } from './holder.ts'
import { appendLines, inTurn, readJson, readLines } from './store.ts'
import { maskValue } from './words.ts'

/** What a ruling is recorded with. Its number, its time and its session are the writer's. */
export type NewRuling = Omit<Ruling, 'number' | 'at' | 'session'>

type Recorded =
  | {
      readonly kind: 'recorded'
      /** One for each of `rulings`, in its order. */
      readonly numbers: readonly number[]
      /**
       * The places in `rulings` of those whose answer or note a secret was taken out of, which the person is told once
       * with `notKept`. One taken out of the question or an option is not named, since those are not the person's words.
       */
      readonly masked: readonly number[]
      /** As in `MaskedValue`. */
      readonly fault: string | null
    }
  | { readonly kind: 'unreadable'; readonly file: Unreadable }
  | Exclude<Written, { readonly kind: 'written' }>

/**
 * Records answers of the person's in the work this conversation holds, with their secrets taken out. All of them stand in
 * the record or none. Between two sessions they bear the name of the last. `null` where the conversation holds no work,
 * and then nothing is written. A work that has ended takes them too, so a caller that must not write there looks first.
 * An open question they answer is closed by the caller afterwards, with `closeByRuling`. A ruling that does not fit the
 * form, as one with `withdraws` at 0, rejects the promise and nothing is written, since no reader would take its line.
 */
export function recordRulings(
  $: EngineInterface,
  scope: Scope,
  rulings: readonly NewRuling[],
): Promise<Recorded | null> {
  // Two calls at once would read the same highest number.
  return inTurn('the numbers of rulings', () => record($, scope, rulings))
}

async function record($: EngineInterface, scope: Scope, rulings: readonly NewRuling[]): Promise<Recorded | null> {
  const standing = await look($, scope)
  if (standing.kind === 'unknown') return { kind: 'unreadable', file: standing.file }
  if (standing.kind !== 'holds') return null
  const folder = workFolder(scope.place.roots, standing.held.work)
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind === 'unreadable') return work
  if (work.kind === 'missing' || work.value.workspace !== scope.place.workspace) return null
  const session = findOpenSession(work.value) ?? work.value.sessions.at(-1)
  if (session === undefined) return null

  const path = rulingsFile(folder)
  const { items, unreadable } = await readLines($, path, asRuling)
  const shut = unreadable.find(({ line }) => line === null)
  if (shut !== undefined) return { kind: 'unreadable', file: shut }
  // A damaged line keeps no answer from being recorded. Its number is not known, so the count of the lines stands in.
  const last = Math.max(items.length + unreadable.length, ...items.map(({ number }) => number))
  const at = timeAt(await $.clock.now())
  const lines: JsonObject[] = []
  const masked: number[] = []
  let fault: string | null = null
  for (const [place, ruling] of rulings.entries()) {
    const kept = await maskValue($, scope, { ...ruling }, '')
    if (kept.fields.some((field) => field === 'answer' || field === 'note')) masked.push(place)
    fault ??= kept.fault
    // The writer's own fields come last, since a caller that widens a ruling may pass on those of the earlier line.
    const line = { ...(kept.value as JsonObject), number: last + 1 + place, at, session: session.name }
    const fits = asRuling(line)
    if (fits.kind === 'misfit') throw new Error(fits.reason)
    lines.push(line)
  }
  const written = await appendLines($, scope, path, lines)
  if (written.kind !== 'written') return written
  return { kind: 'recorded', numbers: rulings.map((_, place) => last + 1 + place), masked, fault }
}
