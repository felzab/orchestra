// The look before Claude publishes: which part of what would become public each call has looked through, what a key in it
// does, and what the person and Claude read then. What git prints of a commit is held to the real one in
// the five files `checks/git-*.check.ts`.
import type { EngineInterface, ProcessRunInit, ProcessSpawnRequest, ToolCallInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { logArgs, refForm } from '../mod/core/push-log.ts'
import { publishingIn } from '../mod/core/pushed.ts'
import { endAway } from '../mod/events/away.ts'
import { refuseUnread } from '../mod/events/push-check.ts'
import { answerAsk } from '../mod/events/questions.ts'
import { makeScope } from '../mod/events/session.ts'
import { answerShellCall } from '../mod/events/shell.ts'
import { answerCall } from '../mod/ops/do.ts'
import { settle } from '../mod/ops/settle.ts'
import { partTexts } from '../mod/text/long-question.ts'
import { pushTexts } from '../mod/text/push-check.ts'
import { agentFiles, broken, callOf, cutAt, data, inProject, logged, makeCaller, me, recorded, run, shownIn, worked } from './caller.ts'
import type { Given } from './engine.ts'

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
  readonly isOffered?: boolean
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
  const { answers, files = {}, log = clean, logEnds = 0, isOffered = true, tool: usual = 'Bash', tag, meanwhile } = setting
  const { temp } = setting
  const windows = temp === undefined ? {} : ({ platform: 'windows', env: { USERPROFILE: 'C:/Users/ada', TEMP: temp } } as const)
  const engine = inProject(makeCaller({ files: { ...worked(me).files, ...agentFiles('a1', 'CHECK'), ...files }, ...windows, ...(answers === undefined ? {} : { answers }) }))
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
    // In pieces that part a line and the sign between two commits, as a pipe hands them on.
    for (const text of log.match(/[^]{1,7}/g) ?? []) yield await Promise.resolve({ stream: 'stdout', text })
    return { code: logEnds, signal: null }
  }
  // The made-up git has no tags, so `v2` is answered for here. It stands on `shop-1`.
  const id = '7a9'.padEnd(40, '0')
  const process = {
    ...engine.$.process,
    spawn,
    run: async (argv: readonly string[], init?: ProcessRunInit) => {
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
  }
  const choices: string[][] = []
  // As Claude Code opens it, through the handler that holds a dialog back while the person is away.
  const ask = async (question: string, { options }: { readonly options: string[] }) => {
    const goOn = async () => {
      choices.push(options)
      if (meanwhile !== undefined) made.run('/shop', meanwhile)
      return { result: await engine.$.ui.ask(question, options) }
    }
    const e = { tool: 'AskUserQuestion', tool_use_id: 'u2', questions: [] } as unknown as ToolCallInput
    const { deny, result } = await answerAsk($, e, { ...run, goOn }, { plugin: 'orchestra@inline' })
    if (deny !== undefined) throw new Error(`orchestra: $.ui.ask: ${deny}`)
    return result
  }
  const agent = { list: () => Promise.resolve([{ id: 'a1', type: 'general-purpose' }]) }
  const $: EngineInterface = { ...engine.$, agent, process, ui: { ...engine.$.ui, ask } } as unknown as EngineInterface
  const call = async (command: string, tool = usual, agentId?: string) => {
    looks.length = 0
    let ran = 0
    const e = { tool, command, tool_use_id: 'u1', ...(agentId === undefined ? {} : { agentId }) } as unknown as ToolCallInput
    const goOn = () => ((ran += 1), Promise.resolve({ result: 'done' }))
    const { deny = null } = await answerShellCall($, e, { ...run, goOn })
    expect(ran).toBe(deny === null ? 1 : 0)
    return { deny, look: looks[0] ?? null }
  }
  return { ...engine, $, call, places, choices }
}

/** The command, what git's log is asked for, or `null`, and why the call is refused, or `null`. */
type Row = readonly [command: string, look: string | null, refusal: string | null]
const unread = 'the look for keys could not run'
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
  ['git push origin main; git push fork main', null, pushTexts.notAlone],
  ['git push origin main; function again { git push fork shop-1; }; again', null, pushTexts.notAlone],
  ['git push origin main; coproc git push fork shop-1', null, pushTexts.notAlone],
  ['cd /shop && cd src && git push', null, pushTexts.notAlone],
  ['git commit -m x; git push "', null, pushTexts.notAlone],
  ['git push --no-verify', null, pushTexts.skipsHooks],
  // What `gh` sends, where the text cannot be read
  ['gh pr create --base next --title x --body "$(cat <<\'EOF\'\nIt sells $5 bread.\nEOF\n)"', null, null],
  ['gh issue comment 4 --body "$(cat notes.md)"', null, pushTexts.notAlone],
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
    ['Set-Location src; git push', `shop-1 ${known}`, null],
    ['git add .; git push', null, pushTexts.notAlone],
    // A bracket of a call stands in its middle, and what is behind that is out of reach.
    ['gh pr create --title Shop --body (Get-Content notes.md -Raw)', null, unread],
    ["gh pr create --head (git branch --show-current) --title x --body 'y'", null, unread],
    ['git push origin (Get-Content branch.txt)', everything, null],
    ['git -C (Get-Location) push', null, pushTexts.notAlone],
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
  const onWindows = (command: string, tool: 'Bash' | 'PowerShell' = 'Bash') => publishingIn({ tool, command }, 'C:/shop')?.what
  expect(onWindows('git -C /d/bread push')).toMatchObject({ folder: 'd:/bread' })
  expect(onWindows('gh pr create -F /c/shop/notes.md')).toMatchObject({ files: ['c:/shop/notes.md'] })
  expect(onWindows('gh pr create -F /tmp/notes.md', 'PowerShell')).toMatchObject({ files: ['C:/tmp/notes.md'] })
})

test('on Windows the /tmp of Git Bash is the temp folder of the person', async () => {
  const { call } = shop({ temp: 'C:/Temp', files: { 'C:/Temp/fine.md': 'It sells bread.', 'C:/Temp/pays.md': key } })
  expect((await call('gh pr create --title x --body-file /tmp/fine.md')).deny).toBeNull()
  expect((await call('gh pr create --title x --body-file /tmp/pays.md')).deny).toContain('/tmp/pays.md, line 1 holds')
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

test('a text over the length GitHub takes for a pull request is refused, and one of just that length goes out', async () => {
  const { call } = shop({ files: { '/shop/long.md': 'a'.repeat(65_537), '/shop/just.md': '🍞'.repeat(65_536) } })
  expect((await call('gh pr create --title x --body-file long.md')).deny).toContain(pushTexts.tooLong)
  expect((await call('gh pr create --title x --body-file just.md')).deny).toBeNull()
})

test('a key in a commit goes out on the answer to its one question alone, and the next push asks again', async () => {
  const engine = shop({ log: `${clean}${leaking}`, answers: [pushTexts.yes, pushTexts.no, 'Ask Bea first.'] })
  const { call, asked, choices, state, made } = engine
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

test('a push that met a key while the person was away is kept for them, and asks them once they are back', async () => {
  const { files = {} } = worked(me)
  const record = `${data}/shop/work.json`
  const away = { ...(JSON.parse(files[record] ?? '') as object), away: { since: recorded.createdAt } }
  const engine = shop({ log: leaking, answers: [pushTexts.yes], files: { ...files, [record]: JSON.stringify(away) } })
  engine.state.set('heldWork', 'shop')
  const { deny } = await engine.call('git push')
  expect([deny?.includes('enter it with `settle` as a question to them'), engine.asked]).toEqual([true, []])
  keepsBack(engine, deny)
  const text = 'May the push go out with the key in shop/payments.js?'
  const entry = { kind: 'question', text, holder: 'person', options: ['No', 'Yes'], recommended: 'No' }
  const registry = { operations: [settle(engine.$)] }
  const settled = await answerCall(engine.$, registry, callOf('settle', 'coordinator', { open: [entry] }), run)
  expect(settled).toMatchObject({ exitCode: 0 })
  expect(await endAway(engine.$, await makeScope(engine.$, run))).toContain('1 question waits for you')
  expect([(await engine.call('git push')).deny, engine.asked.length]).toEqual([null, 1])
})

test('the message of a tag that goes along is looked through, and that of one the place has already is not', async () => {
  const tag = { message: `v2\n\npays ${key}`, isThere: false }
  for (const command of ['git push --tags', 'git push origin v2', 'git push origin tags/v2:refs/tags/v3']) {
    const engine = shop({ tag, answers: [pushTexts.no] })
    const { deny } = await engine.call(command)
    expect([command, deny]).toEqual([command, expect.stringContaining("the message of the tag v2, line 3 holds what looks like a key of Stripe's.")])
    keepsBack(engine, deny)
  }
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

test('the person is asked about no push that an agent makes, since that is refused in any case', async () => {
  const { call, asked } = shop({ log: leaking, answers: [pushTexts.yes] })
  const { deny } = await call('git push', 'Bash', 'a1')
  expect([deny?.includes('"git push" publishes work, which an agent never does'), asked]).toEqual([true, []])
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

test('where git gives no whole text the push is refused with what is ready, and nothing of it is a fault', async () => {
  const { call, made } = shop({ log: clean, logEnds: 128, tag: { message: '', isThere: false } })
  for (const [command, ready] of [
    ['git push', 'the branch shop-1 with 1 commit.'],
    // Not the one that is checked out
    ['git push fork main', 'the branch main with 1 commit.'],
    ['git push fork main shop-1', '2 commits.'],
    ['git push fork v2', 'the tag v2 with 2 commits.'],
    [`git push fork ${made.commitOf('main') ?? ''}:refs/heads/old`, '1 commit.'],
  ] as const) {
    const { deny } = await call(command)
    expect(deny).toContain(unread)
    expect(deny).toContain(`Ready to publish: ${ready}`)
  }
  made.run('/shop', ['push', 'origin', 'shop-1'])
  expect((await call('git push origin v2')).deny).toContain('Ready to publish: the tag v2, whose commits are published already.')
  expect((await call('git status')).deny).toBeNull()
})

test('past a fault a push is refused whatever becomes of the record of the fault, and nothing else is', async () => {
  const { $ } = shop()
  const call = (command: string) => ({ tool: 'Bash', command })
  const never = new Promise(() => undefined)
  const [thrown, late] = [{ kind: 'throw' }, { kind: 'timeout' }] as const
  for (const recorded of [broken(), never])
    expect(await refuseUnread($, call('git push'), recorded, thrown)).toContain(unread)
  const mute = { ...$, state: { ...$.state, get: broken }, clock: { ...$.clock, sleep: broken } } as unknown as EngineInterface
  expect(await refuseUnread(mute, call('git push'), never, thrown)).toContain(unread)
  expect(await refuseUnread($, call('git status'), never, thrown)).toBeNull()
  expect(await refuseUnread(shop({ isOffered: false }).$, call('git push'), never, thrown)).toBeNull()
  // Out of its time it says what helps then.
  const stuck = { kind: 'throw', message: 'no answer to a heartbeat within 20000ms: the hooks worker is wedged' } as const
  for (const failure of [late, stuck])
    expect(await refuseUnread($, call('git push'), never, failure)).toContain(pushTexts.tooLarge(null))
  expect(await refuseUnread($, call('gh pr create --title x --body y'), never, late)).toContain(unread)
})

test('in a plain chat a push runs unread', async () => {
  const { call } = shop({ log: leaking, isOffered: false })
  expect(await call('git push')).toEqual({ deny: null, look: null })
})

/** What the person was shown beside the answers. */
const toldOf = (engine: ReturnType<typeof shop>): string => shownIn(engine).join('\n')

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
    expect([command, toldOf(engine)]).toEqual([command, expect.stringContaining('ended with 1')])
    expect(toldOf(engine)).not.toContain('Nothing was published')
    expect([command, (await engine.call(command)).deny === null]).toEqual([command, false])
    engine.gated(0)
    expect([command, (await engine.call(command)).deny]).toEqual([command, null])
  }
  // An older commit of it, as where a push is too large to be looked through in one go
  const older = live()
  older.gated(0)
  expect((await older.call('git push origin main:refs/heads/shop-1')).deny).toContain('has not run')
  older.state.set('passOnce', 'it goes out in parts')
  expect((await older.call('git push origin main:refs/heads/shop-1')).deny).toBeNull()
  expect(toldOf(older)).toContain('has not run')
  expect(toldOf(older)).not.toContain('Nothing was published')
  // Neither sends that branch.
  for (const command of ['git push origin main', 'git push --tags']) {
    expect([command, (await live().call(command)).deny]).toEqual([command, null])
  }
})
