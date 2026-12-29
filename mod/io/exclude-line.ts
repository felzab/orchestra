// The lines that keep files out of a project's history without a change in the project, in `info/exclude` of its repository.
import type { EngineInterface } from 'claude-code'
import { copiesFolder } from '../core/agent-tree.ts'
import { storeTexts } from '../text/store.ts'
import { ask } from './git.ts'
import { FileTrouble, readText } from './store.ts'

/** Keeps the copies of agents out. */
export function excludeCopies($: EngineInterface, folder: string): Promise<void> {
  return excludeLines($, folder, [copiesFolder])
}

/** Adds each line that is not there yet. Without Git there is no such file. In a linked worktree it is the main repository's. */
export async function excludeLines($: EngineInterface, folder: string, lines: readonly string[]): Promise<void> {
  const path = (await ask($, folder, ['rev-parse', '--path-format=absolute', '--git-path', 'info/exclude']))?.replace(
    /\r?\n$/,
    '',
  )
  if (path === undefined) return
  const old = await readText($, path)
  if (old.kind === 'unreadable') throw new FileTrouble(old.why)
  const text = old.kind === 'found' ? old.value : ''
  const known = new Set(text.split(/\r?\n/))
  const added = lines.filter((line) => !known.has(line))
  if (added.length === 0) return
  // What is no UTF-8 is read as this sign, and would be written so.
  if (text.includes('\uFFFD')) throw new FileTrouble(`${path}: ${storeTexts.notUtf8}`)
  // In its place: a rename would leave the file to its owner alone, and git then warns each other user of the repository.
  await $.fs.write(path, `${text}${text === '' || text.endsWith('\n') ? '' : '\n'}${added.join('\n')}\n`)
}
