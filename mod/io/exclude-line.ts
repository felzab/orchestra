// The lines that keep orchestra's folders out of a project's history, in `info/exclude` of its repository.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { workFile, workFolder, writtenFolder } from '../core/paths.ts'
import { asWork, asWrittenThing, type WrittenThing } from '../core/records.ts'
import { entryId, timeAt } from '../core/time.ts'
import type { Scope, Written } from '../core/types.ts'
import { notUtf8 } from '../text/exclude-line.ts'
import { git } from './git.ts'
import { readHeld } from './holder.ts'
import { readEntries, readJson, readText, writeJson } from './store.ts'
import { spellPath } from './workspace.ts'

/** The end of the last call, for which the next one waits: of three trees at once, one alone finds the line missing. */
let lastCall: Promise<unknown> = Promise.resolve()

/**
 * Adds each line that is not there yet, noted as orchestra's before it is written. `null` where none was missing, and
 * where the folder has no git. The file is the main repository's in a linked worktree too, since git reads no other.
 */
export function excludeLines($: EngineInterface, scope: Scope, lines: readonly string[]): Promise<Written | null> {
  const mine = lastCall.then(() => addLines($, scope, lines))
  lastCall = mine.catch(() => undefined)
  return mine
}

async function addLines($: EngineInterface, scope: Scope, lines: readonly string[]): Promise<Written | null> {
  const { workspace } = scope.place
  const answer = await git($, workspace, ['rev-parse', '--git-path', 'info/exclude'])
  if (answer === 'missing' || answer.exitCode !== 0) return null
  const named = answer.stdout.replace(/\r?\n$/, '')
  // In the main checkout git names it from the folder it is asked in.
  const path = await spellPath($, /^(?:\/|[A-Za-z]:)/.test(named) ? named : `${workspace}/${named}`)
  const old = await readText($, path)
  if (old.kind === 'unreadable') return old
  const missing = missingIn(old.kind === 'found' ? old.value : '', lines)
  if (missing.length === 0) return null
  // What is no UTF-8 is read as this sign, and would be written so.
  if (old.kind === 'found' && old.value.includes('\uFFFD')) {
    return { kind: 'unreadable', file: { path, line: null, cause: 'broken', reason: notUtf8 } }
  }
  for (const line of missing) {
    const noted = await noteWritten($, scope, 'excludeLine', path, line)
    if (noted.kind !== 'written') return noted
  }
  return changeExclude($, path, (before) => {
    const added = missingIn(before, lines).map((line) => `${line}\n`)
    return added.length === 0 ? null : [before, before === '' || before.endsWith('\n') ? '' : '\n', ...added].join('')
  })
}

/**
 * Changes a repository's exclude file, where `change` gets an empty text for none and answers `null` to leave it. It is
 * written in its place, since the rename by which orchestra's own files are changed would leave it to its owner alone,
 * and git then warns in each call of another user of the repository.
 */
export async function changeExclude(
  $: EngineInterface,
  path: string,
  change: (old: string) => string | null,
): Promise<Written> {
  const old = await readText($, path)
  if (old.kind === 'unreadable') return old
  const text = change(old.kind === 'found' ? old.value : '')
  if (text === null) return { kind: 'written' }
  try {
    await $.fs.write(path, text)
    return { kind: 'written' }
  } catch (error) {
    if (!/ failed: (?:EPERM|EBUSY|EACCES)/.test(String(error))) throw error
    return { kind: 'held', path }
  }
}

const missingIn = (text: string, lines: readonly string[]): readonly string[] => {
  const there = text.split(/\r?\n/)
  return lines.filter((line) => !there.includes(line))
}

/**
 * Notes in `written/` what is about to be made outside orchestra's folders, with the work and the session it is made in.
 * What was noted and then not made, as by a kill, has its entry already and gets no second one.
 */
export async function noteWritten(
  $: EngineInterface,
  scope: Scope,
  kind: WrittenThing['kind'],
  target: string,
  value: string | null,
): Promise<Written> {
  const { roots } = scope.place
  const { items } = await readEntries($, writtenFolder(roots), asWrittenThing)
  const isNoted = items.some(
    ({ value: one }) => one.kind === kind && one.target === target && one.value === value && one.takenBack === null,
  )
  if (isNoted) return { kind: 'written' }
  const held = await readHeld($, scope)
  const work = held.kind === 'found' ? await readJson($, workFile(workFolder(roots, held.value.work)), asWork) : held
  const now = await $.clock.now()
  const thing: WrittenThing = {
    kind,
    target,
    value,
    work: held.kind === 'found' ? held.value.work : null,
    session: work.kind === 'found' ? (findOpenSession(work.value)?.name ?? null) : null,
    at: timeAt(now),
    takenBack: null,
  }
  return writeJson($, scope, `${writtenFolder(roots)}/${entryId(now)}.json`, thing)
}
