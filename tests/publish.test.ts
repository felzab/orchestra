// A page of questions on the person's Claude account: whether it goes there, and what `show` then says. Claude Code's page
// tools are made up here, with the answers they gave in recorded runs.
import { expect, test } from 'claude-code/testing'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { showPublishTexts as texts } from '../mod/text/show-publish.ts'
import { storeTexts } from '../mod/text/store.ts'
import { callOf, data, faultsIn, makeCaller, me, run, worked } from './caller.ts'
import { standIn } from './engine.ts'

type Files = Readonly<Record<string, string>>

const pages = '/home/ada/.cache/orchestra/shop/shop-1/pages'
const set = (value: string): Files => ({ [`${data}/my-settings.json`]: JSON.stringify({ publishPages: value }) })
const closed = "$.ui.ask: no answer (The user doesn't want to proceed with this tool use.)"
const offline = 'ECONNRESET: The socket connection was closed unexpectedly.'

interface Page {
  readonly version: number
  readonly title: string
  readonly read: string
  readonly file: string
  readonly isDeclared: boolean
}
/** What a page tool is given. */
interface Input {
  readonly slug?: string
  readonly base_version?: string
  readonly shared_live?: string
  readonly title?: string
  readonly files?: readonly { readonly path: string }[]
}
interface Account {
  /** Each page of the account by its link. */
  pages: Record<string, Page>
  /** The answer of `$.tool.check` for each page tool, and `null` where the session has none. */
  check: JsonObject | null
  /** Why a tool refuses, by its name. */
  refused: Record<string, string>
  /** Runs as a page is published. */
  atPublish?: () => void
}

/** A work in a conversation with page tools. A dialog is answered by the next of `answers`, of which `closed` closes it. */
function desk(files: Files, answers: readonly string[] = []) {
  const engine = makeCaller({
    files: {
      ...worked(me).files,
      '/plugin/pages/decide.html': '<script type="application/json" id="data"></script>',
      '/shop/a.png': '\x89PNG\r\n\x1a\na',
      ...files,
    },
  })
  const account: Account = { pages: {}, check: { decision: 'ask' }, refused: {} }
  /** What was done, in its order. */
  const done: string[] = []
  const left = [...answers]
  const sayOf = (link: string, { version, title, read, isDeclared }: Page) =>
    ({ url: link, slug: `slug of ${link}`, version: `v${String(version)}`, title, read, ...(isDeclared ? { capabilities: { comments: {} } } : {}) })
  const use = (tool: string, input: Input): JsonObject => {
    const why = account.refused[tool]
    if (why !== undefined) throw new Error(why)
    const slug = input.slug?.replace('slug of ', '') ?? ''
    const old = account.pages[slug]
    if (tool === 'publish_files') account.atPublish?.()
    if (input.slug !== undefined && old === undefined) throw new Error('not found. If this is a public artifact, fetch it.')
    if (old !== undefined && tool !== 'get_artifact') {
      if (input.base_version !== `v${String(old.version)}`) throw new Error('base_version is not the live version')
      if (input.shared_live !== (old.read === 'owner' ? undefined : old.read)) throw new Error('shared_live does not match')
    }
    if (tool === 'get_artifact' && old !== undefined) return sayOf(slug, old)
    const link = old === undefined ? `https://claude.ai/artifact/${String(Object.keys(account.pages).length + 1)}` : slug
    const path = input.files?.[0]?.path ?? old?.file ?? ''
    const page: Page = {
      version: (old?.version ?? 0) + 1,
      title: input.title ?? old?.title ?? '',
      read: old?.read ?? 'owner',
      file: path,
      isDeclared: tool === 'declare_capabilities' || old?.isDeclared === true,
    }
    account.pages[link] = page
    return sayOf(link, page)
  }
  const $ = standIn(engine.$, {
    tool: {
      check: ({ tool }: { readonly tool: string }) => {
        if (!tool.startsWith('mcp__claude-artifacts__')) return Promise.resolve({ decision: 'allow' })
        return account.check === null ? Promise.reject(new Error(`no tool named "${tool}" in this session`)) : Promise.resolve(account.check)
      },
    },
    mcp: {
      call: (server: string, tool: string, input: Input) => {
        done.push(`${server} ${tool}`)
        const answer = (text: string, isError: boolean) => Promise.resolve({ content: [{ type: 'text', text }], isError })
        try {
          return answer(JSON.stringify(use(tool, input)), false)
        } catch (error) {
          return answer((error as Error).message, true)
        }
      },
    },
    ui: {
      ask: (question: string) => {
        done.push(`asked: ${question}`)
        const said = left.shift()
        return said === undefined || said === closed ? Promise.reject(new Error(said ?? 'nobody can answer')) : Promise.resolve(said)
      },
    },
  })
  const call = (operation: string, input: JsonObject) => answerCall($, makeRegistry($), callOf(operation, 'coordinator', input), run)
  const record = () => {
    const [path = ''] = [...engine.files.keys()].filter((one) => one.startsWith(`${data}/shop/asked/`))
    return { path, ...(JSON.parse(engine.files.get(path) ?? '{}') as { page: string; link: string | null; rounds: { state: string }[] }) }
  }
  return {
    ...engine,
    account,
    done,
    call,
    record,
    /** Puts a page with a picture before the person and gives the tools and dialogs that this took. */
    show: async () => {
      done.length = 0
      const { exitCode, text } = await call('show', {
        title: 'The header',
        items: [{ kind: 'approve', question: 'Does it fit?', exhibits: [{ file: '/shop/a.png', text: 'The header, wide.' }] }],
      })
      return { exitCode, text, tools: done.map((one) => one.replace(/^claude-artifacts /, '').replace(/^asked: .*/s, 'asked')) }
    },
  }
}

const online = ['publish_files', 'declare_capabilities']

test('one call of show puts the page on the account, lets its button send, keeps the link and gives it', async () => {
  for (const [name, value, answers] of [
    ['where the person wants all pages there', 'always', []],
    ['with a yes to this one', 'ask', [texts.yes]],
  ] as const) {
    const one = desk(set(value), answers)
    const { exitCode, text, tools } = await one.show()
    const { page, link } = one.record()
    expect([name, exitCode, tools]).toEqual([name, 0, [...answers.map(() => 'asked'), ...online]])
    expect(link).toBe('https://claude.ai/artifact/1')
    expect(one.account.pages[link ?? '']).toEqual({ version: 2, title: 'The header', read: 'owner', file: `${pages}/${page}-1.html`, isDeclared: true })
    expect(text).toEndWith(texts.published(link ?? '', true))
    expect(faultsIn(one)).toEqual([])
  }
})

test('the question names what goes out, and comes before anything does', async () => {
  const one = desk(set('ask'), [texts.no])
  const { tools } = await one.show()
  expect(tools).toEqual(['asked'])
  for (const said of ['"The header"', 'one question', "Anthropic's servers", 'Only you see it', '- The header, wide.']) expect(one.done[0]).toContain(said)
})

test('a page stays a file with its path and the reason wherever the person or Claude Code does not let it out', async () => {
  const { files: here = {} } = worked(me)
  const cases: readonly (readonly [string, Files, readonly string[], Partial<Account>, string, readonly string[]])[] = [
    ['never', set('never'), [], {}, texts.never, []],
    ['nothing set', {}, [], {}, texts.never, []],
    // A ruling comes before the person's file, and what cannot be read of it may say "never".
    ['a setting that cannot be read', { ...here, ...set('always'), [`${data}/shop/rulings.jsonl`]: '{"number": 1,\n' }, [], {}, texts.unread, []],
    ['no page tools', set('always'), [], { check: null }, texts.missing, []],
    ['a deny rule', set('always'), [], { check: { decision: 'deny', rule: 'mcp__claude-artifacts' } }, texts.deny, []],
    ['a no', set('ask'), [texts.no], {}, texts.saidNo, ['asked']],
    ['a no under an ask rule', set('always'), [texts.no], { check: { decision: 'ask', rule: 'mcp__claude-artifacts' } }, texts.saidNo, ['asked']],
    ['other words', set('ask'), ['later'], {}, texts.ownWords('later'), ['asked']],
    ['a closed dialog', set('ask'), [closed], {}, texts.closed, ['asked']],
    ['no dialog', set('ask'), [], {}, texts.notAsked('Error: nobody can answer'), ['asked']],
    ['no network', set('always'), [], { refused: { publish_files: offline } }, texts.noLink(offline), ['publish_files']],
  ]
  for (const [name, files, answers, change, why, wanted] of cases) {
    const one = desk(files, answers)
    Object.assign(one.account, change)
    const { exitCode, text, tools } = await one.show()
    const { page, link } = one.record()
    expect([name, exitCode, tools, link, one.account.pages]).toEqual([name, 0, wanted, null, {}])
    expect([name, text]).toEqual([name, expect.stringContaining(texts.file(`${pages}/${page}-1.html`, why)) as unknown])
    expect([name, faultsIn(one)]).toEqual([name, []])
  }
})

test('a later round takes the place of the earlier one under its link', async () => {
  const one = desk(set('always'))
  await one.show()
  const { link, page } = one.record()
  const { text, tools } = await one.show()
  expect(tools).toEqual(['get_artifact', 'publish_files'])
  expect(one.account.pages).toEqual({ [link ?? '']: expect.objectContaining({ version: 3, file: `${pages}/${page}-2.html` }) as unknown })
  expect(text).toContain(texts.published(link ?? '', true))

  // Without an answer nothing says whether that page still stands, and a second one would leave the person with two.
  one.account.refused.get_artifact = offline
  expect((await one.show()).text).toContain(texts.noLink(offline))
  expect(one.done).toEqual(['claude-artifacts get_artifact'])

  // The person deleted it since.
  one.account.refused = {}
  one.account.pages = { 'https://claude.ai/artifact/other': one.account.pages[link ?? ''] as Page }
  expect((await one.show()).tools).toEqual(['get_artifact', ...online])
  expect(one.record().link).toBe('https://claude.ai/artifact/2')
})

test('the answer still gives the link where the button cannot send, or the link could not be kept', async () => {
  const mute = desk(set('always'))
  mute.account.refused.declare_capabilities = 'consent_required'
  const { text } = await mute.show()
  const { link } = mute.record()
  expect([link, text]).toEqual(['https://claude.ai/artifact/1', expect.stringContaining(texts.published(link ?? '', false))])
  // The next round tries that once more.
  mute.account.refused = {}
  expect((await mute.show()).tools).toEqual(['get_artifact', ...online])

  const held = desk(set('never'))
  await held.show()
  held.files.set(`${data}/my-settings.json`, JSON.stringify({ publishPages: 'always' }))
  const { path } = held.record()
  held.account.atPublish = () => {
    held.holdFile(path, 'EPERM', Infinity)
  }
  const { exitCode, text: said } = await held.show()
  expect([exitCode, said]).toEqual([0, expect.stringContaining(texts.published('https://claude.ai/artifact/1', true))])
  expect(said).toEndWith(storeTexts.held(path))
})

test('whoever the person shared a page with gets a later round only after a yes, whatever is set', async () => {
  const one = desk(set('always'), [texts.no, texts.yes])
  await one.show()
  const link = one.record().link ?? ''
  const shared = { ...one.account.pages[link], read: 'users' } as Page
  one.account.pages[link] = shared
  expect((await one.show()).tools).toEqual(['get_artifact', 'asked'])
  expect(one.done[1]).toContain('everybody you shared that with')
  expect(one.account.pages[link]).toBe(shared)
  expect((await one.show()).tools).toEqual(['get_artifact', 'asked', 'publish_files'])
  expect(one.account.pages[link]).toMatchObject({ version: 3 })
})
