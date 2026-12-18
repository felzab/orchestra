// The only module that writes under the two roots.
//
// A read that does not come back is given up after 20 seconds and answers `unreadable` with the cause `slow`. Before each
// write into a work's folder, which `isInWork` tells by the path, the scope is asked what bars it.
import type { EngineInterface } from 'claude-code'
import { notBuilt } from '../core/built.ts'
import type { Form, Found, Gathered, JsonObject, Roots, Scope, Written } from '../core/types.ts'

/** One entry of a folder of entries, with its file's name without the ending. */
export interface Entry<T> {
  readonly id: string
  readonly value: T
}

export function findRoots($: EngineInterface): Promise<Roots> {
  return notBuilt($)
}

export function readText($: EngineInterface, path: string): Promise<Found<string>> {
  return notBuilt($, path)
}

/** A file that does not parse or does not fit the form is unreadable, never missing. */
export function readJson<T>($: EngineInterface, path: string, form: Form<T>): Promise<Found<T>> {
  return notBuilt($, path, form)
}

export function writeText($: EngineInterface, scope: Scope, path: string, text: string): Promise<Written> {
  return notBuilt($, scope, path, text)
}

/** Writes a new file whole. A file that may already stand is changed by `changeJson`. */
export function writeJson($: EngineInterface, scope: Scope, path: string, value: object): Promise<Written> {
  return writeText($, scope, path, `${JSON.stringify(value, null, 2)}\n`)
}

/** The fields to write. One that is `undefined` is taken out of the file. */
export type Change<T> = { readonly [K in keyof T]?: T[K] | undefined }

/**
 * Reads the file again, hands what it holds to `change` and writes the fields it answers with over the old ones. A
 * field `change` does not name stays, one the form does not know among them. `null` writes nothing and answers
 * `written`.
 */
export function changeJson<T>(
  $: EngineInterface,
  scope: Scope,
  path: string,
  form: Form<T>,
  change: (old: T | null) => Change<T> | null,
): Promise<Written> {
  return notBuilt($, scope, path, form, change)
}

/** The same for a text a person may have changed by hand: `change` gets it as it stands now. */
export function changeText(
  $: EngineInterface,
  scope: Scope,
  path: string,
  change: (old: string | null) => string | null,
): Promise<Written> {
  return notBuilt($, scope, path, change)
}

export function removeFile($: EngineInterface, scope: Scope, path: string): Promise<Written> {
  return notBuilt($, scope, path)
}

/** Reads each `.json` file of a folder. A folder that is missing holds none. */
export function readEntries<T>($: EngineInterface, folder: string, form: Form<T>): Promise<Gathered<Entry<T>>> {
  return notBuilt($, folder, form)
}

/** Adds one line to the open segment of a folder, or to a single `.jsonl` file. A log's lines go through `logLine`. */
export function appendLine($: EngineInterface, scope: Scope, path: string, line: JsonObject): Promise<Written> {
  return notBuilt($, scope, path, line)
}

/** The lines of a folder's segments or of one `.jsonl` file, oldest first; with `last`, only so many from the end. */
export function readLines<T>($: EngineInterface, path: string, form: Form<T>, last?: number): Promise<Gathered<T>> {
  return notBuilt($, path, form, last)
}

/** Drops the open segments and the unsaved writes of a work's folder, since another conversation has written there. */
export function forget(folder: string): void {
  notBuilt(folder)
}

/** Deletes what a crash left: temporary files and results older than a day. */
export function sweepLeftovers($: EngineInterface, scope: Scope): Promise<void> {
  return notBuilt($, scope)
}
