// Tries on the real disk what the store rests on, with the store's own functions, and then shows the health block.
import type { EngineInterface } from 'claude-code'
import { doctorFolder } from '../core/paths.ts'
import { entryId } from '../core/time.ts'
import type { Call, Form, JsonValue, Operation, Outcome, Scope, Written } from '../core/types.ts'
import { health } from '../io/health.ts'
import { appendLine, forget, readEntries, readLines, readText, removeFile, writeJson, writeText } from '../io/store.ts'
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
  /** Why it did not pass, or `null`. */
  readonly run: () => Promise<string | null>
}

interface Result {
  readonly name: string
  readonly why: string | null
}

async function runDoctor($: EngineInterface, call: Call): Promise<Outcome> {
  const folder = `${doctorFolder(call.place.roots)}/${entryId(await $.clock.now())}`
  const steps: readonly Step[] = [
    { name: statusTexts.replaces, run: () => replaceFile($, call, `${folder}/a.txt`) },
    { name: statusTexts.replacesOpen, run: () => replaceOpenFile($, call, folder) },
    { name: statusTexts.nextSegment, run: () => fillSegment($, call, `${folder}/log`) },
    { name: statusTexts.brokenBeside, run: () => readBesideBroken($, call, `${folder}/entries`) },
    { name: statusTexts.onePath, run: () => compareSpellings($, call, folder) },
  ]
  const results: Result[] = []
  for (const { name, run } of steps) {
    const why = await reasonOf(folder, run)
    results.push({ name, why })
    // Where nothing can be written, each further step would say the same.
    if (why !== null && name === statusTexts.replaces) break
  }
  // The store remembers the log, and would try a write again that another program held up.
  forget(folder)
  const left = await reasonOf(folder, () => removeFolder($, call, folder))
  if (left !== null || results.length === steps.length) results.push({ name: statusTexts.clearsUp, why: left })

  const lines = results.map(({ name, why }) =>
    why === null ? statusTexts.passed(name) : statusTexts.failed(name, why),
  )
  const test = [statusTexts.testedIn(folder), ...lines, ...(results.length < steps.length ? [statusTexts.notRun] : [])]
  const block = await printSections($, call, 'doctor', [health($)])
  const hasPassed = results.every(({ why }) => why === null)
  return { kind: hasPassed ? 'ran' : 'failed', text: `${test.join('\n')}\n\n${block}` }
}

/** A step that throws has failed, as where the folder cannot be written. That is the answer asked for and no fault. */
async function reasonOf(folder: string, run: Step['run']): Promise<string | null> {
  try {
    return await run()
  } catch (error) {
    return statusTexts.threw(folder, error instanceof Error ? error.message : String(error))
  }
}

/** Why something was not written, or `null` where it was. */
function whyNot(written: Written): string | null {
  switch (written.kind) {
    case 'written':
      return null
    case 'held':
      return faultTexts.held(written.path)
    case 'stopped':
      return faultTexts.stopped
    case 'unreadable':
      return statusTexts.unreadable(written.file.path, written.file.reason)
  }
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

/** Each says that it has the file open, and keeps it so for about a second. */
const readers = {
  windows: ['cmd.exe', '/d', '/c', '(echo open& ping -n 2 127.0.0.1 >nul) <b.txt'],
  others: ['sh', '-c', '{ echo open; sleep 1; } <b.txt'],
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

async function compareSpellings($: EngineInterface, scope: Scope, folder: string): Promise<string | null> {
  const name = 'Caf\u00E9'
  const why = whyNot(await writeText($, scope, `${folder}/${name}/a.txt`, ''))
  if (why !== null) return why
  const isWindows = await isOnWindows($)
  // Where the disk takes no link, the system lacks that spelling.
  const link = isWindows ? ['cmd.exe', '/d', '/c', 'mklink', '/J', 'link', name] : ['ln', '-s', name, 'link']
  await $.process.run(link, { cwd: folder }).catch(() => undefined)

  const real = `${await spellPath($, folder)}/${name}`
  const spellings = [`${real}/`, `${folder}/./${name}/../${name}`, ...(isWindows ? onWindows(real) : [])]
  // These lead to the folder on some disks alone.
  for (const other of ['link', name.toUpperCase(), name.normalize('NFD')]) {
    if (await $.fs.exists(`${folder}/${other}`)) spellings.push(`${folder}/${other}`)
  }
  for (const spelling of spellings) {
    const found = await spellPath($, spelling)
    if (found !== real) return statusTexts.otherPath(spelling, found)
  }
  return null
}

/** The other forms of a path such as `C:/Users`. */
function onWindows(path: string): readonly string[] {
  const drive = path.slice(0, 1).toLowerCase()
  const rest = path.slice(2)
  const own = path.replaceAll('/', '\\')
  return [
    own,
    `${drive}:${rest}`,
    `\\\\?\\${own}`,
    `\\\\.\\${own}`,
    `//?/${path}`,
    `/${drive}${rest}`,
    `/cygdrive/${drive}${rest}`,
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
