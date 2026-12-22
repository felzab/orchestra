// The first commit of the person's own files, and what it leaves out.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { commitOwn, keptOut } from '../mod/io/commit-own.ts'
import { commitOwnTexts } from '../mod/text/commit-own.ts'
import { makeCaller, me, run, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

type Planted = Pick<EngineInterface['process'], 'run'>
type Rule = 'deny' | 'ask' | 'fails'

/** A repository without a commit in which each file of the folder is staged, and what the person's rules say of a file. */
function repository(files: Readonly<Record<string, string>>, rules: Readonly<Record<string, Rule>> = {}) {
  const given = Object.fromEntries(Object.entries(files).map(([path, text]) => [`/shop/${path}`, text]))
  const engine = makeCaller({ files: { ...worked(me).files, ...given } })
  const git = makeGit(engine.files)
  git.run('/shop', ['init', '-b', 'main'])
  git.run('/shop', ['add', '-A'])
  engine.files.set('/shop/.git/info/exclude', '.env*\n*.pem\n')
  const { $ } = withGit(engine, git)
  const check = ({ tool, input }: { readonly tool: string; readonly input: { readonly file_path: string } }) => {
    const rule = tool === 'Read' ? rules[input.file_path.replace('/shop/', '')] : 'deny'
    if (rule === 'fails') return Promise.reject(new Error('planted'))
    return Promise.resolve(rule === undefined ? { decision: 'allow' } : { decision: rule, rule: 'Read(planted)' })
  }
  const held = () => git.run('/shop', ['ls-files', '-z']).stdout.split('\0').slice(0, -1)
  return { ...engine, git, held, $: { ...$, tool: { check } } as unknown as EngineInterface }
}

const key = '-----BEGIN PRIVATE KEY-----\nabc\n'

test('the first commit takes every file but those a rule, a key or a line keeps out, staged before or not', async () => {
  const cases: [string, string, Rule | null, 'in' | 'denied' | 'secret' | 'by a line'][] = [
    ['a[1].txt', '1\n', 'deny', 'denied'],
    ['a1.txt', '2\n', null, 'in'],
    ['notes/über uns.txt', '3\n', null, 'in'],
    ['asked.txt', '4\n', 'ask', 'in'],
    ['unknown.txt', '5\n', 'fails', 'denied'],
    ['a.key', key, null, 'secret'],
    ['notes/C.KEY', key, null, 'secret'],
    ['talk.key', 'PK\u0003\u0004', null, 'in'],
    ['begin.txt', key, null, 'in'],
    ['.env', 'KEY=1\n', null, 'by a line'],
    ['server.pem', key, null, 'by a line'],
  ]
  const { $, git, held } = repository(
    Object.fromEntries([['a.txt', ''], ...cases.map(([path, text]) => [path, text])]) as Record<string, string>,
    Object.fromEntries(cases.flatMap(([path, , rule]) => (rule === null ? [] : [[path, rule]]))),
  )
  const those = (where: string) => cases.flatMap(([path, , , one]) => (one === where ? [path] : [])).sort()
  const scope = await makeScope($, run)
  const out = { denied: those('denied'), secret: those('secret') }
  // Asked without a commit it names the same files.
  const asked = await keptOut($, scope)
  expect({ denied: [...asked.denied].sort(), secret: [...asked.secret].sort() }).toEqual(out)
  const made = await commitOwn($, scope, 'The folder as it was')
  expect(made).toEqual({ kind: 'committed', commit: git.commitOf('HEAD') })
  expect(held()).toEqual([...those('in'), 'a.txt'].sort())
})

test('what cannot be looked at or taken in stops the commit, and is named', async () => {
  const refused = (stderr: string) => ({ exitCode: 128, stdout: '', stderr })
  const heldByOther = `error: open("notes/b.txt"): Permission denied\nerror: unable to index file 'notes/b.txt'\nfatal: adding files failed`
  const many = { exitCode: 0, stdout: `?? ${'a'.repeat(4 * 1024 * 1024 - 3)}`, stderr: '' }
  const { tooMany } = commitOwnTexts
  const broken = commitOwnTexts.refused('fatal: bad index')
  const cases: [
    Partial<Record<string, object>>,
    Pick<Awaited<ReturnType<typeof keptOut>>, 'shut' | 'fault'>,
    object,
  ][] = [
    // Another program holds the file: a key whose first line nobody can read, and any other that git takes in.
    [{ read: {} }, { shut: ['a.key'], fault: null }, { kind: 'held', path: 'a.key' }],
    [{ add: refused(heldByOther) }, { shut: [], fault: null }, { kind: 'held', path: 'notes/b.txt' }],
    // More than Claude Code hands on, and a look that git refuses.
    [{ status: many }, { shut: [], fault: tooMany }, { kind: 'failed', text: tooMany }],
    [{ status: refused('fatal: bad index') }, { shut: [], fault: broken }, { kind: 'failed', text: broken }],
  ]
  for (const [answers, looked, ended] of cases) {
    const { $, git } = repository({ 'a.key': 'PK' })
    const planted = {
      ...$,
      fs: {
        ...$.fs,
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
      } as Planted,
    } as unknown as EngineInterface
    const scope = await makeScope(planted, run)
    expect(await keptOut(planted, scope)).toEqual({ denied: [], secret: [], ...looked })
    expect(await commitOwn(planted, scope, 'The folder as it was')).toEqual(ended)
    expect(git.commitOf('HEAD')).toBeNull()
  }
})
