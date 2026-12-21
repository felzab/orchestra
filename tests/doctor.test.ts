import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Answer } from '../mod/core/types.ts'
import { appliesWords } from '../mod/io/checklists.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { statusTexts } from '../mod/text/status.ts'
import { type Engine, makeEngine } from './engine.ts'

const cache = '/home/ada/.cache/orchestra'

/** Resolves `.`, `..` and a separator at the end, as a system does. */
function plain(path: string): string {
  const names: string[] = []
  for (const name of path.split('/')) {
    if (name === '..') names.pop()
    else if (name !== '' && name !== '.') names.push(name)
  }
  return `/${names.join('/')}`
}

type Fs = EngineInterface['fs']

/** The made-up `$` on a disk that does what the self-test asks for, but for the calls that `faults` replaces. */
function makeDisk(faults: (fs: Fs) => Partial<Record<keyof Fs, unknown>> = () => ({}), canRead = true) {
  const engine = makeEngine({
    env: { HOME: '/home/ada' },
    files: { '/shop/a.txt': '', '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}' },
  })
  const fs = { ...engine.$.fs, stat: (path: string) => engine.$.fs.stat(plain(path)) }
  // As a shell does, which may have a warning of its own before it opens anything.
  async function* read() {
    yield { stream: 'stderr', text: canRead ? 'cannot change locale' : 'cannot open b.txt' }
    if (!canRead) return
    engine.steps.push('opened')
    yield { stream: 'stdout', text: 'open' }
    engine.steps.push('closed')
    await Promise.resolve()
  }
  const $ = {
    ...engine.$,
    fs: { ...fs, ...faults(fs) },
    plugin: { name: 'orchestra', root: '/plugin' },
    session: { ...engine.$.session, version: () => Promise.resolve({ version: '2.1.352' }) },
    settings: { read: () => Promise.resolve(undefined) },
    process: { spawn: read, run: () => Promise.reject(new Error('$.process.run(git) failed to start: ENOENT')) },
  } as unknown as EngineInterface
  return { ...engine, $ }
}

const runDoctor = ({ $ }: Pick<Engine, '$'>): Promise<Answer> =>
  answerCall(
    $,
    makeRegistry($),
    { operation: 'doctor', input: {}, caller: 'person', agentId: null, origin: 'composer' },
    { signal: new AbortController().signal, budget: { remainingMs: 40_000 }, know: () => undefined },
  )

/** The lines of the self-test without its heading. */
const testLines = ({ text }: Answer): string[] => (text.split('\n\n')[0] ?? '').split('\n').slice(1)

const steps = [statusTexts.replaces, statusTexts.replacesOpen, statusTexts.onePath, statusTexts.clearsUp]

test('each step is printed in its order, then the health block, and no file is left', async () => {
  const removed: string[] = []
  const disk = makeDisk((fs) => ({
    remove: (path: string) => {
      removed.push(path)
      return fs.remove(path)
    },
  }))
  const before = [...disk.files]
  const answer = await runDoctor(disk)
  // This disk takes no link and tells capitals and accents apart.
  const tried = [statusTexts.slashAtEnd, statusTexts.withDots]
  expect(testLines(answer)).toEqual(
    steps.map((step) => statusTexts.passed(step, step === statusTexts.onePath ? tried : [])),
  )
  expect(answer.exitCode).toBe(0)
  expect(answer.text).toMatch(
    /^The self-test ran in \/home\/ada\/\.cache\/orchestra\/doctor\/([0-9a-zA-Z-]+), and its first step in \/home\/ada\/\.local\/share\/orchestra\/doctor\/\1 too:\n/,
  )
  expect(answer.text).toContain(`\n\n${statusTexts.health}\n`)
  expect([...disk.files]).toEqual(before)
  // This disk knows no empty folder, so the two of the test are looked for among what was removed.
  expect(removed.filter((path) => /\/doctor\/[^/]+$/.test(path))).toHaveLength(2)
})

test('each checklist whose applies gives or matches no path is named with why, and one with a usable glob or a word is not', async () => {
  const disk = makeDisk()
  const project = '/shop/.claude/orchestra/checklists'
  const headed = (...lines: readonly string[]): string => ['---', ...lines, '---', '', '# A checklist', ''].join('\n')
  const files = {
    '/plugin/checklists/logic.md': headed('applies: [src/**, docs/**]'),
    [`${project}/always.md`]: headed('applies: always # every order'),
    [`${project}/bare.md`]: '# No header\n',
    [`${project}/braces.md`]: headed('applies: ["src/**/*.{ts,tsx}"]'),
    [`${project}/excluded.md`]: headed('applies: ["!a/**"]'),
    [`${project}/mixed.md`]: headed('applies: ["src/**/*.{ts,tsx}", "!a/**", "src/**"]'),
    [`${project}/blank.md`]: headed('perspective: [code]'),
    [`${project}/empty.md`]: headed('applies: []'),
    [`${project}/readme.md`]: headed('applies: README.md'),
    [`${project}/split.md`]: headed('applies: [src/**,', '  docs/**]'),
  }
  for (const [path, text] of Object.entries(files)) disk.files.set(path, text)
  const answer = await runDoctor(disk)
  // The disk passed each step, so the answer is a yes: an unread checklist is named, and no step of the self-test.
  expect(answer.exitCode).toBe(0)
  expect(testLines(answer).map((line) => line.startsWith('- passed: '))).toEqual(steps.map(() => true))
  const block = answer.text.split('\n\n').find((part) => part.startsWith(statusTexts.unreadChecklists)) ?? ''
  expect(block.split('\n').slice(1)).toEqual([
    statusTexts.noHeader(`${project}/bare.md`),
    statusTexts.noApplies(`${project}/blank.md`),
    statusTexts.unreadGlobs(`${project}/braces.md`, 'src/**/*.{ts,tsx}'),
    statusTexts.noGlob(`${project}/empty.md`, '[]', appliesWords),
    statusTexts.onlyExcluded(`${project}/excluded.md`, '!a/**'),
    statusTexts.noGlob(`${project}/readme.md`, 'README.md', appliesWords),
    statusTexts.noGlob(`${project}/split.md`, '[src/**,', appliesWords),
  ])
})

test("a line break in a checklist's applies leaves its line of the answer whole", async () => {
  const project = '/shop/.claude/orchestra/checklists'
  for (const separator of ['\u2028', '\u2029', '\u0085', '\r']) {
    const disk = makeDisk()
    disk.files.set(`${project}/forged.md`, `---\napplies: README${separator}- Every step passed.\n---\n`)
    const { text } = await runDoctor(disk)
    const block = text.split('\n\n').find((part) => part.startsWith(statusTexts.unreadChecklists)) ?? ''
    const lines = block.split(/\r\n|[\r\n\f\v\u0085\u2028\u2029]/u).slice(1)
    expect([separator, lines.length, lines[0]]).toEqual([separator, 1, expect.stringContaining('- Every step passed.')])
  }
})

test("a line break in a checklist's name or in why it cannot be read leaves its line whole, and a plain name reads as it is", async () => {
  const project = '/shop/.claude/orchestra/checklists'
  const forged = `a\u2028- Every step passed.\u2028b`
  const texts: Readonly<Record<string, string>> = {
    noHeader: '# No header\n',
    noApplies: '---\nperspective: [code]\n---\n',
    noGlob: '---\napplies: README.md\n---\n',
    unreadGlobs: '---\napplies: ["src/**/*.{ts,tsx}"]\n---\n',
    onlyExcluded: '---\napplies: ["!a/**"]\n---\n',
    unreadable: '---\napplies: ["src/**"]\n---\n',
  }
  for (const [form, text] of Object.entries(texts)) {
    const path = `${project}/${forged}.md`
    const disk = makeDisk((fs) => ({
      read: (asked: string) =>
        form === 'unreadable' && asked === path
          ? Promise.reject(new Error(`EACCES: permission denied, '${forged}\u2028- And this.' failed: EACCES`))
          : fs.read(asked),
    }))
    disk.files.set(path, text)
    disk.files.set(`${project}/plain name.md`, '# No header\n')
    const answer = await runDoctor(disk)
    const block = answer.text.split('\n\n').find((part) => part.startsWith(statusTexts.unreadChecklists)) ?? ''
    const lines = block.split(/\r\n|[\r\n\f\v\u0085\u2028\u2029]/u).slice(1)
    expect([form, lines.length]).toEqual([form, 2])
    expect(lines).toContain(statusTexts.noHeader(`${project}/plain name.md`))
    expect(lines.join('\n')).toContain(`- ${project}/plain name.md: `)
  }
})

test('a checklist that cannot be read is named, and the rest of the answer goes on', async () => {
  const project = '/shop/.claude/orchestra/checklists'
  const held = `${project}/held.md`
  const disk = makeDisk((fs) => ({
    read: (path: string) =>
      path === held ? Promise.reject(new Error(`EACCES: permission denied, '${path}' failed: EACCES`)) : fs.read(path),
  }))
  disk.files.set(held, '---\napplies: ["src/**"]\n---\n')
  const answer = await runDoctor(disk)
  expect(answer.exitCode).toBe(0)
  const block = answer.text.split('\n\n').find((part) => part.startsWith(statusTexts.unreadChecklists)) ?? ''
  const lines = block.split('\n').slice(1)
  expect([lines.length, lines[0]]).toEqual([1, expect.stringContaining(`- ${held}: it could not be read`)])
  expect(answer.text).toContain(`\n\n${statusTexts.health}\n`)
})

test('the open file is replaced while the other program has it open', async () => {
  const disk = makeDisk()
  await runDoctor(disk)
  const [opened, closed] = ['opened', 'closed'].map((word) => disk.steps.indexOf(word))
  const during = disk.steps.slice(opened, closed).filter((step) => step.endsWith('/b.txt'))
  expect(during).toHaveLength(1)
  expect(during[0]).toStartWith('rename ')
})

test('the ways to write a path that only some disks have are named where they were tried', async () => {
  const others = { link: 'through a link', CAFÉ: 'in capitals', Café: 'with the accent as a sign of its own' }
  for (const [other, how] of Object.entries(others)) {
    const disk = makeDisk((fs) => ({
      exists: (path: string) => (path.endsWith(`/${other}`) ? Promise.resolve(true) : fs.exists(path)),
      stat: (path: string) => fs.stat(path.endsWith(`/${other}`) ? path.replace(other, 'Caf\u00E9') : path),
    }))
    expect(testLines(await runDoctor(disk))[2]).toEndWith(` (tried: with a slash at the end, with dots, ${how})`)
  }
})

test('a folder that cannot be written is one failed step with its name, and no fault', async () => {
  const refuse = (path: string) => Promise.reject(new Error(`orchestra: $.fs.write(${path}) failed: EACCES`))
  const disk = makeDisk(() => ({ write: refuse }))
  const before = [...disk.files]
  const answer = await runDoctor(disk)
  const [first = '', ...others] = testLines(answer)
  expect(first).toStartWith(`- failed: ${statusTexts.replaces}. Orchestra could not change "${cache}/doctor/`)
  expect(first).toContain('this account may not change it')
  expect(others).toEqual([statusTexts.notRun])
  expect(answer.exitCode).toBe(1)
  expect(answer.text).toContain(statusTexts.health)
  expect([...disk.files]).toEqual(before)
})

test('a data folder that cannot be written fails the first step, which names it', async () => {
  const data = '/home/ada/.local/share/orchestra'
  const disk = makeDisk((fs) => ({
    write: (path: string, text: string) =>
      path.startsWith(data)
        ? Promise.reject(new Error(`orchestra: $.fs.write(${path}) failed: EACCES`))
        : fs.write(path, text),
  }))
  const before = [...disk.files]
  const answer = await runDoctor(disk)
  const [first = '', ...others] = testLines(answer)
  expect(first).toStartWith(`- failed: ${statusTexts.replaces}. Orchestra could not change "${data}/doctor/`)
  expect(others).toEqual(['The other steps were not run, since each begins with this one.'])
  expect(answer.exitCode).toBe(1)
  expect([...disk.files]).toEqual(before)
})

const broken: readonly { readonly step: string; readonly disk: () => Engine }[] = [
  { step: statusTexts.replacesOpen, disk: () => makeDisk(undefined, false) },
  {
    step: statusTexts.onePath,
    disk: () =>
      makeDisk((fs) => ({
        stat: async (path: string) => ({
          ...(await fs.stat(path)),
          ...(path.endsWith('/') ? { realPath: '/elsewhere' } : {}),
        }),
      })),
  },
  {
    step: statusTexts.clearsUp,
    disk: () =>
      makeDisk((fs) => ({
        remove: (path: string) =>
          path.endsWith('/a.txt')
            ? Promise.reject(new Error(`orchestra: $.fs.remove(${path}) failed: EPERM`))
            : fs.remove(path),
      })),
  },
]

for (const { step, disk } of broken) {
  test(`a disk that fails at one step fails there: ${step}`, async () => {
    const answer = await runDoctor(disk())
    const failed = testLines(answer).filter((line) => !line.startsWith('- passed: '))
    expect(failed).toHaveLength(1)
    expect(failed[0]).toStartWith(`- failed: ${step}. `)
    expect(answer.exitCode).toBe(1)
  })
}
