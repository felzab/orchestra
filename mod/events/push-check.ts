// The look before Claude publishes: `git push`, and what `gh` writes. It is the one part of orchestra where a fault stops the
// call, since nobody can take back what is public.
import type { EngineInterface, HookFailure } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { cleanPath, type Hit } from '../core/push-log.ts'
import { mayPublish, type Publishing, publishingIn } from '../core/pushed.ts'
import { findSecrets, takeOut } from '../core/secrets.ts'
import { shellCallOf } from '../core/tool-calls.ts'
import type { Scope } from '../core/types.ts'
import { findLiveSession } from '../io/holder.ts'
import { askWhole } from '../io/long-question.ts'
import { countCommits, hitsInPush, isSame, type Outgoing, outgoingOf, readPost, tipOf, Unread } from '../io/push-check.ts'
import { gateStand } from '../ops/gate-stand.ts'
import { commandStrings } from '../text/commands.ts'
import { pushTexts } from '../text/push-check.ts'
import { secretStrings } from '../text/secrets.ts'
import { isOffered } from './offer.ts'

interface Call {
  readonly tool: string
  readonly agentId?: string
}

/** What the call publishes, or `null`. It never throws, since a `.catch` rests on it. */
export function publishedIn(e: Call): 'push' | 'other' | null {
  const call = shellCallOf(e.tool, e, e.agentId)
  if (call === null) return null
  try {
    const publishing = publishingIn(call, '/')
    return publishing === null ? null : publishing.what?.kind === 'push' ? 'push' : 'other'
  } catch {
    return mayPublish.test(call.command) ? 'other' : null
  }
}

/** What a call publishes, with what Git knows of a push: `null` where that only deletes, and for any other call. */
export interface Prepared {
  readonly what: Publishing['what']
  readonly outgoing: Outgoing | 'submodules' | 'unread' | null
}

export async function prepare($: EngineInterface, { what }: Publishing): Promise<Prepared> {
  if (what?.kind !== 'push') return { what, outgoing: null }
  return { what, outgoing: await orUnread(outgoingOf($, what)) }
}

/** Why a push of the live session's branch has to wait for the project's gate, or `null`. */
export async function ungated($: EngineInterface, scope: Scope, { outgoing }: Prepared): Promise<string | null> {
  if (outgoing === null || typeof outgoing === 'string') return null
  const live = await findLiveSession($, scope).catch((error: unknown): 'unsure' => {
    if (error instanceof StepFailed) return 'unsure'
    throw error
  })
  if (live === 'unsure') return pushTexts.gateUnsure([])
  if (live === null || live.session.branch === null) return null
  const commit = await tipOf($, outgoing, live.session.branch)
  if (commit === null) return null
  const stand = await gateStand($, scope, { folder: live.folder, kind: live.kind, commit })
  switch (stand.kind) {
    case 'notAsked':
    case 'passed':
      return null
    case 'failed':
      return pushTexts.gateFailed(stand.command, stand.exitCode, commit)
    case 'due':
      return pushTexts.gateDue(stand.commands, commit)
    case 'unsure':
      return pushTexts.gateUnsure(stand.told)
  }
}

/** The longest text GitHub takes for a pull request, in characters. */
const longestText = 65_536

/** Reads what the call would publish, and asks the person about a key in a commit. It answers why the call may not run. */
export async function lookThrough($: EngineInterface, prepared: Prepared): Promise<string | null> {
  const { what, outgoing } = prepared
  if (what?.kind === 'post') {
    const texts = await orUnread(readPost($, what))
    if (texts === 'unread') return pushTexts.unread(pushTexts.readyPost(what.thing))
    if (what.thing === 'pr' && texts.some(({ text }) => Array.from(text).length > longestText)) return pushTexts.tooLong
    const hits = texts.flatMap((one) => one.hits)
    return hits.length === 0 ? null : pushTexts.inPost(what.thing, hits)
  }
  if (what === null || outgoing === null) return null
  if (outgoing === 'submodules') return pushTexts.submodules
  const hits = outgoing === 'unread' ? outgoing : await orUnread(hitsInPush($, outgoing))
  if (hits === 'unread' || outgoing === 'unread') {
    return pushTexts.unread(await describeReady($, prepared).catch(() => null))
  }
  if (hits.some(({ place }) => place.at === 'branch')) return pushTexts.inName
  if (hits.length === 0) return null
  const refusal = await askPerson($, onceEach(hits))
  if (refusal !== null) return refusal
  // The person may have thought about it for a while, and the answer counts for the commits they were asked about.
  const now = await orUnread(outgoingOf($, what))
  return now !== null && typeof now !== 'string' && isSame(outgoing, now) ? null : pushTexts.moved
}

const orUnread = <T>(work: Promise<T>): Promise<T | 'unread'> =>
  work.catch((error: unknown) => {
    if (error instanceof Unread) return 'unread'
    throw error
  })

function onceEach(hits: readonly Hit[]): readonly Hit[] {
  return [...new Map(hits.map((hit) => [JSON.stringify(hit), hit])).values()]
}

/** The answer counts for this call and is written down nowhere. Whatever is no plain yes leaves the push. */
async function askPerson($: EngineInterface, hits: readonly Hit[]): Promise<string | null> {
  const question = {
    whole: pushTexts.question(hits),
    list: pushTexts.list(hits),
    count: hits.length,
    short: (shown: number) => pushTexts.shortQuestion(hits, shown),
  }
  // The dialog opens with the first answer marked.
  const asked = await askWhole($, question, { options: [pushTexts.no, pushTexts.yes], header: pushTexts.header })
  // Claude Code's reason stays out: it can tell the model to go on by its own judgment.
  if (asked.kind === 'notOpened') return pushTexts.unanswered(hits)
  if (asked.kind === 'closed' || asked.words === pushTexts.no) return pushTexts.left(hits, null)
  if (asked.words === pushTexts.yes) return null
  return pushTexts.left(hits, takeOut(asked.words, findSecrets(asked.words), secretStrings.removed))
}

async function describeReady($: EngineInterface, { what, outgoing }: Prepared): Promise<string | null> {
  if (what?.kind === 'post') return pushTexts.readyPost(what.thing)
  if (outgoing === null || typeof outgoing === 'string') return null
  const [first, second] = outgoing.tips ?? []
  const branch = second === undefined ? first?.names[0] : undefined
  return pushTexts.readyPush(branch === undefined ? null : cleanPath(branch), await countCommits($, outgoing))
}

/** How long the `.catch` waits, in milliseconds: Claude Code gives it 15 seconds, and then lets the call run. */
const longestWait = 5000

/** Waits for the work, for a while alone, and gives `null` where it fails or takes longer. It never rejects. */
async function forAWhile<T>($: EngineInterface, work: Promise<T>): Promise<T | null> {
  try {
    return await Promise.race([work, $.clock.sleep(longestWait).then(() => null)])
  } catch {
    return null
  }
}

/**
 * The refusal of a call that publishes, for the `.catch` of the handler, or `null` for every other call and in a plain
 * chat. Where a hook and its `.catch` both fail, Claude Code runs the call, so this never rejects, whatever becomes of
 * `recorded`, the writing down of the fault.
 */
export async function refuseUnread(
  $: EngineInterface,
  e: Call,
  recorded: Promise<unknown>,
  { kind, message = '' }: Pick<HookFailure, 'kind' | 'message'>,
): Promise<string | null> {
  const published = publishedIn(e)
  if (published === null) return null
  const isWritten = forAWhile($, recorded)
  const ready = forAWhile($, readyIn($, e))
  if (!(await isOffered($).catch(() => true))) return null
  await isWritten
  // What takes the whole time is the look through the commits. In one of 200 MB it works on for 20 seconds without a pause,
  // and Claude Code 2.1.358 then ends its "hooks worker" and calls that a throw.
  const isOutOfTime = kind === 'timeout' || message.includes('hooks worker')
  const say = isOutOfTime && published === 'push' ? pushTexts.tooLarge : pushTexts.unread
  const refusal = { reason: say(await ready), instead: null, isPassable: false }
  return commandStrings.refused(e.tool, refusal, e.agentId === undefined ? 'coordinator' : 'agent')
}

async function readyIn($: EngineInterface, e: Call): Promise<string | null> {
  const call = shellCallOf(e.tool, e)
  const publishing = call === null ? null : publishingIn(call, await $.session.cwd())
  return publishing === null ? null : describeReady($, await prepare($, publishing))
}
