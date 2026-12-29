// What becomes of a page that `show` has built: it goes onto the person's Claude account, or stays a file on this computer.
import type { EngineInterface } from 'claude-code'
import { exhibitsOf, type PageContent } from '../core/page-input.ts'
import type { Call } from '../core/types.ts'
import { keepLink } from '../io/asked.ts'
import type { Live } from '../io/at-hand.ts'
import { readSettings } from '../io/config.ts'
import { askInParts } from '../io/long-question.ts'
import { findPublished, letItSend, publishPage, ruleOn } from '../io/publish.ts'
import { maskWords } from '../io/words.ts'
import { endUnwritten } from '../io/work.ts'
import { showPublishTexts as texts } from '../text/show-publish.ts'

interface Built {
  readonly page: string
  /** The file. */
  readonly path: string
  /** The link of an earlier round. */
  readonly link: string | null
  readonly content: PageContent
}

/** Publishes the page where the person wants that, and gives the sentences for the coordinator. */
export async function publish(
  $: EngineInterface,
  call: Call,
  { folder }: Live,
  { page, path, link, content }: Built,
): Promise<readonly (string | null)[]> {
  const asFile = (why: string): readonly string[] => [texts.file(path, why)]
  const { inForce, unsure } = await readSettings($, call)
  // What cannot be read may be a "never", and a publish cannot be taken back.
  if (unsure.includes('publishPages')) return asFile(texts.unread)
  const { value } = inForce.publishPages
  if (value !== 'always' && value !== 'ask') return asFile(texts.never)
  const rule = await ruleOn($, 'publish_files', 'declare_capabilities', 'get_artifact')
  if (rule === 'missing' || rule === 'deny') return asFile(texts[rule])

  const found = link === null ? null : await findPublished($, link)
  if (found?.kind === 'failed') return asFile(texts.noLink(found.why))
  const old = found?.value ?? null
  const isShared = old !== null && old.read !== 'owner'
  // Whoever it was shared with sees each later version too, which the person's word on their own account does not cover.
  if (value === 'ask' || rule === 'ask' || isShared) {
    const no = await askFor($, call, content, isShared)
    if (no !== null) return asFile(no)
  }

  const sent = await publishPage($, { path, title: content.title, old })
  if (sent.kind === 'failed') return asFile(texts.noLink(sent.why))
  const { url } = sent.value
  // First of all, since a round that finds no link publishes a second page.
  const unkept = endUnwritten(await keepLink($, call, folder, page, url))
  return [texts.published(url, await letItSend($, sent.value)), unkept?.text ?? null]
}

/** Asks whether this page may go onto the person's account, and gives why it stays a file, or `null` for a yes. */
async function askFor(
  $: EngineInterface,
  call: Call,
  { title, items }: PageContent,
  isShared: boolean,
): Promise<string | null> {
  const pictures = items.flatMap(exhibitsOf).flatMap(({ exhibit: { file, text } }) => (file === undefined ? [] : [text]))
  const { yes, no } = texts
  const asked = await askInParts($, { ...texts.question(title, items.length, pictures, isShared), options: [yes, no], no })
  if (asked.kind === 'closed') return texts.closed
  if (asked.kind === 'notOpened') return texts.notAsked(asked.reason)
  const { words } = asked
  // A dialog that Claude Code gave up on answers a call that nobody reads any more.
  if (words === yes) return call.signal.aborted ? texts.closed : null
  return words === no ? texts.saidNo : texts.ownWords((await maskWords($, call, words)).text)
}
