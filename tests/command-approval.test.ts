// The person's yes to a command of the project's file.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { JsonObject } from '../mod/core/types.ts'
import { keyOf } from '../mod/core/paths.ts'
import { makeScope } from '../mod/events/session.ts'
import { mayRun } from '../mod/io/command-approval.ts'
import { data, held, makeCaller, me, run, worked } from './caller.ts'
import type { Given } from './engine.ts'

const install = 'pnpm install'
/** The SHA-256 of `install`, by another program. */
const digest = '005d0b7e5c261dcc5e2f8568e69a0b30e889a3275b55b18ec20a7deef0081e90'
const all = { 'tree.setup': install, gate: 'pnpm test', 'land.steps': [{ command: 'pnpm build', paths: ['src/**'] }] }
const them = ['Run them', 'Do not run them']
const it = ['Run it', 'Do not run it']
const failing = (reason: string) => (): Promise<string> => Promise.reject(new Error(reason))
const esc = failing("$.ui.ask: no answer (The user doesn't want to proceed with this tool use.)")

interface Shown {
  readonly question: string
  readonly options: readonly string[]
  /** What stood in the conversation by then. */
  readonly above: readonly string[]
}

/** A folder with these settings, in the conversation that holds its work, and a dialog that `answer` answers. */
function folderOf(
  settings: JsonObject,
  answer: () => Promise<string>,
  given: Given = {},
  onSecond: (second: number) => void | Promise<void> = () => undefined,
) {
  const engine = makeCaller({
    ...given,
    files: { ...worked(me).files, '/shop/.claude/orchestra/config.json': JSON.stringify(settings), ...given.files },
  })
  engine.state.set('heldWork', 'shop')
  const shown: Shown[] = []
  const programs: string[] = []
  const $ = {
    ...engine.$,
    ui: {
      ...engine.$.ui,
      ask: (question: string, options: readonly string[]) => {
        shown.push({ question, options, above: engine.logged.map(({ text }) => text) })
        // Claude Code refuses a longer one before it opens the dialog.
        return question.length > 2000 ? failing('$.ui.ask: InputValidationError')() : answer()
      },
    },
    // Each program takes the second it is asked to. A digest is waited for, so that the call that asks goes on meanwhile.
    process: {
      run: async (argv: readonly string[]) => {
        programs.push(argv.join(' '))
        await onSecond(programs.length)
        await keyOf('/shop')
        await engine.$.clock.sleep(1000)
        return { exitCode: 0, stdout: '', stderr: '' }
      },
    },
  } as unknown as EngineInterface
  const ask = async (command: string, mayAsk?: boolean, signal = run.signal) =>
    mayRun($, await makeScope($, { ...run, signal }), command, mayAsk)
  const change = (now: JsonObject) => engine.files.set('/shop/.claude/orchestra/config.json', JSON.stringify(now))
  const stored = () =>
    [...engine.files].flatMap(([path, text]) =>
      path.startsWith(`${data}/policies/`) ? [JSON.parse(text) as Record<string, unknown>] : [],
    )
  return { ...engine, $, ask, change, stored, shown, programs }
}

const saying = (words: string) => () => Promise.resolve(words)
/** The commands a dialog showed, each on lines of its own. */
const commandsIn = ({ question }: Shown): string =>
  question.slice(question.indexOf('\n\n') + 2, question.lastIndexOf('\n\n'))

const yesTo = (change: JsonObject): string =>
  JSON.stringify({
    id: 'y',
    words: 'Run it',
    question: null,
    argument: null,
    work: 'shop',
    at: '2026-01-02T03:04:05+00:00',
    workspace: '/shop',
    digest,
    ...change,
  })

test('one dialog shows every command of the file that has no yes, whichever of them runs first', async () => {
  const yes = { [`${data}/policies/y.json`]: yesTo({}) }
  const cases = [
    { settings: all, given: {}, first: 'pnpm build', shown: `- ${install}\n- pnpm test\n- pnpm build`, options: them },
    { settings: all, given: { files: yes }, first: 'pnpm test', shown: '- pnpm test\n- pnpm build', options: them },
    {
      settings: { ...all, gate: install, 'land.steps': [] },
      given: {},
      first: install,
      shown: `- ${install}`,
      options: it,
    },
  ]
  for (const { settings, given, first, shown, options } of cases) {
    const folder = folderOf(settings, saying(options[0] ?? ''), given)
    expect(await folder.ask(first)).toEqual('allowed')
    expect(folder.shown.map((one) => [commandsIn(one), one.options])).toEqual([[shown, options]])
  }
})

test('a yes is stored for each command as it stands, and a later conversation is not asked again', async () => {
  const token = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  // The signs a dialog may hide or obey are shown as their escapes, and the digest is that of the command itself.
  const lines = 'echo "Grüße"\nls\t\u001b[8m\u202e'
  const settings = { 'tree.setup': install, gate: lines, 'land.steps': [{ command: `push ${token}`, paths: ['a'] }] }
  const folder = folderOf(settings, saying('Run them'))
  expect(await folder.ask(install)).toEqual('allowed')
  expect(commandsIn(folder.shown[0] as Shown)).toEqual(
    `- ${install}\n- echo "Grüße"\nls\t\\u{1b}[8m\\u{202e}\n- push ${token}`,
  )
  const entry = { words: 'Run them', argument: null, work: 'shop', workspace: '/shop' }
  expect(folder.stored()).toMatchObject([
    { ...entry, digest, question: install },
    { ...entry, digest: 'd1fd7c3cc5f4b3da891e15b6ce53a3e87cecbe3ace0933d3a2718fc8534042e8' },
    entry,
  ])
  expect(JSON.stringify(folder.stored())).not.toContain(token)
  const later = folderOf(settings, esc, { files: Object.fromEntries(folder.files) })
  for (const command of [install, lines, `push ${token}`]) expect(await later.ask(command)).toEqual('allowed')
  expect(later.shown).toEqual([])
  // Whoever deletes the files takes the yes back, in the conversation that gave it too.
  for (const path of [...folder.files.keys()]) if (path.includes('/policies/')) folder.files.delete(path)
  await folder.ask(install)
  expect(folder.shown.length).toEqual(2)
})

test('a stored yes counts for that text in that folder alone, and one that cannot be read counts as none', async () => {
  const other = `${data}/policies/x.json`
  const mine = `${data}/policies/y.json`
  const cases: readonly (readonly [string, Given['files'], number])[] = [
    [install, { [mine]: yesTo({}), [other]: '{' }, 0],
    [`${install} `, { [mine]: yesTo({}) }, 1],
    [install, { [mine]: yesTo({ workspace: '/other' }) }, 1],
    [install, { [mine]: yesTo({ digest: null, workspace: null }) }, 1],
    [install, { [mine]: '{' }, 1],
  ]
  for (const [command, files, dialogs] of cases) {
    const folder = folderOf({ 'tree.setup': command }, saying('Run it'), { files: files ?? {} })
    expect([command, files, await folder.ask(command), folder.shown.length]).toEqual([
      command,
      files,
      'allowed',
      dialogs,
    ])
  }
})

test('a no holds for each command that was shown until its text changes, and is stored nowhere', async () => {
  const folder = folderOf(all, saying('Do not run them'))
  for (const command of [install, 'pnpm test', 'pnpm build', install]) {
    expect(await folder.ask(command)).toEqual('refused')
  }
  expect([folder.shown.length, folder.stored()]).toEqual([1, []])
  folder.change({ ...all, gate: 'pnpm test -r' })
  await folder.ask('pnpm test -r')
  expect(folder.shown.slice(1).map(commandsIn)).toEqual(['- pnpm test -r'])
  // A yes stored since then is the newer word.
  folder.files.set(`${data}/policies/y.json`, yesTo({}))
  expect(await folder.ask(install)).toEqual('allowed')
})

test('no answer and words of the person count neither as a yes nor as a no', async () => {
  for (const answer of [esc, saying('Run them, but later'), saying('')]) {
    const folder = folderOf(all, answer)
    expect([await folder.ask(install), await folder.ask(install)]).toEqual(['unasked', 'unasked'])
    expect([folder.shown.length, folder.stored()]).toEqual([2, []])
  }
})

test('commands too long for one question each stand whole above the dialog, which shows how they begin', async () => {
  const one = `one ${'x'.repeat(2500)} end`
  const many = Array.from({ length: 40 }, (_none, index) => `echo ${String(index)} ${'y'.repeat(60)}`)
  const cases = [
    { commands: [one], lines: [/^- one x{96} \[\.\.\.\]$/], options: it },
    { commands: ['ls\nrm -r /', one], lines: [/^- ls \[\.\.\.\]$/, /^- one x+ \[\.\.\.\]$/], options: them },
    { commands: many, lines: [/^- echo 0 y{60}$/, /^- and \d+ more, listed above$/], options: them },
  ]
  for (const { commands, lines, options } of cases) {
    const steps = commands.map((command) => ({ command, paths: ['a'] }))
    const folder = folderOf({ 'land.steps': steps }, saying(options[0] ?? ''))
    for (const command of commands) expect(await folder.ask(command)).toEqual('allowed')
    expect(folder.shown.length).toEqual(1)
    const { question, above } = folder.shown[0] as Shown
    // A terminal draws a line break within one call as an unknown sign, and of a line the first 2,000 characters.
    expect(above.filter((line) => line.includes('\n') || line.length > 2000)).toEqual([])
    expect(above.join('')).toEqual(commands.map((command) => `- ${command.replace('\n', '')}`).join(''))
    const rows = commandsIn(folder.shown[0] as Shown).split('\n')
    expect([rows[0], rows.at(-1)]).toEqual(
      [lines[0], lines.at(-1)].map((line) => expect.stringMatching(line as RegExp)),
    )
    expect(question).toContain('whole in the conversation above')
  }
})

test('where Claude Code opens no dialog the person reads why the commands do not run', async () => {
  const folder = folderOf(all, failing('$.tool.call: no tool named "AskUserQuestion" in this session'))
  expect(await folder.ask(install)).toEqual('unasked')
  expect(folder.logged.map(({ text }) => text)).toEqual([
    "Orchestra needs your yes to 3 commands in this project's file .claude/orchestra/config.json and could not ask you, " +
      'so they do not run. It asks again the next time the work needs one of them. Claude Code did not open the question ' +
      'and said: no tool named "AskUserQuestion" in this session',
  ])
  const closed = folderOf(all, esc)
  await closed.ask(install)
  expect(closed.logged).toEqual([])
})

test('a call that may not ask goes by what the person said, and shows no dialog', async () => {
  const folder = folderOf({ 'tree.setup': install }, saying('Do not run it'), {
    files: { [`${data}/policies/y.json`]: yesTo({}) },
  })
  expect([await folder.ask(install, false), await folder.ask('changed', false)]).toEqual(['allowed', 'unasked'])
  expect(folder.shown).toEqual([])
  await folder.ask('changed')
  expect([await folder.ask('changed', false), folder.shown.length]).toEqual(['refused', 1])
})

test('calls that come while the dialog stands wait for its answer second by second in a program', async () => {
  const cases = [
    { platform: 'windows', words: 'Run them', comes: 'allowed', program: 'ping -n 2 127.0.0.1' },
    { platform: 'linux', words: 'Do not run them', comes: 'refused', program: 'sleep 1' },
  ] as const
  for (const { platform, words, comes, program } of cases) {
    const env = { USERPROFILE: '/home/ada', HOME: '/home/ada' }
    const folder = folderOf(
      all,
      () =>
        new Promise((resolve) => {
          folder.$.clock.after(60_000, () => {
            resolve(words)
          })
        }),
      { platform, env },
    )
    expect(await Promise.all([install, install, 'pnpm test'].map((command) => folder.ask(command)))).toEqual([
      comes,
      comes,
      comes,
    ])
    expect([folder.shown.length, new Set(folder.programs)]).toEqual([1, new Set([program])])
  }
})

test('a call waits no longer than its own time, the call that asks and the program allow, and the dialog goes on', async () => {
  const cases = [
    { ends: 'the time', after: 900, asker: 'allowed' },
    { ends: 'its own call', after: 3, asker: 'allowed' },
    { ends: 'the asking call', after: 3, asker: 'allowed' },
    { ends: 'the dialog', after: 3, asker: 'unasked' },
    { ends: 'the program', after: 3, asker: 'allowed' },
  ] as const
  for (const { ends, after, asker } of cases) {
    const [asking, waiting] = [new AbortController(), new AbortController()]
    const dialog: { answer: (words: string) => void; close: () => void } = {
      answer: () => undefined,
      close: () => undefined,
    }
    let open = (): void => undefined
    const isOpen = new Promise<void>((resolve) => {
      open = resolve
    })
    const stands = () =>
      new Promise<string>((resolve, reject) => {
        dialog.answer = resolve
        dialog.close = () => {
          reject(new Error('dismissed'))
        }
        open()
      })
    const folder = folderOf({ 'tree.setup': install }, stands, {}, (second) => {
      if (second !== 3) return
      if (ends === 'its own call') waiting.abort()
      if (ends === 'the asking call') asking.abort()
      if (ends === 'the dialog') dialog.close()
      if (ends === 'the program') throw new Error('failed to start: ENOENT')
    })
    const first = folder.ask(install, true, asking.signal)
    await isOpen
    expect([ends, await folder.ask(install, true, waiting.signal)]).toEqual([ends, 'unasked'])
    expect([ends, folder.programs.length]).toEqual([ends, after])
    dialog.answer('Run it')
    expect([ends, await first, folder.shown.length]).toEqual([ends, asker, 1])
  }
})

test('a yes that cannot be stored counts for this conversation', async () => {
  const taken = JSON.stringify({ conversation: 'other', title: null, work: 'shop' })
  for (const breaks of ['the disk is full', 'the folder is taken'] as const) {
    const folder = folderOf({ 'tree.setup': install }, () => {
      if (breaks === 'the folder is taken') folder.files.set(held, taken)
      return Promise.resolve('Run it')
    })
    const { fs } = folder.$ as unknown as { fs: { write: (path: string, text: string) => Promise<void> } }
    const write = fs.write
    fs.write = (path, text) =>
      breaks === 'the disk is full' && path.includes('/policies/')
        ? Promise.reject(new Error(`$.fs.write(${path}) failed: ENOSPC`))
        : write(path, text)
    expect([await folder.ask(install), await folder.ask(install, false)]).toEqual(['allowed', 'allowed'])
    expect([breaks, folder.stored(), folder.shown.length]).toEqual([breaks, [], 1])
    // `/cd` leads the conversation to another project.
    const session = { ...folder.$.session, root: () => Promise.resolve('/other') }
    folder.files.set('/other/a.txt', '')
    const scope = await makeScope({ ...folder.$, session }, run)
    expect(await mayRun(folder.$, scope, install, false)).toEqual('unasked')
  }
})
