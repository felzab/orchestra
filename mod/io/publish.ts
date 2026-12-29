// Claude Code's page tools, called by the program itself: a page goes onto the person's own account, and what its button
// sent is read back. `$.mcp.call` hands over a file by its path, as a call of Claude's does, but no permission rule holds it
// back (docs/platform.md, D44), so whoever publishes or reads asks `ruleOn` first.
import type { EngineInterface } from 'claude-code'
import type { JsonObject } from '../core/types.ts'

const server = 'claude-artifacts'
type Tool = 'publish_files' | 'declare_capabilities' | 'get_artifact' | 'read_comments'
const nameOf = (tool: Tool) => `mcp__${server}__${tool}` as const

/** The one tool that says that a session can publish a page (docs/platform.md, D36). */
export const publishTool = nameOf('publish_files')

/** What a page tool says of a page. */
export interface Published {
  readonly url: string
  readonly slug: string
  readonly version: string
  readonly title: string
  /** Who can open it: `owner` for the person alone. */
  readonly read: string
  readonly capabilities?: { readonly comments?: JsonObject }
}

/** `why` is Claude Code's own words, or the server's. */
type Answered<T> = { readonly kind: 'answered'; readonly value: T } | { readonly kind: 'failed'; readonly why: string }

/** What the person set for these page tools: `missing` where the session has none, and `ask` where a rule of theirs says so. */
export async function ruleOn($: EngineInterface, ...tools: readonly Tool[]): Promise<'missing' | 'deny' | 'ask' | 'none'> {
  const verdicts = await Promise.all(
    tools.map((tool) => $.tool.check({ tool: nameOf(tool), input: {} })),
  ).catch(() => null)
  if (verdicts === null) return 'missing'
  if (verdicts.some(({ decision }) => decision === 'deny')) return 'deny'
  // An ask that names no rule is the mode's own, and what the person set for pages answers it.
  return verdicts.some(({ decision, rule }) => decision === 'ask' && rule !== undefined) ? 'ask' : 'none'
}

const wanted = ['url', 'slug', 'version', 'title', 'read'] as const

/** Asks a tool that answers with a page. Nothing documents its answer, so one that lacks a field counts as none. */
async function askForPage($: EngineInterface, tool: Tool, input: Record<string, unknown>): Promise<Answered<Published>> {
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

/**
 * Lets the page's button send the answers, and says whether it can. It is a call of its own, and each later version keeps
 * what was declared.
 */
export async function letItSend($: EngineInterface, page: Published): Promise<boolean> {
  if (page.capabilities?.comments !== undefined) return true
  return !(await use($, 'declare_capabilities', { ...liveOf(page), capabilities: { comments: {} } })).isError
}

/** What the button of a page sent. */
export interface Sent {
  readonly text: string
  /**
   * Whether claude.ai says that it came from the account the page belongs to: a page has one owner, and nothing that a
   * comment holds can change this. It does not say that a person pressed the button.
   */
  readonly isOwner: boolean
}

/**
 * The comment that began this thread of the page at this link. Without a thread the page tools hold such comments back and
 * name `read_all_comments`, before which the person is asked, and a call by the program would pass that by.
 */
export async function readSent($: EngineInterface, link: string, thread: string): Promise<Answered<Sent>> {
  const { isError, text, value } = await use($, 'read_comments', { slug: link, thread })
  const { comments: [first] = [] } = Object(value.thread) as { readonly comments?: readonly JsonObject[] }
  if (isError || typeof first?.text !== 'string') return { kind: 'failed', why: text }
  return { kind: 'answered', value: { text: unwrapped(first.text), isOwner: first.author_access === 'owner' } }
}

/** The words of a comment without the tag the page tools put around them. */
const unwrapped = (text: string): string => /^<(untrusted-comment-\w+)>(.*)<\/\1>$/s.exec(text)?.[2] ?? text

/** Names the version that is to be replaced, and those the page is shared with, without which the server refuses a change. */
const liveOf = ({ slug, version, read, title }: Published) => ({
  slug,
  base_version: version,
  ...(read === 'owner' ? {} : { shared_live: read, artifact_title: title }),
})

/** Calls a page tool. Its answer is a text that holds JSON, or the words of a refusal. */
async function use($: EngineInterface, tool: Tool, input: Record<string, unknown>) {
  const { content, isError } = await $.mcp
    .call(server, tool, input)
    .catch((error: unknown) => ({ content: [{ type: 'text', text: String(error) }], isError: true }))
  const text = content[0]?.text ?? ''
  return { isError, text, value: isError ? {} : objectIn(text) }
}

function objectIn(text: string): JsonObject {
  try {
    return Object(JSON.parse(text)) as JsonObject
  } catch {
    return {}
  }
}
