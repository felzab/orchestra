// The limit on searches: which commands are stopped once Claude Code moved them to the background at their time limit, and what is
// told of one. The dear mistake is to stop a command that does work, which would be cut in the middle.
import type { ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { limitSearch } from '../mod/events/search-limit.ts'
import { makeCaller } from './caller.ts'
import { standIn } from './engine.ts'

const output = { stdout: 'a.txt\n', stderr: '', interrupted: false }
const reached = { ...output, timedOutAfterMs: 10_000, backgroundTaskId: 'b7', backgroundOutputPath: '/tmp/b7.output' }
const told =
  'The command only reads and was stopped after 10 seconds, so its output is not complete. Read or search less, or give this one command more time with `timeout`.'

/** What the call of a command comes to, and each further call. The tool gives `result`, and Claude Code says `stopped` to a `TaskStop`. */
async function end(
  result: ToolCallResult,
  { stopped = { result: {} }, isOpen = true, ...fields }: { stopped?: ToolCallResult; isOpen?: boolean; tool?: string; command?: string } = {},
) {
  const calls: unknown[] = []
  const call = (input: unknown) => {
    calls.push(input)
    return Promise.resolve(stopped)
  }
  const $ = standIn(makeCaller(isOpen ? { work: {} } : {}).$, { tool: { call } })
  const e = { tool: 'Bash', tool_use_id: 'u1', command: 'tree', ...fields } as unknown as ToolCallInput
  const handed: ToolCallInput[] = []
  const answer = await limitSearch($, e, (given) => {
    handed.push(given)
    return Promise.resolve(result)
  })
  expect([handed.length, handed[0] === e]).toEqual([1, true])
  return { calls, answer }
}

/** Whether each command is stopped once it reached its limit, so that a failure names the command. */
const stopsOf = async (commands: readonly string[]) =>
  Promise.all(commands.map(async (command) => [command, (await end({ result: reached }, { command })).calls.length === 1]))

test('a command of which every part only reads or searches is stopped at its limit', async () => {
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
    // No walk through folders: such a loop got stuck behind its `head` once and ran on for eight and a half hours.
    'for f in $(git ls-tree -r --name-only main docs | grep md); do echo "$f"; git show main:$f | grep -n x; done | head -c 9',
    ...['ls -r', 'grep x a.txt', 'grep --include=*.r x a', 'git grep x', 'echo "grep -r x"', 'cat find.txt'],
  ]
  expect(await stopsOf(commands)).toEqual(commands.map((command) => [command, true]))
})

test('a server, a test run and any other command that does work run on', async () => {
  const commands = [
    ...['pnpm dev', 'node server.js', 'python -m http.server', 'pnpm test', 'npx vitest run | tail -5'],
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
    // One that cannot be read to its end.
    'find .; pnpm build "',
  ]
  expect(await stopsOf(commands)).toEqual(commands.map((command) => [command, false]))
})

test('a command that only reads and reached its limit is stopped, and the model reads what it printed and why it ended, no more', async () => {
  const stops = [{ tool: 'TaskStop', task_id: 'b7' }]
  expect(await end({ result: reached, ref: 3, text: 'It is running now' })).toEqual({
    calls: stops,
    answer: { result: { ...output, stderr: told } },
  })
  const inAgent = { ...reached, stderr: 'find: a: denied\n', backgroundEndsWithFinalResponse: true }
  expect(await end({ result: inAgent, context: ['a reminder'] })).toEqual({
    calls: stops,
    answer: { result: { ...output, stderr: `find: a: denied\n${told}` }, context: ['a reminder'] },
  })
})

test('every other end of the call, and one that could not be stopped, stays as Claude Code told it', async () => {
  const kept: readonly ToolCallResult[] = [
    // In time: both names stand there without a value.
    { result: { ...output, timedOutAfterMs: undefined, backgroundTaskId: undefined }, ref: 3 },
    // Started in the background on purpose or moved there by the person, and ended by Claude Code where it has no background.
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
  expect((await end(result, { stopped: { isError: true, result: undefined } })).answer === result).toBe(true)
  // In a plain chat, and of PowerShell
  for (const setting of [{ isOpen: false }, { tool: 'PowerShell' }]) expect((await end(result, setting)).calls).toEqual([])
})
