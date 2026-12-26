// A stage of the review that stands open keeps its session open, so that no copy of the project is left behind. Where the
// person ends the whole work all the same, its copy goes then.
import type { EngineInterface } from 'claude-code'
import type { Work } from '../core/records.ts'
import type { Call, EndFacts, EndPart } from '../core/types.ts'
import { folderOf, nameOf } from '../io/frozen-copy.ts'
import { removeTree } from '../io/remove-tree.ts'
import { askAboutStages } from '../text/end-parts.ts'
import { frozenTexts } from '../text/frozen-copy.ts'

export function stageParts(_$: EngineInterface): readonly EndPart[] {
  return [{ kind: 'bar', name: askAboutStages, ask: (facts) => Promise.resolve(askStages(facts)) }]
}

/** Behind a recorded end nobody can close one any more, so then it keeps nothing open. */
function askStages({ session }: EndFacts): string | null {
  const open = (session.stages ?? []).filter(({ endedAt }) => endedAt === undefined)
  return session.end !== null || open.length === 0
    ? null
    : frozenTexts.sessionStaysOpen(session.name, open.map(nameOf))
}

/** Removes the copy of each stage of the session that was not closed, and says of each one that stays why it does. */
export async function clearStages(
  $: EngineInterface,
  call: Call,
  work: string,
  session: Work['sessions'][number],
): Promise<NonNullable<EndFacts['stays']>> {
  const stays: { readonly agent: null; readonly text: string }[] = []
  for (const stage of session.stages ?? []) {
    if (stage.endedAt !== undefined || stage.tree !== 'worktree') continue
    const path = `${folderOf(call, { work, session }, stage)}/tree`
    const removed = await removeTree($, call, { path }, 'read')
    // It throws nothing itself, also where Claude Code has given up on the call.
    call.signal.throwIfAborted()
    if (removed.kind === 'kept') stays.push({ agent: null, text: removed.why })
  }
  return stays
}
