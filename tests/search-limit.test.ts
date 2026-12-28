// The time limit on a search: which commands get it, and what is told of one that reached it. The dear mistake is a limit
// on a command that does work, which would be cut in the middle. Whether a call is judged at all is held by
// own-calls.test.ts.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { limitSearch } from '../mod/events/search-limit.ts'
import { makeScope } from '../mod/events/session.ts'
import { answerShellCall } from '../mod/events/shell.ts'
import { data, makeCaller, me, run, worked } from './caller.ts'

/** The call with `limitSearch` asked, where the person's file of settings holds this. */
async function limit(fields: Record<string, unknown>, settings: Record<string, unknown> = {}) {
  const { $ } = makeCaller({
    files: { ...worked(me).files, [`${data}/my-settings.json`]: JSON.stringify(settings) },
  })
  const e = { tool: 'Bash', tool_use_id: 'u1', description: 'Look', ...fields } as unknown as ToolCallInput
  return { e, limited: await limitSearch($, await makeScope($, run), e) }
}

/** What each command gets as its limit where that is set to 10 seconds, so that a failure names the command. */
const limitsOf = (commands: readonly string[]) =>
  Promise.all(
    commands.map(async (command) => {
      const { limited } = await limit({ command }, { searchTimeLimitSeconds: 10 })
      return [command, (limited as { timeout?: number } | null)?.timeout ?? null]
    }),
  )

test('a search gets the limit the person set as its own, and nothing of the call changes where Claude Code gives it that one', async () => {
  const command = 'cd \'my src\' &&  grep -r "a  b" . | sort \\\n | head -3'
  const { e, limited } = await limit({ command }, { searchTimeLimitSeconds: 10 })
  expect(limited).toEqual({ ...e, timeout: 10_000 })
  for (const settings of [{}, { searchTimeLimitSeconds: 120 }]) {
    const given = await limit({ command }, settings)
    expect(given.limited).toBe(given.e)
  }
})

test('every program that walks through folders is a search, also beside another and before what only reads', async () => {
  const commands = [
    ...['grep -r x .', 'grep -nri x', 'grep x . -R', 'grep --recursive x', 'grep --dereference-recursive x'],
    ...['rg x', 'rg --files', 'find . -name a', 'du -sh .', 'tree'],
    ...['ls -R', 'ls -laR src', 'ls --recursive', '/usr/bin/find .', "'C:\\tools\\rg.exe' x", 'LC_ALL=C grep -r x .'],
    ...['find a; rg b || true', 'printf "%s" a && du b', 'echo "$(find . | wc -l) files"', '(find a; find b) > c 2>&1'],
    // A redirect that changes no file.
    ...['cd src 2>/dev/null && rg x', 'rg x || echo none >&2'],
    'find . | grep a | rg b | cut -c1 | tr a b | uniq | tail -1 | cat',
    // What only reads, on its own and by a name in a folder.
    ...['cat a; grep -r x .', 'ls src && rg x', "sed -n '1,9p' a; find .", 'date; pwd; stat a; wc -l a; du .'],
    ...['test -d src && find src', '[ -f a ] && rg x', 'grep x a; tail -3 b; tail -n 5 fF; sort -k2 a; head a; find .'],
    ...["find . | sed 's/a/b/' > list", 'find . | sort -o list', 'wc -l $(find . -name a)'],
    ...['git status --short; rg x', 'git -C src log -3 && find .', 'git branch --show-current; git branch -a; rg x'],
  ]
  expect(await limitsOf(commands)).toEqual(commands.map((command) => [command, 10_000]))
})

test('a command that does other work or walks through nothing is left as it is', async () => {
  const commands = [
    // Work beside the search, before and behind it.
    ...['pnpm build && grep -r x dist', 'sleep 15; find .', '(sleep 15; echo failed) | rg failed'],
    ...["find . -name '*.ts' && sleep 15", 'grep -rl x . && pnpm build', 'cat a; pnpm test; rg x'],
    // An edit beside the search.
    ...['grep -rq x . || echo x >> a', 'find .; printf a >& b', "sed -i 's/a/b/' a; rg x", 'find .; sed -ni p a'],
    ...['sed --in-place=.old p a; rg x', 'cat a > b; rg x', "cat > a <<'E'\nx\nE\nrg x", 'sort -o a a; find .'],
    ...['find . | sed -i p a', 'ls > a; find .'],
    // Git that writes.
    ...['git add . && rg x', 'git commit -m a; find .', 'git -C src fetch; rg x', 'rg x; git checkout main'],
    ...['git branch new; rg x', 'git branch -D old; rg x', 'rg x; git stash', 'git log > a; rg x'],
    // A search whose finds are handed on.
    ...['find . | xargs rm', "eslint $(find src -name '*.ts')", 'find . | while read f; do rm "$f"; done'],
    ...['-exec rm {} \\;', '-execdir rm {} +', '-ok rm {} \\;', '-okdir rm {} \\;', '-delete'].map(
      (work) => `find . ${work}`,
    ),
    // A wait for what is still to be written.
    ...['tail -f a | rg x', 'tail -F a | rg -m1 x', 'tail -n 5 -f a | rg x', 'tail -5f a | rg x', 'tail -qF a | rg x'],
    ...['tail --follow a | rg x', 'tail --follow=name a | rg x'],
    // A limit of the command's own.
    'timeout 5 grep -r x .',
    // No walk through folders.
    ...['ls -r', 'grep x a.txt', 'grep --include=*.r x a'],
    ...['git grep x', 'echo "grep -r x"', 'cat find.txt'],
    // One that cannot be read to its end.
    'find .; pnpm build "',
  ]
  expect(await limitsOf(commands)).toEqual(commands.map((command) => [command, null]))
})

test('a call with a limit of its own, in the background or of PowerShell is left as it is', async () => {
  for (const fields of [
    { command: 'find .', timeout: 5000 },
    { command: 'find .', run_in_background: true },
    { command: 'tree', tool: 'PowerShell' },
  ]) {
    expect([fields, (await limit(fields)).limited]).toEqual([fields, null])
  }
})

/**
 * What a call of a search comes to through the handler of a shell, with the entry at `seconds`: the limit the tool was handed, each
 * further call, and the answer. The tool gives `result`, and Claude Code says `stopped` to a `TaskStop`. `mode` is its
 * permission mode.
 */
async function end(result: ToolCallResult, stopped: ToolCallResult = { result: {} }, mode = 'default', seconds = 10) {
  const engine = makeCaller({
    files: { ...worked(me).files, [`${data}/my-settings.json`]: JSON.stringify({ searchTimeLimitSeconds: seconds }) },
  })
  engine.state.set('offered', true)
  engine.state.set('heldWork', 'shop')
  engine.state.set('mode', mode)
  const calls: unknown[] = []
  const call = (input: unknown) => {
    calls.push(input)
    return Promise.resolve(stopped)
  }
  const $ = { ...engine.$, tool: { ...engine.$.tool, call } } as unknown as EngineInterface
  const e = { tool: 'Bash', tool_use_id: 'u1', command: 'tree' } as unknown as ToolCallInput
  let timeout: unknown
  const goOn = (given: ToolCallInput) => {
    ;({ timeout } = given as { timeout?: unknown })
    return Promise.resolve(result)
  }
  const answer = await answerShellCall($, e, { ...run, goOn })
  return { timeout, calls, answer }
}

const output = { stdout: 'a.txt\n', stderr: '', interrupted: false }
const reached = { ...output, timedOutAfterMs: 10_000, backgroundTaskId: 'b7', backgroundOutputPath: '/tmp/b7.output' }
const told =
  'The search was stopped after 10 seconds, so what it found is not complete. Search fewer folders, or give this one search more time with `timeout`. The setting `searchTimeLimitSeconds` changes the limit for every search, but not in auto or plan mode.'

test('a search that reached its limit is stopped, and the model reads what it printed and why it ended, no more', async () => {
  const stops = [{ tool: 'TaskStop', task_id: 'b7' }]
  expect(await end({ result: reached, ref: 3, text: 'It is running now' })).toEqual({
    timeout: 10_000,
    calls: stops,
    answer: { result: { ...output, stderr: told } },
  })
  const inAgent = { ...reached, stderr: 'find: a: denied\n', backgroundEndsWithFinalResponse: true }
  expect(await end({ result: inAgent, context: ['a reminder'] })).toEqual({
    timeout: 10_000,
    calls: stops,
    answer: { result: { ...output, stderr: `find: a: denied\n${told}` }, context: ['a reminder'] },
  })
})

test("a search that goes on as it came and reached Claude Code's own limit is stopped and told of too", async () => {
  // In auto and plan mode the call is never changed, and with the entry at 120 nowhere.
  for (const [mode, seconds] of [
    ['auto', 10],
    ['plan', 10],
    ['default', 120],
  ] as const) {
    const { timeout, calls, answer } = await end({ result: { ...reached, timedOutAfterMs: 120_000 } }, undefined, mode, seconds)
    expect([mode, timeout, calls]).toEqual([mode, undefined, [{ tool: 'TaskStop', task_id: 'b7' }]])
    expect([mode, answer]).toEqual([mode, { result: { ...output, stderr: told.replace('10 seconds', '120 seconds') } }])
  }
})

test('every other end of the call, and one whose search could not be stopped, stays as Claude Code told it', async () => {
  const kept: readonly ToolCallResult[] = [
    // In time: both names stand there without a value.
    { result: { ...output, timedOutAfterMs: undefined, backgroundTaskId: undefined }, ref: 3 },
    // Moved to the background by the person, and ended by Claude Code where it has no background.
    { result: { ...output, backgroundTaskId: 'b7' }, ref: 3 },
    { result: { ...output, timedOutAfterMs: 10_000 }, ref: 3 },
    { deny: 'not allowed' },
    { isError: true, result: undefined, text: 'Exit code 2', ref: 3 },
  ]
  for (const result of kept) {
    const { calls, answer } = await end(result)
    expect([result, calls, answer === result]).toEqual([result, [], true])
  }
  const result: ToolCallResult = { result: reached, ref: 3 }
  expect((await end(result, { isError: true, result: undefined })).answer === result).toBe(true)
})
