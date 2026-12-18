// Tries on the real disk what the store rests on, with the store's own functions, and then shows the health block.
import type { EngineInterface } from 'claude-code'
import { doctorDataFolder, doctorFolder } from '../core/paths.ts'
import { entryId } from '../core/time.ts'
import type { Call, Form, JsonValue, Operation, Outcome, Scope, Written } from '../core/types.ts'
import { health } from '../io/health.ts'
import { appendLine, forget, readEntries, readLines, readText, removeFile, writeJson, writeText } from '../io/store.ts'
import { endUnwritten } from '../io/work.ts'
import { spellPath } from '../io/workspace.ts'
import { faultTexts } from '../text/faults.ts'
import { statusTexts } from '../text/status.ts'
import { printSections } from './sections.ts'

export function doctor($: EngineInterface): Operation {
  return {
    name: 'doctor',
    summary: 'Tests that orchestra can keep its files on this computer',
    input: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'nothing',
    handler: (call) => runDoctor($, call),
    byHand: [
      'Read the state files that docs/state.md names.',
      'Write a file in the cache folder and rename it over another, to see that the disk lets you.',
    ],
  }
}

interface Step {
  readonly name: string
  /** Why it did not pass, or `null`. What not every disk has, it adds to `tried` once it was tried. */
  readonly run: (tried: string[]) => Promise<string | null>
}

interface Result {
  readonly name: string
  readonly why: string | null
  readonly tried: readonly string[]
}

async function runDoctor($: EngineInterface, call: Call): Promise<Outcome> {
  const id = entryId(await $.clock.now())
  const folder = `${doctorFolder(call.place.roots)}/${id}`
  const inData = `${doctorDataFolder(call.place.roots)}/${id}`
  const steps: readonly Step[] = [
    {
      name: statusTexts.replaces,
      run: async () =>
        (await replaceFile($, call, `${folder}/a.txt`)) ??
        (await reasonOf(inData, () => replaceFile($, call, `${inData}/a.txt`))),
    },
    { name: statusTexts.replacesOpen, run: () => replaceOpenFile($, call, folder) },
    { name: statusTexts.nextSegment, run: () => fillSegment($, call, `${folder}/log`) },
    { name: statusTexts.brokenBeside, run: () => readBesideBroken($, call, `${folder}/entries`) },
    { name: statusTexts.onePath, run: (tried) => compareSpellings($, call, folder, tried) },
  ]
  const results: Result[] = []
  for (const { name, run } of steps) {
    const tried: string[] = []
    const why = await reasonOf(folder, () => run(tried))
    results.push({ name, why, tried })
    // Each further step writes a file as this one does, and would say the same.
    if (why !== null && name === statusTexts.replaces) break
  }
  // The store remembers the log, and would try a write again that another program held up.
  forget(folder)
  forget(inData)
  const left =
    (await reasonOf(folder, () => removeFolder($, call, folder))) ??
    (await reasonOf(inData, () => removeFolder($, call, inData)))
  if (left !== null || results.length === steps.length)
    results.push({ name: statusTexts.clearsUp, why: left, tried: [] })

  const lines = results.map(({ name, why, tried }) =>
    why === null ? statusTexts.passed(name, tried) : statusTexts.failed(name, why),
  )
  const test = [
    statusTexts.testedIn(folder, inData),
    ...lines,
    ...(results.length < steps.length ? [statusTexts.notRun] : []),
  ]
  const block = await printSections($, call, 'doctor', [health($)])
  const hasPassed = results.every(({ why }) => why === null)
  return { kind: hasPassed ? 'ran' : 'failed', text: `${test.join('\n')}\n\n${block}` }
}

/** A step that throws has failed, as where the folder cannot be written. That is the answer asked for and no fault. */
async function reasonOf(folder: string, run: () => Promise<string | null>): Promise<string | null> {
  try {
    return await run()
  } catch (error) {
    return statusTexts.threw(folder, error instanceof Error ? error.message : String(error))
  }
}

/** Why something was not written, or `null` where it was. Nothing of a test is worth writing later. */
function whyNot(written: Written): string | null {
  return written.kind === 'held' ? faultTexts.held(written.path) : (endUnwritten(written)?.text ?? null)
}

// The steps

async function replaceFile($: EngineInterface, scope: Scope, path: string): Promise<string | null> {
  return whyNot(await writeText($, scope, path, 'old')) ?? (await writeOver($, scope, path))
}

async function writeOver($: EngineInterface, scope: Scope, path: string): Promise<string | null> {
  const why = whyNot(await writeText($, scope, path, 'new'))
  if (why !== null) return why
  const found = await readText($, path)
  return found.kind === 'found' && found.value === 'new' ? null : statusTexts.otherContent(path)
}

/** Each prints something once it has the file open, and keeps it so for about a second. */
const readers = {
  windows: ['cmd.exe', '/d', '/c', 'ping -n 2 127.0.0.1 <b.txt'],
  others: ['sh', '-c', '{ echo; sleep 1; } <b.txt'],
}

/** On Windows the rename is refused meanwhile, and the store tries it again. */
async function replaceOpenFile($: EngineInterface, scope: Scope, folder: string): Promise<string | null> {
  const path = `${folder}/b.txt`
  const why = whyNot(await writeText($, scope, path, 'old'))
  if (why !== null) return why
  const argv = (await isOnWindows($)) ? readers.windows : readers.others
  const reader = $.process.spawn({ argv, cwd: folder })
  if ((await reader.next()).done === true) return statusTexts.noReader
  const whyNotNew = await writeOver($, scope, path)
  while ((await reader.next()).done !== true);
  return whyNotNew
}

async function isOnWindows($: EngineInterface): Promise<boolean> {
  return (await $.session.info()).platform === 'windows'
}

const asIs: Form<JsonValue> = (value) => ({ kind: 'fits', value })

/** A segment takes no more lines from 1 MiB on, which the fourth of these lines passes. */
async function fillSegment($: EngineInterface, scope: Scope, folder: string): Promise<string | null> {
  const lines = [1, 2, 3, 4, 5].map((number) => ({ number, filler: 'x'.repeat(300_000) }))
  for (const line of lines) {
    const why = whyNot(await appendLine($, scope, folder, line))
    if (why !== null) return why
  }
  const all = await readLines($, folder, asIs)
  const second = await readLines($, `${folder}/0002.jsonl`, asIs)
  const isWhole = JSON.stringify([all.items, second.items]) === JSON.stringify([lines, lines.slice(-1)])
  return isWhole ? null : statusTexts.otherLines(folder)
}

async function readBesideBroken($: EngineInterface, scope: Scope, folder: string): Promise<string | null> {
  const why =
    whyNot(await writeJson($, scope, `${folder}/whole.json`, { number: 1 })) ??
    whyNot(await writeText($, scope, `${folder}/cut.json`, '{"number": '))
  if (why !== null) return why
  const { items, unreadable } = await readEntries($, folder, asIs)
  const found = [items.map(({ id }) => id), unreadable.map(({ path, cause }) => [path, cause])]
  const isRight = JSON.stringify(found) === JSON.stringify([['whole'], [[`${folder}/cut.json`, 'broken']]])
  return isRight ? null : statusTexts.otherEntries(folder)
}

async function compareSpellings(
  $: EngineInterface,
  scope: Scope,
  folder: string,
  tried: string[],
): Promise<string | null> {
  const name = 'Caf\u00E9'
  const why = whyNot(await writeText($, scope, `${folder}/${name}/a.txt`, ''))
  if (why !== null) return why
  const isWindows = await isOnWindows($)
  // Where the disk takes no link, the system lacks that spelling.
  const link = isWindows ? ['cmd.exe', '/d', '/c', 'mklink', '/J', 'link', name] : ['ln', '-s', name, 'link']
  await $.process.run(link, { cwd: folder }).catch(() => undefined)

  const real = `${await spellPath($, folder)}/${name}`
  const spellings: Spelling[] = [
    { how: statusTexts.slashAtEnd, path: `${real}/` },
    { how: statusTexts.withDots, path: `${folder}/./${name}/../${name}` },
    ...(isWindows ? onWindows(real) : []),
  ]
  // These lead to the folder on some disks alone.
  for (const [how, other] of [
    [statusTexts.throughLink, 'link'],
    [statusTexts.inCapitals, name.toUpperCase()],
    [statusTexts.accentApart, name.normalize('NFD')],
  ] as const) {
    const path = `${folder}/${other}`
    if (await $.fs.exists(path)) spellings.push({ how, path })
  }
  for (const { how, path } of spellings) {
    const found = await spellPath($, path)
    if (found !== real) return statusTexts.otherPath(path, found)
    tried.push(how)
  }
  return null
}

interface Spelling {
  /** In the words of the step's line. */
  readonly how: string
  readonly path: string
}

/** The other forms of a path such as `C:/Users`. */
function onWindows(path: string): readonly Spelling[] {
  const drive = path.slice(0, 1).toLowerCase()
  const rest = path.slice(2)
  const own = path.replaceAll('/', '\\')
  const starts = [
    [`${drive}:/`, rest.slice(1)],
    ['\\\\?\\', own],
    ['\\\\.\\', own],
    ['//?/', path],
    [`/${drive}/`, rest.slice(1)],
    [`/cygdrive/${drive}/`, rest.slice(1)],
  ] as const
  return [
    { how: statusTexts.withBackslashes, path: own },
    ...starts.map(([start, end]) => ({ how: statusTexts.startingWith(start), path: `${start}${end}` })),
  ]
}

/** Removes a folder with all that is in it. A link in it is removed as a link, and what it leads to stays. */
async function removeFolder($: EngineInterface, scope: Scope, folder: string): Promise<string | null> {
  if (!(await $.fs.exists(folder))) return null
  for (const { name, kind, isLink } of await $.fs.list(folder)) {
    const path = `${folder}/${name}`
    const why =
      kind === 'dir' && !isLink ? await removeFolder($, scope, path) : whyNot(await removeFile($, scope, path))
    if (why !== null) return why
  }
  return whyNot(await removeFile($, scope, folder))
}
