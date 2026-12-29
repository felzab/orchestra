// The guards on a shell command: what each finds beside its near miss, which runs, and what a first and a further try of the
// same command come to.
import type { ToolCheckInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { type Harm, harmsIn } from '../mod/core/guards.ts'
import { readShell } from '../mod/core/shell.ts'
import { judgeCommand } from '../mod/events/shell.ts'
import { guardTexts } from '../mod/text/guards.ts'
import { inProject, makeCaller } from './caller.ts'
import { standIn } from './engine.ts'

interface Setting {
  readonly tool?: 'Bash' | 'PowerShell'
  readonly platform?: 'windows' | 'wsl' | 'macos' | 'linux'
}

/** The guards that refuse each command, so that a failure names the command. */
function holds(guards: readonly Harm[], commands: readonly string[], { tool = 'Bash', platform = 'linux' }: Setting = {}) {
  const isPowerShell = tool === 'PowerShell'
  const found = commands.map((command) => [
    command,
    [...new Set(harmsIn(readShell(command, isPowerShell, '/shop'), isPowerShell, platform === 'windows').map(({ harm }) => harm))],
  ])
  expect(found).toEqual(commands.map((command) => [command, guards]))
}

test('on Windows a Python with nothing to run is refused in Bash, and every other command runs', () => {
  const waiting = ['python', 'python3 -', 'cd x && py', 'PYTHONUTF8=1 /c/Python/python.exe > out.txt']
  const windows = { platform: 'windows' } as const
  holds(['python'], [...waiting, "python - <<'E'\nE\necho a", "python <<'E'"], windows)
  const fed = [
    'python <<E\nprint(1)\nE',
    'echo 1 | python',
    'python < a.py',
    "python <<< 'print(1)'",
    'a | { python; }',
  ]
  const given = ["python -c 'print(1)'", 'python a.py', 'python --version']
  holds([], [...fed, ...given, 'which python', 'pip install py', 'node -p 1', 'node'], windows)
  holds([], ['python'], { ...windows, tool: 'PowerShell' })
  for (const platform of ['wsl', 'macos'] as const) holds([], waiting, { platform })
})

test('on Windows a Python with options or arguments beside its empty input is refused, and one with a program runs', () => {
  const windows = { platform: 'windows' } as const
  const options = ['python -I -', 'python3 -u', 'python -X utf8 -', 'python -W ignore', 'py -3.10 -', 'python -Iu - a']
  const given = ['python - "$PWD"', 'python - a b', "python -I - a <<'E'\nE", 'timeout 9 python - a']
  holds(['python'], [...options, ...given], windows)
  const fed = ["python -I - a <<'E'\nprint(1)\nE", 'echo 1 | python - a', 'python -u - < a.py', 'python - a 0< a.py']
  const called = ["check() { python -I - a; }\ncheck <<'E'\nprint(1)\nE"]
  const named = ["python -Ic 'print(1)'", 'python -m http', 'python -um json.tool a', 'python -X utf8 a.py', 'python a.py -']
  const ending = ['python -V', 'python -h', 'py -0p', 'py --list', 'python -W ignore a.py -', 'python "$FILE"']
  holds([], [...fed, ...called, ...named, ...ending], windows)
  holds([], [...options, ...given], { platform: 'wsl' })
})

test('on Windows a `cat` with no file and no input is refused, and one that has either runs', () => {
  const windows = { platform: 'windows' } as const
  const waiting = ['cat', 'cat > /dev/null', 'cat -', 'cat -n > a', 'a; cat | head', 'timeout 9 cat', 'x=$(cat)']
  holds(['cat'], waiting, windows)
  const fed = ['a | cat', 'cat < a', "cat <<'E' > a\nx\nE", "cat <<'E' > a\nE", "cat <<< 'x'", 'cat < /dev/null']
  const around = ['a | { cat; }', 'a | while read l; do cat; done', '{ cat; } < a', "keep() { cat > b; }\na | keep"]
  const inText = "git commit -m \"$(cat <<'E'\nx\nE\n)\""
  holds([], [...fed, ...around, inText, 'cat a', 'cat -n a', 'cat "$FILE"', 'cat --help'], windows)
  holds([], waiting, { platform: 'wsl' })
  holds([], ['cat'], { ...windows, tool: 'PowerShell' })
})

test('a backtick that the shell would run as part of a text is refused, and in PowerShell it is an escape', () => {
  holds(['backtick'], ['git commit -m "the `start` page"'])
  holds([], ["git commit -m 'the `start` page'"])
  holds([], ['Write-Output "a`nb"'], { tool: 'PowerShell' })
})

test('a command that prints the whole environment is refused, and one that reads a variable or sets one runs', () => {
  const env = ['env', 'env | sort', 'env -0 > a', 'a && /usr/bin/env', 'echo "$(env)"', 'env A=1', 'env -u HOME']
  const others = ['printenv', 'printenv -0', 'set', 'export', 'export -p', 'declare', 'declare -x', 'typeset -p']
  holds(['environment'], [...env, ...others])
  const near = ['env FOO=1 a', 'env -u HOME a', 'env -i', 'env -i A=1', 'echo env', 'grep env a']
  const named = ['printenv HOME', 'set -e', 'set -o pipefail', 'export A=1', 'declare -x A=1', 'declare -p HOME']
  holds([], [...near, ...named])
  const powerShell = { tool: 'PowerShell' } as const
  const listed = ['Get-ChildItem env:', 'ls env:', 'dir env: | sort', 'GCI Env:\\', 'gci -Path env:*']
  holds(['environment'], listed, powerShell)
  holds([], ['Get-ChildItem . -Name', 'ls', 'dir src', '$env:PATH', 'gci env:PATH', 'set'], powerShell)
})

test('a command that has a browser compute on the graphics card is refused, and one that has the processor draw runs', () => {
  const flags = ['--enable-gpu', '--use-angle=d3d11', '--use-gl=egl', '--use-gl=angle --use-angle=vulkan', '--enable-features=Other,Vulkan']
  const byProcessor = ['--disable-gpu', '--use-angle=swiftshader', '--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader', '--enable-features=Other']
  for (const tool of ['Bash', 'PowerShell'] as const) {
    holds(['card'], flags.map((flag) => `chrome --headless ${flag} a.html`), { tool })
    holds([], byProcessor.map((flag) => `chrome --headless ${flag} a.html`), { tool })
  }
  holds(['card'], ['ANGLE="--use-angle=d3d11 --enable-gpu" node draw.mjs', 'F=(--headless --enable-gpu); chrome "${F[@]}"', 'bash -c "chrome --enable-gpu"'])
  holds(['card'], ["Start-Process chrome -ArgumentList '--headless','--enable-gpu'", "$env:ANGLE = '--enable-gpu'\nnode draw.mjs"], { tool: 'PowerShell' })
  holds([], ['grep -rn -- --enable-gpu .', 'git grep -n -- --enable-gpu', 'F=--enable-gpu; rg -- "$F"', 'git commit -m "Refuse --enable-gpu"', 'gh issue create -t a -b "Of --enable-gpu"'])
})

test('git throws no work away in any checkout, in either shell', () => {
  for (const tool of ['Bash', 'PowerShell'] as const) {
    holds(['reset'], ['git reset --hard', 'git reset HEAD~1 --hard', 'git -C /other reset --hard'], { tool })
    holds(['clean'], ['git clean -fd', 'git -C /x clean -xfd', 'git clean -fdenotes', 'git clean -fd -e -n'], {
      tool,
    })
  }
  holds([], ['git clean -n', 'git clean -nd', 'git clean -fdn', 'git clean -fd --dry-run'])
  holds([], ['git reset', 'git reset --soft HEAD~1'])
  holds([], ['echo "git reset --hard"', 'git commit -m "git clean"'])
})

test('what puts every file back is refused as a reset is, and what puts back one file, or the index, or changes the branch runs', () => {
  const checkout = [
    'git checkout .',
    'git checkout -- .',
    'git checkout -- *',
    'git checkout HEAD~1 -- :/',
    'git checkout -f',
    'git checkout -qf a',
  ]
  const others = [
    'git checkout --force main',
    'git switch -f main',
    'git switch --force a',
    'git switch --discard-changes a',
  ]
  const restore = [
    'git restore .',
    'git restore :/',
    'git restore ./',
    'git restore -SW .',
    'git restore --staged --worktree .',
  ]
  const all = [...checkout, ...others, ...restore, 'git restore -s HEAD~1 .', 'git -C /shop restore .']
  for (const tool of ['Bash', 'PowerShell'] as const) holds(['restore'], all, { tool })

  const named = ['git restore a.ts', 'git restore ./src/a.ts', 'git checkout -- a.ts', 'git checkout HEAD~1 src/a.ts']
  const staged = ['git restore --staged .', 'git restore -S .', 'git restore --staged a.ts']
  const branches = [
    'git checkout main',
    'git checkout -b fix',
    'git checkout -bfix',
    'git switch main',
    'git switch -cfix',
  ]
  holds([], [...named, ...staged, ...branches, 'git diff .', 'git add .'])
})

test('a forced push is refused, and every other push runs', () => {
  const short = ['git push -f', 'git push -fu origin a', 'git -C /x push -f', 'git -c a.b=c push -f']
  const long = [
    'git push --force',
    'git push --force-with-lease',
    'git push --force-with-lease=main:abc',
    'git push --mirror x',
  ]
  const forced = [...short, ...long, 'git push origin +main', "git push origin '+HEAD:main'"]
  holds(['push'], forced)
  holds(['push'], forced, { tool: 'PowerShell' })
  const plain = ['git push origin main', 'git push --follow-tags', 'git push -u origin a']
  holds([], [...plain, 'git fetch origin +a:b', 'git branch -f a'])
})

test('the stash, which every worktree shares, is refused, and looking at it runs', () => {
  const words = ['', ' -u', ' push -m a', ' save a', ' pop', ' apply', ' branch a', ' drop', ' clear']
  const all = [...words.map((word) => `git stash${word}`), 'git -C /x stash pop']
  holds(['stash'], all)
  holds(['stash'], all, { tool: 'PowerShell' })
  holds([], ['git stash list', 'git stash show -p', 'git commit -m "git stash"'])
})

test('a program is judged behind each word that only starts it', () => {
  const starters = ['timeout 20', 'timeout -k 5 20', 'nohup', 'nice -n 5', 'stdbuf -o0', 'command', 'builtin']
  const others = ['exec', 'env', 'env -i -u HOME A=1', 'sudo -n', 'sudo -u ada A=1']
  const behind = [...starters, ...others].map((starter) => `${starter} git clean -fd`)
  holds(['clean'], [...behind, 'nohup nice timeout --signal=KILL 9 git clean -fd'])
  holds([], [...others.map((starter) => `${starter} git clean -nd`), 'exec 3>&1', 'sudo -v'])
  holds(['push'], ['timeout 60 git push -f'])
  holds(['environment'], ['timeout 3 printenv'])
  holds(['python'], ['timeout 3 python'], { platform: 'windows' })
  holds([], ['timeout 20 git clean -nd', 'timeout 20 git status'])
  // It asks where the program lies.
  holds([], ['command -v python', 'command -pV printenv'], { platform: 'windows' })
})

test('a guard sees what stands behind each form of Bash, and around the command', () => {
  const forms = ['npm test |& tail -5', 'npm test > >(tee log)', 'function f { npm test; }', 'coproc npm test', 'npm test 3<> log']
  holds(['reset'], forms.map((form) => `${form}; git reset --hard`))
  holds([], forms.map((form) => `${form}; git status`))
  holds(['clean'], ['f() { git clean -fd; }; f', 'bash -c "git clean -fd"', 'eval "git clean -fd"', 'find . | xargs git clean -fd'])
  holds(['stash'], ['select a in b; do git stash; done', 'echo "$(git stash)"'])
  holds(['environment', 'push'], ['env; git push -f'])
  // The program behind the arrow is handed its input.
  holds([], ['npm test > >(cat)'], { platform: 'windows' })
})

const copy = '/shop/.claude/worktrees/agent-a1'

let shops = 0

/** A conversation of its own that holds a work in `/shop`, where Git has the copy of the agent `a1`. */
function shop({ isOpen = true, denies = false, platform = 'linux' }: { isOpen?: boolean; denies?: boolean; platform?: 'linux' | 'windows' } = {}) {
  const conversation = `conversation-${String((shops += 1))}`
  const env = { HOME: '/home/ada', USERPROFILE: '/home/ada' }
  const engine = inProject(makeCaller({ platform, env, conversation, ...(isOpen ? { work: { conversations: [conversation] } } : {}) }))
  expect(engine.made.run('/shop', ['worktree', 'add', '-b', 'worktree-agent-a1', copy]).exitCode).toBe(0)
  let cwd = '/shop'
  const $ = standIn(engine.$, {
    session: { cwd: () => Promise.resolve(cwd) },
    tool: { check: () => Promise.resolve({ decision: denies ? 'deny' : 'allow' }) },
  })
  /** The decision on a command, or `null` where the guards say nothing, with its reason. */
  const ask = async (command: string, fields: Partial<ToolCheckInput> = {}, from = '/shop') => {
    cwd = from
    const e: ToolCheckInput = { tool: 'Bash', input: { command }, tool_use_id: 'u1', approver: 'person', ...fields }
    const { decision = null, reason = '' } = (await judgeCommand($, e)) ?? {}
    return { decision, reason }
  }
  const judge = async (...call: Parameters<typeof ask>) => (await ask(...call)).decision
  return { ask, judge }
}

test('what throws work away is refused at its first try, and at each further one the person is asked', async () => {
  const { ask, judge } = shop()
  const first = await ask('git reset --hard')
  expect(first).toEqual({ decision: 'deny', reason: guardTexts.refused(['reset']) })
  expect(first.reason).toContain('Commit what is there first')
  expect(await ask('git reset --hard')).toEqual({ decision: 'ask', reason: guardTexts.question(['reset']) })
  expect(await judge('git reset --hard')).toBe('ask')
  // Another command is another first try, and so is that of an agent.
  expect([await judge('git reset --hard HEAD~1'), await judge('git reset --hard', { agentId: 'a2' })]).toEqual(['deny', 'deny'])
})

test('a wait for a keyboard, a backtick and the graphics card run at the second try, and what prints every variable never does', async () => {
  const { judge } = shop({ platform: 'windows' })
  for (const [command, again] of [
    ['cat', null],
    ['python', null],
    ['git commit -m "the `start` page"', null],
    ['chrome --enable-gpu a.html', null],
    ['env', 'deny'],
    ['env; git stash', 'deny'],
    ['cat; git stash', 'ask'],
  ] as const) {
    expect([command, await judge(command), await judge(command)]).toEqual([command, 'deny', again])
  }
})

test('the person is not asked where a rule of theirs denies the command or no dialog can open, and then no first try promises it', async () => {
  for (const [setting, fields, first] of [
    [{ denies: true }, {}, guardTexts.refused(['clean'])],
    [{}, { approver: undefined } as unknown as Partial<ToolCheckInput>, guardTexts.stays(['clean'])],
  ] as const) {
    const { ask } = shop(setting)
    expect(await ask('git clean -fd', fields)).toEqual({ decision: 'deny', reason: first })
    expect(await ask('git clean -fd', fields)).toEqual({ decision: 'deny', reason: guardTexts.stays(['clean']) })
  }
})

test('an agent throws changes away in its own copy alone, by the folder the command acts in', async () => {
  const agent = { agentId: 'a1' }
  const own = ['git reset --hard', 'git clean -fd', 'git checkout .', `git -C ${copy} reset --hard`, `cd ${copy} && git restore .`]
  for (const command of own) expect([command, await shop().judge(command, agent, copy)]).toEqual([command, null])
  const others = ['git -C /shop reset --hard', 'cd /shop && git clean -fd', 'cd "$D" && git checkout .', 'git --git-dir=/shop/.git reset --hard']
  const shared = ['git stash', 'git push -f']
  for (const command of [...others, ...shared, 'GIT_WORK_TREE=/shop git reset --hard'])
    expect([command, await shop().judge(command, agent, copy)]).toEqual([command, 'deny'])
  // Without a copy, and in that of another
  expect(await shop().judge('git reset --hard', agent)).toBe('deny')
  expect(await shop().judge('git reset --hard', { agentId: 'a2' }, copy)).toBe('deny')
})

test('without an open work nothing is judged', async () => {
  expect(await shop({ isOpen: false }).judge('git reset --hard')).toBeNull()
})

test('a question about a command, which has no id, is not judged and is no try of it', async () => {
  const { judge } = shop()
  const command = 'git reset --hard'
  const question = { tool_use_id: undefined } as unknown as Partial<ToolCheckInput>
  expect(await judge(command, question)).toBeNull()
  expect(await judge(command)).toBe('deny')
  expect(await judge(command, question)).toBeNull()
  expect(await judge(command)).toBe('ask')
})
