// The look before Claude publishes: which part of what would become public each call has looked through, what a key in it
// does, and what the person and Claude read then. What git prints of a commit is held to the real one in
// `checks/git-*.check.ts`.
import type { EngineInterface, ProcessRunInit, ProcessSpawnRequest, ToolCallInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { logArgs, refForm } from '../mod/core/push-log.ts'
import { publishingIn } from '../mod/core/pushed.ts'
import { refusePush, refuseUnread } from '../mod/events/push.ts'
import { gateTexts } from '../mod/text/gate.ts'
import { partTexts } from '../mod/text/long-question.ts'
import { pushTexts } from '../mod/text/push.ts'
import { answerFrom, inProject, makeCaller, recordPath } from './caller.ts'
import { type Calls, type Given, loadLimit, standIn } from './engine.ts'

// Made up, and put together as the test runs, so that no scanner takes this file for a leak.
const key = ['sk', 'live', 'Zq7Rw2Lx9Tb4Zq7Rw2Lx9Tb4'].join('_')
const signed = [`eyJ${'Zq7Rw2'.repeat(3)}`, `eyJ${'Lx9Tb4'.repeat(3)}`, 'Kp3Vn8'.repeat(4)].join('.')

/** A commit as git's log shows it by `logArgs`. */
const shown = (commit: string, message: string, patch = ''): string => `\0commit ${commit.padEnd(40, '0')}\n${message}\n\0\n\n${patch}`
const adds = (file: string, line: number, text: string): string =>
  `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -${String(line)},0 +${String(line)},1 @@\n+${text}\n`
const clean = shown('a1b2c3d', 'clean', adds('shop.ts', 1, "await signIn('ada@example.com', 'Sommer2026!')"))
const leaking = shown('4c21e90', 'pays', adds('shop/payments.js', 14, `pay('${key}')`))

interface Setting extends Pick<Given, 'answers' | 'files'> {
  readonly tool?: 'Bash' | 'PowerShell'
  /** The person's temp folder, on Windows. */
  readonly temp?: string
  /** What git's log prints, and with which code it ends. */
  readonly log?: string
  readonly logEnds?: number
  /** How many signs of it git hands on at once. */
  readonly piece?: number
  readonly isOffered?: boolean
  /** Whether the conversation holds an open work here. */
  readonly hasWork?: boolean
  /** The message of the one tag `v2`, and whether `origin` has it. */
  readonly tag?: { readonly message: string; readonly isThere: boolean }
  /** What somebody does with git while a question is open. */
  readonly meanwhile?: readonly string[]
}

/**
 * A shop on its branch `shop-1`, one commit ahead of `main`, which `origin` has. The conversation is offered orchestra's
 * tools, as from the typed page on. `call` gives what the call was refused with, or `null` where it ran, and what git's log
 * was asked for: the revisions, with a name for each commit, or `null` where nobody looked.
 */
function shop(setting: Setting = {}) {
  const { answers, files = {}, log = clean, logEnds = 0, piece = 7, isOffered = true, tool: usual = 'Bash', tag, meanwhile } = setting
  const { temp, hasWork = false } = setting
  const windows = temp === undefined ? {} : ({ platform: 'windows', env: { USERPROFILE: 'C:/Users/ada', TEMP: temp } } as const)
  const engine = inProject(makeCaller({ files, ...windows, ...(hasWork ? { work: {} } : {}), ...(answers === undefined ? {} : { answers }) }))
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
  const spawn = async function* ({ argv, cwd: at = '', input = '' }: ProcessSpawnRequest) {
    const asked = [...argv.slice(logArgs([]).length, -1), ...input.split('\n').filter((line) => line !== '')].join(' ')
    looks.push(['shop-1', 'main'].reduce((text, name) => text.replaceAll(made.commitOf(name) ?? '', name), asked))
    places.push(at)
    // In pieces, as a pipe hands them on. Those of 7 part a line and the sign between two commits.
    for (const text of log.match(new RegExp(`[^]{1,${String(piece)}}`, 'g')) ?? []) yield await Promise.resolve({ stream: 'stdout', text })
    return { code: logEnds, signal: null }
  }
  // The made-up git has no tags, so `v2` is answered for here. It stands on `shop-1`.
  const id = '7a9'.padEnd(40, '0')
  const process = {
    spawn,
    run: async (argv: readonly string[], init?: ProcessRunInit) => {
      // A server that asks for a password gives no answer here.
      if (argv.includes('ls-remote') && init?.env?.GIT_ASKPASS !== '') throw new Error('$.process.run(git) aborted: still running')
      // Claude Code gives each git of a mod's this setting, in front of what the caller types.
      const args = ['-c', 'submodule.recurse=false', ...argv.slice(1)]
      const answer = await Promise.resolve().then(() => made.run(init?.cwd ?? '/shop', args, init?.stdin))
      if (tag !== undefined && /^(?:(?:refs\/)?tags\/)?v2\^\{commit\}$/.test(argv.at(-1) ?? '')) {
        return { ...answer, exitCode: 0, stdout: `${made.commitOf('shop-1') ?? ''}\n` }
      }
      const isListed = argv.includes(refForm) && argv.some((word) => /^refs\/tags(?:\/v2)?$/.test(word))
      const isAsked = argv.includes('ls-remote') && tag?.isThere === true
      const more = isListed ? `${id} refs/tags/v2\0${tag?.message ?? ''}\0\n` : isAsked ? `${id}\trefs/tags/v2\n` : ''
      return tag === undefined ? answer : { ...answer, stdout: `${answer.stdout}${more}` }
    },
  } satisfies Calls['process']
  const choices: string[][] = []
  const ask = async (question: string, { options }: { readonly options: string[] }) => {
    choices.push(options)
    if (meanwhile !== undefined) made.run('/shop', meanwhile)
    return engine.$.ui.ask(question, options)
  }
  const list = () => Promise.resolve([{ id: 'a1', type: 'orchestra:check' }, { id: 'a2', type: 'general-purpose' }])
  const session = { cwd: () => Promise.resolve('/shop') }
  const $: EngineInterface = standIn(engine.$, { agent: { list }, process, session, ui: { ask } })
  const call = async (command: string, tool = usual, agentId?: string) => {
    looks.length = 0
    const e = { tool, command, tool_use_id: 'u1', ...(agentId === undefined ? {} : { agentId }) } as unknown as ToolCallInput
    const deny = await refusePush($, e)
    return { deny, look: looks.length === 0 ? null : looks.join(' then ') }
  }
  return { ...engine, $, call, places, choices }
}

/** The command, what git's log is asked for, or `null`, and why the call is refused, or `null`. */
type Row = readonly [command: string, look: string | null, refusal: string | null]
const unread = 'the look for keys could not read all of it'
/** What `origin` has. */
const known = '^main'
/** Each branch and tag, and the commit checked out, which can stand on none. */
const everything = `--branches --tags shop-1 ${known}`
const submodule = ['config', 'submodule.my bread.url', 'https://example.com/bread.git']

const rows: readonly Row[] = [
  // What `git push` sends
  ['git push', `shop-1 ${known}`, null],
  ['timeout 60 git push -u origin HEAD 2>&1 | tail -3', `shop-1 ${known}`, null],
  ['git push --force-with-lease origin main shop-1:refs/heads/new', `main shop-1 ${known}`, null],
  ['git push --follow-tags', `shop-1 --tags ${known}`, null],
  ['git push origin --tags', `--tags ${known}`, null],
  ['git push --all', everything, null],
  ['git push --mirror origin', `--all shop-1 ${known}`, null],
  ['git push fork +shop-1', 'shop-1', null],
  ['git push https://example.com/shop.git shop-1', `shop-1 ${known}`, null],
  ['git push https://example.com/other.git shop-1', 'shop-1', null],
  // By the beginning of an option
  ['git push --al', everything, null],
  ['git push --no-verif', null, pushTexts.skipsHooks],
  // Nothing goes out.
  ['git push -n --tags', null, null],
  ['git push --dry-run', null, null],
  ['git push origin --delete old', null, null],
  ['git push origin :old', null, null],
  ['git branch -D old && git push origin --delete old', null, null],
  ['git commit -am x; git push -n', null, null],
  ['git branch -D old; git push origin --delete old; git push', null, pushTexts.notAlone],
  ['git commit -am x; git push -n --no-verify', null, pushTexts.skipsHooks],
  // Where the call does not say it: a name in a variable, a pattern, and one that git does not know.
  ['git push origin HEAD:"$BRANCH"', everything, null],
  ["git push origin 'refs/heads/*'", everything, null],
  ['git push origin tag v1', everything, null],
  ['git push "$REMOTE" shop-1', 'shop-1', null],
  ['GIVEN=(origin main); git push "${GIVEN[@]}"', '--branches --tags shop-1', null],
  ['git push "${GIVEN[@]}" shop-1', '--branches --tags shop-1', null],
  // From another folder
  ['cd /shop/src && git push', `shop-1 ${known}`, null],
  ['git -C src push', `shop-1 ${known}`, null],
  ['git -C "$SHOP" push', null, unread],
  ['cd "$SHOP" && git push', null, unread],
  ['git --git-dir=/other/.git push', null, unread],
  ['GIT_DIR=/other/.git git push', null, unread],
  ['git -C /nowhere push', null, unread],
  ['env -C /other git push', null, unread],
  ['sudo -nD /other git push', null, unread],
  ['timeout 60 env GIT_DIR=/other/.git git push', null, unread],
  ['env --chdir=/other gh pr create --title x --body-file a.txt', null, unread],
  // Behind what starts it, and with a setting of its own
  ['env -u GITHUB_TOKEN GIT_TRACE=1 git push', `shop-1 ${known}`, null],
  ['exec sudo -u ada Git push', `shop-1 ${known}`, null],
  ['env -u GITHUB_TOKEN git status', null, null],
  ['git -c push.default=matching push', everything, null],
  ['git -c "url.$MIRROR.insteadOf=x" push', null, unread],
  // Not in a call of its own, or past the hooks
  ['git commit -am x && git push', null, pushTexts.notAlone],
  ['echo x > notes.md; git push', null, pushTexts.notAlone],
  ['grep x a.txt | sort > notes.md; gh pr create --title x --body-file notes.md', null, pushTexts.notAlone],
  ['./release.sh; git push', null, pushTexts.notAlone],
  // What only looks may stand before it, and each of several is looked through.
  ['cd /shop && cd src && git status --short 2>&1 | head -5; git push', `shop-1 ${known}`, null],
  ['git push origin shop-1; git push fork main && gh pr create --title x --body y', `shop-1 ${known} then main`, null],
  ['git push origin shop-1; coproc git push fork shop-1', `shop-1 ${known} then shop-1`, null],
  ['git push "', null, pushTexts.notAlone],
  ['echo "x; git push', null, pushTexts.notAlone],
  ['git push --no-verify', null, pushTexts.skipsHooks],
  // What `gh` sends, where the text cannot be read
  ['gh pr create --base next --title x --body "$(cat <<\'EOF\'\nIt sells $5 bread.\nEOF\n)"', null, null],
  ['gh issue comment 4 --body "$(cat notes.md)"', null, unread],
  ['gh issue comment 4 --body "$(node notes.js)"', null, pushTexts.notAlone],
  ['gh pr edit 4 --body "See $TEXT"', null, unread],
  ["gh pr edit $PR --body 'See $TEXT'", null, null],
  ['gh pr close 4 -c "$(cat <<EOF\nSee $TEXT\nEOF\n)"', null, unread],
  ['gh pr create $GIVEN', null, unread],
  ['gh pr comment 4 "${GIVEN[@]}"', null, unread],
  ['gh pr close "${GIVEN[@]}"', null, unread],
  ['gh pr merge 4 --squash $GIVEN', null, unread],
  ['gh release create v1 -F notes.md', null, unread],
  ['gh gist create notes.md', null, unread],
  ['gh pr create --title Shop --body-file -', null, unread],
  ['gh repo create shop --private --source=. --push', null, pushTexts.pushesToo],
  // Nothing of these becomes public.
  ['git switch main && gh pr merge 4 --squash', null, null],
  ['git switch main && gh pr reopen 4', null, null],
  ['git switch main && gh pr revert 4', null, null],
  ['gh pr view 4', null, null],
]

/** What was set up in the shop before the call. */
const setUp: readonly (readonly [settings: readonly (readonly string[])[], ...Row])[] = [
  [[['config', 'push.default', 'matching']], 'git push', everything, null],
  [[['config', 'push.default', 'matching']], 'git push origin shop-1', `shop-1 ${known}`, null],
  [[['config', 'remote.origin.push', 'refs/heads/main']], 'git push', everything, null],
  [[['config', 'remote.origin.mirror', 'true']], 'git push', `--all shop-1 ${known}`, null],
  [[['config', 'push.followTags', 'true']], 'git push', `shop-1 --tags ${known}`, null],
  // Another place under the same name, which has nothing yet, though git notes here what the one before had
  [[['remote', 'set-url', 'origin', 'https://example.com/new.git']], 'git push', 'shop-1', null],
  [[['config', 'remote.origin.pushurl', 'https://example.com/fork.git']], 'git push', 'shop-1', null],
  // Commits of submodules
  [[['config', 'submodule.recurse', 'true']], 'git push', `shop-1 ${known}`, null],
  [[['config', 'submodule.recurse', 'true'], submodule], 'git push', null, pushTexts.submodules],
  [[['config', 'submodule.recurse', 'true'], submodule], 'git push --recurse-submodules=no', `shop-1 ${known}`, null],
  [[['config', 'submodule.recurse', 'true'], submodule], 'git push --recurse-submodules=check', `shop-1 ${known}`, null],
  [[submodule], 'git push --recurse-submodules=on-demand', null, pushTexts.submodules],
  [[submodule], 'git push', `shop-1 ${known}`, null],
  [[['config', '--global', 'submodule.recurse', 'true'], submodule], 'git push', null, pushTexts.submodules],
  [[['config', 'push.recurseSubmodules', 'on-demand'], submodule], 'git push', null, pushTexts.submodules],
  [[['config', '--global', 'push.recurseSubmodules', 'only'], submodule], 'git push', null, pushTexts.submodules],
  [[submodule], 'git -c submodule.recurse=true push', null, pushTexts.submodules],
  [[submodule], 'git -c push.recurseSubmodules=on-demand push', null, pushTexts.submodules],
  [[['config', 'submodule.recurse', 'true'], submodule], 'git -c submodule.recurse=false push', `shop-1 ${known}`, null],
  // The name of a remote keeps its capitals.
  [[['remote', 'add', 'Hub', 'https://example.com/hub.git']], 'git -c Remote.Hub.Mirror=true push Hub', '--all shop-1', null],
]

test('each way to publish has looked through what would become public, and is refused where the call does not tell it', async () => {
  for (const [settings, command, look, refusal] of [...rows.map((row) => [[], ...row] as const), ...setUp]) {
    const { call, made } = shop({ files: { '/shop/src/a.ts': '' } })
    for (const args of settings) expect(made.run('/shop', args).exitCode).toBe(0)
    const got = await call(command)
    const isRefused = refusal === null ? got.deny === null : got.deny?.includes(refusal) === true
    expect([settings, command, got.look, isRefused ? refusal : got.deny]).toEqual([settings, command, look, refusal])
  }
  const powerShell = shop({ tool: 'PowerShell', files: { '/shop/src/a.ts': '' } })
  for (const [command, look, refusal] of [
    ['git push origin 2> $null shop-1', `shop-1 ${known}`, null],
    ['git push @given', '--branches --tags shop-1', null],
    ['git push @given shop-1', '--branches --tags shop-1', null],
    ['gh issue edit 4 @given', null, unread],
    ['gh pr review @given', null, unread],
    ['gh pr review 4 --approve --body (Get-Content notes.md -Raw)', null, unread],
    ['Set-Location src; git push', `shop-1 ${known}`, null],
    ['git add .; git push', null, pushTexts.notAlone],
    // A bracket of a call stands in its middle, and what is behind that is out of reach.
    ['gh pr create --title Shop --body (Get-Content notes.md -Raw)', null, unread],
    ["gh pr create --head (git branch --show-current) --title x --body 'y'", null, unread],
    ['git push origin (Get-Content branch.txt)', everything, null],
    ['git -C (Get-Location) push', null, pushTexts.notAlone],
    ["$text = 'It sells bread.'; gh pr create --title x --body $text", null, null],
    ['$text = Get-Content notes.md -Raw; gh pr create --title x --body $text', null, unread],
    ['git -C (Get-Location) status', null, null],
    ['gh pr create --title x --body "Notes: $(Get-Content notes.md -Raw)"', null, unread],
    ['gh pr create --title x --body @"\nIt sells $5 bread, `$env:SHOP is its name.\n"@', null, null],
    ["gh pr create --title x --body 'It is $env:SHOP.'", null, null],
  ] as const) {
    const got = await powerShell.call(command)
    expect([command, got.look, got.deny === null]).toEqual([command, look, refusal === null])
    if (refusal !== null) expect(got.deny).toContain(refusal)
  }
})

/** How a day's work publishes, typed the same way in both shells. */
const everyday: readonly string[] = [
  'gh pr create --draft --base next --title "The shop" --body "It sells bread."',
  'gh pr create --base next --head shop-1 --label shop --assignee "@me" --reviewer ada --title x --body-file a.txt',
  'gh pr create --base "$NEXT" --title x --body y',
  'gh pr create --fill',
  // An option that `gh` may get one day
  'gh pr create --flavour rye --title x --body y',
  'gh issue create --label bug --title x --body ""',
  'gh issue create --title x --body-file a.txt --milestone "Spring sale" --project Bread --type Task',
  'gh pr edit 4 --base main --add-label shop --remove-label "in work" --add-reviewer ada',
  'gh pr edit $PR --title x --body y',
  'gh issue edit 4 7 --add-assignee "@me" --body-file a.txt',
  'gh pr comment 4 --body "> It sells bread."',
  'gh issue comment https://github.com/ada/shop/issues/4 --body-file a.txt',
  'gh pr review $PR --approve',
  'gh pr review 4 --comment --body x --attach $SHOT',
  'gh pr merge $PR --squash --match-head-commit $COMMIT --delete-branch',
  'gh issue close $ISSUE --reason $WHY',
  'gh release create v1 ./dist/*.tgz $MORE --title x --notes y',
  'gh release edit v1 --tag $TAG --discussion-category $NAME',
  'git push',
  'git push -u origin shop-1',
  'git push origin HEAD',
  'git push --force-with-lease origin shop-1',
  'git push origin v2 --tags',
]

test('what is published every day goes out without a word in both shells', async () => {
  for (const [tool, quiet] of [['Bash', '2>/dev/null'], ['PowerShell', '2>$null']] as const) {
    const { call, asked } = shop({ tool })
    for (const command of everyday.flatMap((one) => [one, `${one} 2>&1`, `${one} ${quiet}`])) {
      expect([tool, command, (await call(command)).deny, asked]).toEqual([tool, command, null, []])
    }
  }
})

test('the look goes to the folder the call names, and to the remote the branch is set to', async () => {
  const { call, places, made } = shop({ files: { '/shop/src/a.ts': '' } })
  await call('git -C src push')
  expect(places).toEqual(['/shop/src'])
  made.run('/shop', ['push', '-u', 'fork', 'shop-1'])
  // What the fork has is not what `origin` has.
  expect((await call('git push')).look).toBe('shop-1 ^shop-1')
  // Git Bash hands git `/d/bread` as a folder of the drive.
  const onWindows = (command: string, isPowerShell = false) => publishingIn(command, isPowerShell, 'C:/shop')?.[0]
  expect(onWindows('git -C /d/bread push')).toMatchObject({ folder: 'd:/bread' })
  expect(onWindows('gh pr create -F /c/shop/notes.md')).toMatchObject({ files: ['c:/shop/notes.md'] })
  expect(onWindows('gh pr create -F /tmp/notes.md', true)).toMatchObject({ files: ['C:/tmp/notes.md'] })
})

test('on Windows the /tmp of Git Bash is the temp folder of the person, and ~ is their profile', async () => {
  const { call } = shop({ temp: 'C:/Temp', files: { 'C:/Temp/fine.md': 'It sells bread.', 'C:/Temp/pays.md': key, 'C:/Users/ada/pays.md': key } })
  expect((await call('gh pr create --title x --body-file /tmp/fine.md')).deny).toBeNull()
  expect((await call('gh pr create --title x --body-file /tmp/pays.md')).deny).toContain('/tmp/pays.md, line 1 holds')
  expect((await call('gh pr create --title x --body-file ~/pays.md')).deny).toContain('~/pays.md, line 1 holds')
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
    [`N=5; gh pr merge 4 --subject "$N ${key}"`, "the title holds what looks like a key of Stripe's"],
    [`gh issue close 4 --comment '${signed}'`, 'the text, line 1 holds what looks like a sign-in token, which works like a password'],
    [`gh pr reopen 4 --comment '${key}'`, "in this pull request the text, line 1 holds what looks like a key of Stripe's"],
    [`gh issue reopen 4 -c '${key}'`, "in this issue the text, line 1 holds what looks like a key of Stripe's"],
    [`gh pr revert 4 --body '${key}'`, "the text, line 1 holds what looks like a key of Stripe's"],
    // Of a review this option says its kind.
    [`gh pr review 4 --comment --body '${key}'`, "the text, line 1 holds what looks like a key of Stripe's"],
    ['gh pr create --title x --body-file notes.md', `${notes}, line 3 holds what looks like a key of Stripe's`],
    ['gh pr comment 4 -F - < notes.md', `${notes}, line 3 holds what looks like a key of Stripe's`],
    [`gh release create ${key} --notes x`, "in this release the tag holds what looks like a key of Stripe's"],
    ['gh pr comment 4 -F=notes.md', `${notes}, line 3 holds what looks like a key of Stripe's`],
    ['gh gist create --desc x notes.md', `in this gist ${notes}, line 3 holds what looks like a key of Stripe's`],
    [`git push origin shop-1:${key}`, pushTexts.inName],
  ]
  for (const [command, place] of cases) {
    const engine = shop({ files: { [notes]: `one\ntwo\n${key}\n` }, answers: [pushTexts.yes] })
    const { deny } = await engine.call(command)
    expect([command, deny?.includes(place), engine.asked]).toEqual([command, true, []])
    keepsBack(engine, deny)
  }
})

test("a key right behind one of PowerShell's signs is seen as one behind a space is", async () => {
  for (const command of [
    `gh pr create --title x --body "The key:\`n${key}"`,
    `gh issue create --title x --body "The key:\`r\`n${key}"`,
    `gh issue comment 4 --body "The key:\`t${key}"`,
    `gh pr comment 4 --body @"\nThe key:\`n${key}\n"@`,
  ]) {
    const engine = shop({ tool: 'PowerShell' })
    const { deny } = await engine.call(command)
    expect([command, deny?.includes("holds what looks like a key of Stripe's")]).toEqual([command, true])
    keepsBack(engine, deny)
  }
})

test('a key in a commit goes out on the answer to its one question alone, and the next push asks again', async () => {
  const engine = shop({ log: `${clean}${leaking}`, answers: [pushTexts.yes, pushTexts.no, 'Ask Bea first.'] })
  const { call, asked, choices, made } = engine
  const before = [made.commitOf('main'), made.commitOf('shop-1')]
  expect((await call('git push')).deny).toBeNull()
  // The dialog opens with the first one marked.
  expect(choices).toEqual([['Do not publish', 'Publish it with the key']])
  expect(asked).toEqual([
    [
      "Claude is about to publish your work with Git (git push). It holds what looks like a secret key of Stripe's:",
      'shop/payments.js, line 14, in the commit 4c21e90',
      'Anyone who sees the project could use it, and deleting it later does not help. Publish it only if it is made up, meant to be public, or already replaced.',
      'If you do not publish, nothing goes out and your work stays on this computer.',
      'Should this push go out with the key in it?',
    ].join('\n\n'),
  ])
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
  const pasted = shop({ log: leaking, answers: [`No, ${key} is real.`] })
  keepsBack(pasted, (await pasted.call('git push')).deny)
})

test('the message of a tag that goes along is looked through, and that of one the place has already is not', async () => {
  const tag = { message: `v2\n\npays ${key}`, isThere: false }
  for (const command of ['git push --tags', 'git push origin v2', 'git push origin tag v2', 'git push origin tags/v2:refs/tags/v3']) {
    const engine = shop({ tag, answers: [pushTexts.no] })
    const { deny } = await engine.call(command)
    expect([command, deny]).toEqual([command, expect.stringContaining("the message of the tag v2, line 3 holds what looks like a key of Stripe's.")])
    keepsBack(engine, deny)
  }
  // `tag` names no branch, so that no other one is read.
  expect((await shop({ tag, answers: [pushTexts.no] }).call('git push origin tag v2')).look).toBe(`shop-1 ${known}`)
  const past = shop({ tag: { ...tag, isThere: true } })
  expect([(await past.call('git push --tags')).deny, past.asked]).toEqual([null, []])
})

test('a commit made while the question is open stays, whatever the answer was to', async () => {
  for (const command of ['git push', 'git push --all']) {
    const meanwhile = ['commit', '--allow-empty', '-m', 'later']
    const { deny } = await shop({ log: leaking, answers: [pushTexts.yes], meanwhile }).call(command)
    expect([command, deny?.includes(pushTexts.moved)]).toEqual([command, true])
  }
})

test("a check of orchestra's publishes nothing, and another agent goes on as the conversation does", async () => {
  const { call, asked } = shop({ log: leaking, answers: [pushTexts.yes] })
  for (const command of ['git push', 'gh pr create --title x --body y', 'gh issue comment 4 --body y'])
    expect([command, await call(command, 'Bash', 'a1')]).toEqual([command, { deny: pushTexts.byCheck, look: null }])
  expect([(await call('git status', 'Bash', 'a1')).deny, asked]).toEqual([null, []])
  expect([(await call('git push', 'Bash', 'a2')).deny, asked.length]).toEqual([null, 1])
})

test("a push of the commit on which the work stands waits for the project's own check, and one of another commit does not", async () => {
  const files = { '/shop/.claude/orchestra/config.json': '{"gate":"make check"}' }
  const engine = shop({ hasWork: true, files })
  const { call, made, record } = engine
  const waits = { deny: pushTexts.ungated(gateTexts.due('make check')), look: null }
  for (const command of ['git push', 'git push origin HEAD', 'git push --all']) expect([command, await call(command)]).toEqual([command, waits])
  expect((await call('git push fork main')).deny).toBeNull()
  engine.files.set(recordPath, JSON.stringify({ ...record(), gateAt: made.commitOf('shop-1') }))
  expect((await call('git push')).deny).toBeNull()
})

test('several keys are asked about in one question, with one line for each text and service that names every line', async () => {
  const aws = `AKIA${'ZQ7RW2LX'.repeat(2)}`
  const lines = Array.from({ length: 200 }, (_one, at) => adds('shop/payments.js', at + 1, at === 1 ? `'${aws}'` : key)).join('')
  const engine = shop({ log: shown('4c21e90', `pays\n\n${aws}`, lines), answers: [pushTexts.yes] })
  expect((await engine.call('git push')).deny).toBeNull()
  const but2 = [1, ...Array.from({ length: 197 }, (_one, at) => at + 3)].join(', ')
  expect([engine.choices, engine.logged]).toEqual([[[pushTexts.no, pushTexts.yes]], []])
  expect(engine.asked[0]?.split('\n\n').slice(0, 2)).toEqual([
    'Claude is about to publish your work with Git (git push). It holds what looks like 201 secret keys:',
    [
      'the message of the commit 4c21e90, line 3: AWS',
      `shop/payments.js, lines ${but2} and 200, in the commit 4c21e90: Stripe`,
      'shop/payments.js, line 2, in the commit 4c21e90: AWS',
    ].join('\n'),
  ])
})

test('keys in too many files for one question come in three, and the push goes out on the yes of the last alone', async () => {
  const names = Array.from({ length: 60 }, (_one, at) => `shop/payments-${String(at)}.js`)
  const log = shown('4c21e90', 'pays', names.map((name) => adds(name, 1, key)).join(''))
  const { next } = partTexts
  const { no, yes } = pushTexts
  const engine = shop({ log, answers: [next, next, yes] })
  expect((await engine.call('git push')).deny).toBeNull()
  expect(engine.choices).toEqual([[next, no], [next, no], [no, yes]])
  expect(engine.asked.filter((question) => question.length > 2000)).toEqual([])
  const named = engine.asked.flatMap((question) => question.split('\n').filter((line) => line.startsWith('shop/')))
  expect(named).toEqual(names.map((name) => `${name}, line 1, in the commit 4c21e90: Stripe`))
  expect(engine.logged).toEqual([])

  // Nobody has seen the whole list, whatever the answer says.
  for (const answers of [[no], [next, no], [next, 'Ask Bea first.'], [yes, yes, no]]) {
    const { deny } = await shop({ log, answers }).call('git push')
    expect([answers, deny]).toEqual([answers, expect.stringContaining('the person did not let this push go out')])
    expect(deny).toContain('and 40 more')
    expect([answers, deny?.includes('The person answered: "Ask Bea first."')]).toEqual([answers, answers.includes('Ask Bea first.')])
  }
})

test('where git gives no whole text the push is refused, and it is no fault', async () => {
  const { call } = shop({ logEnds: 128 })
  expect((await call('git push')).deny).toBe(pushTexts.unread)
})

test('past a fault what may publish is refused by its words alone, and nothing else is', () => {
  const refusal = (command: string, tool: 'Bash' | 'PowerShell' = 'Bash') => refuseUnread({ tool, tool_use_id: 'u1', command })
  for (const command of ['git push', 'cd /x && git push', 'git commit -am x; git push', 'gh pr create --title x --body y'])
    expect([command, refusal(command), refusal(command, 'PowerShell')]).toEqual([command, pushTexts.broke, pushTexts.broke])
  for (const command of ['git status', 'echo "git push"']) expect([command, refusal(command)]).toEqual([command, null])
})

test('a key is found in whichever commit it stands, however git hands the log on', async () => {
  for (const piece of [7, 300, 5000]) {
    const { deny } = await shop({ log: `${clean}${leaking}${clean}`, piece, answers: [pushTexts.no] }).call('git push')
    expect([piece, deny?.includes('in the commit 4c21e90')]).toEqual([piece, true])
  }
})

test('where the look breaks off no push runs, and every other command does', { timeoutMs: loadLimit }, async ($, on) => {
  const engine = makeCaller()
  answerFrom(engine, on)
  on('state.get', { plugin: 'orchestra', key: 'offered' }, () => ({ value: { value: true, version: 1 } }))
  on('session.cwd', () => ({ deny: 'planted' }))
  const ran: string[] = []
  on('tool.call', (_$, e) => (ran.push(String((e as { readonly command?: unknown }).command)), { result: 'done' }))
  expect((await $.tool.call({ tool: 'Bash', command: 'git push' })).deny).toBe(pushTexts.broke)
  expect((await $.tool.call({ tool: 'Bash', command: 'ls' })).result).toBe('done')
  expect(ran).toEqual(['ls'])
})

test('in a plain chat a push runs unread', async () => {
  const { call } = shop({ log: leaking, isOffered: false })
  expect(await call('git push')).toEqual({ deny: null, look: null })
})
