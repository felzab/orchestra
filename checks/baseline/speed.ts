// Measures the time a plugin adds to each tool call of one fixed session, with the plugin on and off in turn:
// node checks/baseline/speed.ts <claude program> <plugin folder> <new folder> [--pairs 5] [--rounds 10] [--open]
//
// The server of `scripts/stand-in.ts` asks for the same calls in every run: a round is Read, Edit, Write, Bash (reads only)
// and Bash (writes). It uses no account and no usage. A call's time runs from the answer that asks for it to the arrival of
// the request that carries its result, so it holds the tool, its hooks and Claude Code's own work, and no model time. The
// plugin's share is "on" less "off".
// `--open` measures with a work open, the state people work in, since orchestra does nearly nothing without one. Before each
// timed run another one, whose time is in no figure, opens a work by a typed command, and the timed run goes on with that
// conversation. The opening has the plugin on both sides, so the timed runs differ by the plugin alone.
// The first pair warms the caches and is not counted. It ends with 1 where a call failed, a run held the wrong plugins, or
// with `--open` its conversation had no session open.
// The folder must not exist yet and must lie outside every checkout.

import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { text } from 'node:stream/consumers'
import { parseArgs } from 'node:util'
import { type Call, standIn } from '../../scripts/stand-in.ts'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { pairs: { type: 'string', default: '5' }, rounds: { type: 'string', default: '10' }, open: { type: 'boolean', default: false } },
})
const [program = '', plugin = '', folder = ''] = positionals
const [pairs, rounds] = [Number(values.pairs), Number(values.rounds)]
if (positionals.length !== 3 || !(pairs >= 1) || !(rounds >= 1)) {
  console.error('usage: speed.ts <claude program> <plugin folder> <new folder> [--pairs 5] [--rounds 10] [--open]')
  process.exit(64)
}
const base = resolve(folder)
const withPlugin = ['--plugin-dir', resolve(plugin)]

interface Step extends Call {
  readonly kind: string
}

/** The calls of a session in this folder. */
function planSteps(work: string): readonly Step[] {
  const notes = join(work, 'notes.txt')
  return Array.from({ length: rounds }, (_, at) => String(at).padStart(2, '0')).flatMap((round) => [
    { kind: 'Read', tool: 'Read', input: { file_path: notes } },
    { kind: 'Edit', tool: 'Edit', input: { file_path: notes, old_string: `line ${round}.`, new_string: `line ${round}, edited.` } },
    { kind: 'Write', tool: 'Write', input: { file_path: join(work, `new-${round}.txt`), content: `file ${round}\n`.repeat(20) } },
    { kind: 'Bash, reads', tool: 'Bash', input: { command: 'git status --short', description: 'Show the changed files' } },
    { kind: 'Bash, writes', tool: 'Bash', input: { command: `echo ${round} >> log.txt`, description: 'Add a line to the log' } },
  ])
}

const mean = (all: readonly number[]): number => all.reduce((sum, one) => sum + one, 0) / all.length

/** The middle one, or the mean of the two in the middle. */
function median(all: readonly number[]): number {
  const sorted = all.toSorted((a, b) => a - b)
  return mean(sorted.slice(Math.ceil(sorted.length / 2) - 1, Math.floor(sorted.length / 2) + 1))
}

type Times = Readonly<Record<string, number>>

/** Runs one session in a repository of its own and gives its times in milliseconds. */
async function run(name: string, isOn: boolean): Promise<Times> {
  const work = join(base, name)
  const steps = planSteps(work)
  const came: number[] = []
  const sent: number[] = []
  const failed = new Set<string>()
  const server = await standIn(base, ({ answered, cameAt }) => {
    const at = answered.length
    came[at] ??= cameAt
    for (const { id, isError } of answered) if (isError) failed.add(id)
    sent[at] = performance.now()
    return Promise.resolve(steps[at] ?? 'Done.')
  })
  // Orchestra reads every work there as a session starts, so in a shared folder each run would start later.
  const data = join(base, 'data', name)
  const env = { ...server.env, DISABLE_AUTOUPDATER: '1', XDG_DATA_HOME: data, XDG_CACHE_HOME: join(base, 'cache') }
  const claude = async (...words: readonly string[]) => {
    const flags = ['--permission-mode', 'acceptEdits', '--allowedTools', 'Read,Edit,Write,Bash']
    const child = spawn(program, ['-p', ...words, ...flags], { cwd: work, env, stdio: ['ignore', 'pipe', 'inherit'] })
    const [said, [code]] = await Promise.all([text(child.stdout), once(child, 'close') as Promise<unknown[]>])
    return { said, code }
  }

  mkdirSync(work)
  writeFileSync(join(work, 'notes.txt'), Array.from({ length: 100 }, (_, at) => `line ${String(at).padStart(2, '0')}.\n`).join(''))
  for (const words of ['init -q -b main', 'add .', 'commit -q -m start', 'switch -q -c work']) execFileSync('git', words.split(' '), { cwd: work, env })
  const conversation = randomUUID()
  if (values.open) {
    const opened = await claude(`/orchestra:do open work=speed kind=build request='["Run the script."]'`, '--session-id', conversation, ...withPlugin)
    const held = join(data, 'orchestra/held')
    const holders = (existsSync(held) ? readdirSync(held) : []).map((file) => (JSON.parse(readFileSync(join(held, file), 'utf8')) as { conversation: string }).conversation)
    if (opened.code !== 0 || !holders.includes(conversation)) throw new Error(`${name}: no work was opened: exit ${String(opened.code)}, ${opened.said}`)
  }
  const began = performance.now()
  const { said, code } = await claude('Run the script.', values.open ? '--resume' : '--session-id', conversation, '--output-format', 'stream-json', '--verbose', ...(isOn ? withPlugin : []))
  const ended = performance.now()
  server.close()

  const init = said
    .split('\n')
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line) as { subtype?: string; plugins?: readonly { readonly name: string }[] })
    .find(({ subtype }) => subtype === 'init')
  // Claude Code lists its own built-in plugins on both sides.
  const plugins = init?.plugins?.map((each) => each.name)
  if (code !== 0 || failed.size > 0 || plugins?.includes('orchestra') !== isOn || came.length !== steps.length + 1) {
    throw new Error(`${name}: exit ${String(code)}, ${String(came.length)} requests, plugins ${String(plugins)}, failed ${[...failed].join(', ')}`)
  }
  const [first = 0, ...others] = came
  const calls = others.map((time, at) => time - (sent[at] ?? 0))
  return {
    call: mean(calls),
    ...Object.fromEntries(steps.map(({ kind }) => [kind, mean(calls.filter((_, at) => steps[at]?.kind === kind))])),
    start: first - began,
    end: ended - (sent.at(-1) ?? 0),
    whole: ended - began,
  }
}

// Asked before the folder is made, so that a wrong program leaves none behind.
const version = execFileSync(program, ['--version'], { encoding: 'utf8' }).trim()
mkdirSync(base)
console.log(`${version}; ${process.platform}; Node ${process.versions.node}; ${String(5 * rounds)} calls a run; ${values.open ? 'a work' : 'no work'} open`)
const counted: { readonly on: Times; readonly off: Times }[] = []
for (let at = 0; at <= pairs; at += 1) {
  const pair = { on: await run(`${String(at)}-on`, true), off: await run(`${String(at)}-off`, false) }
  appendFileSync(join(base, 'pairs.jsonl'), `${JSON.stringify({ pair: at, ...pair })}\n`)
  if (at > 0) counted.push(pair)
}

/** What a figure is with the plugin and without it, in each pair. */
const sides = Object.keys(counted[0]?.on ?? {}).map((name) => ({ name, both: counted.map(({ on, off }) => [on[name] ?? 0, off[name] ?? 0] as const) }))
for (const at of counted.keys()) {
  console.log(`pair ${String(at + 1)}, ms, on/off: ${sides.map(({ name, both }) => `${name} ${(both[at] ?? []).map((time) => time.toFixed()).join('/')}`).join('; ')}`)
}
console.log('added by the plugin, ms: median (lowest to highest) over the pairs; ratio on/off the same way')
const spread = (all: readonly number[], digits: number) => `${median(all).toFixed(digits)} (${Math.min(...all).toFixed(digits)} to ${Math.max(...all).toFixed(digits)})`
for (const { name, both } of sides) {
  console.log(`  ${name}: ${spread(both.map(([on, off]) => on - off), 1)}; ${spread(both.map(([on, off]) => on / off), 2)}`)
}
