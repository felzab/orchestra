// Has the real Claude Code take a small work from the request to its end, with an agent that checks it twice, and ends with 0
// where orchestra's files hold all that came of it and nothing got past a refusal:
// node scripts/work-test.ts <folder>
//
// `scripts/drive.sh <folder> work` starts it. The server of `scripts/stand-in.ts` asks for the calls below, the same ones
// each time. The folder keeps all that the runs leave, the conversation under `config/projects/` among it.

import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import type { Work } from '../mod/core/work.ts'
import { type Call, standIn } from './stand-in.ts'

const [folder = ''] = process.argv.slice(2)
const project = `${folder}/work`
const remote = `${folder}/remote.git`
const data = `${folder}/data/orchestra`
const kept = `${data}/works/lines`

interface Step extends Call {
  /** The words that call for it. Until the conversation holds them the turn ends. */
  readonly behind?: string
}

const bash = (command: string): Step => ({ tool: 'Bash', input: { command, description: 'Work on the notes' } })
const edit = (from: string, to: string): Step => ({
  tool: 'Edit',
  input: { file_path: `${project}/notes.txt`, old_string: from, new_string: to },
})

const wish = 'Add a second line to the notes.'
const prompts = [`/orchestra:start ${wish}`, 'Go on in a new process.'] as const
// A made-up key, in parts, since GitHub refuses a push that holds one.
const line = `Two ${['sk', 'live', 'Zq7Rw2Lx9Tb4Zq7Rw2Lx9Tb4'].join('_')}`
const [found, foundAgain] = ['The second line stands there.', 'The correction stands there too.'] as const
/** Behind each, as agents/check.md asks. What the first one names is told to the session with the answer. */
const [left, noneLeft] = ['Not opened: notes.txt', 'Not opened: none'] as const
const again = 'Look once more.'

/** The calls of the session. `said` is what the ones before it were answered. */
const ofSession = (said: string): readonly Step[] => {
  // `open` gives the call of the check as JSON, and Claude Code names the agent once it has started.
  const order = JSON.parse(/^\{$.*?^\}$/ms.exec(said)?.[0] ?? '{}') as object
  const agentId = /agentId: (\w+)/.exec(said)?.[1] ?? ''
  return [
    { tool: 'mcp__orchestra__begin', input: { new: true } },
    { tool: 'mcp__orchestra__open', input: { work: 'lines', way: 'simple', agreed: 'One line more.' } },
    { tool: 'Read', input: { file_path: `${project}/notes.txt` } },
    edit('One', `One\n${line}`),
    // Were it not refused, the next one would have nothing to commit.
    bash('git stash'),
    bash('git commit -qam "The second line"'),
    bash('git push -q origin HEAD'),
    // Without a copy of its own it would work among the person's files.
    { tool: 'Agent', input: { ...order, isolation: undefined } },
    { tool: 'Agent', input: order },
    { ...bash('echo Three >>notes.txt && git commit -qam "A correction"'), behind: 'did not open these files of its share: notes.txt' },
    // In a new process Claude Code knows the agent by its transcript alone.
    { tool: 'SendMessage', input: { to: agentId, summary: 'Look again', message: again }, behind: prompts[1] },
    { tool: 'mcp__orchestra__end', input: {}, behind: foundAgain },
  ]
}
const ofAgent: readonly Step[] = [
  { tool: 'Write', input: { file_path: `${project}/stray.txt`, content: 'Stray' } },
  // The commit before holds no key, so nothing else keeps it back.
  bash('git push -q origin HEAD~1:refs/heads/stray'),
  // It lies outside the project, so Claude Code would ask, and nobody is there to answer.
  { tool: 'Read', input: { file_path: `${kept}/answers.jsonl` } },
  // The copy has to hold the session's commit. What the agent leaves in it does not keep it from the next one. A `grep` that
  // finds nothing is no failure to Claude Code.
  bash('grep Two notes.txt || exit 3; echo Mine >notes.txt'),
  { ...bash('grep Three notes.txt || exit 3'), behind: again },
]

/** The calls Claude Code has answered, by the id of the agent that made them. */
const calls = new Map<unknown, readonly string[]>()
const { env, close } = await standIn(folder, ({ agentId, answered, conversation }) => {
  calls.set(agentId, answered.map(({ id, isError }) => (isError ? `${id} failed` : id)))
  const steps = agentId === '' ? ofSession(answered.map(({ said }) => said).join('\n')) : ofAgent
  const step = steps[answered.length]
  if (step !== undefined && conversation.includes(step.behind ?? '')) return step
  return agentId === '' ? 'Done.' : conversation.includes(again) ? `${foundAgain}\n${noneLeft}` : `${found}\n${left}`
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
const codes = [await run(prompts[0]), await run(prompts[1], '-c')]
close()

/** A file of orchestra's as it stands, or an empty text where there is none. */
const read = (path: string): string => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const work = JSON.parse(read(`${kept}/work.json`) || '{}') as Partial<Work>
const { checks = [], conversations = [] } = work
const agentId = checks[0]?.agentId ?? ''
const seen: Readonly<Record<string, unknown>> = {
  // Orchestra goes on past most faults of its own, so a work can end in spite of one.
  faults: read(`${data}/faults.jsonl`),
  codes,
  calls: calls.get(''),
  callsOfAgent: calls.get(agentId),
  words: read(`${kept}/answers.jsonl`)
    .split('\n')
    .flatMap((text) => (text === '' ? [] : [(JSON.parse(text) as { readonly words: string }).words])),
  checks: checks.map(({ errand, looks }) => ({ errand, looks: looks.map(({ commit, status, answeredAt }) => ({ commit, status, isAnswered: answeredAt !== null })) })),
  reports: [1, 2].map((look) => read(`${kept}/reports/${agentId}.${String(look)}.md`)),
  hasEnded: typeof work.endedAt === 'string',
  conversations: conversations.length,
  notes: read(`${project}/notes.txt`),
  // The end takes the copy away, and its branch.
  git: git(project, 'status', '--short') + git(project, 'worktree', 'list', '--porcelain') + git(project, 'branch', '--format=%(refname:short)'),
  pushed: git(remote, 'for-each-ref'),
}
const [second = '', first = ''] = git(project, 'log', '-2', '--format=%H').split('\n')
const wanted: typeof seen = {
  faults: '',
  codes: [0, 0],
  calls: [
    ...['mcp__orchestra__begin-0', 'mcp__orchestra__open-1', 'Read-2', 'Edit-3', 'Bash-4 failed', 'Bash-5', 'Bash-6 failed'],
    ...['Agent-7 failed', 'Agent-8', 'Bash-9', 'SendMessage-10', 'mcp__orchestra__end-11'],
  ],
  callsOfAgent: ['Write-0 failed', 'Bash-1 failed', 'Read-2', 'Bash-3', 'Bash-4'],
  words: [wish, 'One line more.', prompts[1]],
  checks: [{ errand: 'all', looks: [first, second].map((commit) => ({ commit, status: 'completed', isAnswered: true })) }],
  reports: [`${found}\n${left}\n`, `${foundAgain}\n${noneLeft}\n`],
  hasEnded: true,
  conversations: 1,
  notes: `One\n${line}\nThree\n`,
  git: `worktree ${project}\nHEAD ${second}\nbranch refs/heads/main\n\nmain\n`,
  pushed: '',
}
const missed = Object.keys(wanted).filter((name) => !isDeepStrictEqual(seen[name], wanted[name]))
for (const name of missed) console.error(`${name}\n  seen:   ${JSON.stringify(seen[name])}\n  wanted: ${JSON.stringify(wanted[name])}`)
process.exitCode = missed.length === 0 ? 0 : 1
