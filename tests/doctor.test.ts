import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Answer } from '../mod/core/types.ts'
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
  async function* read() {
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

const steps = [
  statusTexts.replaces,
  statusTexts.replacesOpen,
  statusTexts.nextSegment,
  statusTexts.brokenBeside,
  statusTexts.onePath,
  statusTexts.clearsUp,
]

test('each step is printed in its order, then the health block, and no file is left', async () => {
  const disk = makeDisk()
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
    expect(testLines(await runDoctor(disk))[4]).toEndWith(` (tried: with a slash at the end, with dots, ${how})`)
  }
})

test('a folder that cannot be written is one failed step with its name, and no fault', async () => {
  const refuse = (path: string) => Promise.reject(new Error(`orchestra: $.fs.write(${path}) failed: EACCES`))
  const disk = makeDisk(() => ({ write: refuse }))
  const before = [...disk.files]
  const answer = await runDoctor(disk)
  const [first = '', ...others] = testLines(answer)
  expect(first).toStartWith(`- failed: ${statusTexts.replaces}. Orchestra cannot use the folder ${cache}/doctor/`)
  expect(first).toContain('EACCES')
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
  expect(first).toStartWith(`- failed: ${statusTexts.replaces}. Orchestra cannot use the folder ${data}/doctor/`)
  expect(others).toEqual(['The other steps were not run, since each begins with this one.'])
  expect(answer.exitCode).toBe(1)
  expect([...disk.files]).toEqual(before)
})

test('the first step writes and renames in both folders, and nothing of it stays', async () => {
  const disk = makeDisk()
  await runDoctor(disk)
  const renamed = disk.steps.filter((step) => step.startsWith('rename ') && step.endsWith('/a.txt'))
  const roots = ['/home/ada/.cache/orchestra', '/home/ada/.local/share/orchestra']
  expect(roots.map((root) => renamed.filter((step) => step.includes(` ${root}/doctor/`)).length >= 2)).toEqual([
    true,
    true,
  ])
})

const broken: readonly { readonly step: string; readonly disk: () => Engine }[] = [
  { step: statusTexts.replacesOpen, disk: () => makeDisk(undefined, false) },
  {
    step: statusTexts.nextSegment,
    disk: () =>
      makeDisk((fs) => ({
        list: async (folder: string) =>
          (await fs.list(folder)).filter(({ name }) => !folder.endsWith('/log') || name !== '0001.jsonl'),
      })),
  },
  {
    step: statusTexts.brokenBeside,
    disk: () =>
      makeDisk((fs) => ({
        read: (path: string) => (path.endsWith('/cut.json') ? Promise.resolve('{"number": 1}') : fs.read(path)),
      })),
  },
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
