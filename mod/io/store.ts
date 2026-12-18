// The only module that writes under the two roots.
import type { EngineInterface } from 'claude-code'
import { notBuilt } from '../core/built.ts'
import type { Form, Found, Gathered, JsonObject, JsonValue, Roots, Scope, Written } from '../core/types.ts'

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
export function writeJson($: EngineInterface, scope: Scope, path: string, value: JsonValue): Promise<Written> {
  return writeText($, scope, path, `${JSON.stringify(value, null, 2)}\n`)
}

/**
 * Reads the file again, hands what it holds to `change` and writes the fields it answers with over the old ones. A
 * field `change` does not name stays, one the form does not know among them. `null` writes nothing.
 */
export function changeJson<T>(
  $: EngineInterface,
  scope: Scope,
  path: string,
  form: Form<T>,
  change: (old: T | null) => JsonObject | null,
): Promise<Written> {
  return notBuilt($, scope, path, form, change)
}

export function removeFile($: EngineInterface, scope: Scope, path: string): Promise<Written> {
  return notBuilt($, scope, path)
}

/** Reads each `.json` file of a folder. A folder that is missing holds none. */
export function readEntries<T>($: EngineInterface, folder: string, form: Form<T>): Promise<Gathered<Entry<T>>> {
  return notBuilt($, folder, form)
}

/** Adds one line to the open segment of the folder. */
export function appendLine($: EngineInterface, scope: Scope, folder: string, line: JsonObject): Promise<Written> {
  return notBuilt($, scope, folder, line)
}

/** The lines of a folder's segments, oldest first; with `last`, only so many from the end. */
export function readLines<T>($: EngineInterface, folder: string, form: Form<T>, last?: number): Promise<Gathered<T>> {
  return notBuilt($, folder, form, last)
}

/** Deletes what a crash left: temporary files and results older than a day. */
export function sweepLeftovers($: EngineInterface, scope: Scope): Promise<void> {
  return notBuilt($, scope)
}
