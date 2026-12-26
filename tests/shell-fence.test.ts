// The fence over the shell commands of orchestra's agents: what publishes is refused in both shells, and in Bash what would
// change a file outside the agent's places by a path or a folder the command writes out. Everything else goes on. And the
// one that keeps programs off the graphics card, for a command and for a script that is written. No case starts a program.
import type { AgentInfo, EngineInterface, ToolCallInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Ruling } from '../mod/core/records.ts'
import { answerCheck } from '../mod/events/check.ts'
import { answerFileCall } from '../mod/events/edits.ts'
import { answerShellCall } from '../mod/events/shell.ts'
import { cardTexts } from '../mod/text/shell-fence.ts'
import { agentFiles, data, held, makeCaller, me, run, worked } from './caller.ts'

const tree = '/shop/.claude/worktrees/agent-a1'
const neighbour = '/shop/.claude/worktrees/agent-a10'
const shared = '/home/ada/.cache/orchestra/shop/shop-1/scratch'
const scratch = `${shared}/S1-BUILD`
const pad = '/tmp/claude/scratchpad'

/** `a1` has a record, and `a2` and `a3` were let out without an order, `a3` without a tree. */
const files: Readonly<Record<string, string>> = {
  ...worked(me).files,
  ...agentFiles('a1', 'S1-BUILD'),
  ...Object.fromEntries([tree, neighbour, '/shop/.claude/worktrees/agent-a2'].map((path) => [`${path}/.git`, ''])),
  [`${tree}/src/a.ts`]: '',
  [`${scratch}/notes.md`]: '',
  [`${shared}/S2-BUILD/notes.md`]: '',
  [`${pad}/a.txt`]: '',
  '/other/a': '',
  '/other docs/a.md': '',
}
const links = { [`${scratch}/link`]: '/other' }

interface Setting {
  readonly tool?: 'Bash' | 'PowerShell'
  readonly agentId?: string
  /** The folder the agent's shell starts each command in, where it is not its tree. */
  readonly cwd?: string
  readonly isReadOnly?: true
  readonly isWindows?: boolean
}

/** What the agent reads where the command is refused, or `null` where it goes on. */
async function refusalOf(command: string, setting: Setting = {}) {
  const { tool = 'Bash', agentId = 'a1', cwd = `/shop/.claude/worktrees/agent-${agentId}`, isReadOnly } = setting
  const { isWindows = false } = setting
  // On Windows every folder stands on the drive C:.
  const drive = isWindows ? 'C:' : ''
  const given = Object.entries({ ...files, [`${data}/held/${await keyOf(`${drive}/shop`)}.json`]: files[held] ?? '' })
  const { $ } = makeCaller({
    files: Object.fromEntries(given.map(([path, text]) => [`${drive}${path}`, text])),
    links: isWindows ? {} : links,
    cwd: isWindows ? `C:${cwd}`.replaceAll('/', '\\') : cwd,
    env: isWindows ? { USERPROFILE: String.raw`C:\home\ada` } : { HOME: '/home/ada' },
  })
  const agents = ['a1', 'a2', 'a3'].map((id) => ({ id, type: 'orchestra:writer' }) as AgentInfo)
  const info = { transcriptPath: '', platform: isWindows ? 'windows' : 'linux', scratchpadDir: `${drive}${pad}` }
  const root = { kind: 'dir', size: 0, mtimeMs: 0, isLink: false, realPath: `${drive}/` }
  // A drive's letter answers to either case, as on Windows.
  const onDisk = (path: string): string => path.replace(/^[a-z]:/, (letter) => letter.toUpperCase())
  const own = {
    ...$,
    agent: { list: () => Promise.resolve(agents) },
    plugin: { root: '/plugins/orchestra' },
    fs: {
      ...$.fs,
      stat: (path: string) => (path === '/' ? Promise.resolve(root) : $.fs.stat(onDisk(path))),
      list: (path: string) => $.fs.list(onDisk(path)),
    },
    session: { ...$.session, info: () => Promise.resolve(info), root: () => Promise.resolve(`${drive}/shop`) },
  } as unknown as EngineInterface
  const e = { tool, input: { command }, agentId, ...(isReadOnly === undefined ? {} : { isReadOnly }) }
  const verdict = await answerCheck(own, e, {
    ...run,
    goOn: () => Promise.resolve({ decision: 'allow', rule: 'Bash' }),
  })
  if (verdict.decision === 'allow') return null
  const { reason = '' } = verdict
  expect(reason).toContain(`Orchestra refused "${tool}". `)
  expect(reason).toContain('message the coordinator')
  expect(reason).not.toContain('override')
  return reason
}

/** The path a refusal names, `publishes` for one of publishing, or `null` where the command goes on. */
async function judge(command: string, setting?: Setting) {
  const reason = await refusalOf(command, setting)
  if (reason === null || / publishes work/.test(reason)) return reason === null ? null : 'publishes'
  return /^.*?"\. (.*) (?:is in none of the places|belongs to the project's own folder)/.exec(reason)?.[1] ?? reason
}

type Case = readonly [command: string, path: string | null, setting?: Setting]

async function compare(cases: readonly Case[]): Promise<void> {
  for (const [command, path, setting] of cases)
    expect([command, await judge(command, setting)]).toEqual([command, path])
}
const passing = (commands: readonly string[], setting?: Setting): Case[] =>
  commands.map((command) => [command, null, setting ?? {}])

test('each of the five forms is refused outside the places with the path, and passes in them and to the null device', async () => {
  const redirects = ['>', '>>', '2>', '2>>', '&>', '&>>', '>|', '>&']
  await compare([
    ...redirects.map((operator): Case => [`x ${operator} /other/a`, '/other/a']),
    ...passing(redirects.map((operator) => `x ${operator} ${tree}/a`)),
    ...passing(
      [`${scratch}/a`, `${pad}/a`, '/dev/null', '/dev/stderr', '/dev/fd/3', '/dev/tcp/localhost/3000'].map(
        (path) => `x > ${path}`,
      ),
    ),
    ['echo x > /tmp/a', '/tmp/a'],
    ['echo x > ~/a', '/home/ada/a'],

    ['rm -rf /other/a', '/other/a'],
    ['rm a /other/b', '/other/b'],
    ['rm -- /other/a', '/other/a'],
    ['/bin/rm.exe /other/a', '/other/a'],
    ['timeout 60 rm -rf /other/a', '/other/a'],
    ['rm /other/*.md', '/other'],
    ...passing([`rm -rf ${tree}/src ${scratch}/*.md`]),

    ['mv /other/a .', '/other/a'],
    ['mv a /other/', '/other'],
    ['mv -t/other a', '/other'],
    ...passing([`mv ${tree}/src/a.ts ${scratch}/`]),

    ['cp a b /other/', '/other'],
    ['cp -vt /other a', '/other'],
    ['cp --target-directory=/other a', '/other'],
    ['cp --target-directory /other a', '/other'],
    ...passing(['cp /other/a .', `cp -t ${scratch} /other/a`]),

    ...['-i', '-i.bak', '--in-place', '-ni', '-Ei', '-i -e'].map((option): Case => [
      `sed ${option} s/a/b/ /other/a`,
      '/other/a',
    ]),
    ...["-i -pe 's/a/b/'", "-pi.bak -e 's/a/b/'", "-0pi -e 's/a/b/'", 'run.pl'].map((options, index): Case => [
      `perl ${options} /other/a`,
      index === 3 ? null : '/other/a',
    ]),
    ...passing([`sed -i s/a/b/ ${tree}/src/a.ts`, `perl -pi -e 's/a/b/' ${tree}/src/a.ts`]),
  ])
})

test('what opens with / and is no path that changes passes: a script, a text, an input, a read and a descriptor', async () => {
  await compare(
    passing([
      "sed -Ei '/foo/d' a.txt",
      "sed -i -e '/x/d' f",
      "sed -i '' '/x/d' f",
      "perl -pi -e '/x/ and s/a/b/' f",
      'cat <<E\n/other/a\nE',
      'cat <<< /other/a',
      'sort < /other/a',
      `cd /other && x 2>&1 && x >&2 && x 2>&-`,
      'sed s/a/b/ /other/a',
      'cat /other/a',
      'git -C /other log',
    ]),
  )
})

test('every part of a command is judged, and of one that cannot be read to its end the parts before it', async () => {
  await compare([
    [`rm ${tree}/a && echo x > /other/b`, '/other/b'],
    ['for f in 1 2; do rm /other/a; done', '/other/a'],
    ['ls | cat > /other/a', '/other/a'],
    ['echo "$(rm /other/a)"', '/other/a'],
    ['for f in 1 2; do echo x; done > /other/a', '/other/a'],
    ['rm /other/a\necho "x', '/other/a'],
    ['echo "x\nrm /other/a', null],
    // Behind a form that is not known what the rest names in full is judged.
    ['ls |& cat; rm /other/a', '/other/a'],
    ['ls > >(cat > /other/a)', '/other/a'],
    ['coproc ls; rm /other/a', '/other/a'],
    ['coproc ls; echo x >> /other/a', '/other/a'],
    [`coproc ls; rm ${tree}/a`, null],
    ['coproc ls; cat /other/a 2>&1', null],
    ['coproc ls; git push', 'publishes'],
  ])
})

test('what Claude Code reports as read-only passes and is not read', async () => {
  await compare([
    ['rm /other/a', null, { isReadOnly: true }],
    ['rm /other/a', '/other/a'],
  ])
})

test('a path that is not written in full lies in the folder its part of the command runs in', async () => {
  const loop = `for f in a.md b.md; do perl -i -pe 's/a/b/' "$f"; done`
  const named = "perl -i -pe 's/a/b/' a.md"
  await compare([
    [`cd "/other docs" && ${loop}`, '/other docs/b.md'],
    [`cd "/other docs" && ${named}`, '/other docs/a.md'],
    [`cd ${tree} && echo x > ../../../a`, '/shop/a'],
    ['cd /other && F=a.md; rm "$F"', '/other/a.md'],
    [`cd ${tree} && for f in src/a.ts ../b; do rm "$f"; done`, '/shop/.claude/worktrees/b'],
    ['cd /other && rm *.md', '/other'],
    ['cd /other && rm a && cd -', '/other/a'],
    ['pushd /other && rm a && popd', '/other/a'],
    ['cd /other && F=a.md; F="$F.bak"; rm "$F"', '/other/a.md'],
    ['cd ~ && rm a', '/home/ada/a'],
    ['cd / && rm a', '/a'],
    ['cd /other && cd sub && rm a', '/other/sub/a'],
    ['cd ../.. && rm a', '/shop/.claude/a'],
    ['cd src && echo x > ../../../a', '/shop/.claude/a'],
    ['OUT=/other/a; echo x > "$OUT"', '/other/a'],
    ...passing([
      `cd ${tree} && ${loop}`,
      `cd ${scratch} && ${named}`,
      '(cd /other; ls); rm a',
      'rm src/a.ts',
      'cd src && echo x > ../a',
      `cd ${shared} && echo x > ../scratch/S1-BUILD/f`,
      `cd /other && rm ${tree}/a`,
      `cd /other && D=${scratch}; ls > "$D/list"`,
      'cd /other && ls > /dev/null',
      'cd /other && git log 2>&1',
    ]),
  ])
})

test("a refusal names the copy of the project's own file, and else the places with the way to write in the scratch folder", async () => {
  expect(await refusalOf('cd src && echo x > ../../../../src/a.ts')).toContain(`change ${tree}/src/a.ts instead`)
  const inScratch = 'In the scratch folder use the Write tool'
  expect(await refusalOf('echo x > /tmp/a')).toContain(`: ${tree}, ${scratch}, ${pad}. ${inScratch}`)
  expect(await refusalOf('echo x > /tmp/a', { agentId: 'a2' })).not.toContain(inScratch)
})

test("an agent without a tree changes nothing in the person's folder, where its shell stands", async () => {
  const setting = { agentId: 'a3', cwd: '/shop' }
  await compare([
    ['echo x >> brief.md', '/shop/brief.md', setting],
    ["sed -i 's/a/b/' brief.md", '/shop/brief.md', setting],
    ['rm *.txt', '/shop', setting],
    ['cd src && pandoc a.docx -t plain > notes.md', '/shop/src/notes.md', setting],
    ['echo x > a', '/shop/src/a', { ...setting, cwd: '/shop/src' }],
    ...passing([`cd ${pad} && echo x > a`, `cp brief.md ${pad}/`, 'ls > /dev/null', 'cat < brief.md'], setting),
  ])
})

test('what the command does not tell passes: a folder or a name set elsewhere or worked out, another form', async () => {
  await compare(
    passing([
      'cd "$D" && rm ../a',
      'cd $(mktemp -d) && rm ../a',
      'cd /other && git diff > "$SCRATCH/d.txt"',
      'cd /other && T=$(mktemp); sort a > "$T"',
      'cd /other && for f in $(ls); do rm "$f"; done',
      'cd /other && rm $(cat list)',
      'rm "/other/$f"',
      'a=$a$a; cd /other && rm "$a"',
      'tee /other/a',
      'bash -c "rm /other/a"',
      'find /other -delete',
      'python x.py',
      'git -C /other checkout .',
    ]),
  )
})

test('a path is judged where it lands, and a link that is removed as the link', async () => {
  await compare([
    [`echo x > ${scratch}/link/a`, '/other/a'],
    [`rm ${scratch}/link/a`, '/other/a'],
    [`rm -rf ${scratch}/link/`, '/other'],
    [`rm ${scratch}/link`, null],
    [`echo x > ${tree}/../agent-a10/a`, `${neighbour}/a`],
    [`echo x > ${neighbour}/a`, `${neighbour}/a`],
  ])
})

test("on Windows each spelling of a drive is read, and a path from Git Bash's own root or the network is refused", async () => {
  const isWindows = true
  await compare([
    ...['/c', 'C:', 'c:'].flatMap((drive): Case[] => [
      [`echo x > ${drive}${tree}/a`, null, { isWindows }],
      [`echo x > ${drive}/other/a`, 'C:/other/a', { isWindows }],
      [`cd ${drive}/other && rm a`, 'C:/other/a', { isWindows }],
      [`cd ${drive}${scratch} && rm a`, null, { isWindows }],
    ]),
    [String.raw`echo x > 'C:\other\a'`, 'C:/other/a', { isWindows }],
    [String.raw`rm 'C:\shop\.claude\worktrees\agent-a1\a'`, null, { isWindows }],
    ['echo x > ~/a', 'C:/home/ada/a', { isWindows }],
    ['echo x > /etc/a', 'C:/etc/a', { isWindows }],
    ['echo x > //server/share/a', '//server/share/a', { isWindows }],
    ['echo x > /dev/null', null, { isWindows }],
  ])
})

test('an agent that was let out without an order writes in the tree that bears its id and in none beside it', async () => {
  const setting = { agentId: 'a2' }
  await compare([
    ['echo x > /shop/.claude/worktrees/agent-a2/a', null, setting],
    [`echo x > ${tree}/a`, `${tree}/a`, setting],
  ])
})

test('a command that publishes is refused in both shells, wherever it stands and whatever folder it names', async () => {
  const both = ['git push', 'git -C /x push', 'git -c a=b push', 'git --no-pager push origin a', 'Git.exe push']
  const wrapped = ['timeout -k 5 60 git push', 'nohup nice -n 5 git push', 'env -u GITHUB_TOKEN git push']
  const made = ['gh pr create --fill', 'gh pr -R o/r create', 'gh --repo o/r issue create', 'gh pr new']
  await compare([
    ...[...both, ...made].flatMap((command): Case[] => [
      [command, 'publishes'],
      [command, 'publishes', { tool: 'PowerShell', isWindows: true }],
    ]),
    ...wrapped.map((command): Case => [command, 'publishes']),
    [`cd ${tree} && git push`, 'publishes'],
    ['for r in a b; do git push $r; done', 'publishes'],
    ['echo "$(gh issue create)"', 'publishes'],
    ['& git push', 'publishes', { tool: 'PowerShell', isWindows: true }],
    ['git add .; if ($?) { git push }', 'publishes', { tool: 'PowerShell', isWindows: true }],
  ])
})

test('what only holds the words of publishing passes, and PowerShell is read for publishing alone', async () => {
  await compare([
    ...passing([
      'git stash push',
      'env -u GITHUB_TOKEN gh pr view',
      'git commit -m "git push later"',
      'echo git push',
      'grep "gh pr create" a',
      'cat <<E\ngit push\nE',
      'gh pr view',
      'gh issue list',
    ]),
    ...passing(["Remove-Item /other/a; rm C:/other/a; 'x' > C:/other/a", 'git status; Get-ChildItem'], {
      tool: 'PowerShell',
      isWindows: true,
    }),
  ])
})

interface CardSetting {
  readonly agentId?: string
  readonly rulings?: readonly Partial<Ruling>[]
  /** What `override` and `unchecked` leave in the state. */
  readonly state?: Readonly<Record<string, string>>
}

const script = `${tree}/draw.mjs`

/** Whether a call goes on, as the coordinator's or as an agent's. `before` is what the script holds until then. */
async function runs(fields: Record<string, unknown>, { agentId, rulings = [], state = {} }: CardSetting = {}, before = '') {
  const ruling = { at: '2026-01-02T03:04:05+00:00', session: 'shop-1', options: [], recommended: null, reach: 'question' }
  const lines = rulings.map((one, at) =>
    JSON.stringify({ number: at + 1, ...ruling, withdraws: null, sets: null, note: null, replaces: null, ...one }),
  )
  const engine = makeCaller({
    cwd: agentId === undefined ? '/shop' : tree,
    files: { ...files, [`${data}/shop/rulings.jsonl`]: lines.map((line) => `${line}\n`).join(''), [script]: before },
  })
  for (const [key, value] of Object.entries({ offered: true, heldWork: 'shop', ...state })) engine.state.set(key, value)
  const agents = [{ id: 'a1', type: 'orchestra:writer' }]
  const $ = { ...engine.$, agent: { list: () => Promise.resolve(agents) }, plugin: { root: '/plugins/orchestra' } }
  const e = { tool_use_id: 'u1', ...fields, ...(agentId === undefined ? {} : { agentId }) } as unknown as ToolCallInput
  const answer = 'command' in fields ? answerShellCall : answerFileCall
  const goOn = () => Promise.resolve({ result: 'done' })
  const { deny } = await answer($ as unknown as EngineInterface, e, { ...run, goOn })
  if (deny !== undefined) expect(deny).toContain(cardTexts.refused)
  return deny === undefined
}

/** Holds that each of these commands goes on, or that none does. */
async function holdCommands(isRun: boolean, commands: readonly string[], tool = 'Bash'): Promise<void> {
  for (const command of commands) expect([command, await runs({ tool, command })]).toEqual([command, isRun])
}

const onCard = [
  '--enable-gpu',
  '--use-angle=d3d11',
  '--use-gl=egl',
  '--use-gl=angle --use-angle=vulkan',
  '--enable-features=Other,Vulkan',
]
const byProcessor = ['--disable-gpu', '--use-angle=swiftshader', '--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader']

test('a command that has a browser compute on the graphics card is refused, and one that has the processor draw goes on', async () => {
  await holdCommands(false, onCard.map((flags) => `chrome --headless ${flags} a.html`))
  await holdCommands(true, [...byProcessor.map((flags) => `chrome --headless ${flags} a.html`), 'chrome --enable-features=Other a.html'])
  await holdCommands(false, [
    'ANGLE="--use-angle=d3d11 --enable-gpu" node draw.mjs',
    'timeout 20 env ANGLE=--enable-gpu node draw.mjs',
    'bash -c "chrome --enable-gpu a.html"',
    'coproc ls; chrome --enable-gpu a.html',
    "node - <<'E'\nstart('--enable-gpu')\nE",
    "cat > draw.mjs <<'E'\nstart('--enable-gpu')\nE",
    'echo "chrome --enable-gpu" > run.sh',
  ])
  await holdCommands(false, ["$env:ANGLE='--enable-gpu'; node draw.mjs", "echo 'chrome --enable-gpu' > run.ps1", "Start-Process chrome -ArgumentList '--headless','--use-angle=d3d11'"], 'PowerShell')
})

test('a command that only speaks of the flags goes on', async () => {
  await holdCommands(true, [
    'grep -rn -- --enable-gpu . > found.txt',
    'git commit -m "Refuse --enable-gpu"',
    'F=--enable-gpu; rg -- "$F"',
    'echo "never --enable-gpu"',
    "cat > notes.md <<'E'\nNever --enable-gpu.\nE",
    "node - <<'E'\n// never --enable-gpu\nE",
  ])
})

test('a script that is written with one of the flags is refused, and one without, or a document, is written', async () => {
  const written = (content: string, path = script) => ({ tool: 'Write', file_path: path, content })
  for (const flags of onCard) {
    const content = `start([${flags.split(' ').map((flag) => `'${flag}'`).join(', ')}])`
    for (const agentId of [undefined, 'a1']) expect([content, agentId, await runs(written(content), { agentId })]).toEqual([content, agentId, false])
    expect([content, await runs(written(content, `${tree}/notes.md`))]).toEqual([content, true])
  }
  for (const flags of byProcessor) expect([flags, await runs(written(`start('${flags}')`))]).toEqual([flags, true])
  // The incident's own script took the name from outside.
  expect(await runs(written('start(`--use-angle=${process.env.ANGLE}`)'))).toBe(false)
  expect(await runs(written("// Never --enable-gpu.\nstart('--disable-gpu') // and no --use-gl=egl"))).toBe(true)
})

test('an edit is judged by what the script holds after it', async () => {
  const edit = (from: string, to: string) => ({ tool: 'Edit', file_path: script, old_string: from, new_string: to })
  for (const [before, from, to, isRun] of [
    ["start('--use-angle=swiftshader')", 'swiftshader', 'd3d11', false],
    ["start('--use-angle=swiftshader')\r\nend()", "swiftshader')\nend", "d3d11')\nend", false],
    ["start('--enable-gpu')", '--enable-gpu', '--disable-gpu', true],
    ["start('--enable-gpu', 390)", "'--enable-gpu', 390", "'--enable-gpu', 1280", true],
  ] as const) {
    expect([before, to, await runs(edit(from, to), {}, before)]).toEqual([before, to, isRun])
  }
})

test("only the person's own yes in the dialog allows the card, to the coordinator and to an agent", async () => {
  const command = { tool: 'Bash', command: 'chrome --enable-gpu a.html' }
  const content = { tool: 'Write', file_path: script, content: "start('--enable-gpu')" }
  const { question, yes } = cardTexts
  const allowed: Partial<Ruling> = { question, answer: yes, source: 'dialog' }
  const cases: readonly (readonly [string, CardSetting, boolean])[] = [
    ['allowed', { rulings: [allowed] }, true],
    ['allowed, as recommended', { rulings: [{ ...allowed, answer: `${yes} (Recommended)` }] }, true],
    ['not allowed', { rulings: [{ ...allowed, answer: 'Do not allow it' }] }, false],
    ['allowed, and then no more', { rulings: [allowed, { ...allowed, answer: 'Do not allow it' }] }, false],
    ['taken back', { rulings: [allowed, { question: null, answer: 'Stop that', source: 'chat', withdraws: 1 }] }, false],
    ['a yes that Claude wrote down', { rulings: [{ ...allowed, source: 'chat' }] }, false],
    ['a yes to another question', { rulings: [{ ...allowed, question: 'Which tea?' }] }, false],
    ['override', { state: { passOnce: 'the person agreed' } }, false],
    ['unchecked', { state: { uncheckedSession: 'shop-1' } }, false],
  ]
  for (const [label, setting, isRun] of cases) {
    for (const agentId of [undefined, 'a1']) {
      for (const fields of [command, content]) {
        expect([label, agentId, fields.tool, await runs(fields, { ...setting, agentId })]).toEqual([label, agentId, fields.tool, isRun])
      }
    }
  }
})
