// Whether the person is away, and what they are told meanwhile.
import type { EngineInterface } from 'claude-code'
import { logFolder, workFile } from '../core/paths.ts'
import { asLogLine, asWork, type Away, isOfKind, type LogLine } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { awayTexts, type RefusedPrompt } from '../text/away.ts'
import { readAtHand } from './at-hand.ts'
import { logLine } from './log.ts'
import { readForPerson } from './questions.ts'
import { changeJson, readLines } from './store.ts'
import { endUnwritten, nameFile } from './work.ts'

/** How many different refused prompts are named as the person is back. The rest is a number. */
const named = 10

/**
 * Since when the person is away in the work this conversation holds, or `null`. It is read from the record each time, so
 * that a reload loses nothing, and a record that cannot be read says nothing of it.
 */
export async function readAway($: EngineInterface, scope: Scope): Promise<Away | null> {
  const found = await readAtHand($, scope)
  return found.kind === 'found' ? (found.work.away ?? null) : null
}

/**
 * Notifies the person while they are away, each of the four kinds once in an absence, and never while their stop stands,
 * also where the session it stands in has just ended. One that Claude Code refused or did not send does not count
 * as sent, so that the next quiet end tries once more; for the week none does.
 */
export async function tellWhileAway(
  $: EngineInterface,
  scope: Scope,
  what: 'waits' | 'limit' | 'week' | 'ended',
  sentence: string,
): Promise<void> {
  const found = await readAtHand($, scope)
  if (found.kind !== 'found') return
  const { away, sessions } = found.work
  if (away === undefined || away.told?.includes(what) === true) return
  if ((sessions.at(-1)?.stoppedAt ?? null) !== null) return
  const sent = await $.tool
    .call({ tool: 'PushNotification', message: sentence, status: 'proactive' })
    .catch(() => null)
  if (sent === null || sent.deny !== undefined) return
  // Without Remote Control, or with the person at the keyboard, the call succeeds and nothing goes out (docs/platform.md, D32).
  if ((Object(sent.result) as { readonly pushSent?: unknown }).pushSent === false) return
  await changeJson($, scope, workFile(found.folder), asWork, (old) =>
    old?.away === undefined ? null : { away: { ...old.away, told: [...(old.away.told ?? []), what] } },
  )
}

/**
 * Ends being away, and gives what waited, written for the person on one line, or `null` where they were here. It throws
 * where `work.json` cannot be read or written, and the person then still counts as away. Where a file that may hold more
 * of what waited cannot be read, being away ends all the same, since a damaged one would keep them away for good, and the
 * line says so. `asksLater` says that no turn of Claude's follows.
 */
export async function endAway($: EngineInterface, scope: Scope, asksLater = false): Promise<string | null> {
  const found = await readAtHand($, scope)
  // Of a folder's file that cannot be read nothing is said at each prompt.
  if (found.kind === 'unreadable' && found.of === 'work') throw new Error(nameFile(found.file))
  if (found.kind !== 'found' || found.work.away === undefined) return null
  const { folder } = found
  const { away } = found.work
  const [asked, log] = await Promise.all([readForPerson($, scope), readLines($, logFolder(folder), asLogLine)])
  const since = log.items.filter(({ at }) => Date.parse(at) >= Date.parse(away.since))
  const prompts = countPrompts(since)

  const written = await changeJson($, scope, workFile(folder), asWork, (old) =>
    old === null ? null : { away: undefined },
  )
  const unwritten = endUnwritten(written)
  if (unwritten !== null) throw new Error(unwritten.text)
  // By now being away has ended, so a line that breaks must not cost the person what waited.
  await logLine($, scope, 'away', { isOn: false }).catch(() => null)
  return awayTexts.back({
    questions: asked.items.length,
    asksLater,
    prompts: prompts.slice(0, named),
    morePrompts: prompts.slice(named).length,
    isCut: asked.unreadable.length + log.unreadable.length > 0,
  })
}

/** Each different prompt once with how often it was refused, the most frequent first. */
function countPrompts(lines: readonly LogLine[]): readonly RefusedPrompt[] {
  const found = new Map<string, RefusedPrompt>()
  for (const line of lines) {
    if (!isOfKind(line, 'heldPrompt')) continue
    const { tool, about } = line
    const key = JSON.stringify([tool, about])
    found.set(key, { tool, about, count: (found.get(key)?.count ?? 0) + 1 })
  }
  return [...found.values()].sort((one, other) => other.count - one.count)
}
