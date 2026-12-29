// The first commit of the person's own files, and what it leaves out.
import { expect, test } from 'claude-code/testing'
import { commitOwn, keptOut, listStatus } from '../mod/io/commit-own.ts'
import { makeScope } from '../mod/io/scope.ts'
import { commitOwnTexts } from '../mod/text/commit-own.ts'
import { makeCaller, me, run, withGit, worked } from './caller.ts'
import { standIn } from './engine.ts'
import { makeGit } from './git.ts'

type Files = Readonly<Record<string, string>>
type Rule = 'deny' | 'ask' | 'fails'

/** A repository without a commit in which each file of the folder is staged, and what the person's rules say of a file. */
function repository(files: Files, rules: Readonly<Record<string, Rule>> = {}) {
  const given = Object.fromEntries(Object.entries(files).map(([path, text]) => [`/shop/${path}`, text]))
  const engine = makeCaller({ files: { ...worked(me).files, ...given } })
  const git = makeGit(engine.files)
  git.run('/shop', ['init', '-b', 'main'])
  git.run('/shop', ['add', '-A'])
  const { $ } = withGit(engine, git)
  const check = ({ tool, input }: { readonly tool: string; readonly input: { readonly file_path: string } }) => {
    const rule = tool === 'Read' ? rules[input.file_path.replace('/shop/', '')] : 'deny'
    if (rule === 'fails') return Promise.reject(new Error('planted'))
    return Promise.resolve(rule === undefined ? { decision: 'allow' } : { decision: rule, rule: 'Read(planted)' })
  }
  const held = () => git.run('/shop', ['ls-files', '-z']).stdout.split('\0').slice(0, -1)
  return { ...engine, git, held, $: standIn($, { tool: { check } }) }
}

const key = '-----BEGIN PRIVATE KEY-----\nabc\n'

test('the first commit takes every file but those a rule, a key or its name keeps out, staged before or not', async () => {
  const cases: [string, string, Rule | null, 'in' | 'denied' | 'secret'][] = [
    ['a[1].txt', '1\n', 'deny', 'denied'],
    ['a1.txt', '2\n', null, 'in'],
    ['notes/über uns.txt', '3\n', null, 'in'],
    ['asked.txt', '4\n', 'ask', 'in'],
    ['unknown.txt', '5\n', 'fails', 'denied'],
    ['a.key', key, null, 'secret'],
    ['notes/C.KEY', key, null, 'secret'],
    ['talk.key', 'PK\u0003\u0004', null, 'in'],
    ['begin.txt', key, null, 'in'],
    // Taken out of a `.pfx` file.
    ['b.key', `Bag Attributes\n    localKeyID: 01\n${key}`, null, 'secret'],
    // Git ignores none of these here, as where the folder's own `.gitignore` takes them back in.
    ['.env', 'KEY=1\n', null, 'secret'],
    ['notes/.env.d/shop', 'KEY=1\n', null, 'secret'],
    ['server.pem', key, null, 'secret'],
    ...[
      'keys.p12',
      'Shop.PFX',
      'app/release.jks',
      'app/upload.keystore',
      'passwords.kdbx',
      'id_rsa',
      'id_dsa',
      'id_ecdsa',
      'keys/id_ed25519',
      '.netrc',
      '.pgpass',
      '.git-credentials',
      'credentials.json',
    ].map((name): [string, string, null, 'secret'] => [name, 'x\n', null, 'secret']),
    ['a.env', '6\n', null, 'in'],
    ['id_rsa.pub', '7\n', null, 'in'],
    ['my-credentials.json', '8\n', null, 'in'],
    ['.npmrc', 'save-exact=true\nalways-auth=true\n//registry.npmjs.org/:_authToken=${NPM_TOKEN}\n', null, 'in'],
    ['app/.npmrc', 'save-exact=true\n//registry.npmjs.org/:_authToken=abc\n', null, 'secret'],
    ['web/.npmrc', '//example.com/:_password = YWJj\n', null, 'secret'],
    ['old/.npmrc', '//example.com/:_auth=YWJj\n', null, 'secret'],
  ]
  const { $, git, held } = repository(
    Object.fromEntries([['a.txt', ''], ...cases.map(([path, text]) => [path, text])]) as Record<string, string>,
    Object.fromEntries(cases.flatMap(([path, , rule]) => (rule === null ? [] : [[path, rule]]))),
  )
  const those = (where: string) => cases.flatMap(([path, , , one]) => (one === where ? [path] : [])).sort()
  const scope = await makeScope($, run)
  expect(await commitOwn($, scope, 'The folder as it was')).toEqual({ kind: 'committed', inner: [] })
  expect(git.commitOf('HEAD')).not.toBeNull()
  expect(held()).toEqual([...those('in'), 'a.txt'].sort())
  // The files that stayed out are the ones it names.
  const left = await listStatus($, '/shop')
  const { denied, secret } = await keptOut($, scope, left.kind === 'done' ? left.changes : [])
  expect([[...denied].sort(), [...secret].sort()]).toEqual([those('denied'), those('secret')])
})

test('what cannot be looked at or taken in stops the commit, and is named', async () => {
  const nameless = 'm\uFFFD.key'
  const broken = { exitCode: 128, stdout: '', stderr: 'fatal: bad index' }
  const { tooMany, refused } = commitOwnTexts
  const nothing = { denied: [], secret: [], shut: [] }
  const cases: [Files, Partial<Record<string, object>>, Awaited<ReturnType<typeof keptOut>> | null, object][] = [
    // Another program holds the file: a key nobody can look into, and any other that git takes in.
    [{ 'a.key': 'PK' }, { read: {} }, { ...nothing, shut: ['a.key'] }, { kind: 'held', path: 'a.key' }],
    [{ 'held.txt': '' }, {}, nothing, { kind: 'held', path: 'held.txt' }],
    // A name that is no UTF-8, which git would not know again.
    [{ [nameless]: key }, {}, { ...nothing, shut: [nameless] }, { kind: 'held', path: nameless }],
    // More than Claude Code hands on, and a look that git refuses.
    [
      {},
      { status: { exitCode: 0, stdout: '?? a', stderr: '', isStdoutTruncated: true } },
      null,
      { kind: 'failed', text: tooMany },
    ],
    [{}, { status: broken }, null, { kind: 'failed', text: refused(broken.stderr) }],
  ]
  for (const [files, answers, looked, ended] of cases) {
    const { $, git } = repository(files)
    git.unreadable.add('/shop/held.txt')
    const planted = standIn($, {
      fs: {
        read: (path: string) =>
          answers.read !== undefined && path.endsWith('.key')
            ? Promise.reject(new Error(`$.fs.read(${path}) failed: EBUSY`))
            : $.fs.read(path),
      },
      process: {
        run: (argv: readonly string[], init: object) => {
          const answer = answers[argv[1] ?? '']
          return answer === undefined ? $.process.run(argv, init) : Promise.resolve(answer)
        },
      },
    })
    const scope = await makeScope(planted, run)
    const listed = await listStatus(planted, '/shop')
    expect(listed.kind === 'done' ? await keptOut(planted, scope, listed.changes) : null).toEqual(looked)
    expect(await commitOwn(planted, scope, 'The folder as it was')).toMatchObject(ended)
    expect(git.commitOf('HEAD')).toBeNull()
  }
})

test('a folder of many files is asked about in groups, so that memory and the time limit of a call hold', async () => {
  const { $ } = repository({})
  let [open, most] = [0, 0]
  const check = async () => {
    open += 1
    most = Math.max(most, open)
    await Promise.resolve()
    open -= 1
    return { decision: 'deny' }
  }
  const asking = standIn($, { tool: { check } })
  const changes = Array.from({ length: 1000 }, (_none, at) => ({ code: '??', path: `${String(at)}.txt` }))
  const { denied } = await keptOut(asking, await makeScope($, run), changes)
  expect([denied, most <= 100]).toEqual([changes.map(({ path }) => path), true])
})
