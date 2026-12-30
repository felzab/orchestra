// Claude Code's page tools, called by the program itself: a page goes onto the person's own account, and what they answered
// there is read back. `$.mcp.call` hands over a file by its path, as a call of Claude's does, but no permission rule holds it
// back (docs/platform.md, D44), so whoever publishes or reads asks `ruleOn` first.
import type { EngineInterface } from 'claude-code'
import { pageServer, pageTool } from '../core/names.ts'
import type { JsonObject } from '../core/types.ts'

type Tool = 'publish_files' | 'declare_capabilities' | 'get_artifact' | 'read_comments' | 'resolve_comment' | 'db_get' | 'db_list'

/** What a page tool says of a page. */
export interface Published {
  readonly url: string
  readonly slug: string
  readonly version: string
  readonly title: string
  /** Who can open it: `owner` for the person alone. */
  readonly read: string
  readonly capabilities?: { readonly db?: JsonObject }
}

/** `why` is Claude Code's own words, or the server's. */
type Answered<T> = { readonly kind: 'answered'; readonly value: T } | { readonly kind: 'failed'; readonly why: string }

/** What the person set for these page tools: `missing` where the session has none, and `ask` where a rule of theirs says so. */
export async function ruleOn($: EngineInterface, ...tools: readonly Tool[]): Promise<'missing' | 'deny' | 'ask' | 'none'> {
  const verdicts = await Promise.all(tools.map((tool) => $.tool.check({ tool: pageTool(tool), input: {} }))).catch(() => null)
  if (verdicts === null) return 'missing'
  if (verdicts.some(({ decision }) => decision === 'deny')) return 'deny'
  // An ask that names no rule is the mode's own, and what the person set for pages answers it.
  return verdicts.some(({ decision, rule }) => decision === 'ask' && rule !== undefined) ? 'ask' : 'none'
}

const wanted = ['url', 'slug', 'version', 'title', 'read'] as const

/** Asks a tool that answers with a page. Nothing documents its answer, so one that lacks a field counts as none. */
async function askForPage($: EngineInterface, tool: Tool, input: JsonObject): Promise<Answered<Published>> {
  const { isError, text, value } = await use($, tool, input)
  const isPage = !isError && wanted.every((field) => typeof value[field] === 'string')
  return isPage ? { kind: 'answered', value: value as unknown as Published } : { kind: 'failed', why: text }
}

/** The page at this link as it stands now, or `null` where there is none any more. */
export async function findPublished($: EngineInterface, link: string): Promise<Answered<Published | null>> {
  const found = await askForPage($, 'get_artifact', { slug: link })
  return found.kind === 'failed' && found.why.startsWith('not found') ? { kind: 'answered', value: null } : found
}

/** Publishes the file as a new page, private to the person, or as the next version of the page `old`. */
export function publishPage(
  $: EngineInterface,
  { path, title, old }: { readonly path: string; readonly title: string; readonly old: Published | null },
): Promise<Answered<Published>> {
  const files = [{ as: 'index.html', path }]
  return askForPage($, 'publish_files', old === null ? { title, icon: 'check', files } : { ...liveOf(old), files })
}

/** By the server's own rule nobody but the person writes answers there or reads them, also where they share the page. */
const capabilities = { comments: {}, db: { rules: [{ path: '', read: 'owner', write: 'owner' }] } }

/**
 * Lets the page keep the answers and send them, and says whether it can. It is a call of its own, and each later version
 * keeps what was declared.
 */
export async function letItSend($: EngineInterface, page: Published): Promise<boolean> {
  if (page.capabilities?.db !== undefined) return true
  return !(await use($, 'declare_capabilities', { ...liveOf(page), capabilities })).isError
}

/** Names the version that is to be replaced, and those the page is shared with, without which the server refuses a change. */
const liveOf = ({ slug, version, read, title }: Published) => ({
  slug,
  base_version: version,
  ...(read === 'owner' ? {} : { shared_live: read, artifact_title: title }),
})

// What the person answered on a page, which pages/decide.html writes there

/** The call that reads what the button of a round sent, for Claude where the program itself cannot. */
export const sentCall = (link: string, round: number) => ({
  tool: pageTool('db_get'),
  input: { slug: link, path: `sent/${String(round)}` },
})

/**
 * The block that the button of a round sent last, when, and the thread of the comment that called Claude then, or `null` where
 * it was not pressed yet.
 */
export async function readSent(
  $: EngineInterface,
  link: string,
  round: number,
): Promise<Answered<{ readonly block: string; readonly at: number; readonly thread: string | null } | null>> {
  const { isError, text, value, documents } = await use($, 'db_get', sentCall(link, round).input)
  if (!isError && value.exists === false) return { kind: 'answered', value: null }
  const { block, at, thread } = documents[0] ?? {}
  return typeof block === 'string' && typeof at === 'number'
    ? { kind: 'answered', value: { block, at, thread: typeof thread === 'string' ? thread : null } }
    : { kind: 'failed', why: text }
}

/** Closes a thread of the page at this link, so that no notice of its comment comes any more. */
export async function closeThread($: EngineInterface, link: string, thread: string): Promise<void> {
  if ((await ruleOn($, 'get_artifact', 'resolve_comment')) !== 'none') return
  const page = await findPublished($, link)
  if (page.kind === 'failed' || page.value === null) return
  const { slug, read } = page.value
  await use($, 'resolve_comment', { slug, thread, ...(read === 'owner' ? {} : { shared_live: read }) })
}

/** What stands on the page at a question, which counts for nothing until the button is pressed. */
export interface Draft {
  readonly number: number
  readonly changedAt: number
  /** Whether an answer or a note stands there, or was taken back since. */
  readonly isMarked: boolean
}

/** What the person marked and wrote on a round, a draft for each question they were at. */
export async function readDrafts($: EngineInterface, link: string, round: number): Promise<readonly Draft[]> {
  const { documents } = await use($, 'db_list', { slug: link, collection: `draft-${String(round)}` })
  return documents.map(({ id, data }) => {
    const { pick, note, isClosed, changedAt } = data as { pick: string | null; note: string; isClosed: boolean; changedAt: number }
    return { number: Number(id), changedAt, isMarked: pick !== null || (note.trim() !== '' && !isClosed) }
  })
}

/** The first words of the comment that began this thread of the page at this link, or `null` where it cannot be read. */
export async function readFirstComment($: EngineInterface, link: string, thread: string): Promise<string | null> {
  const { value } = await use($, 'read_comments', { slug: link, thread })
  const { comments: [first] = [] } = Object(value.thread) as { readonly comments?: readonly JsonObject[] }
  // The page tools put a tag around it.
  return typeof first?.text === 'string' ? first.text.replace(/^<(untrusted-comment-\w+)>(.*)<\/\1>$/s, '$2') : null
}

/**
 * Calls a page tool. Its first text is JSON, or the words of a refusal. Behind it documents of the database come in a text of
 * their own, one JSON object to a line, between two lines with a tag.
 */
async function use($: EngineInterface, tool: Tool, input: JsonObject) {
  const { content, isError } = await $.mcp
    .call(pageServer, tool, input)
    .catch((error: unknown) => ({ content: [{ type: 'text', text: String(error) }], isError: true }))
  const text = content[0]?.text ?? ''
  const documents = isError ? [] : (content[1]?.text ?? '').split('\n').filter((line) => line.startsWith('{')).map(objectIn)
  return { isError, text, value: isError ? {} : objectIn(text), documents }
}

function objectIn(text: string): JsonObject {
  try {
    return Object(JSON.parse(text)) as JsonObject
  } catch {
    return {}
  }
}
