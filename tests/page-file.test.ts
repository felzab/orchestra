// The file of a page: where it stands, what is in it, and that a long one is whole. The template here is a small one: that
// the real one shows the data is seen by scripts/page-test.ts in a browser.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { show } from '../mod/ops/show.ts'
import { callOf, faultsIn, makeCaller, me, run, worked } from './caller.ts'
import { loadLimit } from './engine.ts'

const cache = '/home/ada/.cache/orchestra/shop/shop-1/pages'
const scratchpad = '/tmp/claude/scratchpad'
const png = '\x89PNG\r\n\x1a\n'
const [head, foot] = ['<title></title><script type="application/json" id="data">', '</script>'] as const

interface Setting {
  readonly scratchpadDir?: string
  readonly platform?: 'windows' | 'linux'
  /** What goes wrong with a page in parts: the program that joins them ends with an error, or another holds the joined file. */
  readonly fault?: 'join' | 'held' | undefined
  readonly files?: Readonly<Record<string, string>>
}

/** A session on a computer whose `$.fs`, as Claude Code's own, takes no more than 4 MiB in one call. */
function computer({ scratchpadDir, platform = 'linux', fault, files = {} }: Setting = {}) {
  const engine = makeCaller({
    ...worked(me),
    platform,
    env: { HOME: '/home/ada', USERPROFILE: '/home/ada' },
    files: { ...worked(me).files, '/plugin/pages/decide.html': head + foot, '/shop/a.png': `${png}a`, ...files },
  })
  const limit = 4 * 1024 * 1024
  const fs = {
    ...engine.$.fs,
    write: (path: string, text: string) =>
      new TextEncoder().encode(text).length > limit
        ? Promise.reject(new Error(`$.fs.write(${path}) failed: over 4 MiB`))
        : engine.$.fs.write(path, text),
    rename: (from: string, to: string) =>
      fault === 'held' && /-1\.html$/.test(to)
        ? Promise.reject(new Error(`EPERM: operation not permitted, rename '${from}' failed: EPERM`))
        : engine.$.fs.rename(from, to),
  }
  const process = {
    run: (argv: readonly string[], { cwd = '' }: { readonly cwd?: string } = {}) => {
      if (argv[0] === 'git') return Promise.reject(new Error('$.process.run(git) failed to start: ENOENT'))
      const isWindows = platform === 'windows'
      expect(argv.slice(0, isWindows ? 5 : 2)).toEqual(isWindows ? ['cmd.exe', '/d', '/c', 'copy', '/b'] : ['sh', '-c'])
      const [whole = '', parts] = isWindows ? [argv[6], argv[5]?.split('+') ?? []] : [argv[4], argv.slice(5)]
      engine.files.set(`${cwd}/${whole}`, parts.map((part) => engine.files.get(`${cwd}/${part}`) ?? '').join(''))
      return Promise.resolve({ exitCode: fault === 'join' ? 1 : 0, stdout: 'The disk is full.', stderr: '' })
    },
  }
  const info = async () => ({ ...(await engine.$.session.info()), ...(scratchpadDir === undefined ? {} : { scratchpadDir }) })
  const session = { ...engine.$.session, info }
  const $ = { ...engine.$, plugin: { root: '/plugin' }, fs, process, session } as unknown as EngineInterface
  const askWith = (title: string, ...items: readonly JsonObject[]) =>
    answerCall($, { operations: [show($)] }, callOf('show', 'coordinator', { title, items }), run)
  const ask = (...items: readonly JsonObject[]) => askWith('The header', ...items)
  const pages = () => [...engine.files.keys()].filter((path) => /\/pages\/(?!decide)/.test(path))
  return { ...engine, ask, askWith, pages }
}

test('a page holds each text as it was given, each picture once and no path', async () => {
  const words = [`<img src=x onerror="alert(1)"> </script><!-- $& $1 $\` ü \uFFFD "'`, 'Before </script>'] as const
  const [question, caption] = words
  const shown = { file: '/shop/a.png', text: 'The header.', caption }
  const translated = { text: 'Vorher\r\nDas Fenster ist offen.', meaning: '\r\nApplications are open.' }
  const folder = computer()
  const { text } = await folder.ask(
    { kind: 'approve', question, exhibits: [shown, { text: question }] },
    { kind: 'approve', question: 'And here?', exhibits: [shown, translated] },
    { kind: 'choose', question: 'Which?', short: 'The calendar', options: [{ name: question, line: 'New.', exhibits: [shown] }, { name: 'Der Kalender', line: 'Old.', meaning: 'The calendar' }] },
  )
  const [path = ''] = folder.pages()
  expect(text).toContain(path)
  const page = folder.files.get(path) ?? ''
  expect([page.startsWith(head), page.endsWith(foot)]).toEqual([true, true])
  const json = page.slice(head.length, -foot.length)
  // Claude Code publishes no file that holds the sign U+FFFD (https://code.claude.com/docs/en/artifacts).
  expect(['<', '/shop/', '\uFFFD'].filter((sign) => json.includes(sign))).toEqual([])
  expect(json.split(btoa(`${png}a`))).toHaveLength(2)

  const data = JSON.parse(json) as { readonly page: string; readonly pictures: JsonObject } & JsonObject
  const [digest = ''] = Object.keys(data.pictures)
  expect(digest).toMatch(/^[0-9a-f]{64}$/)
  const seen = { ...shown, file: digest }
  expect(path).toBe(`${cache}/${data.page}-1.html`)
  expect(data).toMatchObject({
    title: 'The header',
    language: 'en',
    round: 1,
    words: { send: 'Send', none: 'None of these' },
    pictures: { [digest]: `data:image/png;base64,${btoa(`${png}a`)}` },
    items: [
      { number: 1, question, exhibits: [seen, { text: question }] },
      { number: 2, exhibits: [seen, translated] },
      { number: 3, short: 'The calendar', options: [{ name: question, exhibits: [seen] }, { name: 'Der Kalender', meaning: 'The calendar' }] },
    ],
  })
})

test('a page of more than 4 MiB stands whole or not at all, and leaves no part', { timeoutMs: loadLimit }, async () => {
  // Three bytes each, and 4 MiB is no multiple of three: of the two cuts through this text at least one lies within a sign.
  const long = '€'.repeat(3_000_000)
  const item: JsonObject = {
    kind: 'approve',
    question: 'Does it fit?',
    exhibits: [{ file: '/shop/large.png', text: 'The header.' }],
  }
  for (const [platform, fault, told] of [
    ['linux', undefined, /-1\.html/],
    ['windows', undefined, /-1\.html/],
    // The recipe, up to its last line.
    ['linux', 'join', /Ask the person the questions in the dialog[^]*byhand\.md/],
    ['windows', 'held', /could not change \S+-1\.html: another program holds it/],
  ] as const) {
    const isWhole = fault === undefined
    // One cut is enough where the page never stands.
    const title = isWhole ? long : long.slice(0, 1_500_000)
    // A picture of more than 3 MiB is read in two pieces: once is enough for that too.
    const large = `${png}${'0123456789'.repeat(platform === 'linux' && isWhole ? 320_000 : 10)}`
    const folder = computer({ platform, fault, files: { '/shop/large.png': large } })
    const { exitCode, text } = await folder.askWith(title, item)
    expect(text).toMatch(told)
    expect([platform, exitCode, folder.pages().length]).toEqual([platform, isWhole ? 0 : 1, isWhole ? 1 : 0])
    // A file that another program holds is no fault of orchestra's.
    expect(faultsIn(folder)).toHaveLength(fault === 'join' ? 1 : 0)
    if (!isWhole) continue
    const page = folder.files.get(folder.pages()[0] ?? '') ?? ''
    expect([page.includes(btoa(large)), page.includes(title), page.endsWith(foot)]).toEqual([true, true, true])
  }
})

test("a page stands in the session's scratchpad where Claude Code names one", async () => {
  const item: JsonObject = { kind: 'approve', question: 'Does it fit?', exhibits: [{ text: 'Hi' }] }
  for (const [scratchpadDir, folder] of [
    [scratchpad, `${scratchpad}/pages`],
    // This names no folder.
    ['', cache],
  ] as const) {
    const session = computer({ scratchpadDir })
    await session.ask(item)
    expect(session.pages().map((path) => path.slice(0, path.lastIndexOf('/')))).toEqual([folder])
  }
})
