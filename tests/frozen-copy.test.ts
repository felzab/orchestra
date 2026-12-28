// What the readers of a stage read: the checkout or the copy, the change and the messages, and what a second call leaves.
import { expect, test } from 'claude-code/testing'
import type { SessionStage } from '../mod/core/records.ts'
import { makeScope } from '../mod/events/session.ts'
import { treeAt } from '../mod/io/changed-count.ts'
import { freeze } from '../mod/io/frozen-copy.ts'
import { spanOf } from '../mod/ops/check-order.ts'
import { frozenTexts } from '../mod/text/frozen-copy.ts'
import { callOf, cutAt, inProject, makeCaller, me, run, worked } from './caller.ts'

const folder = '/home/ada/.cache/orchestra/shop/shop-1/review/whole-1'
const tree = `${folder}/tree`
const outside = '/home/ada/notes/answer 1.md'

/** A project in whose session two changes were made, one of them on files with a space and a letter outside ASCII. */
function project() {
  const caller = makeCaller({ files: { ...worked(me, cutAt('0a1b2c3')).files, '/shop/till.txt': 'one\ntwo\n', [outside]: 'yes\n' } })
  const engine = inProject(caller)
  const git = (...args: readonly string[]): void => {
    const { exitCode, stderr } = engine.made.run('/shop', args)
    if (exitCode !== 0) throw new Error(stderr)
  }
  const commit = (message: string, files: Readonly<Record<string, string>>): string => {
    for (const [path, text] of Object.entries(files)) engine.files.set(`/shop/${path}`, text)
    git('add', '-A')
    git('commit', '-m', message)
    return engine.made.commitOf('HEAD') ?? ''
  }
  const base = engine.made.commitOf('HEAD') ?? ''
  commit('Till: It adds up\n\nIn cents.', { 'till.txt': 'one\nzwei\n' })
  const end = commit('Läden: Each has a till', { 'Läden/a b.txt': 'new\n' })
  // Claude Code's own copy, which the made-up engine does not have.
  const copy = async (from: string, to: string) => engine.$.fs.write(to, await engine.$.fs.read(from))
  const $ = { ...engine.$, fs: { ...engine.$.fs, copy } }
  const freezeIt = async (change: Partial<SessionStage> = {}, files: Parameters<typeof freeze>[3] = {}, by = $) => {
    const stage: SessionStage = { stage: 'whole', number: 1, item: 'S9', commit: end, base, tree: 'worktree', readers: [], ...change }
    return freeze(by, { ...(await makeScope(by, run)), ...callOf('review', 'coordinator'), isTyped: false, notes: [] }, stage, files)
  }
  /** What lies in the stage's folder, but for git's own file. */
  const lies = (): Record<string, string> =>
    Object.fromEntries(
      [...engine.files]
        .filter(([path]) => path.startsWith(`${folder}/`) && path !== `${tree}/.git`)
        .map(([path, text]) => [path.slice(folder.length + 1), text]),
    )
  return { ...engine, $, git, commit, base, end, freezeIt, lies }
}

const frozenFiles = { 'tree/a.txt': '', 'tree/till.txt': 'one\nzwei\n', 'tree/Läden/a b.txt': 'new\n' }
const ofTill = 'diff --git a/till.txt b/till.txt\n-two\n+zwei\n'
const ofShops = 'diff --git a/Läden/a b.txt b/Läden/a b.txt\n+new\n'
const messagesOf = ({ end, made }: ReturnType<typeof project>): string =>
  [
    `commit ${end}\n\nLäden: Each has a till\n\n`,
    `commit ${made.commitOf(`${end}~1`) ?? ''}\n\nTill: It adds up\n\nIn cents.\n\n`,
  ].join('')

test('readers get the commit, the change and its messages, and no later commit changes them', async () => {
  for (const [name, change, files, gets] of [
    ['a whole', {}, {}, { ...frozenFiles, 'change.diff': ofShops + ofTill, 'messages.txt': messagesOf }],
    // A part of a review has its own files alone in the change.
    ['a part', {}, { paths: ['Läden'] }, { ...frozenFiles, 'change.diff': ofShops, 'messages.txt': messagesOf }],
    // It is read where its writer works.
    ['a slice that has not landed', { tree: null }, {}, { 'change.diff': ofShops + ofTill, 'messages.txt': messagesOf }],
  ] as const) {
    const shop = project()
    expect([name, await shop.freezeIt(change, files)]).toEqual([name, { folder, tree: 'tree' in change ? null : tree }])
    const expected = Object.entries(gets).map(([path, text]) => [path, typeof text === 'string' ? text : text(shop)])
    shop.commit('later', { 'till.txt': 'three\n' })
    expect([name, shop.lies()]).toEqual([name, Object.fromEntries(expected)])
  }
})

test('a second call ends with the same folder and loses nothing, and a folder git does not know is named', async () => {
  const later = { ...frozenFiles, 'tree/till.txt': 'mended\n' }
  for (const [name, arrange, says, stands] of [
    // The tree has gone on to a fix by then, and no reader finds it back at the first commit.
    [
      'all of it stands',
      (shop) => {
        const mended = shop.commit('mended', { 'till.txt': 'mended\n' })
        shop.made.run(tree, ['checkout', '--detach', mended])
      },
      null,
      later,
    ],
    [
      'a kill came between the checkout and its files',
      (shop) => {
        for (const path of ['change.diff', 'messages.txt']) shop.files.delete(`${folder}/${path}`)
      },
      null,
      frozenFiles,
    ],
    [
      'a kill came while git made it',
      (shop) => {
        shop.git('worktree', 'lock', '--reason', 'initializing', tree)
        shop.files.delete(`${tree}/till.txt`)
      },
      null,
      frozenFiles,
    ],
    [
      'a kill came while git removed it',
      (shop) => {
        for (const name of ['.git', 'till.txt']) shop.files.delete(`${tree}/${name}`)
      },
      null,
      frozenFiles,
    ],
    [
      'somebody deleted it',
      (shop) => {
        for (const path of [...shop.files.keys()]) if (path.startsWith(`${tree}/`)) shop.files.delete(path)
      },
      null,
      frozenFiles,
    ],
    [
      'an empty folder',
      async (shop) => {
        shop.git('worktree', 'remove', tree)
        shop.files.set(`${tree}/one.txt`, '')
        await shop.$.fs.remove(`${tree}/one.txt`)
      },
      null,
      frozenFiles,
    ],
    [
      'a folder git does not know',
      (shop) => {
        shop.git('worktree', 'remove', tree)
        shop.files.set(`${tree}/mine.txt`, 'mine\n')
      },
      frozenTexts.inTheWay(tree),
      { 'tree/mine.txt': 'mine\n' },
    ],
  ] as readonly (readonly [string, (shop: ReturnType<typeof project>) => unknown, string | null, Record<string, string>])[]) {
    const shop = project()
    await shop.freezeIt()
    await arrange(shop)
    const again = await shop.freezeIt()
    expect([name, again]).toEqual([name, says === null ? { folder, tree } : { kind: 'stops', text: says }])
    const both = { 'change.diff': ofShops + ofTill, 'messages.txt': messagesOf(shop) }
    expect([name, shop.lies()]).toEqual([name, { ...stands, ...both }])
  }
})

test('messages longer than a call gives back reach the readers whole, and those that git cannot write are not there', async () => {
  const shop = project()
  // Claude Code gives back the first 4 MiB of what a program prints.
  const most = 4 * 1024 * 1024
  const words = `Till: It says why\n\n${'why\n'.repeat(most / 4)}last`
  const end = shop.commit(words, { 'till.txt': 'three\n' })
  const full = { isSet: true }
  const start: typeof shop.$.process.run = async (argv, init) => {
    const answer = await shop.$.process.run(argv, init)
    const output = argv.find((arg) => arg.startsWith('--output=') && arg.includes('/messages.txt'))
    if (output !== undefined && full.isSet) {
      shop.files.set(output.slice('--output='.length), 'commit')
      return { ...answer, exitCode: 128, stderr: 'fatal: No space left on device' }
    }
    return answer.stdout.length > most ? { ...answer, stdout: answer.stdout.slice(0, most), isStdoutTruncated: true } : answer
  }
  const $ = { ...shop.$, process: { ...shop.$.process, run: start } }

  const messages = `${folder}/messages.txt`
  const said = frozenTexts.notWritten(messages, 'fatal: No space left on device')
  expect([await shop.freezeIt({ commit: end }, {}, $), shop.files.has(messages)]).toEqual([{ kind: 'stops', text: said }, false])
  full.isSet = false
  expect(await shop.freezeIt({ commit: end }, {}, $)).toEqual({ folder, tree })
  expect(shop.files.get(messages) === `commit ${end}\n\n${words}\n\n${messagesOf(shop)}`).toBe(true)
})

test('a result in no commit is copied file by file, and what is not there keeps all of it from being read', async () => {
  const shop = project()
  const copied = { commit: null, base: null, tree: 'copy' } as const
  const lost = await shop.freezeIt(copied, { results: ['till.txt', 'gone.md', 'Läden'] })
  expect(lost).toEqual({ kind: 'stops', text: frozenTexts.lostResults(['gone.md', 'Läden']) })
  expect(await shop.freezeIt(copied)).toEqual({ kind: 'stops', text: frozenTexts.noResult })
  expect(shop.lies()).toEqual({})

  expect(await shop.freezeIt(copied, { results: ['till.txt', outside] })).toEqual({ folder, tree })
  shop.files.set(outside, 'no\n')
  await shop.freezeIt(copied, { results: [outside, '/shop/a.txt'] })
  expect(shop.lies()).toEqual({ 'tree/till.txt': 'one\nzwei\n', [`tree${outside}`]: 'yes\n', 'tree/a.txt': '' })
})

test('a span is measured by its paths and lines, and a commit made anew with the same files is known by its tree', async () => {
  const { $, base, end, git, made } = project()
  const first = made.commitOf(`${end}~1`) ?? ''
  expect(await spanOf($, '/shop', { base, commit: first })).toEqual({ paths: ['till.txt'], changedLines: 2, hasUncounted: false })
  const part = { base, commit: end, paths: ['till.txt'] }
  expect(await spanOf($, '/shop', part)).toEqual({ paths: ['till.txt'], changedLines: 2, hasUncounted: false })
  git('commit', '--allow-empty', '-m', 'anew')
  const [old, anew, before] = await Promise.all([end, made.commitOf('HEAD') ?? '', base].map((one) => treeAt($, '/shop', one)))
  expect([anew === old, before === old]).toEqual([true, false])
})
