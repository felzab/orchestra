// What stays out of the first commit of a folder, and how a set-up that stops says why.
import { expect, test } from 'claude-code/testing'
import { setUpGit } from '../mod/io/git-setup.ts'
import { gitSetUpTexts } from '../mod/text/folder.ts'
import { makeCaller } from './caller.ts'
import { standIn } from './engine.ts'

type Answer = string | Error | { readonly exitCode: number; readonly stderr: string; readonly isStdoutTruncated?: true }

/**
 * A folder without Git. `answers` says what a command of git's prints, by how it begins; any other prints nothing. The real Git
 * lists the files, each of a new folder by itself, and a folder with a repository of its own by its name alone.
 */
function plain(files: Readonly<Record<string, string>>, answers: Readonly<Record<string, Answer>> = {}) {
  const engine = makeCaller({ files })
  const ran: string[] = []
  const all: readonly (readonly [string, Answer])[] = [
    ...Object.entries(answers),
    ['rev-parse --show-toplevel', { exitCode: 128, stderr: 'fatal: not a git repository' }],
    ['rev-parse --path-format=absolute --git-path', '/shop/.git/info/exclude\n'],
    ['config --get', { exitCode: 1, stderr: '' }],
  ]
  const run = (argv: readonly string[]) => {
    const command = argv.slice(1).join(' ').replace(/^(?:-c \S+ )+/, '')
    ran.push(command)
    const [, answer = ''] = all.find(([start]) => command.startsWith(start)) ?? []
    if (answer instanceof Error) return Promise.reject(answer)
    return Promise.resolve(typeof answer === 'string' ? { exitCode: 0, stdout: answer, stderr: '' } : { stdout: '', ...answer })
  }
  const check = ({ input }: { readonly input: { readonly file_path: string } }) =>
    Promise.resolve({ decision: input.file_path === '/shop/denied.txt' ? 'deny' : 'allow' })
  const $ = standIn(engine.$, { process: { run }, tool: { check } })
  return { ...engine, $, ran, excluded: () => (engine.files.get('/shop/.git/info/exclude') ?? '').split('\n') }
}

test('what holds a secret, is closed by a rule, is too large or is a project of its own is left out and named', async () => {
  const key = '-----BEGIN PRIVATE KEY-----\n'
  const files = {
    '/shop/a.txt': 'a',
    '/shop/certs/Server.PEM': key,
    '/shop/.npmrc': '//registry.npmjs.org/:_authToken=abc\n',
    '/shop/sub/.npmrc': '//registry.npmjs.org/:_authToken=${TOKEN}\n',
    '/shop/a.key': key,
    '/shop/talk.key': 'PK',
    '/shop/denied.txt': '1',
    '/shop/film [1].mp4': '',
  }
  const paths = [...Object.keys(files).map((path) => path.slice('/shop/'.length)), 'inner/']
  const status = [...paths.map((path) => `?? ${path}\0`), '!! .env\0', '!! node_modules/\0'].join('')
  const folder = plain(files, { status })
  const { list } = folder.$.fs
  const $ = standIn(folder.$, {
    fs: {
      list: async (path: string) =>
        (await list(path)).map((entry) => (entry.name.startsWith('film') ? { ...entry, size: 101 * 1024 * 1024 } : entry)),
    },
  })
  const closed = ['.env', '.npmrc', 'a.key', 'certs/Server.PEM', 'denied.txt']
  expect(await setUpGit($, '/shop')).toEqual({
    isDone: true,
    said: [gitSetUpTexts.done, gitSetUpTexts.inner(['inner/']), gitSetUpTexts.closed(closed), gitSetUpTexts.large(['film [1].mp4'])],
  })
  const lines = ['/inner/', '/certs/Server.PEM', '/.npmrc', '/a.key', '/denied.txt', '/film\\ \\[1].mp4']
  expect(folder.excluded().slice(-1 - lines.length, -1)).toEqual(lines)
  // Whatever was staged before would go in past those lines.
  const at = (start: string): number => folder.ran.findIndex((command) => command.startsWith(start))
  expect(at('init') < at('config core.autocrlf') && at('config core.autocrlf') < at('read-tree --empty')).toBe(true)
  expect(at('read-tree --empty') < at('status') && at('status') < at('add -A') && at('add -A') < at('commit')).toBe(true)
})

test('a name or an address that git lacks is written for this repository alone, and one it knows is left', async () => {
  const names = async (answers: Readonly<Record<string, Answer>>) => {
    const folder = plain({}, answers)
    await setUpGit(folder.$, '/shop')
    return folder.ran.filter((command) => command.startsWith('config user.'))
  }
  const [name, address] = ['config user.name Orchestra', 'config user.email orchestra@localhost']
  expect(await names({})).toEqual([name, address])
  expect(await names({ 'config --get user.name': 'Ada\n' })).toEqual([address])
  expect(await names({ 'config --get': 'known\n' })).toEqual([])
})

test('a set-up that stops says why in words for the person, and any other error stays an error', async () => {
  const denied = 'error: open("open.docx"): Permission denied\nerror: unable to index file \'open.docx\''
  for (const [answers, why] of [
    [{ 'add -A': { exitCode: 128, stderr: denied } }, gitSetUpTexts.held('open.docx')],
    [{ commit: { exitCode: 1, stderr: 'the hook said no' } }, gitSetUpTexts.refused('the hook said no')],
    [{ 'add -A': new Error('$.process.run(git) aborted: still running after 600000 ms') }, gitSetUpTexts.tooLong],
    [{ status: { exitCode: 0, stderr: '', isStdoutTruncated: true } }, gitSetUpTexts.tooMany],
  ] as const) {
    expect(await setUpGit(plain({}, answers).$, '/shop')).toEqual({ isDone: false, why })
  }
  await expect(setUpGit(plain({}, { init: new Error('planted') }).$, '/shop')).rejects.toThrow('planted')
})
