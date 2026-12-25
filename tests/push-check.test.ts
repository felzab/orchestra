// The look before Claude publishes: which part of what would become public each call has looked through, what a key in it
// does, and what the person and Claude read then. What git prints of a commit is held to the real one in
// checks/git.check.ts.
import type { EngineInterface, ToolCallInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { logArgs, publishingIn } from '../mod/core/pushed.ts'
import { refuseUnread } from '../mod/events/push-check.ts'
import { answerShellCall } from '../mod/events/shell.ts'
import { pushTexts } from '../mod/text/push-check.ts'
import { broken, cutAt, data, inProject, logged, makeCaller, me, run, worked } from './caller.ts'
import type { Given } from './engine.ts'

// Made up, and put together as the test runs, so that no scanner takes this file for a leak.
const key = ['sk', 'live', 'Zq7Rw2Lx9Tb4Zq7Rw2Lx9Tb4'].join('_')

/** A commit as git's log shows it by `logArgs`. */
const shown = (commit: string, message: string, patch = ''): string => `\0commit ${commit.padEnd(40, '0')}\n${message}\n\0\n\n${patch}`
const adds = (file: string, line: number, text: string): string =>
  `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -${String(line)},0 +${String(line)},1 @@\n+${text}\n`
const clean = shown('a1b2c3d', 'clean', adds('shop.ts', 1, "await signIn('ada@example.com', 'Sommer2026!')"))
const leaking = shown('4c21e90', 'pays', adds('shop/payments.js', 14, `pay('${key}')`))

interface Setting extends Pick<Given, 'answers' | 'files'> {
  readonly tool?: 'Bash' | 'PowerShell'
  /** What git's log prints, and with which code it ends. */
  readonly log?: string
  readonly logEnds?: number
  readonly isOffered?: boolean
}

/**
 * A shop on its branch `shop-1`, one commit ahead of `main`, which `origin` has. The conversation is offered orchestra's
 * tools, as from the typed page on. `call` gives what the call was refused with, or `null` where it ran, and what git's log
 * was asked for: the revisions, with a name for each commit, or `null` where nobody looked.
 */
function shop({ answers, files = {}, log = clean, logEnds = 0, isOffered = true, tool: usual = 'Bash' }: Setting = {}) {
  const engine = inProject(makeCaller({ files, ...(answers === undefined ? {} : { answers }) }))
  const { made } = engine
  for (const args of [
    ['remote', 'add', 'origin', 'https://example.com/shop.git'],
    ['remote', 'add', 'fork', 'https://example.com/fork.git'],
    ['push', 'origin', 'main'],
    ['switch', '-c', 'shop-1'],
    ['commit', '--allow-empty', '-m', 'second'],
  ])
    expect(made.run('/shop', args).exitCode).toBe(0)
  engine.state.set('offered', isOffered)
  const looks: string[] = []
  const places: string[] = []
  const spawn = async function* ({ argv, cwd: at = '' }: { readonly argv: readonly string[]; readonly cwd?: string }) {
    const revisions = argv.slice(logArgs([]).length, -1).join(' ')
    looks.push(['shop-1', 'main'].reduce((text, name) => text.replaceAll(made.commitOf(name) ?? '', name), revisions))
    places.push(at)
    // In pieces that part a line, as a pipe hands it on.
    for (const text of log.match(/[^]{1,50}/g) ?? []) yield await Promise.resolve({ stream: 'stdout', text })
    return { code: logEnds, signal: null }
  }
  const $ = { ...engine.$, process: { ...engine.$.process, spawn } } as unknown as EngineInterface
  const call = async (command: string, tool = usual) => {
    looks.length = 0
    let ran = 0
    const e = { tool, command, tool_use_id: 'u1' } as unknown as ToolCallInput
    const goOn = () => ((ran += 1), Promise.resolve({ result: 'done' }))
    const { deny = null } = await answerShellCall($, e, { ...run, goOn })
    expect(ran).toBe(deny === null ? 1 : 0)
    return { deny, look: looks[0] ?? null }
  }
  return { ...engine, $, call, places }
}

/** The command, what git's log is asked for, or `null`, and why the call is refused, or `null`. */
type Row = readonly [command: string, look: string | null, refusal: string | null]
const unread = 'the look for keys could not run'
const known = '--not --remotes=origin'

const rows: readonly Row[] = [
  // What `git push` sends
  ['git push', `shop-1 ${known}`, null],
  ['timeout 60 git push -u origin HEAD 2>&1 | tail -3', `shop-1 ${known}`, null],
  ['git push --force-with-lease origin main shop-1:refs/heads/new', `main shop-1 ${known}`, null],
  ['git push --follow-tags', `shop-1 --tags ${known}`, null],
  ['git push --all', `--branches --tags ${known}`, null],
  ['git push --mirror origin', `--all ${known}`, null],
  ['git push fork +shop-1', 'shop-1 --not --remotes=fork', null],
  ['git push https://example.com/other.git shop-1', 'shop-1', null],
  ['git push origin --delete old', null, null],
  ['git push origin :old', null, null],
  // Where the call does not say it: a name in a variable, a pattern, and one that git does not know.
  ['git push origin "$BRANCH"', `--branches --tags ${known}`, null],
  ["git push origin 'refs/heads/*'", `--branches --tags ${known}`, null],
  ['git push origin tag v1', `--branches --tags ${known}`, null],
  ['git push "$REMOTE" shop-1', 'shop-1', null],
  // From another folder
  ['cd /shop/src && git push', `shop-1 ${known}`, null],
  ['git -C src push', `shop-1 ${known}`, null],
  ['git -C "$SHOP" push', null, unread],
  ['cd "$SHOP" && git push', null, unread],
  ['git --git-dir=/other/.git push', null, unread],
  ['GIT_DIR=/other/.git git push', null, unread],
  ['git -C /nowhere push', null, unread],
  // Not in a call of its own, or past the hooks
  ['git commit -am x && git push', null, pushTexts.notAlone],
  ['git push origin main; git push fork main', null, pushTexts.notAlone],
  ['cd /shop && cd src && git push', null, pushTexts.notAlone],
  ['git commit -m x; git push "', null, pushTexts.notAlone],
  ['git push --no-verify', null, pushTexts.skipsHooks],
  // What `gh` sends, where the text cannot be read
  ['gh pr create --draft --title Shop --body "It sells bread."', null, null],
  ['gh issue comment 4 --body "$(cat notes.md)"', null, pushTexts.notAlone],
  ['gh pr edit 4 --body "$TEXT"', null, unread],
  ['gh release create v1 -F notes.md', null, unread],
  ['gh pr create --title Shop --body-file -', null, unread],
  ['gh repo create shop --private --source=. --push', null, pushTexts.pushesToo],
  // Nothing of these is seen, or becomes public.
  ['bash publish.sh', null, null],
  ['gh api repos/ada/shop/issues -f body=x', null, null],
  ['gh gist create notes.md', null, null],
  ['gh repo sync', null, null],
  ['gh pr view 4', null, null],
  ['git status', null, null],
]

test('each way to publish has looked through what would become public, and is refused where the call does not tell it', async () => {
  for (const [command, look, refusal] of rows) {
    const { call } = shop({ files: { '/shop/src/a.ts': '' } })
    const got = await call(command)
    const isRefused = refusal === null ? got.deny === null : got.deny?.includes(refusal) === true
    expect([command, got.look, isRefused ? refusal : got.deny]).toEqual([command, look, refusal])
  }
  const powerShell = shop({ tool: 'PowerShell', files: { '/shop/src/a.ts': '' } })
  for (const [command, look, refusal] of [
    ['git push origin shop-1 2> $null', `shop-1 ${known}`, null],
    ['Set-Location src; git push', `shop-1 ${known}`, null],
    ['git add .; git push', null, pushTexts.notAlone],
    ['gh pr create --title Shop --body (Get-Content notes.md -Raw)', null, unread],
    ["gh pr create --title Shop --body @'\nIt sells $5 bread.\n'@", null, null],
  ] as const) {
    const got = await powerShell.call(command)
    expect([command, got.look, got.deny === null]).toEqual([command, look, refusal === null])
    if (refusal !== null) expect(got.deny).toContain(refusal)
  }
})

test('the look goes to the folder the call names, and to the remote the branch is set to', async () => {
  const { call, places, made } = shop({ files: { '/shop/src/a.ts': '' } })
  await call('git -C src push')
  expect(places).toEqual(['/shop/src'])
  made.run('/shop', ['push', '-u', 'fork', 'shop-1'])
  expect((await call('git push')).look).toBe('shop-1 --not --remotes=fork')
  // Git Bash hands git `/d/bread` as a folder of the drive.
  const onWindows = (command: string) => publishingIn({ tool: 'Bash', command }, 'C:/shop')?.what
  expect(onWindows('git -C /d/bread push')).toMatchObject({ folder: 'd:/bread' })
  expect(onWindows('gh pr create -F /c/shop/notes.md')).toMatchObject({ files: ['c:/shop/notes.md'] })
})

/** Fails where eight signs of the key in a row stand in any text that a person or Claude reads, or in a file. */
function keepsBack({ files, asked, logged: lines }: ReturnType<typeof shop>, deny: string | null): void {
  const parts = Array.from({ length: key.length - 7 }, (_one, at) => key.slice(at, at + 8))
  const texts = [deny ?? '', ...asked, ...lines.map(({ text }) => text), ...[...files].filter(([path]) => path.startsWith('/home/')).flat()]
  expect(parts.filter((part) => texts.some((text) => text.includes(part)))).toEqual([])
}

test('a key outside a commit stops the call without a question, and the answer names its place and its service', async () => {
  const notes = '/shop/notes.md'
  const cases: readonly (readonly [string, string])[] = [
    [`gh pr create --title 'pay ${key}' --body x`, "the title holds what looks like a key of Stripe's"],
    [`gh issue create --title x --body 'one\ntwo ${key}'`, "in this issue the text, line 2 holds what looks like a key of Stripe's"],
    [`gh release edit v1 --notes "$(cat <<'EOF'\none\n${key}\nEOF\n)"`, "in this release the text, line 2 holds what looks like a key of Stripe's"],
    [`gh pr comment 4 -F - <<'EOF'\n${key}\nEOF`, "the text, line 1 holds what looks like a key of Stripe's"],
    [`TEXT='${key}'; gh pr comment 4 -b "$TEXT"`, "the text, line 1 holds what looks like a key of Stripe's"],
    ['gh pr create --title x --body-file notes.md', `${notes}, line 3 holds what looks like a key of Stripe's`],
    [`git push origin shop-1:${key}`, pushTexts.inName],
  ]
  for (const [command, place] of cases) {
    const engine = shop({ files: { [notes]: `one\ntwo\n${key}\n` }, answers: [pushTexts.yes] })
    const { deny } = await engine.call(command)
    expect([command, deny?.includes(place), engine.asked]).toEqual([command, true, []])
    keepsBack(engine, deny)
  }
})

test('a text over the length GitHub takes for a pull request is refused, and one of just that length goes out', async () => {
  const { call } = shop({ files: { '/shop/long.md': 'a'.repeat(65_537), '/shop/just.md': '🍞'.repeat(65_536) } })
  expect((await call('gh pr create --title x --body-file long.md')).deny).toContain(pushTexts.tooLong)
  expect((await call('gh pr create --title x --body-file just.md')).deny).toBeNull()
})

test('a key in a commit goes out on the answer to its one question alone, and the next push asks again', async () => {
  const engine = shop({ log: `${clean}${leaking}`, answers: [pushTexts.yes, pushTexts.no, 'Ask Bea first.'] })
  const { call, asked, state, made } = engine
  const before = [made.commitOf('main'), made.commitOf('shop-1')]
  expect((await call('git push')).deny).toBeNull()
  expect(asked).toEqual([
    [
      "Claude is about to publish your work with Git (git push). It holds what looks like a secret key of Stripe's:",
      'shop/payments.js, line 14, in the commit 4c21e90',
      'Anyone who sees the project could use it, and deleting it later does not help. Publish it only if it is made up, meant to be public, or already replaced.',
      'Should this push go out with the key in it?',
    ].join('\n\n'),
  ])
  // Neither a pass by `override` nor an answer from before counts for it.
  state.set('passOnce', 'the person agreed')
  const left = (await call('git push', 'PowerShell')).deny
  expect(left).toContain("shop/payments.js, line 14, in the commit 4c21e90 holds what looks like a key of Stripe's.")
  expect(left).toContain('the person did not let this push go out')
  const typed = (await call('git push')).deny
  expect(typed).toContain('The person answered: "Ask Bea first."')
  // Nobody is there any more.
  const alone = (await call('git push')).deny
  expect(alone).toContain('no answer came')
  expect(alone).not.toContain('nobody can answer')
  expect([asked.length, made.commitOf('main'), made.commitOf('shop-1')]).toEqual([4, ...before])
  for (const deny of [left, typed, alone]) keepsBack(engine, deny)
})

test('several keys are asked about in one question, each with its service, and a long list stands above it', async () => {
  const aws = `AKIA${'ZQ7RW2LX'.repeat(2)}`
  const many = Array.from({ length: 60 }, (_one, at) => adds(`shop/payments-${String(at)}.js`, 1, key)).join('')
  const engine = shop({ log: shown('4c21e90', `pays\n\n${aws}`, many), answers: [pushTexts.no] })
  const { deny } = await engine.call('git push')
  const [question = ''] = engine.asked
  expect(question.length <= 2000).toBe(true)
  expect(question).toContain('61 secret keys. Each stands in the conversation above:\n\nthe message of the commit 4c21e90, line 3: AWS')
  expect(engine.logged.some(({ text }) => text.includes('payments-59.js, line 1, in the commit 4c21e90: Stripe'))).toBe(true)
  expect(deny).toContain('and 41 more')
})

test('where git gives no whole text the push is refused with what is ready, and nothing of it is a fault', async () => {
  const { call } = shop({ log: clean, logEnds: 128 })
  const { deny } = await call('git push')
  expect(deny).toContain(unread)
  expect(deny).toContain('Ready to publish: the branch shop-1 with 1 commit.')
  expect((await call('git status')).deny).toBeNull()
})

test('past a fault a push is refused whatever becomes of the record of the fault, and nothing else is', async () => {
  const { $ } = shop()
  const call = (command: string) => ({ tool: 'Bash', command })
  const never = new Promise(() => undefined)
  for (const recorded of [broken(), never]) expect(await refuseUnread($, call('git push'), recorded)).toContain(unread)
  const mute = { ...$, state: { ...$.state, get: broken }, clock: { ...$.clock, sleep: broken } } as unknown as EngineInterface
  expect(await refuseUnread(mute, call('git push'), never)).toContain(unread)
  expect(await refuseUnread($, call('git status'), never)).toBeNull()
  expect(await refuseUnread(shop({ isOffered: false }).$, call('git push'), never)).toBeNull()
})

test('in a plain chat a push runs unread', async () => {
  const { call } = shop({ log: leaking, isOffered: false })
  expect(await call('git push')).toEqual({ deny: null, look: null })
})

test('while a session is live its branch goes out once the gate has passed on that commit, or past an override', async () => {
  const config = { '/shop/.claude/orchestra/config.json': JSON.stringify({ gate: 'npm test' }) }
  const live = () => {
    const engine = shop({ files: { ...worked(me, cutAt('0a1b2c3')).files, ...config } })
    engine.state.set('heldWork', 'shop')
    const gated = (exitCode: number): void => {
      const line = {
        at: '2026-01-02T03:04:05.000Z',
        kind: 'gateRan',
        session: 'shop-1',
        conversation: me,
        commit: engine.made.commitOf('shop-1'),
        commands: [{ command: 'npm test', exitCode, seconds: 1, output: '/out.txt' }],
        notRun: [],
      }
      engine.files.set(`${data}/shop/log/0001.jsonl`, `${JSON.stringify(line)}\n`)
    }
    return { ...engine, gated }
  }
  for (const command of ['git push', 'git push origin shop-1:main', 'git push --all', 'git push origin HEAD:shop-1']) {
    const engine = live()
    expect([command, (await engine.call(command)).deny?.includes('has not run')]).toEqual([command, true])
    engine.gated(1)
    expect([command, (await engine.call(command)).deny?.includes('ended with 1')]).toEqual([command, true])
    engine.state.set('passOnce', 'the person agreed')
    expect([command, (await engine.call(command)).deny]).toEqual([command, null])
    expect(logged(engine)).toContain('overridden')
    expect([command, (await engine.call(command)).deny === null]).toEqual([command, false])
    engine.gated(0)
    expect([command, (await engine.call(command)).deny]).toEqual([command, null])
  }
  expect((await live().call('git push origin main')).deny).toBeNull()
})
