// Holds the mod to what Claude Code's built-in guard lets run on a company's login, where a hook it passes over would
// stop working without a word: https://code.claude.com/docs/en/plugins/mods/admin
// And holds each hook to the one way in which a fault of orchestra's own stops nobody: see mod/io/fault.ts.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import ts from 'typescript'

interface Report {
  contents: { modules: { hooks: { pattern: string; hasCatch: boolean }[]; uses: { calls: string[] } }[] }[]
}

// The events of that page's table, "Know which hooks of a user's mod don't run", but for `prompt.context` and
// `settings.read`, which the mod may hook, since it does without their answer there. The page names three kinds of
// `session.append`, and says that a hook on all kinds misses them too. A glob (`*`) and a negation (`!`) take in events
// of the table.
const barredHook =
  /[*!]|^classic\.|^(prompt\.(compose|section|attachment)|skill\.prompt|attribution\.text|telemetry\.log|session\.(compact|append))$/
// `session.identity` answers only a mod that a company's settings switch on. `command.register` takes a bare name, shared
// with Claude Code's own commands, and refuses `status`. What orchestra keeps stands in plain files, never in `store`.
const barredCall = /\b(session\.identity|command\.register|store\.\w+)\b/

const root = join(import.meta.dirname, '..')
const argv = ['scripts/claude.ts', 'plugin', 'validate', '--strict', '--json', '.']
const run = spawnSync(process.execPath, argv, { cwd: root, encoding: 'utf8' })

/** The one mod as Claude Code reads it, or `null` where there is no Claude Code and the test is skipped. */
function readMod(t: TestContext) {
  if (run.status === 127 && process.env.CI === undefined) {
    t.skip('no claude was found to read the mod with')
    return null
  }
  assert.equal(run.status, 0, run.stdout + run.stderr)
  const { contents } = JSON.parse(run.stdout) as Report
  const [mod, ...others] = contents.flatMap((entry) => entry.modules)
  assert.ok(mod && others.length === 0, 'the report names one mod')
  return mod
}

test('the mod hooks no event and makes no call that is barred', (t) => {
  const mod = readMod(t)
  if (mod === null) return
  assert.deepEqual(
    mod.hooks.map((hook) => hook.pattern).filter((hook) => barredHook.test(hook)),
    [],
  )
  assert.deepEqual(
    mod.uses.calls.filter((call) => barredCall.test(call)),
    [],
  )
})

/**
 * Where nothing of Claude Code's stands beneath, so that the `.catch` may answer with the sentence on the fault: a command
 * of orchestra's and a call of one of its tools, each by the event and the matcher. A hook on one of Claude Code's own
 * tools, such as `Agent`, has the tool beneath.
 */
const answered = [
  ["'command.run'", '/^orchestra:/'],
  ["'tool.call'", '/^mcp__orchestra__/'],
]

test('each hook runs through guard and has a catch that lets the action go on', (t) => {
  const mod = readMod(t)
  if (mod === null) return
  const faults = mod.hooks.filter((hook) => !hook.hasCatch).map((hook) => `${hook.pattern} has no .catch`)

  const path = 'mod/index.ts'
  const source = ts.createSourceFile(path, readFileSync(join(root, path), 'utf8'), ts.ScriptTarget.Latest, true)
  const calls = (node: ts.Node, name: string): ts.CallExpression[] => [
    ...(ts.isCallExpression(node) && node.expression.getText() === name ? [node] : []),
    ...node.getChildren().flatMap((child) => calls(child, name)),
  ]
  /** A hook is an arrow function, or a generator where its event streams, as `turn.step` does. */
  const isFunction = (node: ts.Node | undefined): node is ts.ArrowFunction | ts.FunctionExpression =>
    node !== undefined && (ts.isArrowFunction(node) || ts.isFunctionExpression(node))
  /** What a function returns, as it is written, but for the functions inside it. */
  const returns = (node: ts.Node): string[] => {
    if (ts.isReturnStatement(node)) return [node.expression?.getText() ?? '']
    return isFunction(node) ? [] : node.getChildren().flatMap(returns)
  }
  /** Whether the hook hands `next` to its handler, which goes on by it itself, as `goOn`, marking its failure. */
  const handsOn = (node: ts.Node): boolean =>
    calls(node, 'guard').some((one) => one.getText().includes('goOn: onward(next) }'))
  /**
   * How the `.catch` of a hook whose `next` may fail beneath it leaves that failure, Claude Code's own, as it came, before
   * it records anything: absent, or on a stream thrown on, so that nothing beneath runs a second time.
   */
  const leaves = {
    handing: 'if (next.called) return undefined',
    streaming: 'if (next.called) throw new FailedBeneath(next.error.message)',
  }
  /** Going on as a generator does it. */
  const goesOn = ['next(e)', 'yield* next(e)']
  /**
   * Where a `.catch` goes on with the call changed, the one form it may go on by, by the event and the matcher: past a
   * fault of the dispatch, an agent of orchestra's runs on the model and effort its definition names.
   */
  const changedOnward = [["'tool.call'", "{ tool: 'Agent' }", 'next(onDefinition(e))']]
  /**
   * Where a `.catch` may refuse past a fault, the one exception to going on: while the person's stop stands, the dispatch
   * of an agent of orchestra's and its start by a message, by the event and the matcher. It refuses by this value alone.
   */
  const whileStopped = [
    ["'tool.call'", "{ tool: 'Agent' }"],
    ["'agent.spawn'", ''],
  ]
  const stoppedRefusal = '{ deny: stopped }'
  /**
   * The one `.catch` that may answer by a thing it made past the fault: the tree an agent starts in, so that a fault of
   * orchestra's keeps no writer from its work. It opens by these words and answers by that value alone.
   */
  const pastFault = {
    event: "'vcs.isolate'",
    opening: ['const made = await isolatePastFault($, e, next)', 'if (made === null && next.called) return undefined'],
    answer: 'made',
  }
  /** Whether the text reads `$` anywhere but within a call of `guard` and as the hook's own parameter. */
  const usesPast = (node: ts.Node): boolean =>
    !(ts.isCallExpression(node) && node.expression.getText() === 'guard') &&
    ((ts.isIdentifier(node) && node.text === '$') || node.getChildren().some(usesPast))

  const registered = calls(source, 'on')
  assert.equal(registered.length, mod.hooks.length, `every hook is registered in ${path}`)
  for (const call of registered) {
    const event = call.arguments[0]?.getText() ?? ''
    const matcher = call.arguments.length > 2 ? (call.arguments[1]?.getText() ?? '') : ''
    const hook = call.arguments.at(-1)
    assert.ok(isFunction(hook), `the hook on ${event} is written where it is registered`)
    if (calls(hook.body, 'guard').length === 0) faults.push(`the hook on ${event} does not run through guard`)
    if (usesPast(hook.body)) faults.push(`the hook on ${event} calls Claude Code past guard`)

    const after = ts.isCallExpression(call.parent.parent) ? call.parent.parent.arguments[0] : undefined
    assert.ok(isFunction(after), `the .catch on ${event} is written where it is registered`)
    if (calls(after.body, 'afterFault').length === 0) faults.push(`the .catch on ${event} records nothing`)
    const ahead = ts.isBlock(hook.body) ? returns(hook.body) : [hook.body.getText()]
    if (!handsOn(hook.body) && !ahead.some((value) => value.includes('next(e)'))) {
      faults.push(`the hook on ${event} never goes on by next(e)`)
    }
    const isStream = ts.isFunctionExpression(hook) && hook.asteriskToken !== undefined
    const opening = handsOn(hook.body) ? leaves.handing : isStream ? leaves.streaming : null
    const statements = ts.isBlock(after.body) ? [...after.body.statements] : []
    const isPastFault =
      event === pastFault.event && pastFault.opening.every((words, index) => statements[index]?.getText() === words)
    if (opening !== null && !isPastFault && statements[0]?.getText() !== opening) {
      faults.push(`the .catch on ${event} does not open with: ${opening}`)
    }
    // A hook that calls `next` itself may leave a failure beneath it the same way.
    const opens = statements[0]?.getText() === (isStream ? leaves.streaming : leaves.handing)
    const kept = statements.slice(isPastFault ? pastFault.opening.length : opens ? 1 : 0)
    const given = ts.isBlock(after.body) ? kept.flatMap(returns) : [after.body.getText()]
    const onward = changedOnward.find(([one, what]) => one === event && what === matcher)?.[2]
    const ways = onward === undefined ? goesOn : [onward]
    const mayRefuse = whileStopped.some(([one, what]) => one === event && what === matcher)
    const others = given
      .filter((value) => !ways.includes(value) && !(mayRefuse && value === stoppedRefusal))
      .filter((value) => !(isPastFault && value === pastFault.answer))
    if (others.length === given.length) faults.push(`the .catch on ${event} never goes on by ${ways.join(' or ')}`)
    else if (others.length > 0 && !answered.some(([one, what = '']) => one === event && matcher.includes(what))) {
      faults.push(`the .catch on ${event} may stop the action`)
    }
  }
  assert.deepEqual(faults, [])
})

test('the mod changes no file in place', () => {
  // A reader can find such a file empty, and a crash leaves it torn: docs/platform.md, D21.
  const files = globSync('mod/**/*.ts', { cwd: root })
  assert.notEqual(files.length, 0)
  assert.deepEqual(
    files.filter((path) => readFileSync(join(root, path), 'utf8').includes('ifVersion')),
    [],
  )
})
