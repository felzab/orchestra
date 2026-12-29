// The look before a shell command publishes: a push, a pull request, an issue. It is the one part of orchestra where a fault
// stops the call, since nobody can take back what is public.
import type { EngineInterface, ToolCallInput } from 'claude-code'
import { checkType } from '../core/names.ts'
import type { Hit } from '../core/push-log.ts'
import { mayPublish, type Post, publishingIn, type Push } from '../core/pushed.ts'
import { findSecrets, takeOut } from '../core/secrets.ts'
import { findAgent } from '../io/agents.ts'
import { commitAt } from '../io/git.ts'
import { askInParts } from '../io/long-question.ts'
import { isOffered } from '../io/offered.ts'
import { hitsInPost, hitsInPush, isSame, type Outgoing, outgoingOf, Unread } from '../io/push-check.ts'
import { findOwnWork } from '../io/store.ts'
import { whyUngated } from '../ops/gate.ts'
import { pushTexts } from '../text/push.ts'
import { secretStrings } from '../text/secrets.ts'

function commandOf(e: ToolCallInput): string {
  const { command } = e as { readonly command?: unknown }
  return typeof command === 'string' ? command : ''
}

/** Why the command does not run: a key in what it sends, what cannot be read, a check of orchestra's that publishes, or a `gate` that has not passed. */
export async function refusePush($: EngineInterface, e: ToolCallInput): Promise<string | null> {
  if (!(await isOffered($))) return null
  const publishing = publishingIn(commandOf(e), e.tool === 'PowerShell', await $.session.cwd())
  if (publishing === null) return null
  if (e.agentId !== undefined && (await findAgent($, e.agentId))?.type === checkType) return pushTexts.byCheck
  if (typeof publishing === 'string') return pushTexts[publishing]
  try {
    for (const one of publishing) {
      const refusal = one.kind === 'post' ? await lookAtPost($, one) : await lookAtPush($, one)
      if (refusal !== null) return refusal
    }
    return null
  } catch (error) {
    if (error instanceof Unread) return pushTexts.unread
    throw error
  }
}

/** The refusal of a command that may publish, for a `.catch` past which nobody looked through it, or `null`. It asks nothing. */
export function refuseUnread(e: ToolCallInput): string | null {
  const command = commandOf(e)
  let publishes = mayPublish.test(command)
  try {
    publishes = publishingIn(command, e.tool === 'PowerShell', '/') !== null
  } catch {
    // Where the reading itself is at fault, the words decide.
  }
  return publishes ? pushTexts.broke : null
}

async function lookAtPost($: EngineInterface, post: Post): Promise<string | null> {
  const hits = await hitsInPost($, post)
  return hits.length === 0 ? null : pushTexts.inPost(post.thing, hits)
}

async function lookAtPush($: EngineInterface, push: Push): Promise<string | null> {
  const outgoing = await outgoingOf($, push)
  if (outgoing === null) return null
  if (outgoing === 'submodules') return pushTexts.submodules
  // What no word of the person's passes comes first, so that nobody is asked for one in vain.
  const ungated = await whyHeldByGate($, outgoing)
  if (ungated !== null) return pushTexts.ungated(ungated)
  const hits = await hitsInPush($, outgoing)
  if (hits.some(({ place }) => place.at === 'branch')) return pushTexts.inName
  if (hits.length === 0) return null
  const refusal = await askPerson($, onceEach(hits))
  if (refusal !== null) return refusal
  // The person may have thought about it for a while, and the answer counts for the commits they were asked about.
  const now = await outgoingOf($, push)
  return now !== null && typeof now !== 'string' && isSame(outgoing, now) ? null : pushTexts.moved
}

/** Why the project's own check has to run first, where the push sends the commit on which the work stands, or `null`. */
async function whyHeldByGate($: EngineInterface, { tips }: Outgoing): Promise<string | null> {
  const work = await findOwnWork($)
  if (work === null) return null
  const commit = await commitAt($, work.folder, 'HEAD')
  return commit !== null && (tips === null || tips.includes(commit)) ? whyUngated($, work, commit) : null
}

const onceEach = (hits: readonly Hit[]): readonly Hit[] => [...new Map(hits.map((hit) => [JSON.stringify(hit), hit])).values()]

/** The answer counts for this call and is written down nowhere. Whatever is no plain yes leaves the push. */
async function askPerson($: EngineInterface, hits: readonly Hit[]): Promise<string | null> {
  const { no, yes, header } = pushTexts
  // The dialog opens with the first answer marked.
  const asked = await askInParts($, { ...pushTexts.question(hits), options: [no, yes], no, header })
  // Claude Code's reason stays out: it can tell the model to go on by its own judgment.
  if (asked.kind === 'notOpened') return pushTexts.unanswered(hits)
  if (asked.kind === 'closed' || asked.words === no) return pushTexts.left(hits, null)
  if (asked.kind === 'answered' && asked.words === yes) return null
  return pushTexts.left(hits, takeOut(asked.words, findSecrets(asked.words), secretStrings.removed))
}
