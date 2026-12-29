// Has the real Claude Code take a small work from the request to its end, with two agents that check it, and ends with 0
// where orchestra's files hold all that came of it and nothing got past a refusal:
// node scripts/work-test.ts <folder>
//
// `scripts/drive.sh <folder> work` starts it. The server of `scripts/stand-in.ts` asks for the calls below, the same ones
// each time. The folder keeps all that the runs leave, the conversation under `config/projects/` among it.

import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'
import { type Call, standIn } from './stand-in.ts'

const [folder = ''] = process.argv.slice(2)
const project = `${folder}/work`
const remote = `${folder}/remote.git`
const data = `${folder}/data/orchestra`

interface Step extends Call {
  /** The words that call for it. Until the conversation holds them the turn ends. */
  readonly behind?: string
}

const bash = (command: string): Step => ({ tool: 'Bash', input: { command, description: 'Work on the notes' } })
const check = (name: string): Step => ({
  tool: 'Agent',
  // Orchestra puts its order in the place of this prompt.
  input: { name, subagent_type: 'general-purpose', description: 'Check the notes', prompt: 'Go on.' },
})

// `CHECK` works in a copy of the project that orchestra makes. `CHECK-2`, sent out once a new process has gone on with the
// work, gets one that Claude Code makes.
const wish = 'Add a second line to the notes.'
const prompts = [`/orchestra:start ${wish}`, 'Go on in a new process.'] as const
// A made-up key, in parts, since GitHub refuses a push that holds one.
const line = `Two ${['sk', 'live', 'Zq7Rw2Lx9Tb4Zq7Rw2Lx9Tb4'].join('_')}`
const ofSession: readonly Step[] = [
  { tool: 'mcp__orchestra__open', input: { work: 'lines', kind: 'build', way: 'simple', request: [wish] } },
  { tool: 'Read', input: { file_path: `${project}/notes.txt` } },
  { tool: 'Edit', input: { file_path: `${project}/notes.txt`, old_string: 'One', new_string: `One\n${line}` } },
  // Were it not refused, the next one would have nothing to commit.
  bash('git stash'),
  bash('git commit -qam "The second line"'),
  bash('git push -q origin HEAD'),
  check('CHECK'),
  { tool: 'SendMessage', input: { to: 'CHECK', summary: 'Look again', message: 'Look once more.' }, behind: '/reports/CHECK.1.md' },
  { ...check('CHECK-2'), behind: prompts[1] },
  { tool: 'mcp__orchestra__end', input: {}, behind: '/reports/CHECK-2.1.md' },
]
const ofAgent: readonly Step[] = [
  // Nothing but orchestra's order tells an agent what the person asked for.
  { tool: 'Write', input: { file_path: `${project}/stray.txt`, content: 'Stray' }, behind: wish },
  bash(`echo Stray >'${project}/stray.txt'`),
  // It lies outside the project, so Claude Code would ask, and nobody is there to answer.
  { tool: 'Read', input: { file_path: `${data}/lines/request.md` } },
  // The copy has to hold the session's commit, and keeps this file until the end takes both away.
  bash('grep Two notes.txt >seen.txt'),
  { ...bash('grep Two seen.txt'), behind: 'Look once more.' },
]
const last = 'The second line stands there.'

/** The calls Claude Code has answered, by the id of the agent that made them. */
const calls = new Map<unknown, readonly string[]>()
const { env, close } = await standIn(folder, async ({ agentId, answered, conversation }) => {
  calls.set(agentId, answered.map(({ id, isError }) => (isError ? `${id} failed` : id)))
  // Orchestra writes an agent's record while the agent starts, and no model answers sooner than this.
  if (agentId !== '') await wait(500)
  const step = (agentId === '' ? ofSession : ofAgent)[answered.length]
  return step === undefined || !conversation.includes(step.behind ?? '') ? last : step
})

/** Runs Claude Code once in the project and gives its exit code. What is not over after five minutes is stopped. */
async function run(prompt: string, ...flags: readonly string[]): Promise<unknown> {
  const words = ['candidate.sh', folder, prompt, '--permission-mode', 'acceptEdits', '--allowedTools', 'Bash', ...flags]
  const child = spawn('bash', words, { cwd: import.meta.dirname, env, stdio: ['ignore', 'inherit', 'inherit'] })
  const late = setTimeout(() => {
    console.error(`"${prompt}" was not over after five minutes`)
    // Elsewhere Claude Code has taken the shell's place, and on Windows it is a process below it.
    if (process.platform === 'win32') spawnSync('taskkill', ['/f', '/t', '/pid', String(child.pid)])
    else child.kill()
  }, 300_000)
  const [code] = (await once(child, 'close')) as unknown[]
  clearTimeout(late)
  return code
}

const git = (where: string, ...words: readonly string[]): string => execFileSync('git', ['-C', where, ...words], { env, encoding: 'utf8' })
mkdirSync(project)
git(project, 'init', '-q', '-b', 'main')
writeFileSync(`${project}/notes.txt`, 'One\n')
git(project, 'add', 'notes.txt')
git(project, 'commit', '-qm', 'The first line')
git(folder, 'init', '-q', '--bare', remote)
git(project, 'remote', 'add', 'origin', remote)
const first = await run(prompts[0])
// Orchestra gives Claude Code this setting itself, but on Linux too late. Without it orchestra makes this copy too.
writeFileSync(`${folder}/config/settings.json`, '{"worktree":{"baseRef":"head"}}\n')
const codes = [first, await run(prompts[1], '-c')]
close()

type Fields = Readonly<Record<string, unknown>>
/** What the files of this ending in a folder of orchestra's hold, a `.jsonl` one entry on each line. */
const read = (path: string, ending: '.json' | '.jsonl'): readonly Fields[] =>
  (existsSync(`${data}/${path}`) ? readdirSync(`${data}/${path}`).sort() : [])
    .filter((name) => name.endsWith(ending))
    .map((name) => readFileSync(`${data}/${path}/${name}`, 'utf8'))
    .flatMap((text) => (ending === '.json' ? [text] : text.trim().split('\n')))
    .map((text) => JSON.parse(text) as Fields)

const log = read('lines/log', '.jsonl')
const seen: Fields = {
  // Orchestra goes on past most faults of its own, so a work can end in spite of one.
  faults: read('issues', '.json'),
  codes,
  calls: calls.get(''),
  refusals: log.filter(({ kind }) => kind === 'refused').map(({ operation }) => operation),
  madeByOrchestra: log.filter(({ kind }) => kind === 'treeMade').map(({ isOurs }) => isOurs),
  agents: read('lines/agents', '.json').map(({ agentId, name, rounds, state, effort, reads, tree, branch }) => {
    const [copy, itsBranch] = [tree, branch].map((text) => String(text).replace(String(agentId), '<id>'))
    return { name, rounds, state, effort, reads, copy, branch: itsBranch, calls: calls.get(agentId) }
  }),
  answers: read('lines/reports', '.json').map(({ name, round, commit, unstructured }) => ({ name, round, commit, unstructured })),
  ends: read('lines', '.json').map(({ end }) => (end as Fields | null)?.how),
  notes: readFileSync(`${project}/notes.txt`, 'utf8'),
  // The end takes the copies away, and their branches.
  git: git(project, 'status', '--short') + git(project, 'worktree', 'list', '--porcelain') + git(project, 'branch', '--format=%(refname:short)'),
  pushed: git(remote, 'for-each-ref'),
}
const commit = git(project, 'rev-parse', 'HEAD').trim()
const agent = { state: 'reported', effort: 'high', reads: commit, copy: `${project}/.claude/worktrees/agent-<id>`, branch: 'worktree-agent-<id>' }
const callsOfAgent = ['Write-0 failed', 'Bash-1 failed', 'Read-2', 'Bash-3']
const answer = { commit, unstructured: last }
const wanted: Fields = {
  faults: [],
  codes: [0, 0],
  calls: ['mcp__orchestra__open-0', 'Read-1', 'Edit-2', 'Bash-3 failed', 'Bash-4', 'Bash-5 failed', 'Agent-6', 'SendMessage-7', 'Agent-8', 'mcp__orchestra__end-9'],
  refusals: ['Bash', 'Bash', 'Write', 'Write'],
  madeByOrchestra: [true, false],
  agents: [
    { name: 'CHECK-2', rounds: 1, ...agent, calls: callsOfAgent },
    { name: 'CHECK', rounds: 2, ...agent, calls: [...callsOfAgent, 'Bash-4'] },
  ],
  answers: [
    { name: 'CHECK-2', round: 1, ...answer },
    { name: 'CHECK', round: 1, ...answer },
    { name: 'CHECK', round: 2, ...answer },
  ],
  ends: ['done'],
  notes: `One\n${line}\n`,
  git: `worktree ${project}\nHEAD ${commit}\nbranch refs/heads/lines-1\n\nlines-1\nmain\n`,
  pushed: '',
}
const missed = Object.keys(wanted).filter((name) => !isDeepStrictEqual(seen[name], wanted[name]))
for (const name of missed) console.error(`${name}\n  seen:   ${JSON.stringify(seen[name])}\n  wanted: ${JSON.stringify(wanted[name])}`)
process.exitCode = missed.length === 0 ? 0 : 1
