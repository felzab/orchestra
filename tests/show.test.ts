// A page of questions as `show` builds it: what it holds, what its record keeps, and whether it goes onto the person's Claude
// account. Claude Code's page tools are made up here, with the answers they gave in recorded runs. That the page shows what
// it holds is seen by scripts/page-test.ts in a browser.
import { expect, test } from 'claude-code/testing'
import { findMisfits } from '../mod/core/schema.ts'
import type { JsonObject } from '../mod/core/types.ts'
import type { Work } from '../mod/core/work.ts'
import { goOnBehind } from '../mod/events/page-answers.ts'
import { answerTool } from '../mod/events/tools.ts'
import { noteTurn } from '../mod/events/turn.ts'
import { findPage } from '../mod/io/asked.ts'
import { writePage } from '../mod/io/page-file.ts'
import { show, showForm } from '../mod/ops/show.ts'
import { answersTexts, publishTexts as texts, showTexts } from '../mod/text/pages.ts'
import { opening } from '../mod/text/week.ts'
import { data, makeCaller } from './caller.ts'
import { type Calls, loadLimit, settle, standIn } from './engine.ts'

const png = '\x89PNG\r\n\x1a\n'
const [head, foot] = ['<title></title><script type="application/json" id="data">', '</script>'] as const
const scratchpad = '/tmp/claude/scratchpad'
const closed = 'closed'

interface Page {
  readonly version: number
  readonly title: string
  readonly read: string
  readonly file: string
  readonly capabilities?: JsonObject
}
interface Input {
  readonly slug?: string
  readonly base_version?: string
  readonly shared_live?: string
  readonly title?: string
  readonly files?: readonly { readonly path: string }[]
  readonly capabilities?: JsonObject
  readonly path?: string
  readonly collection?: string
}

interface Setting {
  readonly work?: Partial<Work>
  /** The person's own setting. */
  readonly publishPages?: 'always' | 'ask' | 'never'
  readonly files?: Readonly<Record<string, string>>
  /** What the person answers in each dialog. */
  readonly answers?: readonly string[]
  readonly calls?: Calls
}

/** A conversation with an open work and page tools, whose pages are published without a question by default. */
function desk({ work = {}, publishPages = 'always', files = {}, answers = [], calls = {} }: Setting = {}) {
  const engine = makeCaller({
    work,
    files: { [`${data}/my-settings.json`]: JSON.stringify({ publishPages }), '/plugin/pages/decide.html': head + foot, '/shop/a.png': `${png}a`, '/shop/b.png': `${png}b`, ...files },
  })
  /** Each page of the account by its link. */
  const account: Record<string, Page> = {}
  /** The answer of `$.tool.check` for the page tools, `null` where there are none, the one that a rule denies, and why a tool refuses, by its name. */
  const state: { check: JsonObject | null; denied: string; refused: Record<string, string> } = { check: { decision: 'ask' }, denied: '', refused: {} }
  /** What lies in the page's database, by the path of each document. */
  const documents: Record<string, JsonObject> = {}
  /** What was done, in its order. */
  const done: string[] = []
  /** What was sent to the person's phone. */
  const phone: unknown[] = []
  const left = [...answers]
  const sayOf = (link: string, { version, title, read, capabilities }: Page) => ({
    url: link,
    slug: `slug of ${link}`,
    version: `v${String(version)}`,
    title,
    read,
    ...(capabilities === undefined ? {} : { capabilities }),
  })
  /** As recorded: the documents come in a text of their own, one to a line. */
  const read = (tool: string, { path = '', collection = '' }: Input): readonly string[] => {
    const found = Object.entries(documents).filter(([own]) => own === path || own.startsWith(`${collection}/`))
    const lines = found.map(([own, data]) => JSON.stringify(tool === 'db_get' ? data : { id: own.split('/')[1] ?? '', data }))
    return [JSON.stringify({ exists: lines.length > 0 }), lines.join('\n')]
  }
  const use = (tool: string, input: Input): JsonObject => {
    const why = state.refused[tool]
    if (why !== undefined) throw new Error(why)
    const slug = input.slug?.replace('slug of ', '') ?? ''
    const old = account[slug]
    if (input.slug !== undefined && old === undefined) throw new Error('not found. If this is a public artifact, fetch it.')
    if (tool === 'get_artifact' && old !== undefined) return sayOf(slug, old)
    if (old !== undefined && input.base_version !== `v${String(old.version)}`) throw new Error('base_version is not the live version')
    if (old !== undefined && input.shared_live !== (old.read === 'owner' ? undefined : old.read)) throw new Error('shared_live does not match')
    const path = input.files?.[0]?.path
    // The real one takes no file from anywhere else (docs/platform.md, D44).
    if (path !== undefined && !path.startsWith(`${scratchpad}/`)) throw new Error('outside the folders of the session')
    const link = old === undefined ? `https://claude.ai/artifact/${String(Object.keys(account).length + 1)}` : slug
    const capabilities = input.capabilities ?? old?.capabilities
    const page: Page = {
      version: (old?.version ?? 0) + 1,
      title: input.title ?? old?.title ?? '',
      read: old?.read ?? 'owner',
      file: path === undefined ? (old?.file ?? '') : (engine.files.get(path) ?? ''),
      ...(capabilities === undefined ? {} : { capabilities }),
    }
    account[link] = page
    return sayOf(link, page)
  }
  const $ = standIn(
    standIn(engine.$, {
      tool: {
        call: ({ tool, message }: { readonly tool: string; readonly message: string }) => {
          phone.push([tool, message])
          return Promise.resolve({ result: { pushSent: true } })
        },
        check: ({ tool }: { readonly tool: string }) => {
          if (!tool.startsWith('mcp__claude-artifacts__')) return Promise.resolve({ decision: 'allow' })
          if (tool === `mcp__claude-artifacts__${state.denied}`) return Promise.resolve({ decision: 'deny' })
          return state.check === null ? Promise.reject(new Error(`no tool named "${tool}" in this session`)) : Promise.resolve(state.check)
        },
      },
      mcp: {
        call: (_server: string, tool: string, input: Input) => {
          done.push(tool)
          const answer = (texts: readonly string[], isError: boolean) => Promise.resolve({ content: texts.map((text) => ({ type: 'text', text })), isError })
          try {
            return answer(tool.startsWith('db_') ? read(tool, input) : [JSON.stringify(use(tool, input))], false)
          } catch (error) {
            return answer([(error as Error).message], true)
          }
        },
      },
      session: { info: async () => ({ ...(await engine.$.session.info()), scratchpadDir: scratchpad }) },
      ui: {
        ask: (question: string) => {
          done.push('asked')
          engine.asked.push(question)
          const said = left.shift()
          return said === undefined || said === closed ? Promise.reject(new Error("$.ui.ask: no answer (The user doesn't want to proceed.)")) : Promise.resolve(said)
        },
      },
    }),
    calls,
  )
  const ask = (...items: readonly JsonObject[]) => show($, { title: 'The header', items })
  const pages = () => [...engine.files.keys()].filter((path) => /\/works\/shop\/pages\//.test(path))
  /** What the page holds that lies on the account now. */
  const onPage = () => {
    const [page] = Object.values(account)
    return JSON.parse(page?.file.slice(head.length, -foot.length) ?? '') as { readonly items: readonly { readonly question: string; readonly was: unknown }[] }
  }
  return { ...engine, $, account, state, documents, done, phone, ask, pages, onPage }
}

const picture = { file: '/shop/a.png', text: 'The header, wide.' }
const approve = { kind: 'approve', question: 'Does it fit?', exhibits: [picture] }
const choose = { kind: 'choose', question: 'Which?', options: [{ name: 'Round', line: 'Soft.' }, { name: 'Square', line: 'Hard.' }] }

test('a page holds each text as it was given, each picture once and no path', async () => {
  const words = [`<img src=x onerror="alert(1)"> </script><!-- $& $1 $\` ü \uFFFD "'`, 'Before </script>'] as const
  const [question, caption] = words
  const shown = { file: '/shop/a.png', text: 'The header.', caption }
  const folder = desk({ publishPages: 'never' })
  const { text } = await folder.ask(
    { kind: 'approve', question, exhibits: [shown, { text: question }] },
    { kind: 'choose', question: 'Which?', options: [{ name: question, line: 'New.', exhibits: [shown] }, { name: 'Der Kalender', line: 'Old.', meaning: 'The calendar', language: 'de' }] },
  )
  const path = folder.pages().find((one) => one.endsWith('.html')) ?? ''
  expect(text).toContain(path)
  const json = (folder.files.get(path) ?? '').slice(head.length, -foot.length)
  // Claude Code publishes no file that holds the sign U+FFFD (https://code.claude.com/docs/en/artifacts).
  expect(['<', '/shop/', '\uFFFD'].filter((sign) => json.includes(sign))).toEqual([])
  expect(json.split(btoa(`${png}a`))).toHaveLength(2)
  const data = JSON.parse(json) as { readonly pictures: JsonObject } & JsonObject
  const [digest = ''] = Object.keys(data.pictures)
  const seen = { ...shown, file: digest }
  expect(data).toMatchObject({
    title: 'The header',
    language: 'en',
    round: 1,
    words: { send: 'Send', none: 'None of these' },
    pictures: { [digest]: `data:image/png;base64,${btoa(`${png}a`)}` },
    items: [
      { number: 1, question, exhibits: [seen, { text: question }] },
      { number: 2, options: [{ name: question, exhibits: [seen] }, { name: 'Der Kalender', meaning: 'The calendar', language: 'de' }] },
    ],
  })
})

/** The same computer whose `$.fs`, as Claude Code's own, takes no more than 4 MiB in one call, with the program that joins files. */
function withLimit(one: ReturnType<typeof desk>, platform: 'linux' | 'windows', fault: 'join' | 'held' | null) {
  const { files } = one
  return standIn(one.$, {
    fs: {
      write: (path: string, text: string) =>
        new TextEncoder().encode(text).length > 4 * 1024 * 1024
          ? Promise.reject(new Error(`$.fs.write(${path}) failed: over 4 MiB`))
          : one.$.fs.write(path, text),
      rename: (from: string, to: string) =>
        fault === 'held' && to.endsWith('-1.html')
          ? Promise.reject(new Error(`EPERM: rename '${from}' failed: EPERM`))
          : one.$.fs.rename(from, to),
    },
    process: {
      run: (argv: readonly string[], { cwd = '' }: { readonly cwd?: string } = {}) => {
        const isWindows = platform === 'windows'
        expect(argv.slice(0, isWindows ? 5 : 2)).toEqual(isWindows ? ['cmd.exe', '/d', '/c', 'copy', '/b'] : ['sh', '-c'])
        const [whole = '', parts] = isWindows ? [argv[6], argv[5]?.split('+') ?? []] : [argv[4], argv.slice(5)]
        files.set(`${cwd}/${whole}`, parts.map((part) => files.get(`${cwd}/${part}`) ?? '').join(''))
        return Promise.resolve({ exitCode: fault === 'join' ? 1 : 0, stdout: 'The disk is full.', stderr: '' })
      },
    },
    session: { info: async () => ({ ...(await one.$.session.info()), platform }) },
  })
}

test('a page of more than 4 MiB stands whole or not at all, and leaves no part', { timeoutMs: loadLimit }, async () => {
  const folder = `${data}/works/shop/pages`
  // Three bytes each, and 4 MiB is no multiple of three: of the two cuts through this text at least one lies within a sign.
  const long = '€'.repeat(3_000_000)
  for (const [platform, fault, told] of [
    ['linux', null, null],
    ['windows', null, null],
    ['linux', 'join', /The disk is full/],
    ['windows', 'held', /another program holds \S+-1\.html/],
  ] as const) {
    const one = desk()
    const written = writePage(withLimit(one, platform, fault), folder, 'k3f2-1.html', long)
    if (told === null) await written
    else await expect(written).rejects.toThrow(told)
    expect([platform, one.pages()]).toEqual([platform, told === null ? [`${folder}/k3f2-1.html`] : []])
    if (told === null) expect(one.files.get(`${folder}/k3f2-1.html`) === long).toBe(true)
  }
  // Read in two pieces, a picture of more than 3 MiB stands on it whole too.
  const large = `${png}${'0123456789'.repeat(320_000)}`
  const one = desk({ publishPages: 'never', files: { '/shop/large.png': large } })
  const input = { title: 'It', items: [{ ...approve, exhibits: [{ file: '/shop/large.png', text: 'The header.' }] }] }
  await show(withLimit(one, 'linux', null), input)
  expect(one.files.get(one.pages().find((path) => path.endsWith('.html')) ?? '')?.includes(btoa(large))).toBe(true)
})

test('each fault is named with its place in one answer, and nothing is written', async () => {
  const one = desk({ files: { '/shop/c.png': 'text' } })
  const misfit = await one.ask(choose, { ...approve, options: [], exhibits: [] }, { ...choose, recommended: 'C', reason: 'So.' })
  expect(misfit.text).toMatch(/"items\[1\]\.options".*"items\[2\]\.recommended"/s)
  const faulty = await one.ask({ ...approve, exhibits: [{ file: '/shop/none.png', text: 'It.' }, { file: '/shop/c.png', text: 'It.' }] })
  expect(faulty.text.split('\n').slice(1)).toEqual([
    expect.stringContaining('"items[0].exhibits[0].file": there is no file /shop/none.png'),
    expect.stringContaining('"items[0].exhibits[1].file": /shop/c.png is no PNG'),
  ])
  expect([misfit.isDone, faulty.isDone, one.pages(), one.done]).toEqual([false, false, [], []])
  // The form names the fields inside an item too.
  expect(findMisfits(showForm.input, { title: 'It', items: [{ ...choose, option: 1 }] }).join()).toContain('"items[0].option"')
})

test('a picture that Claude may not read without a question is not opened', async () => {
  for (const decision of ['ask', 'deny']) {
    const one = desk({ calls: { tool: { check: () => Promise.resolve({ decision }) } } })
    const { isDone, text } = await one.ask(approve)
    expect([isDone, text.includes('/shop/a.png'), one.pages()]).toEqual([false, true, []])
  }
})

test('without an open work, and while the person is away, no page is built', async () => {
  const ended = desk({ work: { endedAt: '2026-01-02T03:04:05.000Z' } })
  expect(await ended.ask(choose)).toEqual({ isDone: false, text: showTexts.noWork })
  const away = desk({ work: { awaySince: '2026-01-02T03:04:05.000Z' } })
  expect(await away.ask(choose)).toEqual({ isDone: false, text: showTexts.away })
  expect([ended.pages(), away.pages()]).toEqual([[], []])
})

test('one call puts the page on the account, lets its button send and gives the link, and leaves no copy behind', async () => {
  const one = desk()
  const { text } = await one.ask(approve)
  const [link = ''] = Object.keys(one.account)
  expect(one.done).toEqual(['publish_files', 'declare_capabilities'])
  expect(text).toContain(texts.published(link, true))
  expect(one.phone).toEqual([['PushNotification', texts.phone('shop', 1)]])
  const { file, title, capabilities } = one.account[link] ?? {}
  expect([file?.startsWith(head), title]).toEqual([true, 'The header'])
  // Nobody but the person reads what they answered, also where they share the page.
  expect(capabilities).toEqual({ comments: {}, db: { rules: [{ path: '', read: 'owner', write: 'owner' }] } })
  expect([...one.files.keys()].filter((path) => path.startsWith(scratchpad))).toEqual([])
})

test('behind the turn that gives them the page Claude goes on where work is left, and not where all of it waits or they stopped it', async () => {
  for (const [turnId, goesOn, stoppedAt, submitted] of [
    ['t1', true, null, [`${opening} ${answersTexts.goOn}`]],
    ['t2', false, null, []],
    ['t3', true, '2026-01-02T03:04:05.000Z', []],
  ] as const) {
    const one = desk({ work: { stoppedAt } })
    noteTurn({ text: '', turnId })
    const call = { tool: 'mcp__orchestra__show', title: 'The header', items: [approve], goesOn }
    await answerTool(one.$, call as unknown as Parameters<typeof answerTool>[1], new AbortController().signal)
    goOnBehind(one.$, { answer: '', durationMs: 1, isAborted: false, reason: 'answer', turnId })
    await one.$.clock.sleep(5000)
    await settle(one.$)
    expect([one.submitted, 'goesOn' in one.onPage()]).toEqual([[...submitted], false])
  }
})

test('a later round takes the place of the earlier one under its link, and the record keeps the pictures of both', async () => {
  const one = desk()
  await one.ask(approve)
  await one.ask({ ...approve, exhibits: [{ file: '/shop/b.png', text: 'The header, narrow.' }] })
  const [link = '', ...others] = Object.keys(one.account)
  expect(others).toEqual([])
  expect(one.done.slice(2)).toEqual(['db_get', 'db_list', 'get_artifact', 'publish_files'])
  const page = await findPage(one.$, 'shop')
  expect(page?.link).toBe(link)
  expect(page?.rounds).toMatchObject([
    { round: 1, items: [{ number: 1, exhibits: [picture] }], answers: null },
    { round: 2, items: [{ exhibits: [{ file: '/shop/b.png' }] }], answers: null },
  ])
  expect(one.pages()).toHaveLength(3)
  // Deleted by the person, it gets a new one.
  Reflect.deleteProperty(one.account, link)
  expect((await one.ask(approve)).text).toContain('https://claude.ai/artifact/1')
})

test('what they marked and did not send goes on where a later round asks the same in the same words, and all else is named', async () => {
  const one = desk()
  const [door, roof, path] = [{ ...choose, question: 'Which door?' }, { ...choose, question: 'Which roof?' }, { ...choose, question: 'Which path?' }]
  const draft = { pick: 'B', note: '', isClosed: false, changedAt: 1 }
  const was = () => one.onPage().items.map((item) => [item.question, item.was])
  await one.ask(door, roof, path, { ...approve, question: 'Fits?' }, choose, choose)
  // Another recommendation, another order of its fields and another place make no other question of it.
  for (const number of [1, 2, 4, 5]) one.documents[`draft-1/${String(number)}`] = draft
  one.documents['draft-1/3'] = { ...draft, pick: null, note: 'Taken back', isClosed: true }
  const { text } = await one.ask(
    choose,
    Object.fromEntries(Object.entries({ ...door, recommended: 'A', reason: 'So.' }).reverse()),
    { ...roof, options: [{ name: 'Round', line: 'Dear.' }, { name: 'Square', line: 'Hard.' }] },
    { ...approve, question: 'Fits?', exhibits: [{ ...picture, file: '/shop/b.png' }] },
  )
  expect(was()).toEqual([['Which?', []], ['Which door?', [{ round: 1, number: 1 }]], ['Which roof?', []], ['Fits?', []]])
  expect(text).toContain(showTexts.left(['Which roof?', 'Fits?', 'Which?']))

  expect((await one.ask(door, path)).text.includes('On the round before')).toBe(false)
  expect(was()).toEqual([['Which door?', [{ round: 1, number: 1 }, { round: 2, number: 2 }]], ['Which path?', [{ round: 1, number: 3 }]]])
})

test('what they sent is taken in before a further round, which then asks nothing of it as if it were unsent', async () => {
  const one = desk()
  await one.ask({ ...choose, question: 'Which door?' })
  await one.ask({ ...choose, question: 'Which door?' }, choose)
  const { page } = (await findPage(one.$, 'shop')) ?? { page: '' }
  one.documents['sent/2'] = { block: `orchestra answers ${page} round 2\n1 B\n2 A`, at: 5 }
  const pages = one.pages()
  const { isDone, text } = await one.ask({ ...choose, question: 'Which door?' })
  expect([isDone, text.includes('"Which door?": "Square".'), text.endsWith(answersTexts.endingUnbuilt)]).toEqual([false, true, true])
  expect(one.pages()).toEqual(pages)
  expect((await one.ask({ ...choose, question: 'Which door?' })).isDone).toBe(true)
  expect(one.onPage().items[0]?.was).toEqual([])
})

test('the question says what goes out and comes before anything does, and a no keeps the page here', async () => {
  const yes = desk({ publishPages: 'ask', answers: [texts.yes] })
  await yes.ask(approve)
  expect(yes.done).toEqual(['asked', 'publish_files', 'declare_capabilities'])
  for (const part of ['The header', 'one question', 'The header, wide.', 'Only you see it']) expect(yes.asked[0]).toContain(part)
  for (const [answer, why] of [
    [texts.no, texts.saidNo],
    [closed, texts.closed],
    ['Later', texts.ownWords('Later')],
  ] as const) {
    const no = desk({ publishPages: 'ask', answers: [answer] })
    expect((await no.ask(approve)).text).toContain(why)
    expect(no.done).toEqual(['asked'])
  }
})

test('a page stays a file with its path and the reason wherever a setting, a rule or claude.ai keeps it here', async () => {
  for (const [check, refused, publishPages, why] of [
    [{ decision: 'ask' }, {}, 'never', texts.never],
    [null, {}, 'always', texts.missing],
    [{ decision: 'deny' }, {}, 'always', texts.deny],
    [{ decision: 'ask' }, { publish_files: 'ECONNRESET' }, 'always', texts.noLink('ECONNRESET')],
  ] as const) {
    const one = desk({ publishPages })
    Object.assign(one.state, { check, refused })
    const { isDone, text } = await one.ask(approve)
    const file = one.pages().find((path) => path.endsWith('.html')) ?? ''
    expect([isDone, text.includes(texts.file(file, why))]).toEqual([true, true])
    expect(Object.keys(one.account)).toEqual([])
  }
})

test('a rule on one page tool keeps the page here, and no second one goes out where the first cannot be looked up', async () => {
  const ruled = desk()
  ruled.state.denied = 'publish_files'
  expect((await ruled.ask(approve)).text).toContain(texts.deny)
  expect(ruled.done).toEqual([])
  const cut = desk()
  await cut.ask(approve)
  cut.state.refused = { get_artifact: 'ECONNRESET' }
  expect((await cut.ask(approve)).text).toContain(texts.noLink('ECONNRESET'))
  expect(Object.keys(cut.account)).toHaveLength(1)
})

test('a rule of theirs that asks, or a page they shared, puts the question whatever is set', async () => {
  const ruled = desk({ answers: [texts.yes] })
  ruled.state.check = { decision: 'ask', rule: 'mcp__claude-artifacts' }
  await ruled.ask(approve)
  expect(ruled.done[0]).toBe('asked')

  const shared = desk({ answers: [texts.no, texts.yes] })
  await shared.ask(approve)
  const [link = ''] = Object.keys(shared.account)
  shared.account[link] = { ...(shared.account[link] as Page), read: 'public' }
  expect((await shared.ask(choose)).text).toContain(texts.saidNo)
  expect(shared.asked[0]).toContain('everybody you shared that with')
  expect((await shared.ask(choose)).text).toContain(texts.published(link, true))
})

test('the link is given where the button cannot send, and then says so', async () => {
  const one = desk()
  one.state.refused = { declare_capabilities: 'not allowed' }
  const { text } = await one.ask(approve)
  expect(text).toContain(texts.published('https://claude.ai/artifact/1', false))
})

test('a secret in what a page is given stands neither on it nor in the record, and the answer says so', async () => {
  const key = `sk-ant-api03-${'Ab3dEf6h'.repeat(6)}`
  const one = desk()
  const { text } = await one.ask({ ...choose, line: `The key is ${key}.` })
  expect(text).toContain('items[0].line')
  const written = [...one.files.values(), ...Object.values(one.account).map(({ file }) => file), text]
  expect(written.filter((each) => each.includes(key))).toEqual([])
})

test('a record that cannot be read lets no second page out', async () => {
  const one = desk({ files: { [`${data}/works/shop/pages/page.json`]: '{' } })
  await expect(one.ask(choose)).rejects.toThrow('page.json')
  expect(one.done).toEqual([])
  // One that another program holds is there all the same.
  const held = desk({ files: { [`${data}/works/shop/pages/page.json`]: '{}' } })
  const read = (path: string) => (path.endsWith('page.json') ? Promise.reject(new Error('failed: EBUSY')) : held.$.fs.read(path))
  const $ = standIn(held.$, { fs: { read } })
  await expect(show($, { title: 'The header', items: [choose] })).rejects.toThrow('EBUSY')
  expect(held.done).toEqual([])
})
