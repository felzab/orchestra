import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Answer } from '../mod/core/types.ts'
import { appliesWords, perspectives } from '../mod/io/checklists.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { statusTexts } from '../mod/text/status.ts'
import { type Engine, makeEngine } from './engine.ts'

const cache = '/home/ada/.cache/orchestra'
const data = '/home/ada/.local/share/orchestra'
const project = '/shop/.claude/orchestra/checklists'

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

/** The lines that name a checklist, split wherever a reader may see a line end. */
const checklistLines = ({ text }: Answer): string[] => {
  const block = text.split('\n\n').find((part) => part.startsWith(statusTexts.unreadChecklists)) ?? ''
  return block.split(/\r\n|[\r\n\f\v\u0085\u2028\u2029]/u).slice(1)
}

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

test('each checklist whose header names no path or no reader is named with why, and one with a usable header is not', async () => {
  const held = `${project}/held.md`
  const disk = makeDisk((fs) => ({
    read: (path: string) => (path === held ? Promise.reject(new Error('EACCES failed: EACCES')) : fs.read(path)),
  }))
  const headed = (...lines: readonly string[]): string =>
    ['---', ...lines, 'perspective: [code]', '---', '', '# A checklist', ''].join('\n')
  const files = {
    '/plugin/checklists/cost.md': headed('applies: declared'),
    // It declares the plugin's own, which names its reader.
    [`${project}/cost.md`]: '---\napplies: ["src/**"]\n---\n',
    // These two leave the plugin's as it was.
    '/plugin/checklists/data.md': headed('applies: always'),
    '/plugin/checklists/accessibility.md': headed('applies: declared'),
    [`${project}/data.md`]: '---\napplies: ["src/**/*.{ts,tsx}"]\n---\n',
    [`${project}/accessibility.md`]: '---\napplies: declared\n---\n',
    [`${project}/nobody.md`]: '---\napplies: always\n---\n',
    [`${project}/typo.md`]: '---\napplies: always\nperspective:\n  - code\n  - wrods\n---\n',
    '/plugin/checklists/logic.md': headed('applies: [src/**, docs/**]'),
    [`${project}/always.md`]: headed('applies: always # every order'),
    [`${project}/bare.md`]: '# No header\n',
    [`${project}/braces.md`]: headed('applies: ["src/**/*.{ts,tsx}"]'),
    [`${project}/excluded.md`]: headed('applies: ["!a/**"]'),
    [`${project}/mixed.md`]: headed('applies: ["src/**/*.{ts,tsx}", "!a/**", "src/**"]'),
    [`${project}/blank.md`]: headed(),
    [`${project}/empty.md`]: headed('applies: []'),
    [`${project}/readme.md`]: headed('applies: README.md'),
    [`${project}/split.md`]: headed('applies: [src/**,', '  docs/**]'),
    [held]: headed('applies: ["src/**"]'),
  }
  for (const [path, text] of Object.entries(files)) disk.files.set(path, text)
  const answer = await runDoctor(disk)
  // The disk passed each step, so the answer is a yes: an unread checklist is named, and no step of the self-test.
  expect(answer.exitCode).toBe(0)
  expect(testLines(answer).map((line) => line.startsWith('- passed: '))).toEqual(steps.map(() => true))
  expect(checklistLines(answer)).toEqual([
    `${statusTexts.onlyDeclared(`${project}/accessibility.md`)} ${statusTexts.shippedKept}`,
    statusTexts.noHeader(`${project}/bare.md`),
    statusTexts.noApplies(`${project}/blank.md`),
    statusTexts.unreadGlobs(`${project}/braces.md`, 'src/**/*.{ts,tsx}'),
    `${statusTexts.unreadGlobs(`${project}/data.md`, 'src/**/*.{ts,tsx}')} ${statusTexts.shippedKept}`,
    statusTexts.noGlob(`${project}/empty.md`, '[]', appliesWords),
    statusTexts.onlyExcluded(`${project}/excluded.md`, '!a/**'),
    statusTexts.noPerspective(`${project}/nobody.md`),
    statusTexts.noGlob(`${project}/readme.md`, 'README.md', appliesWords),
    statusTexts.noGlob(`${project}/split.md`, '[src/**,', appliesWords),
    statusTexts.strangePerspective(`${project}/typo.md`, 'code, wrods', perspectives),
    expect.stringContaining(`- ${held}: it could not be read`),
  ])
})

test("a line break in a checklist's name, in its applies or in why it cannot be read leaves its line whole", async () => {
  const forged = 'a\u2028- Every step passed.\u2029b\u0085c'
  const path = `${project}/${forged}.md`
  for (const text of [
    '# No header\n',
    '---\nperspective: [code]\n---\n',
    `---\napplies: README${forged}\nperspective: [code]\n---\n`,
    '---\napplies: ["src/{a,b}"]\nperspective: [code]\n---\n',
    '---\napplies: ["!a/**"]\nperspective: [code]\n---\n',
    '---\napplies: always\n---\n',
    `---\napplies: always\nperspective: ${forged}\n---\n`,
    null,
  ]) {
    const disk = makeDisk((fs) => ({
      read: (asked: string) =>
        text === null && asked === path
          ? Promise.reject(new Error(`EACCES: permission denied, '${forged}' failed: EACCES`))
          : fs.read(asked),
    }))
    disk.files.set(path, text ?? '')
    const lines = checklistLines(await runDoctor(disk))
    expect([text, lines.length, lines[0]]).toEqual([text, 1, expect.stringContaining('- Every step passed.')])
  }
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

test('a cache or a data folder that cannot be written is one failed step with its name, and no fault', async () => {
  for (const folder of [cache, data]) {
    const disk = makeDisk((fs) => ({
      write: (path: string, text: string) =>
        path.startsWith(folder)
          ? Promise.reject(new Error(`orchestra: $.fs.write(${path}) failed: EACCES`))
          : fs.write(path, text),
    }))
    const before = [...disk.files]
    const answer = await runDoctor(disk)
    const [first = '', ...others] = testLines(answer)
    expect(first).toStartWith(`- failed: ${statusTexts.replaces}. Orchestra could not change "${folder}/doctor/`)
    expect(others).toEqual([statusTexts.notRun])
    expect(answer.exitCode).toBe(1)
    expect(answer.text).toContain(statusTexts.health)
    expect([...disk.files]).toEqual(before)
  }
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
