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
import { changeText, readEntries, readJson, readText, writeJson } from './store.ts'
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
  // A line that was noted and then not written, as by a kill, is written now and has its entry already.
  const { items } = await readEntries($, writtenFolder(scope.place.roots), asWrittenThing)
  const isNoted = (line: string): boolean =>
    items.some(
      ({ value: { kind, target, value, takenBack } }) =>
        kind === 'excludeLine' && target === path && value === line && takenBack === null,
    )
  for (const line of missing) {
    if (isNoted(line)) continue
    const noted = await noteLine($, scope, path, line)
    if (noted.kind !== 'written') return noted
  }
  return changeText($, scope, path, (text) => {
    const before = text ?? ''
    const added = missingIn(before, lines).map((line) => `${line}\n`)
    return added.length === 0 ? null : [before, before === '' || before.endsWith('\n') ? '' : '\n', ...added].join('')
  })
}

const missingIn = (text: string, lines: readonly string[]): readonly string[] => {
  const there = text.split(/\r?\n/)
  return lines.filter((line) => !there.includes(line))
}

/** Notes one line in `written/`, with the work and the session it was done in. */
async function noteLine($: EngineInterface, scope: Scope, target: string, value: string): Promise<Written> {
  const { roots } = scope.place
  const held = await readHeld($, scope)
  const work = held.kind === 'found' ? await readJson($, workFile(workFolder(roots, held.value.work)), asWork) : held
  const now = await $.clock.now()
  const thing: WrittenThing = {
    kind: 'excludeLine',
    target,
    value,
    work: held.kind === 'found' ? held.value.work : null,
    session: work.kind === 'found' ? (findOpenSession(work.value)?.name ?? null) : null,
    at: timeAt(now),
    takenBack: null,
  }
  return writeJson($, scope, `${writtenFolder(roots)}/${entryId(now)}.json`, thing)
}
