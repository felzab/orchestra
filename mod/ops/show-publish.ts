// What is to be done with a page that `show` has built. The program publishes nothing itself: the coordinator does, with
// Claude Code's page tools.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'
import { readSettings } from '../io/config.ts'
import { showPublishTexts as texts } from '../text/show-publish.ts'

export interface PublishWay {
  readonly what: 'publish' | 'ask' | 'file'
  /** The sentences for the coordinator. */
  readonly told: readonly string[]
}

/** What is to be done with the built page. `link` is that of an earlier round. */
export async function publishWay(
  $: EngineInterface,
  scope: Scope,
  { path, link }: { readonly path: string; readonly link: string | null },
): Promise<PublishWay> {
  const { inForce, unsure } = await readSettings($, scope)
  // What cannot be read may be a "never", and a publish cannot be taken back.
  if (unsure.includes('publishPages')) return { what: 'file', told: [texts.file(path, texts.unread)] }
  const { value } = inForce.publishPages
  if (value !== 'always' && value !== 'ask') return { what: 'file', told: [texts.file(path, texts.never)] }

  const publish = link === null ? [texts.first(path), ...texts.afterFirst] : [texts.later(path, link), texts.otherLink]
  const steps = [...publish, texts.reply(path)]
  if (value === 'ask') return { what: 'ask', told: [texts.ask, ...steps] }
  return { what: 'publish', told: link === null ? [texts.ownRule, ...steps] : steps }
}
