// The four guards against a shell command that does harm. Each list holds what is refused beside its near miss, which runs.
// Whether a call is judged at all is held by own-calls.test.ts, and what passes a refusal by settle-refusal.test.ts.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { guardShell } from '../mod/events/shell-guards.ts'
import { guardTexts } from '../mod/text/shell-guards.ts'
import { agentFiles, makeCaller, me, run, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const tree = '/shop/.claude/worktrees/agent-a1'
const scratch = '/home/ada/.cache/orchestra/shop/shop-1/scratch/S1-BUILD'

interface Setting {
  readonly tool?: 'Bash' | 'PowerShell'
  readonly platform?: 'windows' | 'wsl' | 'macos'
  /** `a1` is a writer of the work `shop`, and `a9` an agent that is not orchestra's. */
  readonly agentId?: string
  readonly cwd?: string
  /** Whether git answers, with the tree of `a1` as a folder that lost its `.git`. */
  readonly hasLostGit?: boolean
}

/** What tells each guard's sentence from the others: how to write it right, or what would be lost. */
const signs = {
  python: 'give it a script file, or the code behind -c',
  cat: 'name the file, or hand it its text by a pipe or a heredoc',
  backtick: "literal text in single quotes or through a file, and a command's output as $(...)",
  environment: 'read the one you need by its name',
  reset: 'every change to the files that is in no Git commit yet',
  restore: 'the changes to the files here that are in no Git commit yet',
  clean: 'the files Git does not track',
  push: 'what stands on the remote',
  stash: 'shares one Git stash',
}

async function judge(
  command: string,
  { tool = 'Bash', platform, agentId, cwd = '/shop', hasLostGit = false }: Setting = {},
) {
  const made = makeCaller({
    files: { ...worked(me).files, ...agentFiles('a1', 'S1-BUILD'), [`${tree}/a.txt`]: '' },
    env: { HOME: '/home/ada', USERPROFILE: 'C:\\Users\\Ada' },
    cwd,
    ...(platform === undefined ? {} : { platform }),
  })
  const git = makeGit(made.files)
  if (hasLostGit) expect(git.run('/shop', ['init', '-b', 'main']).exitCode).toBe(0)
  const engine = hasLostGit ? withGit(made, git) : made
  const listed = [
    { id: 'a1', type: 'orchestra:writer' },
    { id: 'a9', type: 'general-purpose' },
  ]
  const $ = {
    ...engine.$,
    agent: { list: () => Promise.resolve(listed) },
    plugin: { root: '/plugins/orchestra' },
  } as unknown as EngineInterface
  const call = { tool, command, isReadOnly: false, leavesSandbox: false, agentId: agentId ?? null }
  return guardShell($, await makeScope($, run), call)
}

/** The guards that refuse each command, by their signs, so that a failure names the command. */
async function holds(guards: readonly (keyof typeof signs)[], commands: readonly string[], setting?: Setting) {
  const found = await Promise.all(
    commands.map(async (command) => {
      const reason = (await judge(command, setting))?.reason ?? ''
      return [command, Object.entries(signs).flatMap(([name, sign]) => (reason.includes(sign) ? [name] : []))]
    }),
  )
  expect(found).toEqual(commands.map((command) => [command, guards]))
}

test('on Windows a Python with nothing to run is refused in Bash, and every other command runs', async () => {
  const waiting = ['python', 'python3 -', 'cd x && py', 'PYTHONUTF8=1 /c/Python/python.exe > out.txt']
  const windows = { platform: 'windows', cwd: 'C:\\shop' } as const
  await holds(['python'], [...waiting, "python - <<'E'\nE\necho a", "python <<'E'"], windows)
  const fed = [
    'python <<E\nprint(1)\nE',
    'echo 1 | python',
    'python < a.py',
    "python <<< 'print(1)'",
    'a | { python; }',
  ]
  const given = ["python -c 'print(1)'", 'python a.py', 'python --version']
  await holds([], [...fed, ...given, 'which python', 'pip install py', 'node -p 1', 'node'], windows)
  await holds([], ['python'], { ...windows, tool: 'PowerShell' })
  for (const platform of ['wsl', 'macos'] as const) await holds([], waiting, { platform })
})

test('on Windows a Python with options or arguments beside its empty input is refused, and one with a program runs', async () => {
  const windows = { platform: 'windows', cwd: 'C:\\shop' } as const
  const options = ['python -I -', 'python3 -u', 'python -X utf8 -', 'python -W ignore', 'py -3.10 -', 'python -Iu - a']
  const given = ['python - "$PWD"', 'python - a b', "python -I - a <<'E'\nE", 'timeout 9 python - a']
  await holds(['python'], [...options, ...given], windows)
  const fed = ["python -I - a <<'E'\nprint(1)\nE", 'echo 1 | python - a', 'python -u - < a.py', 'python - a 0< a.py']
  const called = ["check() { python -I - a; }\ncheck <<'E'\nprint(1)\nE"]
  const named = ["python -Ic 'print(1)'", 'python -m http', 'python -um json.tool a', 'python -X utf8 a.py', 'python a.py -']
  const ending = ['python -V', 'python -h', 'py -0p', 'py --list', 'python -W ignore a.py -', 'python "$FILE"']
  await holds([], [...fed, ...called, ...named, ...ending], windows)
  await holds([], [...options, ...given], { platform: 'wsl' })
})

test('on Windows a `cat` with no file and no input is refused, and one that has either runs', async () => {
  const windows = { platform: 'windows', cwd: 'C:\\shop' } as const
  const waiting = ['cat', 'cat > /dev/null', 'cat -', 'cat -n > a', 'a; cat | head', 'timeout 9 cat', 'x=$(cat)']
  await holds(['cat'], waiting, windows)
  const fed = ['a | cat', 'cat < a', "cat <<'E' > a\nx\nE", "cat <<'E' > a\nE", "cat <<< 'x'", 'cat < /dev/null']
  const around = ['a | { cat; }', 'a | while read l; do cat; done', '{ cat; } < a', "keep() { cat > b; }\na | keep"]
  const inText = "git commit -m \"$(cat <<'E'\nx\nE\n)\""
  await holds([], [...fed, ...around, inText, 'cat a', 'cat -n a', 'cat "$FILE"', 'cat --help'], windows)
  await holds([], waiting, { platform: 'wsl' })
  await holds([], ['cat'], { ...windows, tool: 'PowerShell' })
})

test('a backtick that the shell would run as part of a text is refused, and in PowerShell it is an escape', async () => {
  await holds(['backtick'], ['git commit -m "the `start` page"'])
  await holds([], ["git commit -m 'the `start` page'"])
  await holds([], ['Write-Output "a`nb"'], { tool: 'PowerShell' })
})

test('a command that prints the whole environment is refused, and one that reads a variable or sets one runs', async () => {
  const env = ['env', 'env | sort', 'env -0 > a', 'a && /usr/bin/env', 'echo "$(env)"', 'env A=1', 'env -u HOME']
  const others = ['printenv', 'printenv -0', 'set', 'export', 'export -p', 'declare', 'declare -x', 'typeset -p']
  await holds(['environment'], [...env, ...others])
  const near = ['env FOO=1 a', 'env -u HOME a', 'env -i', 'env -i A=1', 'echo env', 'grep env a']
  const named = ['printenv HOME', 'set -e', 'set -o pipefail', 'export A=1', 'declare -x A=1', 'declare -p HOME']
  await holds([], [...near, ...named])
  const powerShell = { tool: 'PowerShell' } as const
  const listed = ['Get-ChildItem env:', 'ls env:', 'dir env: | sort', 'GCI Env:\\', 'gci -Path env:*']
  await holds(['environment'], listed, powerShell)
  await holds([], ['Get-ChildItem . -Name', 'ls', 'dir src', '$env:PATH', 'gci env:PATH', 'set'], powerShell)
  expect((await judge('SECRET=abc env'))?.reason).not.toContain('abc')
})

test("the coordinator's git throws no work away in any checkout, in either shell", async () => {
  for (const tool of ['Bash', 'PowerShell'] as const) {
    await holds(['reset'], ['git reset --hard', 'git reset HEAD~1 --hard', `git -C ${tree} reset --hard`], { tool })
    await holds(['clean'], ['git clean -fd', 'git -C /x clean -xfd', 'git clean -fdenotes', 'git clean -fd -e -n'], {
      tool,
    })
  }
  await holds([], ['git clean -n', 'git clean -nd', 'git clean -fdn', 'git clean -fd --dry-run'])
  await holds([], ['git reset', 'git reset --soft HEAD~1'])
  await holds([], ['echo "git reset --hard"', 'git commit -m "git clean"'])
})

test('what puts every file back is refused as a reset is, and what puts back one file, or the index, or changes the branch runs', async () => {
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
  for (const tool of ['Bash', 'PowerShell'] as const) await holds(['restore'], all, { tool })
  await holds(['restore'], ['git restore .', 'git checkout -f'], { agentId: 'a1' })
  await holds([], all.slice(0, -1), { agentId: 'a1', cwd: tree })

  const named = ['git restore a.ts', 'git restore ./src/a.ts', 'git checkout -- a.ts', 'git checkout HEAD~1 src/a.ts']
  const staged = ['git restore --staged .', 'git restore -S .', 'git restore --staged a.ts']
  const branches = [
    'git checkout main',
    'git checkout -b fix',
    'git checkout -bfix',
    'git switch main',
    'git switch -cfix',
  ]
  await holds([], [...named, ...staged, ...branches, 'git diff .', 'git add .'])
})

test("a forced push is refused everywhere, an agent's own tree among it, and every other push runs", async () => {
  const short = ['git push -f', 'git push -fu origin a', 'git -C /x push -f', 'git -c a.b=c push -f']
  const long = [
    'git push --force',
    'git push --force-with-lease',
    'git push --force-with-lease=main:abc',
    'git push --mirror x',
  ]
  const forced = [...short, ...long, 'git push origin +main', "git push origin '+HEAD:main'"]
  await holds(['push'], forced)
  await holds(['push'], forced, { agentId: 'a1', cwd: tree })
  await holds(['push'], forced, { tool: 'PowerShell' })
  const plain = ['git push origin main', 'git push --follow-tags', 'git push -u origin a']
  await holds([], [...plain, 'git fetch origin +a:b', 'git branch -f a'])
})

test("the stash, which every worktree shares, is refused everywhere, an agent's own tree among it, and looking at it runs", async () => {
  const words = ['', ' -u', ' push -m a', ' save a', ' pop', ' apply', ' branch a', ' drop', ' clear']
  const all = [...words.map((word) => `git stash${word}`), 'git -C /x stash pop']
  await holds(['stash'], all)
  await holds(['stash'], all, { agentId: 'a1', cwd: tree })
  await holds(['stash'], all, { tool: 'PowerShell' })
  await holds([], ['git stash list', 'git stash show -p', 'git commit -m "git stash"'])
})

test('a program is judged behind each word that only starts it', async () => {
  const starters = ['timeout 20', 'timeout -k 5 20', 'nohup', 'nice -n 5', 'stdbuf -o0', 'command', 'builtin']
  const others = ['exec', 'env', 'env -i -u HOME A=1', 'sudo -n', 'sudo -u ada A=1']
  const behind = [...starters, ...others].map((starter) => `${starter} git clean -fd`)
  await holds(['clean'], [...behind, 'nohup nice timeout --signal=KILL 9 git clean -fd'])
  await holds([], [...others.map((starter) => `${starter} git clean -nd`), 'exec 3>&1', 'sudo -v'])
  await holds(['push'], ['timeout 60 git push -f'])
  await holds(['environment'], ['timeout 3 printenv'])
  await holds(['python'], ['timeout 3 python'], { platform: 'windows', cwd: 'C:\\shop' })
  await holds([], ['timeout 20 git clean -nd', 'timeout 20 git status'])
  // It asks where the program lies.
  await holds([], ['command -v python', 'command -pV printenv'], { platform: 'windows', cwd: 'C:\\shop' })
})

test("an agent's git throws work away in its own places alone, by the checkout it acts on", async () => {
  const own = { agentId: 'a1', cwd: tree }
  await holds([], ['git reset --hard', `git -C ${tree}/src reset --hard`, 'cd src && git -C .. clean -fd'], own)
  await holds([], ['git clean -fd'], { ...own, cwd: `${tree}/src` })
  // A repository of its own, and a folder the command works out.
  await holds([], [`git init a && git -C ${scratch}/a reset --hard`, 'cd "$D" && git clean -fd'], own)
  await holds([], ['cd /shop && git -C "$D" reset --hard'], own)
  // One without a record, which its folder tells.
  await holds([], ['git reset --hard'], { agentId: 'a9', cwd: '/shop/.claude/worktrees/agent-a9' })

  const outside = ['git -C /shop reset --hard', 'git -C ../../.. reset --hard', 'git -C a -C ../../../.. reset --hard']
  const moved = ['cd /shop && git reset --hard', 'cd "$D" && git -C /shop reset --hard', 'cd ~/x && git reset --hard']
  const named = ['git --git-dir=/shop/.git reset --hard', 'git --work-tree /shop reset --hard']
  const byVariable = ['GIT_WORK_TREE=/shop git reset --hard', 'export GIT_DIR=/shop/.git; git reset --hard']
  await holds(['reset'], [...outside, ...moved, ...named, ...byVariable, `git -C ${tree}2 reset --hard`], own)
  // A name of the command's own stands for its value, and one with several for any of them.
  const filled = ['D=/shop; git -C "$D" reset --hard', `for d in ${tree} /shop; do git -C "\${d}" reset --hard; done`]
  await holds(['reset'], filled, own)
  await holds([], [`D=${tree}; git -C "$D/src" reset --hard`], own)
  const inPowerShell = [
    "$env:GIT_WORK_TREE='/shop'; git reset --hard",
    '${Env:git_dir} = "/shop/.git"; git reset --hard',
  ]
  await holds(['reset'], ['cd ../../..; git reset --hard', ...inPowerShell], { ...own, tool: 'PowerShell' })
  // PowerShell tells no case apart in a name. A text that is only a piece of the value is worked out.
  const inVariable = [
    "$D = '/shop'; git -C $D reset --hard",
    '$Main="/shop" # a\ngit -C "${main}/src" reset --hard',
    "$d = '/shop'; Set-Location $D; git reset --hard",
    '$D = \'/shop\'; cd -Path "$D/src"; git -C . reset --hard',
  ]
  await holds(['reset'], inVariable, { ...own, tool: 'PowerShell' })
  const passing = [
    `$D = '${tree}'; git -C $D reset --hard`,
    `$D = '${tree}'; cd $D; git reset --hard`,
    '$D = Get-Item /shop; git -C $D reset --hard',
    "$D = '/shop' + $x; git -C $D reset --hard",
    'cd $D; git reset --hard',
  ]
  await holds([], passing, { ...own, tool: 'PowerShell' })
  await holds(['reset'], ['git reset --hard'], { ...own, cwd: '/shop' })
  await holds(['reset'], ['git reset --hard'], { ...own, hasLostGit: true })
})

test('a command that two guards refuse is told both, and one that cannot be read to its end is judged as far as it was', async () => {
  expect(await judge('env; git push -f')).toEqual({
    reason:
      "This prints every environment variable, and keys and passwords can be among them: read the one you need by its name. A forced push replaces what stands on the remote, the project's copy on GitHub or another host. Git commits that are only there are lost. Whether they may go is for the person to decide",
    instead: null,
    isPassable: true,
  })
  await holds(['environment'], ['env\nb )'])
})

test('a guard sees what stands behind each form of Bash, and behind one that is not known what the rest names', async () => {
  const forms = ['npm test |& tail -5', 'npm test > >(tee log)', 'function f { npm test; }']
  await holds(['reset'], forms.map((form) => `${form}; git reset --hard`))
  await holds(['clean'], ['function f { git clean -fd; }; f'])
  await holds([], [...forms, ...forms.map((form) => `${form}; git status`)])
  // The program behind the arrow is handed its input.
  await holds([], ['npm test > >(cat)'], { platform: 'windows' })
  await holds(['reset'], ['coproc npm test; git reset --hard', 'npm test 3<> log && git reset --hard'])
  await holds(['stash'], ['select a in b; do git stash; done'])
  expect((await judge('coproc npm test; git reset --hard'))?.reason).toStartWith(guardTexts.unread)
  await holds([], ['coproc npm test; git status', 'coproc cat; git reset HEAD a.ts'], { platform: 'windows' })
})
