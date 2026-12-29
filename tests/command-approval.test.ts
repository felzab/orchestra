// The person's yes to a command of the project's file.
import { expect, test } from 'claude-code/testing'
import type { JsonObject } from '../mod/core/types.ts'
import { keyOf } from '../mod/core/paths.ts'
import { mayRun } from '../mod/io/command-approval.ts'
import { makeScope } from '../mod/io/scope.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { approvalTexts } from '../mod/text/command-approval.ts'
import { partTexts } from '../mod/text/long-question.ts'
import { at, callOf, data, held, makeCaller, me, run, worked } from './caller.ts'
import { type Calls, loadLimit } from './engine.ts'
import { type Given, standIn } from './engine.ts'

const install = 'pnpm install'
/** The SHA-256 of `install`, by another program. */
const digest = '005d0b7e5c261dcc5e2f8568e69a0b30e889a3275b55b18ec20a7deef0081e90'
const all = { 'tree.setup': install, gate: ['pnpm test', 'pnpm build'].map((command) => ({ command, paths: ['src/**'] })) }
const them = ['Run them', 'Do not run them']
const it = ['Run it', 'Do not run it']
const failing = (reason: string) => (): Promise<string> => Promise.reject(new Error(reason))
const esc = failing("$.ui.ask: no answer (The user doesn't want to proceed with this tool use.)")

interface Shown {
  readonly question: string
  readonly options: readonly string[]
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
  const $ = standIn(engine.$, {
    ui: {
      ask: (question: string, options: readonly string[]) => {
        shown.push({ question, options })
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
  })
  const notes: string[] = []
  const ask = async (command: string, mayAsk?: boolean, signal = run.signal) =>
    mayRun($, { ...(await makeScope($, { ...run, signal })), notes }, command, mayAsk)
  const change = (now: JsonObject) => engine.files.set('/shop/.claude/orchestra/config.json', JSON.stringify(now))
  const stored = () =>
    [...engine.files].flatMap(([path, text]) =>
      path.startsWith(`${data}/policies/`) ? [JSON.parse(text) as Record<string, unknown>] : [],
    )
  return { ...engine, $, ask, change, stored, shown, programs, notes }
}

const saying = (words: string) => () => Promise.resolve(words)
/** The commands a dialog showed, each on lines of its own. */
const commandsIn = ({ question }: Shown): string =>
  question.slice(question.indexOf('\n\n') + 2, question.lastIndexOf('\n\n'))

const yesTo = (change: JsonObject): string =>
  JSON.stringify({
    id: 'y',
    words: 'Run it',
    question: install,
    work: 'shop',
    at,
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
      settings: { ...all, gate: install },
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
  const settings = { 'tree.setup': install, gate: [lines, `push ${token}`].map((command) => ({ command, paths: ['a'] })) }
  const folder = folderOf(settings, saying('Run them'))
  expect(await folder.ask(install)).toEqual('allowed')
  expect(commandsIn(folder.shown[0] as Shown)).toEqual(
    `- ${install}\n- echo "Grüße"\nls\t\\u{1b}[8m\\u{202e}\n- push ${token}`,
  )
  const entry = { words: 'Run them', work: 'shop', workspace: '/shop' }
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

test('a yes that is taken back brings the question again', async () => {
  const folder = folderOf({ 'tree.setup': install }, saying('Run it'))
  expect(await folder.ask(install)).toEqual('allowed')
  const call = callOf('rule', 'coordinator', { words: 'Ask me again first.', withdraw: install })
  expect((await answerCall(folder.$, makeRegistry(folder.$), call, run)).exitCode).toBe(0)
  await folder.ask(install)
  expect(folder.shown.length).toEqual(2)
})

test("a command goes by the person's rules on the shell first: one they deny is in no dialog and runs with no yes, and one they are asked about has the dialog's", async () => {
  const folder = folderOf(all, saying('Run it'), { files: { [`${data}/policies/y.json`]: yesTo({}) } })
  const asked: string[] = []
  const verdicts: Readonly<Record<string, 'deny' | 'ask'>> = { [install]: 'deny', 'pnpm test': 'deny', 'pnpm build': 'ask' }
  Object.assign(folder.$.tool, {
    check: ({ tool, input }: { readonly tool: string; readonly input: { readonly command: string } }) => {
      asked.push(`${tool} ${input.command}`)
      return Promise.resolve({ decision: verdicts[input.command] })
    },
  } satisfies Calls['tool'])
  expect([await folder.ask('pnpm build'), await folder.ask('pnpm test'), await folder.ask(install)]).toEqual(['allowed', 'barred', 'barred'])
  expect(folder.shown.map(commandsIn)).toEqual(['- pnpm build'])
  expect(new Set(asked)).toEqual(new Set([`Bash ${install}`, 'Bash pnpm test', 'Bash pnpm build']))
  // A session without the tool runs no command by orchestra either.
  Object.assign(folder.$.tool, { check: failing('no tool named "Bash" in this session') } satisfies Calls['tool'])
  expect(await folder.ask('pnpm build')).toBe('barred')
})

test('no answer and words of the person count neither as a yes nor as a no', async () => {
  const words = 'Run them, but later'
  for (const [answer, told] of [
    [esc, []],
    [saying(words), [approvalTexts.ownWords(words), approvalTexts.ownWords(words)]],
    [saying(''), []],
  ] as const) {
    const folder = folderOf(all, answer)
    expect([await folder.ask(install), await folder.ask(install)]).toEqual(['unasked', 'unasked'])
    expect([folder.shown.length, folder.stored(), folder.notes]).toEqual([2, [], told])
  }
})

/** What stands in one dialog of several between its first paragraph and the line that counts the parts. */
const listIn = ({ question }: Shown): string => /^.*?\n\n(.*)\n\nThis is part /s.exec(question)?.[1] ?? ''

test('commands too long for one question stand whole in several, of which the last alone offers the yes', { timeoutMs: loadLimit }, async () => {
  const { next, cut } = partTexts
  const one = `one ${'x'.repeat(3500)} end`
  const many = Array.from({ length: 45 }, (_none, index) => `echo ${String(index)} ${'y'.repeat(60)}`)
  for (const [commands, options, parts] of [
    [[one], it, 3],
    [['ls\nrm -r /', one], them, 4],
    [many, them, 3],
  ] as const) {
    const [yes, no] = options
    const answers = [...Array.from({ length: parts - 1 }, () => next), yes]
    const folder = folderOf({ gate: commands.map((command) => ({ command, paths: ['a'] })) }, () => Promise.resolve(answers.shift() ?? ''))
    for (const command of commands) expect(await folder.ask(command)).toEqual('allowed')
    expect(folder.shown.map((dialog) => dialog.options)).toEqual([...Array.from({ length: parts - 1 }, () => [next, no]), [no, yes]])
    // Put together, the parts are every command with each of its signs, and nothing stands beside the dialogs.
    const joined = folder.shown.map(listIn).join('\n').replaceAll(` ${cut}\n${cut} `, '')
    expect(joined).toEqual(commands.map((command) => `- ${command}`).join('\n'))
    expect(folder.logged).toEqual([])
    const [first, last] = [folder.shown[0]?.question, folder.shown.at(-1)?.question]
    expect(first).toEndWith(`\n\nThis is part 1 of ${String(parts)}. You can answer once you have seen the last one. Show the next part?`)
    expect(last).toContain(`\n\nThis is part ${String(parts)} of ${String(parts)}, the last one.\n\nIf you say yes, orchestra runs `)
  }
})

test('a command is cut behind a space where there is one, and never within a sign', async () => {
  const { next, cut } = partTexts
  const partsOf = async (command: string): Promise<readonly string[]> => {
    const folder = folderOf({ gate: command }, saying(next))
    await folder.ask(command)
    const parts = folder.shown.map(listIn)
    expect(parts.join('\n').replaceAll(` ${cut}\n${cut} `, '')).toBe(`- ${command}`)
    return parts
  }
  const numbers = Array.from({ length: 900 }, (_none, index) => String(index))
  const words = await partsOf(`echo ${numbers.join(' ')}\nls`)
  const seen = words.flatMap((part) => part.split(/\s+/)).filter((word) => /^\d/.test(word))
  expect([words.length, seen]).toEqual([3, numbers])
  // For the program each of these signs is two, and half a one shows as another sign.
  for (const start of ['a', 'ab']) {
    const signs = await partsOf(start + '\u{1F6DF}'.repeat(1500))
    expect([start, signs.length, signs.filter((part) => /\p{Cs}/u.test(part))]).toEqual([start, 3, []])
  }
})

test('before the last part a yes that is typed shows the next one, and anything else leaves the commands alone', async () => {
  const { next } = partTexts
  const long = { gate: 'x'.repeat(3500) }
  for (const [answers, allowed, dialogs] of [
    [['Run it', 'Run it', 'Run it'], 'allowed', 3],
    [[next, 'Do not run it'], 'refused', 2],
    [[next, next, 'Do not run it'], 'refused', 3],
    [[next, 'What is this?'], 'unasked', 2],
    [['Run it (it is fine)', next, 'Do not run it'], 'refused', 3],
    [[' Do not run it '], 'refused', 1],
    [[next, next, next], 'unasked', 3],
  ] as const) {
    const left = [...answers]
    const folder = folderOf(long, () => Promise.resolve(left.shift() ?? ''))
    expect([answers, await folder.ask(long.gate), folder.shown.length]).toEqual([answers, allowed, dialogs])
  }
  const closed = folderOf(long, esc)
  expect([await closed.ask(long.gate), closed.shown.length]).toEqual(['unasked', 1])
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
    const { write } = folder.$.fs
    Object.assign(folder.$.fs, {
      write: (path: string, text: string) =>
        breaks === 'the disk is full' && path.includes('/policies/')
          ? Promise.reject(new Error(`$.fs.write(${path}) failed: ENOSPC`))
          : write(path, text),
    } satisfies Calls['fs'])
    expect([await folder.ask(install), await folder.ask(install, false)]).toEqual(['allowed', 'allowed'])
    expect([breaks, folder.stored(), folder.shown.length]).toEqual([breaks, [], 1])
    // `/cd` leads the conversation to another project.
    folder.files.set('/other/a.txt', '')
    const there = standIn(folder.$, { session: { root: () => Promise.resolve('/other') } })
    const scope = await makeScope(there, run)
    expect(await mayRun(folder.$, scope, install, false)).toEqual('unasked')
  }
})
